import { describe, expect, it } from "vitest";
import { payoutClones } from "../src/ui/chips/defs.ts";

/** The payout mirror's clone ceiling, pinned: a degenerate ratio clamps instead of minting forever (the push-22 freeze, 2026-12-22). */
describe("the payout clone count", () => {
  it("a straight win clones the block once", () => {
    expect(payoutClones(1, 5)).toBe(1);
  });

  it("a blackjack clones the block and adds the rounded fraction", () => {
    expect(payoutClones(1.5, 5)).toBe(2);
  });

  it("a zero or negative ratio mints nothing", () => {
    expect(payoutClones(0, 5)).toBe(0);
    expect(payoutClones(-1, 5)).toBe(0);
  });

  it("a degenerate ratio — the stake read as near-zero — clamps at the ceiling", () => {
    expect(payoutClones(5 / 1e-9, 5)).toBe(8);
    expect(payoutClones(Infinity, 5)).toBe(0);
    expect(payoutClones(NaN, 5)).toBe(0);
  });

  it("the fraction's rounding rides inside the same ceiling", () => {
    expect(payoutClones(7.6, 5)).toBe(8);
  });
});
