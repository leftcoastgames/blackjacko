/**
 * The round driver's law (spec E14): one Deal runs one full round through the
 * core's resolver — events in vocabulary order, the bankroll honest, the bar
 * gated behind the pump, Deal inert while busy — and the seeded shoe replays
 * card-for-card against the sim's own shoe.
 */
import { describe, it, expect, vi } from "vitest";
import { CommandBus } from "../src/ui/input/bus.ts";
import { RoundDriver, type DriverShoe, type RenderPort } from "../src/ui/round/driver.ts";
import { type TableModel } from "../src/ui/round/table-model.ts";
import { blackjackRuleset, type Ruleset } from "../src/core/rules.ts";
import { Shoe } from "../src/core/shoe.ts";
import { mulberry32 } from "../src/core/rng.ts";
import { SHOE_SALT } from "../src/config.ts";
import type { Action, PlayerView } from "../src/core/strategy/view.ts";
import type { RoundEvent } from "../src/core/resolver.ts";
import type { PromoChip } from "../src/core/promos.ts";

const ruleset: Ruleset = blackjackRuleset({ decks: 1 });

/** A shoe with a scripted queue — full determinism for every flow. */
class FakeShoe implements DriverShoe {
  private queue: number[];
  private dealtN = 0;
  needsShuffleFlag = false;
  readonly total: number;
  cutIndex: number;
  cuts: number[] = [];
  /** the current queue — the reconstruction law reads its length */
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

  constructor(cards: number[], cutFrac?: number) {
    this.queue = [...cards];
    this.total = cards.length;
    // the default shoe never auto-ends — a scenario ends only when its test rules a cut (E15)
    this.cutIndex = cutFrac === undefined ? cards.length + 1 : Math.floor(cards.length * cutFrac);
  }

  cut(at: number): void {
    // the real shoe's clamp law: 10-90% of the total, and the dead tail rides behind the insertion (E15)
    const c = Math.round(Math.min(0.9, Math.max(0.1, at / this.total)) * this.total);
    this.cuts.push(c);
    for (let i = 0; i < c; i++) this.queue.push(this.queue.shift() as number); // rotation only — the pen is the house's (E15)
  }

  removeKnown(n: number, klass: "low" | "high", windowSize = 20): number[] {
    // the pin's stand-in: the head of the window leaves, class-blind — the order law reads the flights, not the tags
    const burned: number[] = [];
    for (let i = 0; i < n && i < windowSize && this.queue.length > 0; i++) burned.push(this.queue.shift() as number);
    return burned;
  }

  deal(): number {
    if (this.queue.length === 0) throw new Error("the fake shoe ran dry — size the scenario so its rounds finish");
    this.dealtN++;
    return this.queue.shift() as number;
  }

  /** Vegas reconstruction: the queue rebuilds from a synthetic full deck minus the live cards, rotated by the cut (the scenarios never exhaust — this is the type contract's law). */
  reconstruct(live: readonly number[], seen: readonly number[], at: number): void {
    void seen;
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
    this.dealtN = 0; // the real shoe resets pos to 0 — the chain terminates
  }

  discard(): void {}

  /** The rewind's tray inversion — the fake has no tray law; the resume's flow is what the test reads (the standing-window rework). */
  reclaim(cards: readonly number[]): void {
    void cards;
  }
  recycleDiscards(): void {}
}

/** A script-following strategy: pops one action per decision, and reports its prompts. */
class ScriptStrategy {
  private script: Action[];
  insuranceResponse = false;
  insurancePrompts = 0;
  onPrompt?: (mode: "play" | "insurance", view?: PlayerView) => void;

  constructor(script: Action[]) {
    this.script = [...script];
  }

  async play(view: PlayerView): Promise<Action> {
    this.onPrompt?.("play", view);
    return this.script.length > 1 ? (this.script.shift() as Action) : this.script[0];
  }

  async insurance(): Promise<boolean> {
    this.insurancePrompts++;
    this.onPrompt?.("insurance");
    return this.insuranceResponse;
  }
}

/** A recording port: every call logged, every promise instant. */
function fakePort() {
  const log: string[] = [];
  let cutAt: number | undefined;
  const countCutAts: (number | undefined)[] = [];
  const settled: { line: number; outcome: string; net: number }[] = [];
  const bankroll: number[] = [];
  const insurances: { won: boolean; payout: number }[] = [];
  const busts: number[] = [];
  const rewinds: { line: number; manifest: RoundEvent[]; table?: TableModel }[] = [];
  // the harness plays the money layer: a running mirror the provider answers from
  let bal = 200;
  let insStake = 0;
  let endGate: Promise<void> | undefined; // a held sweep — the settle animations' stand-in, one round only
  const port: RenderPort = {
    beginRound: () => log.push("begin"),
    dealCard: (dest, line, role) => {
      log.push(`card ${dest} ${role} L${line}`);
      return Promise.resolve();
    },
    revealHole: (card) => {
      log.push(`reveal ${card}`);
      return Promise.resolve();
    },
    createLine: (_hands) => {
      log.push("line");
      return Promise.resolve();
    },
    settleLine: (line, outcome, net) => {
      log.push(`settle L${line} ${outcome} net ${net}`);
      settled.push({ line, outcome, net });
      bal += net;
      return Promise.resolve();
    },
    insuranceSettled: (won, payout) => {
      log.push(`insurance ${won ? "won" : "lost"} ${payout}`);
      insurances.push({ won, payout });
      bal += won ? payout : -insStake;
    },
    insuranceTaken: (amount) => {
      log.push("insurance taken");
      insStake = amount;
    },
    dealerBusted: (total) => {
      log.push(`dealer bust ${total}`);
      busts.push(total);
    },
    peek: () => {
      log.push("peek");
    },
    peekClean: () => {
      log.push("peek clean");
    },
    insuranceOffered: () => {
      log.push("insurance offered");
    },
    insuranceDeclined: () => {
      log.push("insurance declined");
    },
    decision: (action) => {
      log.push(`decision ${action}`);
    },
    refundStagedBets: () => {
      log.push("refund staged");
    },
    playerTwentyOne: (line) => {
      log.push(`twenty-one L${line}`);
    },
    dealerBlackjack: () => {
      log.push("dealer blackjack");
    },
    endRound: () => {
      log.push("end");
      const gate = endGate;
      endGate = undefined;
      return gate ?? Promise.resolve();
    },
    burnCard: () => {
      log.push("burn");
      return Promise.resolve();
    },
    updateCounts: (_rc, _tc, _dealt, at) => {
      log.push("counts");
      countCutAts.push(at);
    },
    setBankroll: (units) => {
      log.push(`bankroll ${units}`);
      bankroll.push(units);
    },
    cutFlow: (cards: number) => {
      log.push(`cutflow ${cards}`);
      return Promise.resolve(cutAt ?? Math.floor(cards / 2));
    },
    reconstructFlow: (cards: number) => Promise.resolve(Math.floor(cards / 2)),
    relayout: () => log.push("relayout"),
    mulliganWindow: (open, line) => {
      log.push(`mulligan-window ${open ? "open" : "close"} L${line}`);
    },
    rewound: (state) => {
      log.push(`rewound L${state.line} cards ${state.manifest.length}${state.table ? " with table" : ""}`);
      rewinds.push({ line: state.line, manifest: [...state.manifest], table: state.table });
      return Promise.resolve();
    },
  };
  const holdEnd = (): (() => void) => {
    let release = (): void => {};
    endGate = new Promise<void>((r) => {
      release = r;
    });
    return () => release();
  };
  return { port, log, settled, bankroll, insurances, busts, countCutAts, rewinds, setCut: (n: number) => (cutAt = n), holdEnd, balance: () => bal };
}

/** A recording control bar. */
function fakeControls() {
  const modes: string[] = [];
  return {
    modes,
    setMode(mode: string): void {
      modes.push(mode);
    },
  };
}

/** Build the full headless table: bus, human, driver — script and shoe injected; the staked promos feed the Hot Hand's burn, the line-staked ones feed the mulligan's window. */
function build(script: Action[], cards: number[], insuranceResponse = false, rs: Ruleset = ruleset, cutFrac?: number, promos: PromoChip[] = [], linePromos: PromoChip[] = []) {
  const bus = new CommandBus();
  const port = fakePort();
  const controls = fakeControls();
  const spoken: string[] = [];
  const strategy = new ScriptStrategy(script);
  strategy.insuranceResponse = insuranceResponse;
  const shoe = new FakeShoe(cards, cutFrac);
  const driver = new RoundDriver({
    bus,
    strategy,
    port: port.port,
    controls,
    announce: (text) => spoken.push(text),
    ruleset: rs,
    rulesetOf: () => rs,
    makeShoe: () => shoe,
    bankrollProvider: () => port.balance(),
    betUnits: 1,
    promos: promos.length > 0 || linePromos.length > 0 ? () => ({ lines: linePromos.length > 0 ? [linePromos] : [], field: promos, lostLastHand: false }) : undefined,
  });
  strategy.onPrompt = (mode, view) =>
    driver.promptGate(mode, view ? { double: view.canDouble, split: view.canSplit, surrender: view.canSurrender, rescue: view.canRescue } : undefined);
  return { bus, driver, port, controls, spoken, strategy, shoe };
}

/** Wait until the predicate holds (the pump and the resolver settle async). */
async function until(pred: () => boolean): Promise<void> {
  await vi.waitFor(() => {
    if (!pred()) throw new Error("not yet");
  });
}

const S = (rank: number): number => rank * 4; // a spade of the rank index

describe("insurance settlement (the felt sees the side bet)", () => {
  it("a correct insurance bet lands before the reveal — the money settles, then the cards move", async () => {
    // deal order p1, up, p2, hole — player 5+6 stands; dealer A+10 is a natural: the insurance bet pays 2:1 on the half-unit
    const t = build(["S"], [S(4), S(0), S(5), S(9)], true);
    t.bus.emit({ kind: "deal" });
    await until(() => t.controls.modes.at(-1) === "idle");
    expect(t.port.insurances).toEqual([{ won: true, payout: 1 }]);
    expect(t.port.log).toContain("insurance won 1");
    // the new law (ruled 2026-11-10): every bet settles BEFORE the flip — the reveal is last
    expect(t.port.log.indexOf("insurance won 1")).toBeLessThan(t.port.log.indexOf("reveal 36"));
    expect(t.port.log.indexOf("insurance won 1")).toBeLessThan(
      t.port.log.findIndex((l) => l.startsWith("settle L0 lose")),
    );
    expect(t.port.log.findIndex((l) => l.startsWith("settle L0 lose"))).toBeLessThan(t.port.log.indexOf("reveal 36"));
  });

  it("a lost insurance bet is spoken quietly before the round plays out", async () => {
    // deal order p1, up, p2, hole — player T+9 stands on 19; dealer A+6 is a soft 17, no natural: the hedge dies
    const t = build(["S"], [S(9), S(0), S(8), S(5)], true);
    t.bus.emit({ kind: "deal" });
    await until(() => t.controls.modes.at(-1) === "idle");
    expect(t.port.insurances).toEqual([{ won: false, payout: 0 }]);
    expect(t.port.log).toContain("insurance lost 0");
  });
});

describe("the exact dealer bust (the engine's own truth)", () => {
  it("the port hears the bust before the win settles — no four-card guess", async () => {
    // deal order p1, up, p2, hole, draw — player T+9 stands on 19; dealer 6+10 draws a K into 26 — a real bust
    const t = build(["S"], [S(9), S(5), S(8), S(9), S(12)]);
    t.bus.emit({ kind: "deal" });
    await until(() => t.controls.modes.at(-1) === "idle");
    expect(t.port.busts).toEqual([26]);
    expect(t.port.log.indexOf("dealer bust 26")).toBeLessThan(
      t.port.log.findIndex((l) => l.startsWith("settle L0 win")),
    );
    expect(t.port.settled[0]?.outcome).toBe("win");
  });
});

describe("the wager door (the chip board's contract)", () => {
  it("a refused wager keeps the felt idle — no cards, no round, no lock", async () => {
    const bus = new CommandBus();
    const port = fakePort();
    const controls = fakeControls();
    const shoe = new FakeShoe([S(4), S(4), S(9), S(8), S(4)]);
    const driver = new RoundDriver({
      bus,
      strategy: new ScriptStrategy(["S"]),
      port: port.port,
      controls,
      announce: () => {},
      ruleset,
      makeShoe: () => shoe,
      bankrollProvider: () => port.balance(),
      betUnits: 1,
      wager: () => null,
      rulesetOf: () => ruleset,
    });
    void driver;
    bus.emit({ kind: "deal" });
    await until(() => controls.modes.at(-1) === "idle");
    expect(port.log).toEqual([]); // the refusal is total: the core never hears a round
  });

  it("a funded wager reaches the core as the stake", async () => {
    const bus = new CommandBus();
    const port = fakePort();
    const controls = fakeControls();
    const shoe = new FakeShoe([S(9), S(5), S(8), S(9), S(12)]);
    const driver = new RoundDriver({
      bus,
      strategy: new ScriptStrategy(["S"]),
      port: port.port,
      controls,
      announce: () => {},
      ruleset,
      makeShoe: () => shoe,
      bankrollProvider: () => port.balance(),
      betUnits: 1,
      wager: () => 5,
      rulesetOf: () => ruleset,
    });
    void driver;
    bus.emit({ kind: "deal" });
    await until(() => controls.modes.at(-1) === "idle");
    console.log("[wager5] log:", port.log, "busts:", port.busts, "settled:", port.settled, "modes:", controls.modes);
    expect(port.log.filter((l) => l === "settle L0 win net 5")).toHaveLength(1); // the dealer busts: 5 staked, 5 won
  });
});

describe("the burn (spec E15; shoe-start + per-hand, ruled 2026-10-30)", () => {
  it("a burning house burns the fresh shoe and the hand — two burns before the first card", async () => {
    // burn two (shoe + hand), then A v 5: player draws the blackjack, dealer up 5 is safe — a compact round
    const t = build(["S"], [S(9), S(12), S(0), S(4), S(12)], false, blackjackRuleset({ decks: 1, burn: true }));
    t.bus.emit({ kind: "deal" });
    await until(() => t.controls.modes.at(-1) === "idle");
    expect(t.port.log[0]).toBe("counts"); // the shoe's truth lands before the first card of every round (ruled 2c.9)
    expect(t.port.log[1]).toBe("begin");
    expect(t.port.log.filter((x) => x === "burn")).toHaveLength(2); // the shoe-start burn and the hand-start burn
    const firstCardAt = t.port.log.findIndex((x) => x.startsWith("card "));
    const lastBurnAt = t.port.log.lastIndexOf("burn");
    expect(lastBurnAt).toBeGreaterThan(0); // the burns are in the log at all
    expect(lastBurnAt).toBeLessThan(firstCardAt); // both burns precede the first card's deal
  });
});

describe("the end-of-shoe flow (spec E15)", () => {
  /** Twelve tens: every hand is 20 v 20 — four cards a round, no dealer draws, no blackjack. */
  const twelveTens = (): number[] => Array.from({ length: 12 }, () => S(10));

  it("the cut mode opens, the player's cut lands on the shoe, dealing resumes", async () => {
    const t = build(["S"], twelveTens(), false, ruleset, 0.5); // cutIndex 6 at construction
    t.port.setCut(6);
    t.shoe.needsShuffleFlag = true;
    t.bus.emit({ kind: "deal" });
    await until(() => t.controls.modes[t.controls.modes.length - 1] === "idle");
    expect(t.port.log).toContain("cutflow 12");
    expect(t.controls.modes).toContain("cut");
    expect(t.shoe.cuts).toEqual([6]); // 6 of 12 — the clamp keeps it
    expect(t.shoe.cutIndex).toBe(6); // the pen is the house's — the player's rotation never moves it (E15)
    expect(t.port.log.filter((l) => l === "begin").length).toBe(1); // the round played, once, after the flow
    expect(t.port.log.lastIndexOf("counts")).toBeGreaterThan(t.port.log.indexOf("cutflow 12")); // the starting RC/TC paints at the ceremony's close, while the bet is set (ruled 2026-11-02)
  });

  it("the shoe's end flows straight into the ritual — then the felt opens for bets (ruled 2026-10-28)", async () => {
    // cutIndex 3: round one crosses it, settle chains into the flow, and the felt opens idle —
    // the ritual auto-plays, the first hand never does: the player adjusts and deals
    const t = build(["S"], twelveTens(), false, ruleset, 0.25);
    t.bus.emit({ kind: "deal" });
    await until(() => t.port.log.includes("cutflow 12"));
    expect(t.controls.modes).toContain("cut");
    await until(() => t.controls.modes.at(-1) === "idle");
    expect(t.port.log.filter((l) => l === "begin").length).toBe(1); // no automatic first hand
  });

  it("the cut card surfacing announces the last hand", async () => {
    // cutIndex 3: the dealt count crosses it mid-round
    const t = build(["S"], twelveTens(), false, ruleset, 0.25);
    t.bus.emit({ kind: "deal" });
    await until(() => t.spoken.includes("The cut card is out — last hand of the shoe."));
    expect(t.spoken).toContain("The cut card is out — last hand of the shoe.");
  });
});

describe("the round driver (spec E14)", () => {
  it("a stood hand runs the full loop and the bankroll takes the loss", async () => {
    // player 5+10 = 15 stands; dealer 5+9 draws a 5 into 19 — loss
    const t = build(["S"], [S(4), S(4), S(9), S(8), S(4)]);
    t.bus.emit({ kind: "deal" });
    await until(() => t.controls.modes.at(-1) === "idle");
    expect(t.port.log).toEqual([
      "counts",
      "begin",
      "card player initial L0",
      "counts",
      "card dealer up L0",
      "counts",
      "card player initial L0",
      "counts",
      "card dealer hole L0",
      "counts",
      "decision S", // the port hears the player's answer — the felt's base port stays quiet, the FX tap owns the voice
      "reveal 32",
      "counts",
      "card dealer hit L0",
      "counts",
      "settle L0 lose net -1",
      "end",
      "bankroll 199",
    ]);
    expect(t.controls.modes[0]).toBe("busy");
    expect(t.controls.modes).toContain("play");
    expect(t.driver.balance).toBe(199);
  });

  it("a dealt blackjack pays 3 to 2 without a dealer draw", async () => {
    // player A+K = blackjack; the up card is a 5, the hole is safe
    const t = build(["S"], [S(0), S(4), S(12), S(5)]);
    t.bus.emit({ kind: "deal" });
    await until(() => t.controls.modes.at(-1) === "idle");
    expect(t.port.log).toContain("settle L0 blackjack net 1.5");
    expect(t.port.log).not.toContain("card dealer hit L0");
    expect(t.driver.balance).toBeCloseTo(201.5, 5);
  });

  it("an ace up opens the insurance prompt before the play decisions", async () => {
    // player 10, ace up, player 10 stands; hole ten = dealer blackjack
    const t = build(["S"], [S(9), S(0), S(9), S(9)]);
    t.bus.emit({ kind: "deal" });
    await until(() => t.strategy.insurancePrompts > 0);
    await until(() => t.controls.modes.includes("insurance"));
    await until(() => t.controls.modes.at(-1) === "idle");
    expect(t.strategy.insurancePrompts).toBe(1);
  });

  it("Deal is inert while a round is in flight", async () => {
    const t = build(["S"], [S(4), S(4), S(9), S(8), S(4)]);
    t.bus.emit({ kind: "deal" });
    t.bus.emit({ kind: "deal" });
    t.bus.emit({ kind: "deal" });
    await until(() => t.controls.modes.at(-1) === "idle");
    expect(t.port.log.filter((x) => x === "begin")).toHaveLength(1);
    expect(t.driver.balance).toBe(199);
  });

  it("a split creates the second line and settles both", async () => {
    // player 8+8 splits; each eight draws a ten (18) and stands; dealer 5+5 draws 9,5 into 19 — both lose
    const t = build(["P", "S", "S"], [S(7), S(4), S(7), S(4), S(9), S(9), S(4), S(4), S(4)]);
    t.bus.emit({ kind: "deal" });
    await until(() => t.controls.modes.at(-1) === "idle");
    expect(t.port.log.filter((x) => x === "line")).toHaveLength(1);
    expect(t.port.log.filter((x) => x.startsWith("settle"))).toHaveLength(2);
    expect(t.driver.balance).toBe(198);
  });

  it("split settlements pay in one beat and narrate as one line", async () => {
    // the same losing 8+8 split: one aggregate line for the run, never per-hand lines
    const t = build(["P", "S", "S"], [S(7), S(4), S(7), S(4), S(9), S(9), S(4), S(4), S(4)]);
    t.bus.emit({ kind: "deal" });
    await until(() => t.controls.modes.at(-1) === "idle");
    expect(t.spoken.filter((s) => s.startsWith("Hand "))).toEqual([]); // the run speaks as one, not per hand
    expect(t.spoken).toContain("You lost all your split hands.");
    expect(t.port.log.filter((x) => x.startsWith("settle"))).toHaveLength(2); // every hand still settles
  });

  it("a hit deals its card onto the felt and the stood 19 wins", async () => {
    // player 5+9 = 14; hit a 5 into 19, stand; dealer 5+9 draws a 9 into 23 — bust, win
    const t = build(["H", "S"], [S(4), S(4), S(9), S(9), S(4), S(9), S(9)]);
    t.bus.emit({ kind: "deal" });
    await until(() => t.controls.modes.at(-1) === "idle");
    expect(t.port.log.filter((x) => x === "card player hit L0")).toHaveLength(1);
    expect(t.port.log).toContain("settle L0 win net 1");
    expect(t.driver.balance).toBe(201);
  });

  it("a double deals its card and pays double on the dealer bust", async () => {
    // player 5+5 = 10, doubled into 15; dealer 5+9 draws a 9 into 23 — bust, pays double
    const t = build(["D"], [S(4), S(4), S(4), S(9), S(4), S(9), S(9)]);
    t.bus.emit({ kind: "deal" });
    await until(() => t.controls.modes.at(-1) === "idle");
    expect(t.port.log.filter((x) => x === "card player double L0")).toHaveLength(1);
    expect(t.port.log).toContain("settle L0 win net 2");
    expect(t.driver.balance).toBe(202);
  });

  it("the seeded shoe replays card-for-card against the sim's own shoe", () => {
    const a = new Shoe(ruleset, mulberry32(((1234 ^ SHOE_SALT) >>> 0) || 1));
    const b = new Shoe(ruleset, mulberry32(((1234 ^ SHOE_SALT) >>> 0) || 1));
    const da: number[] = [];
    const db: number[] = [];
    for (let i = 0; i < 20; i++) {
      da.push(a.deal());
      db.push(b.deal());
    }
    expect(da).toEqual(db);
  });
});

describe("the cutAt passthrough (ruled 2c.9)", () => {
  it("the counts carry the shoe's cutIndex — one home for the surfacing threshold", async () => {
    const t = build(["S"], [S(9), S(12), S(0), S(4), S(12), S(5), S(6)]);
    t.bus.emit({ kind: "deal" });
    await until(() => t.controls.modes.at(-1) === "idle");
    expect(t.port.countCutAts.length).toBeGreaterThan(0);
    expect(t.port.countCutAts.every((at) => at === t.shoe.cutIndex)).toBe(true);
  });
});

describe("the count narration law (E18.6)", () => {
  it("the count speaks at settle — the betting number for the next hand", async () => {
    const t = build(["S"], [S(9), S(12), S(0), S(4), S(12), S(5), S(6)]);
    t.bus.emit({ kind: "deal" });
    await until(() => t.controls.modes.at(-1) === "idle");
    const line = t.spoken.find((s) => s.startsWith("Count: running"));
    expect(line).toBeDefined();
    expect(line).toMatch(/true (plus|minus|even)/);
  });
});

describe("the table switcher (the Corey's sandbox)", () => {
  it("an idle table change runs the swap ceremony now — the new ruleset's shoe is built", async () => {
    const bus = new CommandBus();
    const port = fakePort();
    const controls = fakeControls();
    let current: Ruleset = ruleset;
    let shoesBuilt = 0;
    const seen: Ruleset[] = [];
    const driver = new RoundDriver({
      bus,
      strategy: new ScriptStrategy(["S"]),
      port: port.port,
      controls,
      announce: () => {},
      ruleset,
      rulesetOf: () => current,
      makeShoe: () => {
        shoesBuilt++;
        seen.push(current);
        return new FakeShoe([S(9), S(5), S(8), S(9), S(12), S(4), S(4), S(4), S(4), S(4), S(4), S(4), S(4), S(4), S(4), S(4), S(4), S(4), S(4), S(4), S(4), S(4), S(4), S(4)]);
      },
      bankrollProvider: () => port.balance(),
      betUnits: 1,
      wager: () => 5,
    });
    void driver;
    bus.emit({ kind: "deal" });
    await until(() => controls.modes.at(-1) === "idle"); // hand one settles
    current = blackjackRuleset({ decks: 6 });
    driver.requestTableChange(); // idle: the ceremony runs now — new shoe, new rules
    await until(() => shoesBuilt === 2);
    expect(controls.modes.slice(-3)).toContain("cut"); // the swap ceremony played
    expect(seen[1]?.decks).toBe(6); // makeShoe read the live table — the new ruleset governs
  });

  it("a change requested mid-round stages — exactly one ceremony fires, at the round's tail", async () => {
    const bus = new CommandBus();
    const port = fakePort();
    const controls = fakeControls();
    let current: Ruleset = ruleset;
    let shoesBuilt = 0;
    const driver = new RoundDriver({
      bus,
      strategy: new ScriptStrategy(["S"]),
      port: port.port,
      controls,
      announce: () => {},
      ruleset,
      rulesetOf: () => current,
      makeShoe: () => {
        shoesBuilt++;
        return new FakeShoe([S(9), S(5), S(8), S(9), S(12), S(4), S(4), S(4), S(4), S(4), S(4), S(4), S(4), S(4), S(4), S(4), S(4), S(4), S(4), S(4), S(4), S(4), S(4), S(4)]);
      },
      bankrollProvider: () => port.balance(),
      betUnits: 1,
      wager: () => 5,
    });
    void driver;
    bus.emit({ kind: "deal" }); // the driver is busy for the whole round
    const modesAtRequest = controls.modes.length;
    current = blackjackRuleset({ decks: 6 });
    driver.requestTableChange(); // mid-round: stages only
    expect(shoesBuilt).toBe(1); // nothing built mid-hand
    await until(() => shoesBuilt === 2); // the round-end tail runs the swap ceremony
    expect(controls.modes.filter((m) => m === "cut").length).toBe(1); // exactly one ceremony — never mid-hand
    expect(controls.modes.indexOf("cut")).toBeGreaterThanOrEqual(modesAtRequest); // it fired at/after the request, not before
    expect(controls.modes.at(-1)).toBe("idle");
  });

  it("the table-applied hook fires at the commit — before the new shoe is built", async () => {
    const bus = new CommandBus();
    const port = fakePort();
    const controls = fakeControls();
    let current: Ruleset = ruleset;
    const order: string[] = [];
    const driver = new RoundDriver({
      bus,
      strategy: new ScriptStrategy(["S"]),
      port: port.port,
      controls,
      announce: () => {},
      ruleset,
      rulesetOf: () => current,
      makeShoe: () => {
        order.push("shoe");
        return new FakeShoe([S(9), S(5), S(8), S(9), S(12), S(4), S(4), S(4), S(4), S(4), S(4), S(4), S(4), S(4), S(4), S(4), S(4), S(4), S(4), S(4), S(4), S(4), S(4), S(4)]);
      },
      onTableApplied: () => order.push("applied"),
      bankrollProvider: () => port.balance(),
      betUnits: 1,
      wager: () => 5,
    });
    void driver;
    bus.emit({ kind: "deal" });
    await until(() => controls.modes.at(-1) === "idle");
    current = blackjackRuleset({ decks: 6 });
    driver.requestTableChange();
    await until(() => order.length >= 3);
    // the boot shoe's build, then the commit: furniture adopts the staged table before the swap shoe exists
    expect(order).toEqual(["shoe", "applied", "shoe"]);
  });
});

describe("the ceremony's own burn (ruled 2026-10-30)", () => {
  const twelveTens = (): number[] => Array.from({ length: 12 }, () => S(10));

  it("the fresh shuffle's burn leaves at the cut's close — the next deal owes only the hand's", async () => {
    const t = build(["S"], twelveTens(), false, blackjackRuleset({ decks: 1, burn: true }), 0.25);
    t.bus.emit({ kind: "deal" }); // round one crosses the cut; the ritual runs at the tail
    await until(() => t.port.log.includes("cutflow 12"));
    await until(() => t.controls.modes.at(-1) === "idle");
    // the harness has no boot ceremony, so the first deal burned the fresh shoe's card itself:
    // shoe burn + hand burn + the reshuffle's own = 3 by the ceremony's close
    expect(t.port.log.filter((l) => l === "burn")).toHaveLength(3);
    expect(t.port.log.lastIndexOf("burn")).toBeGreaterThan(t.port.log.indexOf("cutflow 12")); // the reshuffle's own burn flew at the close
    expect(t.shoe.dealtCount()).toBe(1); // the reshuffled shoe: one card gone — the burn
    // the next hand owes only its own burn before its first card — never stacked (the old law dealt two back-to-back;
    // round two's footprint re-crosses this short cut, so its tail ceremony adds one more burn after the hand)
    t.bus.emit({ kind: "deal" });
    await until(() => t.controls.modes.at(-1) === "idle");
    const begins = t.port.log.map((l, i) => (l === "begin" ? i : -1)).filter((i) => i >= 0);
    const firstCardAfter = t.port.log.findIndex((l, i) => i > begins[1] && l.startsWith("card"));
    const between = t.port.log.slice(begins[1] + 1, firstCardAfter).filter((l) => l === "burn").length;
    expect(between).toBe(1);
  });
});

describe("the money lock vs the Hot Hand burn (2026-11-23)", () => {
  const twelveTens = (): number[] => Array.from({ length: 12 }, () => S(10));
  it("beginRound locks the felt before any burn card flies — the bets are never grabbable mid-burn", async () => {
    const t = build(["S"], twelveTens(), false, blackjackRuleset({ decks: 1 }), 0.25, [{ id: "hot-hand-1", denom: 1 }]);
    t.bus.emit({ kind: "deal" }); // the staked Hot Hand owes three lows — the burn flies inside the round's opening
    await until(() => t.controls.modes.at(-1) === "idle");
    expect(t.port.log).toContain("burn");
    expect(t.port.log.indexOf("begin")).toBeLessThan(t.port.log.indexOf("burn")); // the lock lands first — the felt is dead money before the first discard
  });
});

describe("the bet-door rewind (the standing-window rework, slice 3)", () => {
  it("the mid-flow rewind flies the manifest — the replay's cards excluded", async () => {
    // 5+3 v six: H draws the five (13), the armed press rewinds at the next gate, the re-hit draws the six (14), stand
    const t = build(["H", "H", "S"], [S(4), S(5), S(2), S(6), S(4), S(5), S(2), S(6)], false, ruleset, undefined, [], [{ id: "mulligan-1" as const, denom: 25 }]);
    t.bus.emit({ kind: "mulligan" }); // the press arms before the deal — the anchor commits at the first decision
    t.bus.emit({ kind: "deal" });
    await until(() => t.controls.modes.at(-1) === "idle");
    const r = t.port.rewinds.at(-1)!;
    expect(r.line).toBe(0);
    const cards = r.manifest.filter((e) => e.kind === "card");
    expect(cards).toHaveLength(1); // the first hit's card — the window's only deal
    expect(r.manifest.some((e) => e.kind === "mulligan-window")).toBe(false); // the window's own events never fly
    expect(r.table).toEqual({ lines: [[16, 8]], up: 20, holeDealt: true, hole: -1, holeExposed: false, hits: [], handCount: 1, swept: false }); // the mid-round press carries the anchor's table — the felt reconciles its lanes to it (the split's cure)
    expect(t.port.log.filter((l) => l.startsWith("decision")).length).toBeGreaterThanOrEqual(3); // H, the re-asked H, the stand
  });

  it("the idle mulligan press re-enters the finished round — nothing deals, the stand re-asks", async () => {
    // deal order p1, up, p2, hole, draw — player T+9 stands on 19; dealer six+nine draws a three into 18 — the player wins
    const t = build(["S"], [S(9), S(5), S(8), S(5), S(2), S(6), S(7), S(3), S(2), S(6)], false, ruleset, undefined, [], [{ id: "mulligan-1" as const, denom: 25 }]); // the mulligan staked on line 0 — the window lives; the tail cards feed the replay's draws
    t.bus.emit({ kind: "deal" });
    await until(() => t.controls.modes.at(-1) === "idle");
    const begins = t.port.log.filter((l) => l === "begin").length;
    const settles1 = t.port.log.filter((l) => l.startsWith("settle")).length;
    t.bus.emit({ kind: "mulligan" }); // the bet-door press — the anchor re-entered
    await until(() => t.controls.modes.filter((m) => m === "busy").length >= 2);
    await until(() => t.controls.modes.at(-1) === "idle");
    expect(t.port.log).toContain("refund staged"); // the staged bets returned — nothing deals
    expect(t.port.rewinds.at(-1)?.table).toEqual({ lines: [[36, 32]], up: 20, holeDealt: true, hole: -1, holeExposed: false, hits: [], handCount: 1, swept: false }); // the anchor's cards rode along — the hole's byte is not the table's knowledge pre-reveal
    expect(t.port.log.filter((l) => /^card (player|dealer) (initial|up|hole) /.test(l))).toHaveLength(4); // one deal — the resume re-entered the finished round, it never dealt a fresh hand (the missing-checkpoint fix)
    expect(t.port.log.filter((l) => l === "begin").length).toBe(begins); // no begin — the resume re-entered mid-hand
    expect(t.port.log.filter((l) => l.startsWith("settle")).length).toBe(settles1 + 1); // the replay re-settled once
    expect(t.port.log.filter((l) => l.startsWith("decision")).length).toBeGreaterThanOrEqual(2); // the stand re-asked
  });

  it("a press during the settle animations is answered at the bet door — never carried into the next round", async () => {
    // deal order p1, up, p2, hole: player 9+8 stands; dealer 5+5 draws to 18 — the sweep holds while the press lands
    const t = build(["S", "S"], [S(9), S(5), S(8), S(5), S(2), S(6), S(7), S(3), S(2), S(6), S(9), S(5), S(8), S(5)], false, ruleset, undefined, [], [{ id: "mulligan-1" as const, denom: 25 }]);
    const release = t.port.holdEnd();
    t.bus.emit({ kind: "deal" });
    await until(() => t.port.log.includes("end"));
    t.bus.emit({ kind: "mulligan" }); // busy, no gate left — the intent arms through the sweep
    release();
    await until(() => t.controls.modes.filter((m) => m === "busy").length >= 2); // the resume's own busy beat
    await until(() => t.controls.modes.at(-1) === "idle");
    expect(t.port.log).toContain("refund staged"); // the bet door answered the settle-time press
    expect(t.port.rewinds.at(-1)?.table?.lines[0]).toEqual([36, 32]); // the anchor's cards rode along
    expect(t.port.log.filter((l) => /^card (player|dealer) (initial|up|hole) /.test(l))).toHaveLength(4); // one deal — the resume re-entered the finished round, it never dealt a fresh hand (the missing-checkpoint fix)
    expect(t.port.log.filter((l) => l === "begin").length).toBe(1); // nothing dealt — the resume re-entered mid-hand
  });

  it("the standing window: the answer commits the anchor — one start, one window-open phrase, spoken once", async () => {
    // deal order p1, up, p2, hole: player ace+nine = soft 20 stands; dealer seven+five draws into the standing eighteen
    const t = build(["S"], [S(0), S(5), S(8), S(5), S(2), S(6), S(7), S(3)], false, ruleset, undefined, [], [{ id: "mulligan-2" as const, denom: 25 }]);
    t.bus.emit({ kind: "deal" });
    await until(() => t.controls.modes.at(-1) === "idle");
    expect(t.port.log.filter((l) => l === "begin")).toHaveLength(1); // one round — never a double deal
    expect(t.port.log.filter((l) => l.startsWith("mulligan-window"))).toEqual(["mulligan-window open L0"]); // the window opened on the answer and still stands at the door
    expect(t.spoken).toContain("A Mulligan waits beside your hand."); // the window's phrase landed
  });

  it("the next deal kills the window — the idle press does nothing", async () => {
    // round one stands; round two (the commit point) deals — the anchor is gone
    const t = build(["S", "S"], [S(9), S(5), S(8), S(5), S(2), S(6), S(7), S(3), S(8), S(5), S(2), S(6)]);
    t.bus.emit({ kind: "deal" });
    await until(() => t.controls.modes.at(-1) === "idle");
    const settles1 = t.port.log.filter((l) => l.startsWith("settle")).length;
    t.bus.emit({ kind: "deal" }); // the commit point — the window dies with the deal
    await until(() => t.port.log.filter((l) => l.startsWith("settle")).length > settles1);
    await until(() => t.controls.modes.at(-1) === "idle");
    const settles2 = t.port.log.filter((l) => l.startsWith("settle")).length;
    t.bus.emit({ kind: "mulligan" }); // the press with no anchor — nothing
    await until(() => t.controls.modes.at(-1) === "idle");
    expect(t.port.log.filter((l) => l.startsWith("settle")).length).toBe(settles2); // no resume — the window died with the deal
    expect(t.port.log).not.toContain("refund staged");
  });
});
