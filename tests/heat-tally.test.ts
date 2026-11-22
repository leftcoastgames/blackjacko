/**
 * The felt's heat auditor (E22): the three-way classification — basic-safe,
 * the index deviation, the loud at-index reads, and the visible blunders —
 * through injected judges, plus the insurance split and the round reset.
 */
import { describe, expect, it } from "vitest";
import { HeatTally } from "../src/ui/heat-tally.ts";
import { blackjackRuleset } from "../src/core/rules.ts";
import type { Action, InsuranceView, PlayerView } from "../src/core/strategy/view.ts";

/** A scripted judge: every play answers one action, every hedge one verdict. */
function fakeJudge(play: Action, insurance = false) {
  return { play: (_v: PlayerView): Action => play, insurance: (_v: InsuranceView): boolean => insurance };
}

/** A stand-in view carrying the fields the classification reads. */
function view(over: Partial<PlayerView> = {}): PlayerView {
  return {
    ruleset: blackjackRuleset({}),
    line: 0,
    cards: [36, 36], // two tens
    total: 20,
    soft: false,
    cardCount: 2,
    doubled: false,
    doubles: 0,
    fromSplit: false,
    splitOf: 0,
    upcard: 20,
    up: 10,
    canDouble: true,
    canRedouble: false,
    canSplit: true,
    canSurrender: false,
    canRescue: false,
    canMulligan: false,
    mulliganOffer: false,
    tc: 2,
    rawTc: 2.4,
    runningCount: 12,
    decksRemaining: 6,
    ...over,
  };
}

/** An insurance view at a given true count. */
const ins = (tc: number): InsuranceView => ({ ruleset: blackjackRuleset({}), upcard: 0, betUnits: 1, tc, rawTc: tc, playerCards: [36, 40] });

describe("the heat tally's three-way read (E22)", () => {
  it("a basic-safe play tallies nothing", () => {
    const t = new HeatTally(fakeJudge("H"), fakeJudge("H"));
    t.record(view({ total: 16 }), "H");
    expect(t.readAndReset()).toEqual({ i18Plays: 0, loudTells: 0, blunders: 0 });
  });

  it("an index deviation tallies an i18 play", () => {
    const t = new HeatTally(fakeJudge("H"), fakeJudge("S")); // the chart stands 16 v 10 at the index; the player stood too
    t.record(view({ total: 16 }), "S");
    expect(t.readAndReset()).toEqual({ i18Plays: 1, loudTells: 0, blunders: 0 });
  });

  it("a blunder tallies — neither basic nor index", () => {
    const t = new HeatTally(fakeJudge("H"), fakeJudge("S"));
    t.record(view({ total: 16 }), "D"); // the player doubled 16 v 10 — neither the chart nor the index approves
    expect(t.readAndReset()).toEqual({ i18Plays: 0, loudTells: 0, blunders: 1 });
  });

  it("the at-index ten-pair split is a loud tell, not a plain deviation", () => {
    const t = new HeatTally(fakeJudge("S"), fakeJudge("P")); // basic never splits tens; the index does
    t.record(view({ cards: [36, 36], cardCount: 2 }), "P");
    expect(t.readAndReset()).toEqual({ i18Plays: 0, loudTells: 1, blunders: 0 });
  });

  it("a non-tens pair split deviation is a plain i18 play", () => {
    const t = new HeatTally(fakeJudge("S"), fakeJudge("P")); // eights: basic splits too, so this pair only proves the non-loud path
    t.record(view({ cards: [28, 28], cardCount: 2, total: 16 }), "P");
    expect(t.readAndReset().loudTells).toBe(0);
  });

  it("readAndReset zeroes the round", () => {
    const t = new HeatTally(fakeJudge("H"), fakeJudge("S"));
    t.record(view({ total: 16 }), "D");
    expect(t.readAndReset().blunders).toBe(1);
    expect(t.readAndReset()).toEqual({ i18Plays: 0, loudTells: 0, blunders: 0 });
  });
});

describe("the insurance reads (E22)", () => {
  it("an at-index take is a loud tell", () => {
    const t = new HeatTally(fakeJudge("S", true));
    t.recordInsurance(ins(6), true); // the count says take; the player took
    expect(t.readAndReset()).toEqual({ i18Plays: 0, loudTells: 1, blunders: 0 });
  });

  it("an off-index take is a blunder — the fish hedge", () => {
    const t = new HeatTally(fakeJudge("S", true));
    t.recordInsurance(ins(0), true); // the count says decline; the player took anyway
    expect(t.readAndReset()).toEqual({ i18Plays: 0, loudTells: 0, blunders: 1 });
  });

  it("a declined hedge tallies nothing either way", () => {
    const t = new HeatTally(fakeJudge("S", false));
    t.recordInsurance(ins(6), false);
    expect(t.readAndReset()).toEqual({ i18Plays: 0, loudTells: 0, blunders: 0 });
  });
});