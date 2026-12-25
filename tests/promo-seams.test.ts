/** The engine seams' unit tests: the settlement modifiers, the sight law, Mulligan, and the opt-in property (E6/E6b, S5). */
import { describe, expect, it } from "vitest";
import { makeCard, cardRankIdx } from "../src/core/card.ts";
import { blackjackRuleset, type Ruleset } from "../src/core/rules.ts";
import { Shoe } from "../src/core/shoe.ts";
import { playRound, type RoundEvent, type RoundResult } from "../src/core/resolver.ts";
import type { Action, Strategy } from "../src/core/strategy/view.ts";
import { mulberry32 } from "../src/core/rng.ts";
import { frontLoad, makeShoe } from "./helpers.ts";
import { promoDef } from "../src/core/promos.ts";

/** A shoe whose first deals come from a script; the rest from the seeded shuffle. */
class ScriptedShoe extends Shoe {
  private script: number[];

  constructor(ruleset: Ruleset, script: number[], seed = 7) {
    super(ruleset, mulberry32(seed));
    this.script = [...script];
  }

  override deal(): number {
    if (this.script.length > 0) return this.script.shift() as number;
    return super.deal();
  }
}

const c = (rankIdx: number, suit: number): number => makeCard(rankIdx, suit);
const S = 0;
const H = 1;
const base = (): Ruleset => blackjackRuleset({ decks: 6, s17: true, das: true });
const stander: Strategy = { insurance: async () => false, play: async (): Promise<Action> => "S" };

/** A strategy with a scripted answer sequence. */
const scripted = (answers: Action[]): Strategy => {
  const q = [...answers];
  return { insurance: async () => false, play: async () => (q.length > 0 ? (q.shift() as Action) : "S") };
};

const chip = (id: Parameters<typeof promoDef>[0], denom = 5) => ({ id, denom });

describe("Insurance Scam's settle seam", () => {
  it("two Scam IIs pay 6:1 — the additive field law lands in the insurance settle", async () => {
    const events: RoundEvent[] = [];
    await playRound({
      ruleset: base(),
      shoe: new ScriptedShoe(base(), [c(4, S), c(0, S), c(5, S), c(9, S)]) as unknown as Shoe, // ace up, no dealer BJ
      strategy: { insurance: async () => true, play: stander.play },
      betUnits: 2,
      unitDollars: 1,
      promos: { lines: [[chip("insurance-scam-2")]], field: [chip("insurance-scam-2"), chip("insurance-scam-2")], lostLastHand: false },
      events: (e) => events.push(e),
    });
    const ins = events.find((e) => e.kind === "insurance-settled") as { odds: number; payout: number } | undefined;
    expect(ins?.odds).toBe(6);
    expect(ins?.payout).toBe(6); // half-bet 1 × 6:1
  });
});

describe("Martingale's Ghost's settle seam", () => {
  it("a won natural after a lost hand pays 3:1 (E6b: 3:2 doubled)", async () => {
    const events: RoundEvent[] = [];
    const res = await playRound({
      ruleset: base(),
      shoe: new ScriptedShoe(base(), [c(0, S), c(4, S), c(9, S), c(8, S)]) as unknown as Shoe, // player natural, dealer 15
      strategy: stander,
      betUnits: 2,
      unitDollars: 1,
      promos: { lines: [[chip("martingales-ghost", 25)]], field: [chip("martingales-ghost", 25)], lostLastHand: true },
      events: (e) => events.push(e),
    });
    const line = events.find((e) => e.kind === "line-settled" && e.line === 0) as { net: number; promo?: { ghostMult: number } };
    expect(line.net).toBe(6); // 3:2 natural × 2
    expect(line.promo?.ghostMult).toBe(2);
    expect(res.net).toBe(6);
  });

  it("the trigger gates on the lost last hand", async () => {
    const res = await playRound({
      ruleset: base(),
      shoe: new ScriptedShoe(base(), [c(0, S), c(4, S), c(9, S), c(8, S)]) as unknown as Shoe,
      strategy: stander,
      betUnits: 2,
      unitDollars: 1,
      promos: { lines: [[chip("martingales-ghost", 25)]], field: [chip("martingales-ghost", 25)], lostLastHand: false },
      events: (e) => void e,
    });
    expect(res.net).toBe(3); // the plain 3:2 — the trigger never fired
  });
});

describe("Push Power's settle seam", () => {
  it("a 20-vs-20 push converts to a win at even money", async () => {
    const events: RoundEvent[] = [];
    const res = await playRound({
      ruleset: base(),
      shoe: new ScriptedShoe(base(), [c(9, S), c(9, H), c(11, S), c(10, S)]) as unknown as Shoe, // player 20, dealer 20
      strategy: stander,
      betUnits: 1,
      unitDollars: 1,
      promos: { lines: [], field: [chip("push-power", 25)], lostLastHand: false },
      events: (e) => events.push(e),
    });
    const line = events.find((e) => e.kind === "line-settled" && e.line === 0) as { net: number; outcome: string; promo?: { pushConverted: boolean } };
    expect(line.outcome).toBe("win");
    expect(line.net).toBe(1);
    expect(line.promo?.pushConverted).toBe(true);
    expect(res.net).toBe(1);
  });

  it("a pushed natural converts at its own rate (3:2)", async () => {
    const res = await playRound({
      ruleset: base(),
      shoe: new ScriptedShoe(base(), [c(0, S), c(0, H), c(9, S), c(9, H)]) as unknown as Shoe, // player natural vs dealer natural
      strategy: stander,
      betUnits: 2,
      unitDollars: 1,
      promos: { lines: [], field: [chip("push-power", 25)], lostLastHand: false },
      events: (e) => void e,
    });
    expect(res.net).toBe(3); // 3:2 × 2 units — the natural keeps its rate
  });
});

describe("Airbag's loss seam", () => {
  it("a line loss takes only the Airbag's chip — the rest of the line walks", async () => {
    const events: RoundEvent[] = [];
    const res = await playRound({
      ruleset: base(),
      shoe: new ScriptedShoe(base(), [c(8, S), c(9, S), c(11, S), c(9, H)]) as unknown as Shoe, // 19 v 20 — the loss
      strategy: stander,
      betUnits: 30,
      unitDollars: 1,
      promos: { lines: [[chip("airbag", 25)]], field: [chip("airbag", 25)], lostLastHand: false },
      events: (e) => events.push(e),
    });
    const line = events.find((e) => e.kind === "line-settled" && e.line === 0) as { net: number; outcome: string; promo?: { airbagTaken: number[] } };
    expect(line.outcome).toBe("lose");
    expect(line.net).toBe(-25); // the $25 chip is the house's take — the $5 plain walks
    expect(line.promo?.airbagTaken).toEqual([25]);
    expect(res.net).toBe(-25);
  });

  it("two staked Airbags are both eaten (S5's worked case)", async () => {
    const res = await playRound({
      ruleset: base(),
      shoe: new ScriptedShoe(base(), [c(8, S), c(9, S), c(11, S), c(9, H)]) as unknown as Shoe,
      strategy: stander,
      betUnits: 40,
      unitDollars: 1,
      promos: { lines: [[chip("airbag", 10), chip("airbag", 15)]], field: [chip("airbag", 10), chip("airbag", 15)], lostLastHand: false },
    });
    expect(res.net).toBe(-25); // 10 + 15 — don't stack them
  });
});

describe("the sight law and Perfect Prediction", () => {
  it("Peek quantifies the hole on sight, and the reveal never double-counts", async () => {
    const shoe = new ScriptedShoe(base(), [c(4, S), c(0, S), c(5, S), c(9, S)]) as unknown as Shoe;
    const events: RoundEvent[] = [];
    await playRound({
      ruleset: base(),
      shoe,
      strategy: stander,
      betUnits: 1,
      unitDollars: 1,
      promos: { lines: [], field: [chip("peek", 25)], lostLastHand: false },
      events: (e) => events.push(e),
    });
    const sight = events.find((e) => e.kind === "sight") as { what: string; card: number } | undefined;
    expect(sight?.what).toBe("hole");
    expect(sight?.card).toBe(c(9, S)); // the ten under the ace
    expect(shoe.count.cardsSeen()).toBe(4); // the deal's three + the sight's quantify — the round's reveal was absorbed
  });

  it("Perfect Prediction swaps the hole for a live ten-value, composition conserved", async () => {
    const shoe = new ScriptedShoe(base(), [c(4, S), c(4, H), c(5, S), c(5, H)]) as unknown as Shoe;
    const events: RoundEvent[] = [];
    await playRound({
      ruleset: base(),
      shoe,
      strategy: stander,
      betUnits: 1,
      unitDollars: 1,
      promos: { lines: [], field: [chip("perfect-prediction", 25)], lostLastHand: false },
      events: (e) => events.push(e),
    });
    const swap = events.find((e) => e.kind === "prediction-swap") as { from: number; to: number } | undefined;
    expect(swap).toBeDefined();
    expect(swap?.from).toBe(c(5, H)); // the scripted hole — a six
    const rank = (swap?.to ?? 0) >> 2;
    expect(rank >= 9).toBe(true); // a ten-value left the live queue into the hole
    const revealed = events.find((e) => e.kind === "hole-revealed") as { card: number } | undefined;
    expect(revealed?.card).toBe(swap?.to); // the dealer shows the replacement — the composition's truth
  });

  it("Perfect Prediction draws at random within the top 20 — the window's only ten is the pick (ruled 2026-11-10)", async () => {
    const ruleset = base();
    const shoe = makeShoe(ruleset, 7);
    const ten = c(9, S); // the TEN of spades — the only ten-value in the plant
    frontLoad(shoe, [c(5, S), c(4, H), c(5, H), c(3, 2), ten, c(2, 0), c(3, 1), c(4, 2), c(5, 3), c(2, 0), c(3, 1), c(4, 2), c(5, 3), c(2, 0), c(3, 1), c(4, 2), c(5, 3), c(2, 0), c(3, 1), c(4, 2), c(5, 3), c(2, 0), c(3, 1), c(4, 2)]); // the deal's four, then the lone window ten, then a tens-free window to position 24
    const events: RoundEvent[] = [];
    await playRound({
      ruleset,
      shoe,
      strategy: stander,
      betUnits: 1,
      unitDollars: 1,
      promos: { lines: [], field: [chip("perfect-prediction", 25)], lostLastHand: false },
      events: (e) => events.push(e),
    });
    const swap = events.find((e) => e.kind === "prediction-swap") as { from: number; to: number } | undefined;
    expect(swap?.from).toBe(c(3, 2)); // the planted hole — the fourth dealt card
    expect(swap?.to).toBe(ten); // the window's only ten — the forced draw takes it
    const revealed = events.find((e) => e.kind === "hole-revealed") as { card: number } | undefined;
    expect(revealed?.card).toBe(ten);
  });

  it("the forced-draw fallback reaches past the top 20 when the window holds no ten", () => {
    const shoe = makeShoe(base(), 7);
    const ten = c(9, S);
    // positions 0-20: a tens-free window; the next valid ten waits at position 21
    frontLoad(shoe, [c(2, 0), c(3, 1), c(4, 2), c(5, 3), c(2, 0), c(3, 1), c(4, 2), c(5, 3), c(2, 0), c(3, 1), c(4, 2), c(5, 3), c(2, 0), c(3, 1), c(4, 2), c(5, 3), c(2, 0), c(3, 1), c(4, 2), c(5, 3), c(2, 0), ten]);
    expect(shoe.swapForPrediction(c(5, H))).toBe(ten); // the 21+ fallback finds it
  });

  it("removeKnown pulls each burn at random within the next 20 (ruled 2026-11-10)", () => {
    const shoe = makeShoe(base(), 7);
    // positions 0-19: five known lows seeded through the window; the rest lows-free
    frontLoad(shoe, [c(2, 0), c(3, 1), c(9, 0), c(10, 1), c(11, 2), c(12, 3), c(4, 0), c(2, 1), c(9, 1), c(9, 2), c(10, 2), c(3, 2), c(9, 3), c(4, 1), c(5, 0), c(9, 0), c(10, 3), c(2, 2), c(3, 3), c(4, 3)]);
    const removed = shoe.removeKnown(3, "low", 20);
    expect(removed.length).toBe(3);
    for (const card of removed) {
      const r = cardRankIdx(card);
      expect(r >= 1 && r <= 5).toBe(true); // every burn is a low from the window
    }
    expect(new Set(removed).size).toBe(3); // three distinct cards — no double-pull
  });

  it("the forced-draw recycles the tray when no ten remains in play (ruled 2026-11-10)", () => {
    const shoe = makeShoe(base(), 7);
    shoe.cards = Array.from({ length: 24 }, (_, i) => c(2 + (i % 5), i % 4)); // a tens-free live queue
    shoe.cutIndex = shoe.cards.length; // the whole queue is live — no cut intrudes
    const trayTenA = c(9, 0);
    const trayTenB = c(10, 1);
    shoe.discards.push(trayTenA, trayTenB);
    const swap = shoe.swapForPrediction(c(5, H));
    expect([trayTenA, trayTenB]).toContain(swap); // the recycled tray pays the forced draw
    expect(shoe.discards.length).toBe(0); // the tray emptied into the deck
  });

  it("Psychic quantifies each new top card, and its later draw never double-counts", async () => {
    const shoe = new ScriptedShoe(base(), [c(4, S), c(4, H), c(5, S), c(5, H)]) as unknown as Shoe;
    const events: RoundEvent[] = [];
    await playRound({
      ruleset: base(),
      shoe,
      strategy: stander,
      betUnits: 1,
      unitDollars: 1,
      promos: { lines: [], field: [chip("psychic", 25)], lostLastHand: false },
      events: (e) => events.push(e),
    });
    const sights = events.filter((e) => e.kind === "sight" && e.what === "top");
    expect(sights.length).toBeGreaterThan(0);
    const seenAfterSights = shoe.count.cardsSeen();
    const top = shoe.nextCard();
    if (top !== undefined) shoe.count.expose(top); // the top draws later — absorbed
    expect(shoe.count.cardsSeen()).toBe(seenAfterSights);
  });
});

describe("Mulligan's action seam", () => {
  it("the rewind discards the window's card to the tray, spends its use, and keeps the count's knowledge", async () => {
    const seen: number[] = [];
    const shoe = new ScriptedShoe(base(), [c(9, S), c(4, S), c(1, H), c(3, H), c(0, S), c(10, S), c(8, S), c(9, H)]) as unknown as Shoe;
    const expose = shoe.count.expose.bind(shoe.count);
    shoe.count.expose = (...cards: number[]) => {
      seen.push(...cards);
      expose(...cards);
    };
    const events: RoundEvent[] = [];
    await playRound({
      ruleset: base(),
      shoe,
      strategy: scripted(["H", "M", "S"]), // the hit draws the ace, M rewinds to the hit's decision, the re-choice stands
      betUnits: 1,
      unitDollars: 1,
      promos: { lines: [[chip("mulligan-1", 5)]], field: [chip("mulligan-1", 5)], lostLastHand: false },
      events: (e) => events.push(e),
    });
    const rewinds = events.filter((e) => e.kind === "rewind");
    expect(rewinds.length).toBe(1); // the press rewound — one use spent
    expect(seen.filter((x) => x === c(0, S)).length).toBe(1); // the discarded ace was exposed exactly once — the count knows, no double-count on the replay
    const closes = events.filter((e) => e.kind === "mulligan-window" && !e.open);
    expect(closes.length).toBe(1); // the last use spent — the button dies (spec §3)
    expect(seen.filter((x) => x === c(0, S)).length).toBe(1); // the discarded ace exposed exactly once — no double-count on the replay
  });
});

describe("Deep Pen's emission", () => {
  it("a won line carrying Deep Pen reports deepPenWins on the result", async () => {
    const res = await playRound({
      ruleset: base(),
      shoe: new ScriptedShoe(base(), [c(0, S), c(4, S), c(9, S), c(8, S)]) as unknown as Shoe, // the natural win
      strategy: stander,
      betUnits: 1,
      unitDollars: 1,
      promos: { lines: [[chip("deep-pen", 100)]], field: [chip("deep-pen", 100)], lostLastHand: false },
    });
    expect(res.deepPenWins).toBe(1);
    expect(res.net).toBe(1.5); // the chip doesn't change the pay — it rides
  });
});

describe("the opt-in property", () => {
  it("promos absent plays the stage-1 game identically", async () => {
    const run = async (withPromos: boolean): Promise<{ res: RoundResult; events: RoundEvent[] }> => {
      const events: RoundEvent[] = [];
      const res = await playRound({
        ruleset: base(),
        shoe: new ScriptedShoe(base(), [c(8, S), c(5, S), c(9, H), c(7, H)], 42) as unknown as Shoe,
        strategy: scripted(["H", "S"]),
        betUnits: 1,
        unitDollars: 1,
        promos: withPromos ? { lines: [], field: [], lostLastHand: false } : undefined,
        events: (e) => events.push(e),
      });
      return { res, events };
    };
    const a = await run(false);
    const b = await run(true);
    expect(b.res.net).toBe(a.res.net);
    expect(b.events.map((e) => e.kind)).toEqual(a.events.map((e) => e.kind));
  });
});
