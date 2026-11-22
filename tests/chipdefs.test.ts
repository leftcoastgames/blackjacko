/**
 * The chip table's pure-law battery: the color-up solver's exactness on the
 * half-dollar grid, the half-dollar rule, the splittable-loss halves, the
 * no-minting break guard, and money formatting. All headless — the felt
 * and the solver share this one truth.
 */
import { describe, it, expect } from "vitest";
import {
  DENOMS,
  breakdown,
  breaksEvenly,
  denomOf,
  exactChange,
  formatMoney,
  sameMoney,
  splittable,
  sumChips,
} from "../src/ui/chips/defs.ts";
import { mintGuaranteeFor } from "../src/core/promos.ts";
import type { Sp21Bonus } from "../src/core/hand.ts";

describe("the color-up solver", () => {
  it("breaks the classic casino amounts to their minimal chips", () => {
    expect(breakdown(200)).toEqual([100, 100]);
    expect(breakdown(125)).toEqual([100, 25]);
    expect(breakdown(30)).toEqual([25, 5]);
    expect(breakdown(5000)).toEqual([5000]);
    expect(breakdown(21)).toEqual([5, 5, 5, 5, 1]);
    expect(breakdown(10001)).toEqual([10000, 1]);
    expect(breakdown(1)).toEqual([1]);
    expect(breakdown(0)).toEqual([]);
  });

  it("pays half-dollars with the piece — exact on the half grid", () => {
    expect(breakdown(7.5)).toEqual([5, 2.5]);
    expect(breakdown(2.5)).toEqual([2.5]);
    expect(breakdown(0.5)).toEqual([0.5]);
    expect(breakdown(12.5)).toEqual([5, 5, 2.5]);
    expect(breakdown(37.5)).toEqual([25, 5, 5, 2.5]);
    expect(breakdown(22.5)).toEqual([5, 5, 5, 5, 2.5]);
  });

  it("pays whole dollars whole — pinks only serve their own value", () => {
    expect(breakdown(3)).toEqual([2.5, 0.5]);
    expect(breakdown(4)).toEqual([2.5, 1, 0.5]);
    expect(breakdown(8)).toEqual([5, 2.5, 0.5]);
    expect(breakdown(6)).toEqual([5, 1]);
  });

  it("is exact for every payable half-grid value a hand can ever produce", () => {
    for (let cents = 250; cents <= 100000; cents += 50) {
      const v = cents / 100;
      const chips = breakdown(v);
      expect(sumChips(chips), `breakdown(${v}) must sum back`).toBe(v);
      expect(chips.length, `breakdown(${v}) must not be empty`).toBeGreaterThan(0);
    }
  });

  it("pays out at the highest denomination with the fewest chips", () => {
    expect(breakdown(10000).length).toBe(1);
    expect(breakdown(250)).toEqual([100, 100, 25, 25]);
    expect(breakdown(750)).toEqual([500, 100, 100, 25, 25]);
  });

  it("pays every half-grid amount exactly — the piece ends the ladder", () => {
    expect(breakdown(0.5)).toEqual([0.5]);
    expect(breakdown(1.5)).toEqual([1, 0.5]);
    expect(breakdown(3.5)).toEqual([2.5, 1]);
    expect(exactChange(0.5)).toBe(true);
    expect(exactChange(1.5)).toBe(true);
    expect(exactChange(3.5)).toBe(true);
  });

  it("caps below a denomination for make-change, still exactly", () => {
    expect(breakdown(25, 25)).toEqual([5, 5, 5, 5, 5]);
    expect(breakdown(100, 100)).toEqual([25, 25, 25, 25]);
    expect(sumChips(breakdown(5, 5))).toBe(5);
  });
});

describe("the break-even guard", () => {
  it("lets every chip and the piece break evenly — the half makes all change possible", () => {
    for (const d of DENOMS) {
      expect(breaksEvenly(d.value), `${d.name} breaks evenly`).toBe(true);
    }
    expect(breaksEvenly(0.5), "the piece is the floor — nothing smaller to break into").toBe(false);
  });
});

describe("the splittable-loss solver", () => {
  it("splits a surrender's pile into kept and flown halves", () => {
    const { kept, lostChips } = splittable(25, 12.5);
    expect(sumChips(kept)).toBe(12.5);
    expect(sumChips(lostChips)).toBe(12.5);
  });

  it("splits a rescue's doubled pile at the original stake", () => {
    const { kept, lostChips } = splittable(50, 25);
    expect(sumChips(kept)).toBe(25);
    expect(sumChips(lostChips)).toBe(25);
  });

  it("handles the odd-dollar surrenders without losing a cent", () => {
    for (const stake of [5, 10, 15, 25, 12.5, 7.5]) {
      const { kept, lostChips } = splittable(stake, stake / 2);
      expect(sumChips(kept) + sumChips(lostChips)).toBe(stake);
    }
  });

  it("clamps a nonsense loss into a full-loss pile", () => {
    const { kept, lostChips } = splittable(25, 100);
    expect(kept).toEqual([]);
    expect(sumChips(lostChips)).toBe(25);
  });
});

describe("the denomination table", () => {
  it("carries all ten houses from white to gold", () => {
    expect(DENOMS.map((d) => d.value)).toEqual([1, 2.5, 5, 25, 100, 500, 1000, 2500, 5000, 10000]);
    for (const d of DENOMS) {
      expect(d.body).toMatch(/^#[0-9a-f]{6}$/);
      expect(d.spot).toMatch(/^#[0-9a-f]{6}$/);
      expect(d.name.length).toBeGreaterThan(0);
    }
  });

  it("looks up denominations on the half grid and floors to the white", () => {
    expect(denomOf(25).name).toBe("green");
    expect(denomOf(2.5).name).toBe("pink");
    expect(denomOf(10000).name).toBe("gold");
    expect(denomOf(777).name).toBe("white");
  });
});

describe("money formatting", () => {
  it("phrases dollars the way the felt reads them", () => {
    expect(formatMoney(200)).toBe("$200");
    expect(formatMoney(12.5)).toBe("$12.50");
    expect(formatMoney(10000)).toBe("$10,000");
    expect(formatMoney(7.5)).toBe("$7.50");
    expect(formatMoney(1250)).toBe("$1,250");
  });

  it("compares money on the half grid by bucket, tolerating float dust", () => {
    expect(sameMoney(2.5, 2.5)).toBe(true);
    expect(sameMoney(2.5, 2.5 + 1e-12)).toBe(true);
    expect(sameMoney(25, 24.999)).toBe(true);
    expect(sameMoney(25, 24.4)).toBe(false);
    expect(sameMoney(7.5, 7.5)).toBe(true);
  });
});

describe("the mint guarantee (ruled 2026-11-21)", () => {
  it("blackjacks and bonus pays are guaranteed — a plain draw-to-21 rolls like any win", () => {
    expect(mintGuaranteeFor("blackjack", undefined)).toBe(true); // the natural
    expect(mintGuaranteeFor("super-bonus", undefined)).toBe(true); // the suited sevens — the biggest pay in the game
    expect(mintGuaranteeFor("twenty-one", "7-7-7 suited" as unknown as Sp21Bonus)).toBe(true); // a bonus-carried 21
    expect(mintGuaranteeFor("twenty-one", undefined)).toBe(false); // the ruling: a plain draw-to-21 rolls
    expect(mintGuaranteeFor("win", undefined)).toBe(false);
    expect(mintGuaranteeFor("push", undefined)).toBe(false);
    expect(mintGuaranteeFor("lose", undefined)).toBe(false);
  });
});
