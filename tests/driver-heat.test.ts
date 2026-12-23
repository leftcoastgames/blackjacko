/**
 * The driver's heat wiring (E22): the dials drink each settled round — the
 * judge's tally door feeds the gauge, the watch mounts the meter at the fourth
 * win, the placard draw hangs each fire with its marketing line, the leak
 * drains toward the zero-hold return, the chips ride the field, and the
 * session boundary kills the sitting.
 */
import { describe, it, expect, vi, beforeAll, afterAll } from "vitest";
import { CommandBus } from "../src/ui/input/bus.ts";
import { RoundDriver, type DriverShoe, type RenderPort } from "../src/ui/round/driver.ts";
import { blackjackRuleset, type Ruleset } from "../src/core/rules.ts";
import type { Action, PlayerView } from "../src/core/strategy/view.ts";
import { HEAT_TABLE, type HeatEffectDef } from "../src/core/heat.ts";
import { mulberry32 } from "../src/core/rng.ts";
import type { PromoChip } from "../src/core/promos.ts";
import type { SideBetWager } from "../src/core/sidebets.ts";
import type { FxEvent } from "../src/ui/fx/types.ts";
import { tapPort } from "../src/ui/fx/tap.ts";

// the build's default heat rng is the zero stream — the draw reads the roster's
// array order, so these tests walk order and surgery deterministically (the settle law's lock has its own describe, E24)
const REAL_COOLDOWN = HEAT_TABLE.placardCooldownRounds;
beforeAll(() => {
  (HEAT_TABLE as { placardCooldownRounds: number }).placardCooldownRounds = 0;
});
afterAll(() => {
  (HEAT_TABLE as { placardCooldownRounds: number }).placardCooldownRounds = REAL_COOLDOWN;
});

const ruleset: Ruleset = blackjackRuleset({ decks: 1 });

/** A shoe with a scripted queue — full determinism for every flow (the round-driver idiom). */
class FakeShoe implements DriverShoe {
  private queue: number[];
  private dealtN = 0;
  needsShuffleFlag = false;
  readonly total: number;
  cutIndex: number;
  get cards(): readonly number[] {
    return this.queue;
  }
  count = {
    runningCount: () => 0,
    decksRemaining: () => 1,
    cardsSeen: () => 0,
    trueCount: () => 0,
    rawTrueCount: () => 0,
    expose: () => {},
    knownRemoval: () => {},
    recycle: () => {},
    reset: () => {},
  };

  constructor(cards: number[]) {
    this.queue = [...cards];
    this.total = cards.length;
    this.cutIndex = cards.length + 1; // the scenario shoe never auto-ends — the test rules every boundary
  }

  cut(at: number): void {
    const c = Math.round(Math.min(0.9, Math.max(0.1, at / this.total)) * this.total);
    for (let i = 0; i < c; i++) this.queue.push(this.queue.shift() as number);
  }

  deal(): number {
    if (this.queue.length === 0) throw new Error("the fake shoe ran dry — size the scenario so its rounds finish");
    this.dealtN++;
    return this.queue.shift() as number;
  }

  /** Vegas reconstruction: the queue rebuilds from a synthetic full deck minus the live cards. */
  reconstruct(live: readonly number[], seen: readonly number[], at: number): void {
    void seen;
    void at;
    const want = new Map<number, number>();
    for (const c of live) want.set(c, (want.get(c) ?? 0) + 1);
    const rebuilt: number[] = [];
    let b = 0;
    while (rebuilt.length < this.total - live.length) {
      const card = b % 52;
      const n = want.get(card) ?? 0;
      if (n === 0) rebuilt.push(card);
      else want.set(card, n - 1);
      b++;
    }
    this.queue = rebuilt;
    this.dealtN = 0;
  }

  remaining(): number {
    return this.queue.length;
  }
  dealtCount(): number {
    return this.dealtN;
  }
  needsShuffle(): boolean {
    return this.needsShuffleFlag || this.dealtN >= this.cutIndex;
  }
  shuffle(): void {
    this.needsShuffleFlag = false;
    this.dealtN = 0;
  }
  discard(): void {}
  recycleDiscards(): void {}
}

/** A stand-only script strategy — the heat wiring needs no decisions beyond standing. */
class StandStrategy {
  async play(_view: PlayerView): Promise<Action> {
    return "S";
  }
  async insurance(): Promise<boolean> {
    return false;
  }
}

/** The heat-recording port: the five dials' surfaces, logged and counted. */
function heatPort() {
  let bal = 200;
  const gauges: { gauge: number; watched: boolean }[] = [];
  const watched: number[] = [];
  const placards: string[] = [];
  let returned = 0;
  let sessionEnds = 0;
  const settledNets: number[] = [];
  const outcomes: string[] = [];
  const collections: number[] = [];
  let intros = 0;
  const port: RenderPort = {
    beginRound: () => {},
    dealCard: () => Promise.resolve(),
    revealHole: () => Promise.resolve(),
    createLine: () => Promise.resolve(),
    settleLine: (_line, outcome, net) => {
      bal += net;
      settledNets.push(net);
      outcomes.push(outcome);
      return Promise.resolve();
    },
    insuranceSettled: () => {},
    insuranceDeclined: () => {},
    dealerBusted: () => {},
    playerTwentyOne: () => {},
    dealerBlackjack: () => Promise.resolve(),
    peek: () => Promise.resolve(),
    peekClean: () => {},
    insuranceOffered: () => {},
    decision: () => {},
    insuranceTaken: () => Promise.resolve(),
    collection: (amount: number) => {
      collections.push(amount);
    },
    endRound: () => Promise.resolve(),
    burnCard: () => Promise.resolve(),
    updateCounts: () => {},
    setBankroll: () => {},
    cutFlow: (cards: number) => Promise.resolve(Math.floor(cards / 2)),
    reconstructFlow: (cards: number) => Promise.resolve(Math.floor(cards / 2)),
    relayout: () => {},
    csmIntro: () => {
      intros++;
      return Promise.resolve();
    },
    heatGauge: (gauge, watchedNow) => gauges.push({ gauge, watched: watchedNow }),
    heatWatched: () => {
      watched.push(1);
      return Promise.resolve();
    },
    heatPlacard: (def: HeatEffectDef) => {
      placards.push(def.id);
      return Promise.resolve();
    },
    heatReturned: () => {
      returned++;
      return Promise.resolve();
    },
    heatSessionEnd: () => {
      sessionEnds++;
    },
  };
  return { port, gauges, watched, placards, returned: () => returned, sessionEnds: () => sessionEnds, settledNets, outcomes, collections, intros: () => intros, balance: () => bal };
}

/** Wait until the predicate holds (the pump and the resolver settle async). */
async function until(pred: () => boolean): Promise<void> {
  await vi.waitFor(() => {
    if (!pred()) throw new Error("not yet");
  });
}

const S = (rank: number): number => rank * 4;
/** One won round in four cards: player T+9 stands on 19, dealer T+8 stands on 18. */
const WIN4 = [S(9), S(8), S(9), S(7)];
/** One lost round in four cards: player T+5 stands on 15, dealer T+9 stands on 19. */
const LOSE4 = [S(9), S(9), S(4), S(8)];

/** Build the headless heat table: gate, judgement door, side-bets door, promo field, and a mode-recording bar. */
function build(opts: { heatOn?: boolean; heatRng?: () => number; judgement?: () => { i18Plays: number; loudTells: number; blunders: number }; sideBets?: () => SideBetWager[]; field?: PromoChip[]; cards: number[]; portWrap?: (p: RenderPort) => RenderPort }) {
  const bus = new CommandBus();
  const port = heatPort();
  const spoken: string[] = [];
  const modes: string[] = [];
  const built: Ruleset[] = []; // every shoe construction the driver ordered — the placards' surgery made flesh
  const field = opts.field; // captured: the narrowing holds inside the closure
  const driver = new RoundDriver({
    bus,
    strategy: new StandStrategy(),
    port: opts.portWrap ? opts.portWrap(port.port) : port.port,
    controls: { setMode: (mode) => modes.push(mode) },
    announce: (text) => spoken.push(text),
    ruleset,
    rulesetOf: () => ruleset,
    makeShoe: (rs: Ruleset) => {
      built.push(rs);
      return new FakeShoe(opts.cards);
    },
    bankrollProvider: () => port.balance(),
    betUnits: 1,
    heat: () => opts.heatOn ?? true,
    heatRng: opts.heatRng ?? (() => 0), // the zero stream draws the roster's array order — the deterministic walk
    heatReads: opts.judgement ?? (() => ({ i18Plays: 0, loudTells: 0, blunders: 0 })),
    sideBets: opts.sideBets,
    promos: field ? () => ({ lines: [[]], field, lostLastHand: false }) : undefined,
  });
  return { bus, driver, port, spoken, modes, built };
}

/** Drive `n` rounds: one Deal each, waited back to idle. */
async function playRounds(t: { bus: CommandBus; modes: string[] }, n: number): Promise<void> {
  for (let i = 0; i < n; i++) {
    t.bus.emit({ kind: "deal" });
    await until(() => t.modes.at(-1) === "idle");
  }
}

describe("the watch (E22)", () => {
  it("fires once at the fourth consecutive win — the meter mounts, the line speaks once", async () => {
    const t = build({ cards: [...WIN4, ...WIN4, ...WIN4, ...WIN4] });
    await playRounds(t, 4);
    expect(t.port.watched).toHaveLength(1); // once — the meter is already on the table
    expect(t.spoken.filter((line) => line === "The Pit Boss is Watching.")).toHaveLength(1);
    expect(t.port.gauges[0]).toEqual({ gauge: 50, watched: false }); // the silent accrual holds the start
    expect(t.port.gauges[3]).toEqual({ gauge: 52, watched: true }); // the watch rides the fourth settle — and the fourth win's ledger pays at full rate (E23)
  });
});

describe("the placard draw (E22)", () => {
  it("the judgement door feeds the gauge — the zero-rng draw follows the roster, re-arming above the midline (E23)", async () => {
    const t = build({ cards: [...WIN4, ...WIN4], judgement: () => ({ i18Plays: 20, loudTells: 5, blunders: 0 }) });
    await playRounds(t, 2);
    expect(t.port.placards).toEqual(["pamphlet", "california"]); // the zero-rng draw reads the roster's head, no repeats
    expect(t.port.gauges[1]?.gauge).toBe(60); // the re-arm above the midline (E23 raised it from 50)
    expect(t.spoken.some((line) => line.startsWith("New Player Orientation Pamphlet."))).toBe(true);
    expect(t.spoken.some((line) => line.startsWith("California Rules. For your convenience"))).toBe(true); // the marketing law: the favor ships spoken
  });

  it("the draw rides the injected stream — same seed, same placards, off the roster order", async () => {
    const judge = (): { i18Plays: number; loudTells: number; blunders: number } => ({ i18Plays: 20, loudTells: 5, blunders: 0 });
    const a = build({ cards: [...WIN4, ...WIN4], judgement: judge, heatRng: mulberry32(42) });
    const b = build({ cards: [...WIN4, ...WIN4], judgement: judge, heatRng: mulberry32(42) });
    await playRounds(a, 2);
    await playRounds(b, 2);
    expect(a.port.placards).toEqual(b.port.placards); // the seed's sequence, deterministic across builds
    expect(a.port.placards).toHaveLength(2); // two max rounds, two fires
    expect(a.port.placards).not.toEqual(["pamphlet", "california"]); // a real seed leaves the roster order (seed 42 opens on Fresh Setup)
  });
});

describe("the leak and the return (E22)", () => {
  it("a staked side bet drains the gauge — held at zero, the pit looks away", async () => {
    const leak: SideBetWager[] = [{ bet: "lucky-lucky", stake: 1 }];
    let rounds = 0;
    const cards: number[] = [];
    for (let i = 0; i < 21; i++) cards.push(...WIN4); // every round 19 vs 18 — the sides decide the dials
    const t = build({
      cards,
      sideBets: () => {
        rounds++;
        return rounds > 4 ? leak : []; // the watch mounts first, then the leak begins
      },
    });
    await playRounds(t, 21);
    expect(t.port.watched).toHaveLength(1); // round 4 mounted the meter — the minimum run holds the pit's eyes past the hold
    expect(t.port.gauges[4]?.gauge).toBe(42); // the leak round's net is a push (the lost side stake) — no ledger, just the −10
    expect(t.port.gauges[8]?.gauge).toBe(2); // five leak rounds drain 52 at −10 a round
    expect(t.port.gauges[19]).toEqual({ gauge: 0, watched: true }); // the zero-hold is full — the floor still holds
    expect(t.port.returned()).toBe(0); // the minimum run keeps the watch alive past the hold
    expect(t.port.gauges.at(-1)).toEqual({ gauge: 0, watched: true }); // the arms race continues
  });
});

describe("the gate (E22)", () => {
  it("heat off means the dials never mount and no port ever fires", async () => {
    const t = build({ heatOn: false, cards: [...WIN4, ...WIN4, ...WIN4, ...WIN4, ...WIN4] });
    await playRounds(t, 5);
    expect(t.port.gauges).toEqual([]);
    expect(t.port.watched).toEqual([]);
    expect(t.spoken.some((line) => line.includes("Pit Boss"))).toBe(false);
  });
});

describe("the chips ride the field (E22)", () => {
  it("a staked Camouflage halves the round's gains", async () => {
    const t = build({ cards: [...WIN4], judgement: () => ({ i18Plays: 2, loudTells: 0, blunders: 0 }), field: [{ id: "camouflage", denom: 25 }] });
    await playRounds(t, 1);
    expect(t.port.gauges[0]?.gauge).toBe(54); // 16 halved by the silent accrual, halved again by the chip — both multipliers stack (E22)
  });

  it("a lost staked Tourist tears the file to zero", async () => {
    const t = build({ cards: [...LOSE4], field: [{ id: "tourist", denom: 25 }] });
    await playRounds(t, 1);
    expect(t.port.gauges[0]?.gauge).toBe(0); // the reset lands before the arithmetic — a loss never heated the gauge
  });
});

describe("the settle law through the driver (E24)", () => {
  it("the second placard waits out the lock — pinned full through the gap, the ladder climbs after", async () => {
    (HEAT_TABLE as { placardCooldownRounds: number }).placardCooldownRounds = REAL_COOLDOWN;
    try {
      const cards: number[] = [];
      for (let i = 0; i < REAL_COOLDOWN + 1; i++) cards.push(...WIN4); // every round maxes the judgement and wins
      const t = build({ cards, judgement: () => ({ i18Plays: 20, loudTells: 5, blunders: 0 }) });
      await playRounds(t, REAL_COOLDOWN); // the pamphlet fired at round 1 — the lock holds through the gap
      expect(t.port.placards).toEqual(["pamphlet"]); // one placard, the whole lock long
      expect(t.port.gauges.at(-1)?.gauge).toBe(100); // the gauge pinned at cap the whole gap
      await playRounds(t, 1);
      expect(t.port.placards).toEqual(["pamphlet", "california"]); // the expiry round hangs the ladder's next rung
    } finally {
      (HEAT_TABLE as { placardCooldownRounds: number }).placardCooldownRounds = 0;
    }
  }, 30_000);
});

describe("the tap emission (E24)", () => {
  it("the debug hang rides the tap — the FX event emits with the def's payload (E24)", async () => {
    const events: FxEvent[] = [];
    const t = build({ cards: [...WIN4, ...WIN4], portWrap: (p) => tapPort(p, (e) => events.push(e)) });
    expect(t.driver.forcePlacardDebug("push-22")).toBe(true);
    const heat = events.find((e): e is Extract<FxEvent, { type: "heat-placard" }> => e.type === "heat-placard");
    expect(heat?.effect).toBe("push-22");
    expect(heat?.name).toBe("Push 22");
    expect(heat?.tier).toBe(2);
  });
});

describe("the pamphlet's silence (E22)", () => {
  it("the covered count never speaks — no count line at the settle", async () => {
    const t = build({ cards: [...WIN4, ...WIN4] });
    expect(t.driver.forcePlacardDebug("pamphlet")).toBe(true);
    await playRounds(t, 1);
    expect(t.spoken.some((s) => s.startsWith("Count: running"))).toBe(false); // the paper is over the HUD — the count stays unspoken
  });

  it("without the pamphlet the count speaks as always", async () => {
    const t = build({ cards: [...WIN4, ...WIN4] });
    await playRounds(t, 1);
    expect(t.spoken.some((s) => s.startsWith("Count: running"))).toBe(true); // the affirmative: the count line is the default
  });
});

describe("the debug hang door (E24)", () => {
  it("hangs one effect through the real fire path — the ledger hears it and the ladder dedupes", async () => {
    const t = build({ cards: [...WIN4, ...WIN4] });
    expect(t.driver.forcePlacardDebug("california")).toBe(true);
    expect(t.driver.activeHeatEffects()).toEqual(["california"]); // the placard hangs
    expect(t.driver.forcePlacardDebug("california")).toBe(false); // the roster's dedupe
    await playRounds(t, 1);
    expect(t.port.placards).toEqual(["california"]); // the real ceremony ran — the announce and the ledger
    expect(t.port.collections).toEqual([1]); // the surgery is live — the very next round pays the fee
  });

  it("answers false when heat is off at the table", () => {
    const t = build({ heatOn: false, cards: [...WIN4] });
    expect(t.driver.forcePlacardDebug("california")).toBe(false);
  });

  it("a hung Push 22 bends the round — the dealer's 22 pushes instead of busting", async () => {
    const t = build({ cards: [S(7), S(5), S(8), S(9), S(5)] }); // player stands; dealer 6+10 draws a six into 22
    expect(t.driver.forcePlacardDebug("push-22")).toBe(true);
    await playRounds(t, 1);
    expect(t.port.outcomes[0]).toBe("push"); // the friendly push under the hung placard
    expect(t.port.settledNets[0]).toBe(0);
  });
});

describe("the arm door (the debug law, E22)", () => {
  it("arms the watch even after a loss reset — the very next settle mounts the meter", async () => {
    const t = build({ cards: [...WIN4, ...LOSE4, ...WIN4], judgement: () => ({ i18Plays: 20, loudTells: 5, blunders: 0 }) });
    await playRounds(t, 2); // a win, then a loss — the streak is dead
    expect(t.driver.armWatchDebug()).toBe(true); // armed: the dials read the threshold
    await playRounds(t, 1);
    expect(t.port.watched).toHaveLength(1); // the very next settle mounts the meter
    expect(t.spoken.some((line) => line === "The Pit Boss is Watching.")).toBe(true);
  });

  it("answers false when heat is off at the table", () => {
    const t = build({ heatOn: false, cards: [...WIN4] });
    expect(t.driver.armWatchDebug()).toBe(false);
  });
});

describe("the session boundary (E22)", () => {
  it("sessionEnd kills the sitting — the ladder restarts from the top", async () => {
    const t = build({ cards: [...WIN4, ...WIN4, ...WIN4], judgement: () => ({ i18Plays: 20, loudTells: 5, blunders: 0 }) });
    await playRounds(t, 2);
    expect(t.port.placards).toEqual(["pamphlet", "california"]);
    t.driver.sessionEnd();
    expect(t.port.sessionEnds()).toBe(1);
    expect(t.port.gauges.at(-1)).toEqual({ gauge: 50, watched: false }); // the meter resets to the closed start
    await playRounds(t, 1);
    expect(t.port.placards).toEqual(["pamphlet", "california", "pamphlet"]); // the fresh sitting climbs from the courtesy tier
  });
});

describe("the placards bend the live table (E22, landing 2)", () => {
  it("California Rules fires — the round after the firing hears the house's collection", async () => {
    const t = build({ cards: [...WIN4, ...WIN4, ...WIN4, ...WIN4], judgement: () => ({ i18Plays: 20, loudTells: 5, blunders: 0 }) });
    await playRounds(t, 3); // the placard hangs at round 2's settle; round 3 is the first under the fee
    expect(t.port.placards[1]).toBe("california"); // the ladder's second draw
    expect(t.port.settledNets[1]).toBe(1); // the firing round played under the old table — the placard hangs at its settle
    expect(t.port.collections).toEqual([1]); // round 3 heard the house's take once — the money layer books it (the core's net already rides the fee, resolver-heat's own pin)
    expect(t.spoken.some((line) => line.includes("The house collects its $1 table charge"))).toBe(true); // the collection speaks
  });

  it("Push 22 fires — a dealer 22 pushes the standing line it would have busted", async () => {
    // round 5: player 8+9 stands on 17; dealer 6+10 draws a six into 22 — the friendly push
    const t = build({ cards: [...WIN4, ...WIN4, ...WIN4, ...WIN4, S(7), S(5), S(8), S(9), S(5)], judgement: () => ({ i18Plays: 20, loudTells: 5, blunders: 0 }) });
    await playRounds(t, 5); // renaissance hangs third; push-22 is the ladder's fourth draw, at round 4's settle
    expect(t.port.placards[3]).toBe("push-22");
    expect(t.port.outcomes[3]).toBe("win"); // round 4's own dealer-bust played under the old table
    expect(t.port.outcomes[4]).toBe("push"); // the 22 is a friendly push under the placard
    expect(t.port.settledNets[4]).toBe(0);
  });

  it("the Renaissance suspends the side wagers — staked ears settle nothing while it hangs", async () => {
    const settles: string[] = [];
    const t = build({
      cards: [...WIN4, ...WIN4, ...WIN4, ...WIN4, ...WIN4],
      judgement: () => ({ i18Plays: 20, loudTells: 5, blunders: 0 }),
      sideBets: () => [{ bet: "lucky-lucky", stake: 1 }], // the leak rides every round — the Renaissance's victim
      portWrap: (p) => ({
        ...p,
        sideBetSettled: async (spot, bet, tier, won, net) => {
          settles.push(`${bet}:${won ? "w" : "l"}`);
          await p.sideBetSettled?.(spot, bet, tier, won, net);
        },
      }),
    });
    await playRounds(t, 4); // renaissance hangs at round 3's settle — round 4 is the first under the shutter
    expect(t.port.placards[2]).toBe("renaissance");
    expect(settles).toHaveLength(3); // rounds 1-3 under the open table — one leak settlement each; round 4 resolves nothing
  });

  it("the Machine fires — the machine slides in and the next shoe is a refill-every-hand CSM", async () => {
    const cards: number[] = [];
    for (let i = 0; i < 12; i++) cards.push(...WIN4); // the softlock apex hangs twelfth in the ladder
    const t = build({ cards, judgement: () => ({ i18Plays: 20, loudTells: 5, blunders: 0 }) });
    await playRounds(t, 12);
    expect(t.port.placards[11]).toBe("machine");
    expect(t.port.intros()).toBeGreaterThanOrEqual(1); // the machine slid into the shoe cell at the idle ceremony
    expect(t.built.at(-1)?.csm).toEqual({ decks: 3, refillEvery: 1 }); // the effective count — Eight-Deck's +2 already hung when the Machine drew
  });

  it("Eight-Deck fires — the next shoe is built at base + 2 through the cut ceremony, never the machine intro", async () => {
    const cards: number[] = [];
    for (let i = 0; i < 10; i++) cards.push(...WIN4); // ten max rounds walk the ladder into the count war's eight-deck house
    const t = build({ cards, judgement: () => ({ i18Plays: 20, loudTells: 5, blunders: 0 }) });
    await playRounds(t, 10);
    expect(t.port.placards[9]).toBe("eight-deck"); // tier 3's construction placard
    expect(t.built.at(-1)?.decks).toBe(3); // the one-deck base + 2 — the mechanic, not the name
    expect(t.port.intros()).toBe(0); // a shoe rebuild runs the cut ceremony — the machine intro is the Machine's alone
  });

  it("the getter reads the sitting, and the session boundary clears it", async () => {
    const t = build({ cards: [...WIN4, ...WIN4, ...WIN4], judgement: () => ({ i18Plays: 20, loudTells: 5, blunders: 0 }) });
    expect(t.driver.activeHeatEffects()).toEqual([]); // nothing fired yet
    await playRounds(t, 1);
    expect(t.driver.activeHeatEffects()).toEqual(["pamphlet"]); // the placard hangs
    t.driver.sessionEnd();
    expect(t.driver.activeHeatEffects()).toEqual([]); // the sitting died
    await playRounds(t, 1);
    expect(t.driver.activeHeatEffects()).toEqual(["pamphlet"]); // the fresh sitting climbs from the courtesy tier again
  });
});