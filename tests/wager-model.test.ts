/**
 * The wager model's law (WCAG 2.5.7's engine room): every denomination stages
 * virtually against the spendable budget — the cage breaks larger chips at
 * commit — nothing stages past the budget, and the place guard reads the
 * table's stakes exactly.
 */
import { describe, it, expect } from "vitest";
import {
  availableTotal,
  catalogue,
  clearStaged,
  initialWagerState,
  placeGuard,
  stagedTotal,
  stageChip,
  unstageChip,
} from "../src/ui/wager-model.ts";
import { stakeRecapPhrases } from "../src/ui/announcements.ts";

describe("stakeRecapPhrases — the workflow's step 0 (ruled 2026-11-12)", () => {
  it("empty table speaks nothing", () => {
    expect(stakeRecapPhrases({ main: 0, mainPromos: [], sides: [0, 0] })).toEqual([]);
  });

  it("a standing main names itself, and its promo clauses are conditional", () => {
    expect(stakeRecapPhrases({ main: 50, mainPromos: [], sides: [0, 0] })).toEqual(["Your current stake is $50."]);
    expect(stakeRecapPhrases({ main: 50, mainPromos: ["Hot Hand I"], sides: [0, 0] })).toEqual([
      "Your current stake is $50.",
      "It includes the promo chip Hot Hand I.",
    ]);
    expect(stakeRecapPhrases({ main: 50, mainPromos: ["Hot Hand I", "Mulligan II"], sides: [0, 0] })[1]).toBe(
      "It includes the promo chips Hot Hand I and Mulligan II.",
    );
  });

  it("side stakes speak alone or alongside the main", () => {
    expect(stakeRecapPhrases({ main: 0, mainPromos: [], sides: [5, 0] })).toEqual(["Your side bet stake is $5."]);
    expect(stakeRecapPhrases({ main: 0, mainPromos: [], sides: [5, 2.5] })).toEqual(["Your side bet stakes are $5 and $2.50."]);
    const both = stakeRecapPhrases({ main: 100, mainPromos: [], sides: [5, 2.5] });
    expect(both).toHaveLength(2);
    expect(both[1]).toBe("Your side bet stakes are $5 and $2.50.");
  });
});

/** The boot rack: forty reds, exactly Corey's buy-in. */
const BOOT_POOL = Array.from({ length: 40 }, () => 5);

describe("wager model — staging arithmetic", () => {
  it("the catalogue lists the whole ladder against the boot budget", () => {
    const m = initialWagerState(BOOT_POOL);
    expect(catalogue(m).map((e) => e.denom)).toEqual([10000, 5000, 2500, 1000, 500, 100, 25, 5, 2.5, 1, 0.5]);
    expect(availableTotal(m)).toBe(200);
    expect(stagedTotal(m)).toBe(0);
  });

  it("staging draws the budget down and unstaging returns it", () => {
    let m = initialWagerState(BOOT_POOL);
    m = stageChip(m, 5);
    m = stageChip(m, 5);
    m = stageChip(m, 5);
    expect(stagedTotal(m)).toBe(15);
    expect(availableTotal(m)).toBe(185);
    m = unstageChip(m, 5);
    expect(stagedTotal(m)).toBe(10);
    expect(availableTotal(m)).toBe(190);
  });

  it("staging smaller than the rack holds is virtual — the cage makes the change at commit", () => {
    const m = initialWagerState([25]); // one black chip, no small chips at all
    const staged = stageChip(stageChip(stageChip(m, 1), 1), 1);
    expect(stagedTotal(staged)).toBe(3); // three $1s staged from a rack that holds none
    expect(availableTotal(staged)).toBe(22);
  });

  it("staging past the budget is a no-op", () => {
    const m = initialWagerState([25]);
    const staged = stageChip(stageChip(stageChip(stageChip(m, 25), 1), 1), 1);
    expect(stagedTotal(staged)).toBe(25); // the $25 stages; the three $1s bounce off the budget
    expect(stagedTotal(stageChip(staged, 25))).toBe(25); // over budget — nothing moved
  });

  it("clearStaged empties the stage against the unchanged budget", () => {
    let m = initialWagerState(BOOT_POOL);
    m = stageChip(m, 5);
    m = stageChip(m, 5);
    m = clearStaged(m);
    expect(stagedTotal(m)).toBe(0);
    expect(availableTotal(m)).toBe(200);
  });

  it("the catalogue is the whole ladder, high first — the piece last", () => {
    const m = initialWagerState([25, 0.5, 5, 1, 1, 100]);
    expect(catalogue(m).map((e) => e.denom)).toEqual([10000, 5000, 2500, 1000, 500, 100, 25, 5, 2.5, 1, 0.5]);
  });
});

describe("wager model — the place guard", () => {
  it("a staged $15 clears Corey's $1–$25 table", () => {
    let m = initialWagerState(BOOT_POOL);
    for (let i = 0; i < 3; i++) m = stageChip(m, 5);
    expect(placeGuard(m, 1, 25)).toEqual({ ok: true });
  });

  it("nothing staged is refused with a reason", () => {
    const m = initialWagerState(BOOT_POOL);
    expect(placeGuard(m, 1, 25).ok).toBe(false);
    expect(placeGuard(m, 1, 25).reason).toMatch(/nothing staged/i);
  });

  it("under the minimum and over the maximum both speak the table's number", () => {
    let thin = initialWagerState([5, 5, 5]);
    thin = stageChip(thin, 5);
    expect(placeGuard(thin, 10, 500).reason).toMatch(/table minimum/i);
    let fat = initialWagerState(BOOT_POOL);
    for (let i = 0; i < 6; i++) fat = stageChip(fat, 5);
    expect(placeGuard(fat, 1, 25).reason).toMatch(/table maximum/i);
  });
});
