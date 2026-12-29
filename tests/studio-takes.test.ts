/**
 * The studio takes' battery: every take compiles and runs through the
 * dry-run harness — the scripted dramas produce their expected beats, and
 * the failures name the take loudly.
 */
import { describe, it, expect } from "vitest";
import { runTake } from "../src/studio/dry-run.ts";
import {
  ALL_TAKES,
  ALWAYS_DOUBLE,
  HOT_SHOE_NATURALS,
  DEALER_STREAK,
  SP21_TOUGH_PLAYS,
  I18_TOP_FIVE,
} from "../src/studio/takes.ts";
import { compileTake } from "../src/studio/compile.ts";

describe("the demo takes, dry-run through the real resolver", () => {
  it("always-double: ten hands, ten doubles into 21, ten wins against a dealer 20", async () => {
    const report = await runTake(ALWAYS_DOUBLE);
    expect(report.ok).toBe(true);
    expect(report.hands).toHaveLength(10);
    for (const hand of report.hands) {
      expect(hand.outcome).toBe("win");
      expect(hand.net).toBeGreaterThan(0); // a doubled $5 lands $10
      expect(hand.transcript.some((l) => l.includes("21!"))).toBe(true); // "21!" — the player-twenty-one line (5a voice)
      expect(hand.transcript.some((l) => l.includes("double down"))).toBe(true);
    }
    // the compiler planned every dealer finish at exactly 20
    for (const plan of compileTake(ALWAYS_DOUBLE).hands) expect(plan.dealerFinal).toBe(20);
    // the running count sinks — 24 ten-values leave the shoe; the HUD begging for the minimum is the gag's background beat
    expect(report.hands[9]!.rc).toBeLessThan(report.hands[0]!.rc);
    expect(report.totalNet).toBe(100); // ten doubles, ten $5 wins
  }, 30_000);

  it("hot-shoe-naturals: the boot shoe opens at TC +6 and pays two naturals", async () => {
    const report = await runTake(HOT_SHOE_NATURALS);
    expect(report.ok).toBe(true);
    expect(report.openingTc).toBeGreaterThanOrEqual(6); // the forced count survived the ceremony (and floored-TC overshoot is legal)
    expect(report.hands).toHaveLength(2);
    for (const hand of report.hands) {
      expect(hand.outcome).toBe("blackjack");
      expect(hand.net).toBe(37.5); // a $25 natural at 3:2
    }
  }, 30_000);

  it("dealer-streak: three stands, three dealer 21s, three losses", async () => {
    const report = await runTake(DEALER_STREAK);
    expect(report.ok).toBe(true);
    expect(report.hands).toHaveLength(3);
    for (const hand of report.hands) {
      expect(hand.outcome).toBe("lose");
      expect(hand.net).toBe(-5);
    }
    expect(report.totalNet).toBe(-15);
  }, 30_000);

  it("sp21-tough-plays: the tough bets all land, and every one is the Book's line", async () => {
    const report = await runTake(SP21_TOUGH_PLAYS);
    expect(report.ok).toBe(true);
    expect(report.hands).toHaveLength(5);
    const [hit12, hit17, chase, multi, ladder] = report.hands as [typeof report.hands[0], typeof report.hands[0], typeof report.hands[0], typeof report.hands[0], typeof report.hands[0]];
    // 12 v 6: the Spanish chart hits every 12 — the standard-BJ stand spot included
    expect(hit12!.outcome).toBe("win");
    expect(hit12!.transcript.some((l) => l.includes("You hit"))).toBe(true);
    // 17 v A: no surrender on this felt, so the RH cell hits — into 21
    expect(hit17!.outcome).toBe("twenty-one");
    expect(hit17!.decisionTc[0]).toBe(0); // the staged count kept the counted 17 v A stand row quiet
    // 14 v 4: the 6-7-8 chase overrides the stand — hit, draw the seven, 3:2 bonus
    expect(chase!.transcript.some((l) => l.includes("six-seven-eight, mixed suits, pays three to two"))).toBe(true);
    expect(chase!.net).toBe(7.5);
    expect(chase!.decisionTc[0]).toBe(-1);
    // 5 v 2: hit to 11, then the any-number-of-cards double lands 21 on the doubled wager
    expect(multi!.transcript.filter((l) => l.includes("You double down"))).toHaveLength(1);
    expect(multi!.outcome).toBe("twenty-one");
    // 5 v 6: the redouble ladder — one double, three redoubles, sixteen bets on thirteen points
    expect(ladder!.transcript.filter((l) => l.includes("You redouble"))).toHaveLength(3);
    expect(ladder!.net).toBe(80);
    expect(ladder!.outcome).toBe("win");
    expect(report.totalNet).toBe(107.5);
  }, 30_000);

  it("i18-top-five: five hands, five staged counts — the deviations fire at their indices", async () => {
    const report = await runTake(I18_TOP_FIVE);
    expect(report.ok).toBe(true);
    // the decision-point TC the table showed at each prompt: exactly the canonical indices
    expect(report.hands.map((h) => h.decisionTc[0])).toEqual([0, 2, 3, 3, 4]);
    expect(report.hands[0]!.outcome).toBe("win"); // 16 v 10 stands into a dealer bust
    expect(report.hands[1]!.outcome).toBe("win");
    expect(report.hands[2]!.outcome).toBe("win");
    // insurance at +3: taken, the dealer turns a natural, the hedge washes the round to zero
    const insurance = report.hands[3]!;
    expect(insurance.transcript.some((l) => l.includes("Insurance taken"))).toBe(true);
    expect(insurance.transcript.some((l) => l.includes("Insurance pays 25"))).toBe(true);
    expect(insurance.net).toBe(0);
    expect(report.hands[4]!.outcome).toBe("win"); // 15 v 10 stands at +4
    expect(report.totalNet).toBe(100);
  }, 30_000);

  it("every registered take compiles and dry-runs clean — the registry never rots", async () => {
    for (const take of ALL_TAKES) {
      const report = await runTake(take);
      expect(report.ok, `${take.id}: ${report.hands.flatMap((h) => h.problems).join("; ")}`).toBe(true);
    }
  }, 60_000);
});
