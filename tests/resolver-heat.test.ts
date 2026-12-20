/**
 * The heat table rules' mechanics (E22), pinned round-by-round on a scripted
 * shoe: Push 22's friendly push (and Push Power's push-to-win), ENHC's no-hole
 * flow, the shill's pre-hit burn, the collection fee riding the round net,
 * and the redouble through the mulligan interrupt (the operator's repro).
 */
import { describe, expect, it } from "vitest";
import { playRound, type RoundEvent } from "../src/core/resolver.ts";
import { Shoe } from "../src/core/shoe.ts";
import { blackjackRuleset, spanish21Ruleset, type Ruleset } from "../src/core/rules.ts";
import { mulberry32 } from "../src/core/rng.ts";
import { makeCard, RANK_IDX } from "../src/core/card.ts";
import type { PromoChip } from "../src/core/promos.ts";
import type { Action, Strategy } from "../src/core/strategy/view.ts";

const { ace, five, six, seven, nine, ten } = RANK_IDX;
const { two, three, four } = { two: 1, three: 2, four: 3 };

/** A shoe whose next cards are the script; the real shuffled shoe takes over when it runs dry. */
class ScriptedShoe extends Shoe {
  private readonly script: number[];
  constructor(ruleset: Ruleset, script: number[]) {
    super(ruleset, mulberry32(1));
    this.script = [...script];
  }
  /** The script deals first — the real shoe only when the script is spent. */
  override deal(): number {
    const c = this.script.shift();
    return c !== undefined ? c : super.deal();
  }
}

/** Card helper: rank idx, spades. */
const c = (rank: number): number => makeCard(rank, 0);

/** The stand-only strategy that declines every hedge. */
const STAND: Strategy = { play: async (): Promise<Action> => "S", insurance: async () => false };

/** Run one scripted round and return its net, events, and the shoe (for dealt-count assertions). */
async function round(ruleset: Ruleset, script: number[], strategy: Strategy = STAND, promos?: Parameters<typeof playRound>[0]["promos"]) {
  const events: RoundEvent[] = [];
  const shoe = new ScriptedShoe(ruleset, script);
  const result = await playRound({ ruleset, shoe, strategy, betUnits: 1, unitDollars: 25, events: (e) => events.push(e), promos });
  return { net: result.net, events, shoe };
}

describe("European Rules — ENHC (E22)", () => {
  const enhc = () => blackjackRuleset({ noHoleCard: true, peek: false });

  it("deals no hole card — the dealer second card arrives after the player acts", async () => {
    // player 19 stands; dealer A + 9 + ... draws out
    const res = await round(enhc(), [c(nine), c(ace), c(ten), c(nine), c(ten)]);
    const decision = res.events.findIndex((e) => e.kind === "decision");
    const second = res.events.findIndex((e) => e.kind === "card" && e.to === "dealer" && e.role === "hole");
    expect(decision).toBeGreaterThanOrEqual(0);
    expect(second).toBeGreaterThan(decision);
    expect(res.events.some((e) => e.kind === "hole-revealed")).toBe(false);
  });

  it("takes a doubled wager in full against a dealer natural", async () => {
    // player 5+6=11 doubles (draws 9 → 20); dealer A then 10 — the natural takes both bets
    const dbl: Strategy = { play: async (v): Promise<Action> => (v.cardCount === 2 ? "D" : "S"), insurance: async () => false };
    const res = await round(enhc(), [c(five), c(ace), c(six), c(nine), c(ten)], dbl);
    expect(res.net).toBe(-2); // the full doubled line, not the US peek's protected -1
    expect(res.events.some((e) => e.kind === "dealer-blackjack")).toBe(false); // no peek beat announces it early
  });

  it("pushes a player natural against a dealer natural, pays it otherwise", async () => {
    const push = await round(enhc(), [c(ace), c(ace), c(ten), c(ten)]);
    expect(push.net).toBe(0);
    const paid = await round(enhc(), [c(ace), c(ace), c(ten), c(nine)]); // dealer A+9 draws 10 → 19... below 21
    expect(paid.net).toBe(1.5); // the natural pays 3:2 at the dealer's second card
  });

  it("settles a taken insurance at the dealer second card — pay on the natural, lose on the clean ace", async () => {
    const insure: Strategy = { play: async (): Promise<Action> => "S", insurance: async () => true };
    const won = await round(enhc(), [c(nine), c(ace), c(ten), c(ten)], insure);
    expect(won.net).toBe(0); // line -1, hedge +1 (0.5 at 2:1)
    const lost = await round(enhc(), [c(nine), c(ace), c(ten), c(six)], insure); // dealer A+6 = soft 17, stands
    expect(lost.net).toBe(0.5); // line +1 (19 beats 17), hedge -0.5
  });

  it("lets the dealer take no second card when every line busted", async () => {
    // player 10+6 hits a 10 — bust; the dealer never touches a card
    const hit: Strategy = { play: async (v): Promise<Action> => (v.total >= 17 ? "S" : "H"), insurance: async () => false };
    const res = await round(enhc(), [c(ten), c(six), c(six), c(ten)], hit);
    expect(res.net).toBe(-1);
    expect(res.shoe.dealtCount()).toBe(0); // the scripted queue covered everything — the real shoe never dealt
  });
});

describe("Company at Third Base — the shill burn (E22)", () => {
  it("burns one extra unseen, uncounted card before every player-requested draw", async () => {
    // player 10+6 hits a ten and busts in both worlds; the shill's burn eats the first ten
    const hit: Strategy = { play: async (v): Promise<Action> => (v.total >= 17 ? "S" : "H"), insurance: async () => false };
    const script = [c(ten), c(six), c(six), c(ten), c(ten), c(ten)];
    const plain = await round(blackjackRuleset({}), script, hit);
    expect(plain.net).toBe(-1);
    expect(plain.shoe.dealtCount()).toBe(0); // the script covered the plain round exactly
    const shill = await round(blackjackRuleset({ shillBurn: true }), script, hit);
    expect(shill.net).toBe(-1); // the settlement is unchanged — the burn is not at risk
    expect(shill.events.filter((e) => e.kind === "burn").length).toBe(1);
    expect(shill.shoe.count.runningCount()).toBe(-1); // three tens seen, two sixes: a counted burn would read -2
  });
});

describe("California Rules — the collection (E22)", () => {
  it("rides the round net — a push becomes a loss of the fee", async () => {
    // player 19 vs dealer 19 — a push that costs a dollar
    const res = await round(blackjackRuleset({ collectionPerHand: 1 }), [c(nine), c(nine), c(ten), c(ten), c(nine)]);
    expect(res.net).toBeCloseTo(-1 / 25, 10);
  });
});

describe("the scratch event log (debug)", () => {
  it("logs every event of the operator's repro round", async () => {
    const sp21 = spanish21Ruleset({ redoubleMax: 3, s17: true, rescue: true });
    const chip: PromoChip = { id: "mulligan-1", denom: 1 };
    const script: Action[] = ["D", "S", "REDOUBLE", "S", "S"];
    const strat: Strategy = {
      play: async (v): Promise<Action> => {
        const answer = script.shift() ?? "S";
        console.log("[scratch] play →", answer, "| doubled:", v.doubled, "canRedouble:", v.canRedouble, "total:", v.total);
        return answer;
      },
      insurance: async () => false,
    };
    const events: RoundEvent[] = [];
    const shoe = new ScriptedShoe(sp21, [c(two), c(nine), c(four), c(seven), c(six), c(three), c(six)]);
    const result = await playRound({
      ruleset: sp21,
      shoe,
      strategy: strat,
      betUnits: 1,
      unitDollars: 25,
      promos: { lines: [[chip]], field: [chip], lostLastHand: false },
      events: (e) => {
        events.push(e);
        if (e.kind === "decision" || e.kind === "line-settled" || e.kind === "mulligan-offer") console.log("[scratch] event:", JSON.stringify(e));
      },
    });
    console.log("[scratch] net:", result.net, "| doubles:", events.filter((e) => e.kind === "card" && e.role === "double").length);
  });
});

describe("redouble through the mulligan interrupt (the operator's repro)", () => {
  it("a doubled hand landing below 21 keeps its redouble after the mulligan offer", async () => {
    // SP21: player 2+4 = 6 doubles (draws 6 → 12); the mulligan offer fires and declines;
    // the post-double prompt answers REDOUBLE (draws 3 → 15), the second offer declines, the hand stands.
    // dealer seven+nine draws a six into 22 — the doubled-twice line wins at four times the stake.
    const sp21 = spanish21Ruleset({ redoubleMax: 3, s17: true, rescue: true });
    const chip: PromoChip = { id: "mulligan-1", denom: 1 };
    const script: Action[] = ["S", "D", "S", "REDOUBLE", "S", "S"]; // the pre-decision offer, the double, the landing offer, the redouble, the second offer, the stand
    const strat: Strategy = {
      play: async (_v): Promise<Action> => script.shift() ?? "S",
      insurance: async () => false,
    };
    const events: RoundEvent[] = [];
    const shoe = new ScriptedShoe(sp21, [c(two), c(nine), c(four), c(seven), c(six), c(three), c(six)]);
    const result = await playRound({
      ruleset: sp21,
      shoe,
      strategy: strat,
      betUnits: 1,
      unitDollars: 25,
      promos: { lines: [[chip]], field: [chip], lostLastHand: false },
      events: (e) => events.push(e),
    });
    const doubles = events.filter((e) => e.kind === "card" && e.to === "player" && e.role === "double").length;
    expect(doubles).toBe(2); // the redouble drew — the doubled wager rides at twice the stake
    expect(result.net).toBe(4); // the doubled-twice line wins at four times the stake
  });
});

describe("Push 22 (E22)", () => {
  it("pushes standing lines on a dealer 22 and still pays the Buster side bet", async () => {
    // player 19 stands; dealer 6 + 10 + 6 = 22
    const script = [c(nine), c(six), c(ten), c(ten), c(six)];
    const plain = await round(blackjackRuleset({ push22: false }), script);
    expect(plain.net).toBe(1); // the 22 is a bust without the placard
    const p22 = await round(blackjackRuleset({ push22: true }), script);
    expect(p22.net).toBe(0);
    expect(p22.events.some((e) => e.kind === "line-settled" && e.outcome === "push")).toBe(true);
    expect(p22.events.some((e) => e.kind === "dealer-busted")).toBe(true); // the raw read: 22 > 21
  });

  it("lets a 23 bust as normal", async () => {
    // dealer 6 + 10 + 7 = 23
    const res = await round(blackjackRuleset({ push22: true }), [c(nine), c(six), c(ten), c(ten), c(seven)]);
    expect(res.net).toBe(1);
  });

  it("lets a staked Push Power convert the friendly push right back to a win", async () => {
    const chip: PromoChip = { id: "push-power", denom: 5 };
    const res = await round(
      blackjackRuleset({ push22: true }),
      [c(nine), c(six), c(ten), c(ten), c(six)],
      STAND,
      { lines: [[chip]], field: [chip], lostLastHand: false },
    );
    expect(res.net).toBe(1);
    expect(res.events.some((e) => e.kind === "line-settled" && e.promo?.pushConverted)).toBe(true);
  });
});