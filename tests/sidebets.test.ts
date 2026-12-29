/**
 * The side-bet law tests: every tier of every bet resolves exactly, the exact
 * combinatorial EVs match the researched targets (enumeration, no sampling),
 * and the resolver settles stakes and events at the ruled moments.
 */
import { describe, expect, it } from "vitest";
import { makeCard, buildDeck } from "../src/core/card.ts";
import { blackjackRuleset, type Ruleset } from "../src/core/rules.ts";
import { mulberry32 } from "../src/core/rng.ts";
import { Shoe } from "../src/core/shoe.ts";
import { playRound, type RoundEvent } from "../src/core/resolver.ts";
import type { Action, Strategy } from "../src/core/strategy/view.ts";
import { resolveSideBet, settleSideBet, SideBetTally, paytableFor, SIDE_BETS, SIDE_BET_IDS, type SideBetId } from "../src/core/sidebets.ts";
import { phraseFor } from "../src/ui/announcements.ts";

const c = (rankIdx: number, suit: number): number => makeCard(rankIdx, suit);
const S = 0;
const H = 1;
const D = 2;
const C = 3;

/** The bet context fixture: player pair, up card, and dealer truth. */
function ctx(player: number[], up: number, over: Partial<{ dealerCards: number[]; dealerNatural: boolean; dealerBusted: boolean }> = {}) {
  return {
    player,
    up,
    dealerCards: over.dealerCards ?? [up],
    dealerNatural: over.dealerNatural ?? false,
    dealerBusted: over.dealerBusted ?? false,
  };
}

describe("over/under 13 (tutorial)", () => {
  it("pays even money over 14 and under 12, aces count one, exactly 13 loses", () => {
    expect(resolveSideBet("over13", ctx([c(12, S), c(3, S)], c(5, S)))).toEqual({ tier: "over 13", pays: 1 });
    expect(resolveSideBet("over13", ctx([c(0, S), c(12, S)], c(5, S)))).toEqual({ tier: "loss", pays: 0 });
    expect(resolveSideBet("under13", ctx([c(0, S), c(12, S)], c(5, S)))).toEqual({ tier: "under 13", pays: 1 });
    expect(resolveSideBet("over13", ctx([c(6, S), c(5, S)], c(5, S)))).toEqual({ tier: "loss", pays: 0 });
    expect(resolveSideBet("under13", ctx([c(6, S), c(5, S)], c(5, S)))).toEqual({ tier: "loss", pays: 0 });
    expect(resolveSideBet("under13", ctx([c(0, S), c(0, H)], c(5, S)))).toEqual({ tier: "under 13", pays: 1 });
  });
});

describe("perfect pairs 25/10 (level 1)", () => {
  it("suited pair 25, any other pair 10, no pair loses", () => {
    expect(resolveSideBet("perfect-pairs", ctx([c(6, S), c(6, S)], c(5, S)))).toEqual({ tier: "perfect pair", pays: 25 });
    expect(resolveSideBet("perfect-pairs", ctx([c(6, S), c(6, H)], c(5, S)))).toEqual({ tier: "any other pair", pays: 10 });
    expect(resolveSideBet("perfect-pairs", ctx([c(6, S), c(9, S)], c(5, S)))).toEqual({ tier: "loss", pays: 0 });
  });
});

describe("royal match v3 (level 1)", () => {
  it("royal 25, suited blackjack 5, easy match 5:2, off-suit loses", () => {
    expect(resolveSideBet("royal-match", ctx([c(12, S), c(11, S)], c(5, H)))).toEqual({ tier: "royal match", pays: 25 });
    expect(resolveSideBet("royal-match", ctx([c(11, S), c(12, S)], c(5, H)))).toEqual({ tier: "royal match", pays: 25 });
    expect(resolveSideBet("royal-match", ctx([c(0, H), c(12, H)], c(5, S)))).toEqual({ tier: "suited blackjack", pays: 5 });
    expect(resolveSideBet("royal-match", ctx([c(6, D), c(8, D)], c(5, S)))).toEqual({ tier: "easy match", pays: 2.5 });
    expect(resolveSideBet("royal-match", ctx([c(12, S), c(11, H)], c(5, S)))).toEqual({ tier: "loss", pays: 0 });
  });
});

describe("lucky ladies table A (level 2)", () => {
  it("Q of hearts 125, upgraded to 1000 on a dealer natural", () => {
    expect(resolveSideBet("lucky-ladies", ctx([c(11, H), c(11, H)], c(5, S)))).toEqual({ tier: "queen of hearts pair", pays: 125 });
    expect(resolveSideBet("lucky-ladies", ctx([c(11, H), c(11, H)], c(5, S), { dealerNatural: true }))).toEqual({
      tier: "queen of hearts pair with dealer blackjack",
      pays: 1000,
    });
  });
  it("matched 19, suited 9 (A-9 counts as twenty), unsuited 4, nineteen loses", () => {
    expect(resolveSideBet("lucky-ladies", ctx([c(12, S), c(12, S)], c(5, H)))).toEqual({ tier: "matched 20", pays: 19 });
    expect(resolveSideBet("lucky-ladies", ctx([c(12, S), c(9, S)], c(5, H)))).toEqual({ tier: "suited 20", pays: 9 });
    expect(resolveSideBet("lucky-ladies", ctx([c(0, H), c(8, H)], c(5, S)))).toEqual({ tier: "suited 20", pays: 9 });
    expect(resolveSideBet("lucky-ladies", ctx([c(12, S), c(9, H)], c(5, S)))).toEqual({ tier: "unsuited 20", pays: 4 });
    expect(resolveSideBet("lucky-ladies", ctx([c(12, S), c(8, H)], c(5, S)))).toEqual({ tier: "loss", pays: 0 });
  });
});

describe("lucky lucky table 1 (level 3)", () => {
  it("777 and 678 ladders, suited 21, plain totals", () => {
    expect(resolveSideBet("lucky-lucky", ctx([c(6, S), c(6, S)], c(6, S)))).toEqual({ tier: "suited 777", pays: 200 });
    expect(resolveSideBet("lucky-lucky", ctx([c(5, D), c(6, D)], c(7, D)))).toEqual({ tier: "suited 678", pays: 100 });
    expect(resolveSideBet("lucky-lucky", ctx([c(6, S), c(6, H)], c(6, D)))).toEqual({ tier: "unsuited 777", pays: 50 });
    expect(resolveSideBet("lucky-lucky", ctx([c(5, S), c(6, H)], c(7, D)))).toEqual({ tier: "unsuited 678", pays: 30 });
    expect(resolveSideBet("lucky-lucky", ctx([c(4, S), c(5, S)], c(12, S)))).toEqual({ tier: "suited 21", pays: 15 });
    expect(resolveSideBet("lucky-lucky", ctx([c(4, S), c(5, H)], c(12, S)))).toEqual({ tier: "21", pays: 3 });
    expect(resolveSideBet("lucky-lucky", ctx([c(4, S), c(5, H)], c(8, S)))).toEqual({ tier: "20", pays: 2 });
    expect(resolveSideBet("lucky-lucky", ctx([c(4, S), c(5, H)], c(7, S)))).toEqual({ tier: "19", pays: 2 });
    expect(resolveSideBet("lucky-lucky", ctx([c(4, S), c(5, H)], c(6, S)))).toEqual({ tier: "loss", pays: 0 });
  });
});

describe("21+3 flat 9 (level 3)", () => {
  it("flush, straight, trips, straight flush, suited pair all pay 9; pairs and junk lose", () => {
    expect(resolveSideBet("twenty-one-plus-three", ctx([c(2, S), c(7, S)], c(12, S)))).toEqual({ tier: "flush", pays: 9 });
    expect(resolveSideBet("twenty-one-plus-three", ctx([c(2, S), c(3, H)], c(4, S)))).toEqual({ tier: "straight", pays: 9 });
    expect(resolveSideBet("twenty-one-plus-three", ctx([c(0, S), c(11, H)], c(12, S)))).toEqual({ tier: "straight", pays: 9 });
    expect(resolveSideBet("twenty-one-plus-three", ctx([c(6, S), c(6, H)], c(6, D)))).toEqual({ tier: "three of a kind", pays: 9 });
    expect(resolveSideBet("twenty-one-plus-three", ctx([c(0, S), c(1, S)], c(2, S)))).toEqual({ tier: "straight flush", pays: 9 });
    expect(resolveSideBet("twenty-one-plus-three", ctx([c(6, S), c(6, S)], c(12, S)))).toEqual({ tier: "suited pair", pays: 9 });
    expect(resolveSideBet("twenty-one-plus-three", ctx([c(6, S), c(6, H)], c(12, D)))).toEqual({ tier: "loss", pays: 0 });
    expect(resolveSideBet("twenty-one-plus-three", ctx([c(2, S), c(7, H)], c(12, D)))).toEqual({ tier: "loss", pays: 0 });
  });
});

describe("match the dealer 8D Spanish (bonus)", () => {
  const up = c(6, S);
  it("two suited 24, mixed 15, one suited 12, two unsuited 6, one unsuited 3", () => {
    expect(resolveSideBet("match-the-dealer", ctx([c(6, S), c(6, S)], up))).toEqual({ tier: "two suited matches", pays: 24 });
    expect(resolveSideBet("match-the-dealer", ctx([c(6, S), c(6, H)], up))).toEqual({ tier: "suited and unsuited matches", pays: 15 });
    expect(resolveSideBet("match-the-dealer", ctx([c(6, H), c(6, D)], up))).toEqual({ tier: "two unsuited matches", pays: 6 });
    expect(resolveSideBet("match-the-dealer", ctx([c(6, S), c(9, S)], up))).toEqual({ tier: "suited match", pays: 12 });
    expect(resolveSideBet("match-the-dealer", ctx([c(9, S), c(6, H)], up))).toEqual({ tier: "unsuited match", pays: 3 });
    expect(resolveSideBet("match-the-dealer", ctx([c(9, S), c(8, H)], up))).toEqual({ tier: "loss", pays: 0 });
  });
});

describe("buster (levels 2 and bonus)", () => {
  it("tiers by the dealer's busted card count; no bust loses", () => {
    const cards = (n: number): number[] => Array.from({ length: n }, () => c(6, S));
    expect(resolveSideBet("buster", ctx([c(12, S), c(9, S)], c(5, S), { dealerCards: cards(4), dealerBusted: true }))).toEqual({ tier: "bust with 3-4 cards", pays: 2 });
    expect(resolveSideBet("buster", ctx([c(12, S), c(9, S)], c(5, S), { dealerCards: cards(5), dealerBusted: true }))).toEqual({ tier: "bust with 5 cards", pays: 4 });
    expect(resolveSideBet("buster", ctx([c(12, S), c(9, S)], c(5, S), { dealerCards: cards(6), dealerBusted: true }))).toEqual({ tier: "bust with 6 cards", pays: 12 });
    expect(resolveSideBet("buster", ctx([c(12, S), c(9, S)], c(5, S), { dealerCards: cards(7), dealerBusted: true }))).toEqual({ tier: "bust with 7 cards", pays: 50 });
    expect(resolveSideBet("buster", ctx([c(12, S), c(9, S)], c(5, S), { dealerCards: cards(8), dealerBusted: true }))).toEqual({ tier: "bust with 8+ cards", pays: 250 });
    expect(resolveSideBet("buster", ctx([c(12, S), c(9, S)], c(5, S), { dealerCards: cards(4), dealerBusted: false }))).toEqual({ tier: "loss", pays: 0 });
    expect(resolveSideBet("buster-spanish", ctx([c(12, S), c(9, S)], c(5, S), { dealerCards: cards(6), dealerBusted: true }))).toEqual({ tier: "bust with 6 cards", pays: 12 });
  });
});

describe("exact combinatorial EVs (full-shoe enumeration)", () => {
  /** Enumerate every 2-card player hand, summing profit and counting losses. */
  function ev2(bet: SideBetId, decks: number): number {
    const cards = buildDeck(decks, false);
    let ret = 0;
    let wins = 0;
    let n = 0;
    for (let i = 0; i < cards.length - 1; i++) {
      for (let j = i + 1; j < cards.length; j++) {
        const r = resolveSideBet(bet, ctx([cards[i] as number, cards[j] as number], cards[j] as number));
        ret += r.pays;
        if (r.pays > 0) wins++;
        n++;
      }
    }
    return (ret - (n - wins)) / n;
  }

  it("over 13 at 1 deck is exactly -90/1326", () => {
    expect(ev2("over13", 1)).toBeCloseTo(-90 / 1326, 12);
  });
  it("under 13 at 1 deck is exactly -134/1326", () => {
    expect(ev2("under13", 1)).toBeCloseTo(-134 / 1326, 12);
  });
  it("perfect pairs 25/10 at 2 decks is exactly -11/103", () => {
    expect(ev2("perfect-pairs", 2)).toBeCloseTo(-11 / 103, 12);
  });
  it("royal match v3 at 2 decks is exactly -286/5356", () => {
    expect(ev2("royal-match", 2)).toBeCloseTo(-286 / 5356, 12);
  });
});

describe("the ledger", () => {
  it("tracks rounds, staked, net, and the EV per bet", () => {
    const t = new SideBetTally();
    t.add(settleSideBet({ bet: "perfect-pairs", stake: 2 }, ctx([c(6, S), c(6, S)], c(5, S))));
    t.add(settleSideBet({ bet: "perfect-pairs", stake: 2 }, ctx([c(6, S), c(9, H)], c(5, S))));
    expect(t.rounds("perfect-pairs")).toBe(2);
    expect(t.ev("perfect-pairs")).toBeCloseTo((50 - 2) / 4, 12);
    expect(t.variance("perfect-pairs")).toBeCloseTo(482, 6);
    expect(t.active()).toEqual(["perfect-pairs"]);
  });
});

/** A shoe whose first deals come from a script; the rest from the seeded shuffle. */
class ScriptedShoe extends Shoe {
  private script: number[];

  constructor(ruleset: Ruleset, script: number[]) {
    super(ruleset, mulberry32(7));
    this.script = [...script];
  }

  /** deals from the script while it lasts, then the seeded base shoe. */
  override deal(): number {
    if (this.script.length > 0) return this.script.shift() as number;
    return super.deal();
  }
}

const stander: Strategy = { insurance: async () => false, play: async (): Promise<Action> => "S" };
const hitter: Strategy = { insurance: async () => false, play: async (): Promise<Action> => "H" };
const base = (): Ruleset => blackjackRuleset({ decks: 6, s17: true, das: true });

describe("the resolver's side-bet moments", () => {
  it("settles the initial group right after the deal, before the main line", async () => {
    const events: RoundEvent[] = [];
    const res = await playRound({
      ruleset: base(),
      shoe: new ScriptedShoe(base(), [c(11, H), c(5, S), c(11, H), c(12, D), c(1, S)]) as unknown as Shoe,
      strategy: stander,
      betUnits: 1,
      unitDollars: 1,
      sideBets: [{ bet: "lucky-ladies", stake: 1 }],
      events: (e) => events.push(e),
    });
    const settleIdx = events.findIndex((e) => e.kind === "sidebet-settled");
    const lineIdx = events.findIndex((e) => e.kind === "line-settled");
    expect(settleIdx).toBeGreaterThan(-1);
    expect(settleIdx).toBeLessThan(lineIdx);
    const sb = events.find((e) => e.kind === "sidebet-settled");
    expect(sb).toMatchObject({ kind: "sidebet-settled", bet: "lucky-ladies", tier: "queen of hearts pair", pays: 125, net: 125 });
    expect(res.net).toBe(125 + 1); // side bet 125 + main push (19 v 19)
  });

  it("upgrades the Q of hearts pair to 1000 on a dealer natural, and Buster loses there", async () => {
    const events: RoundEvent[] = [];
    const res = await playRound({
      ruleset: base(),
      shoe: new ScriptedShoe(base(), [c(11, H), c(0, S), c(11, H), c(12, D)]) as unknown as Shoe,
      strategy: stander,
      betUnits: 1,
      unitDollars: 1,
      sideBets: [
        { bet: "lucky-ladies", stake: 1 },
        { bet: "buster", stake: 1 },
      ],
      events: (e) => events.push(e),
    });
    const side = events.filter((e) => e.kind === "sidebet-settled");
    expect(side[0]).toMatchObject({ bet: "lucky-ladies", pays: 1000, net: 1000 });
    expect(side[1]).toMatchObject({ bet: "buster", won: false, net: -1 });
    expect(res.net).toBe(1000 - 1 - 1); // ladies 1000, buster lost, main lost to the natural
  });

  it("pays Buster by the dealer's busted card count", async () => {
    const events: RoundEvent[] = [];
    await playRound({
      ruleset: base(),
      shoe: new ScriptedShoe(base(), [c(9, S), c(6, D), c(9, H), c(8, C), c(6, S)]) as unknown as Shoe,
      strategy: stander,
      betUnits: 1,
      unitDollars: 1,
      sideBets: [{ bet: "buster", stake: 3 }],
      events: (e) => events.push(e),
    });
    const sb = events.find((e) => e.kind === "sidebet-settled");
    expect(sb).toMatchObject({ bet: "buster", tier: "bust with 3-4 cards", pays: 2, net: 6 });
  });

  it("the dealer completes the hand when a Buster bet rides, even on a player natural", async () => {
    const events: RoundEvent[] = [];
    const res = await playRound({
      ruleset: base(),
      shoe: new ScriptedShoe(base(), [c(0, S), c(5, D), c(12, S), c(4, C), c(9, H)]) as unknown as Shoe,
      strategy: stander,
      betUnits: 1,
      unitDollars: 1,
      sideBets: [{ bet: "buster", stake: 1 }],
      events: (e) => events.push(e),
    });
    // player natural (A+K); dealer completes 5+4 -> hits 9 -> 18, no bust
    const dealerHits = events.filter((e) => e.kind === "card" && e.to === "dealer" && e.role === "hit");
    expect(dealerHits.length).toBe(1);
    const sb = events.find((e) => e.kind === "sidebet-settled");
    expect(sb).toMatchObject({ bet: "buster", won: false, net: -1 });
    expect(res.net).toBe(1.5 - 1); // natural 3:2, buster lost
  });

  it("the dealer completes even when every player line busts", async () => {
    const events: RoundEvent[] = [];
    const res = await playRound({
      ruleset: base(),
      shoe: new ScriptedShoe(base(), [c(9, S), c(6, D), c(6, H), c(8, C), c(9, D), c(6, S)]) as unknown as Shoe,
      strategy: hitter,
      betUnits: 1,
      unitDollars: 1,
      sideBets: [{ bet: "buster", stake: 1 }],
      events: (e) => events.push(e),
    });
    // player 17 hits a ten -> bust; dealer 7+9 = 16 -> hits a seven -> bust with 3 cards
    const sb = events.find((e) => e.kind === "sidebet-settled");
    expect(sb).toMatchObject({ bet: "buster", won: true, pays: 2 });
    expect(res.net).toBe(-1 + 2); // main lost, buster paid 2
  });

  it("no side bets: no events, no drift (the regression guard)", async () => {
    const events: RoundEvent[] = [];
    const res = await playRound({
      ruleset: base(),
      shoe: new ScriptedShoe(base(), [c(9, S), c(6, D), c(9, H), c(9, C), c(6, S)]) as unknown as Shoe,
      strategy: stander,
      betUnits: 1,
      unitDollars: 1,
      events: (e) => events.push(e),
    });
    expect(events.some((e) => e.kind === "sidebet-settled")).toBe(false);
    expect(res.net).toBe(1); // 19 v dealer bust with 3 cards: main win
  });
});

describe("the announcement map", () => {
  it("phrases side-bet settlement for speech and captions, never empty", () => {
    const win = phraseFor({ kind: "sidebet-settled", index: 0, bet: "lucky-lucky", tier: "suited 777", won: true, pays: 200, stake: 1, net: 200 });
    const loss = phraseFor({ kind: "sidebet-settled", index: 1, bet: "over13", tier: "loss", won: false, pays: 0, stake: 1, net: -1 });
    expect(win).toContain("Trio Twenty-One"); // the felt speaks the in-house name (ruled 2026-11-07)
    expect(win).toContain("200");
    expect(loss).toContain("Over 13");
    expect(loss.length).toBeGreaterThan(5);
  });
});

describe("the felt pay tables (2026-11-06)", () => {
  it("pin the tables the felt prints — a drift breaks here before it lies to the player", () => {
    expect(paytableFor("perfect-pairs")).toEqual([
      { tier: "perfect pair", short: "PERFECT PAIR", pays: 25 },
      { tier: "any other pair", short: "OTHER PAIR", pays: 10 },
    ]);
    expect(paytableFor("lucky-ladies")).toEqual([
      { tier: "queen of hearts pair with dealer blackjack", short: "Q♥ PAIR + BJ", pays: 1000 },
      { tier: "queen of hearts pair", short: "Q♥ PAIR", pays: 125 },
      { tier: "matched 20", short: "MATCHED 20", pays: 19 },
      { tier: "suited 20", short: "SUITED 20", pays: 9 },
      { tier: "unsuited 20", short: "ANY 20", pays: 4 },
    ]);
    expect(paytableFor("buster")).toEqual([
      { tier: "bust with 8+ cards", short: "BUST 8+ CARDS", pays: 250 },
      { tier: "bust with 7 cards", short: "BUST 7 CARDS", pays: 50 },
      { tier: "bust with 6 cards", short: "BUST 6 CARDS", pays: 12 },
      { tier: "bust with 5 cards", short: "BUST 5 CARDS", pays: 4 },
      { tier: "bust with 3-4 cards", short: "BUST 3-4", pays: 2 },
    ]);
  });
  it("every bet prints a table, best tier first, all pays positive", () => {
    for (const id of SIDE_BET_IDS) {
      const t = paytableFor(id);
      expect(t.length).toBeGreaterThan(0);
      for (const row of t) expect(row.pays).toBeGreaterThan(0);
      expect(t[0]!.pays).toBe(Math.max(...t.map((r) => r.pays)));
    }
  });
});

describe("the rules-window prose (2026-11-13)", () => {
  it("every bet carries its how in the operator's ruled voice", () => {
    for (const id of SIDE_BET_IDS) {
      expect(SIDE_BETS[id].how.length).toBeGreaterThan(0);
      expect(SIDE_BETS[id].how.startsWith("This side bet")).toBe(true);
    }
  });

  it("the confusion law: every trio bet names the dealer's up-card", () => {
    expect(SIDE_BETS["lucky-lucky"].how).toContain("dealer's up-card");
    expect(SIDE_BETS["twenty-one-plus-three"].how).toContain("dealer's up-card");
    expect(SIDE_BETS["match-the-dealer"].how).toContain("dealer's up-card");
  });

  it("the ace laws ride the right bets — the operator's ruled strings, pinned verbatim", () => {
    expect(SIDE_BETS.over13.how).toBe("This side bet pays 1:1 if your first two cards total above 13.  Aces always count as 1 for this side bet.");
    expect(SIDE_BETS.under13.how).toBe("This side bet pays 1:1 if your first two cards total below 13.  Aces always count as 1 for this side bet.");
    expect(SIDE_BETS["lucky-lucky"].how).toBe(
      "This side bet pays if your first two cards and the dealer's up-card make one of the designated hands.  Aces count as 1 or 11 for this side bet.",
    );
    expect(SIDE_BETS["twenty-one-plus-three"].how).toBe(
      "This side bet pays if your first two cards and the dealer's up-card make one of the designated hands.",
    );
  });
});
