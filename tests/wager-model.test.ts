/**
 * The wager model's law (WCAG 2.5.7's engine room): staging moves chips out
 * of the spendable pool and back, nothing stages what the pool cannot cover,
 * and the place guard reads the table's stakes exactly.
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

/** The boot rack: forty reds, exactly Corey's buy-in. */
const BOOT_POOL = Array.from({ length: 40 }, () => 5);

describe("wager model — staging arithmetic", () => {
  it("the boot pool catalogues as forty $5 chips and nothing else", () => {
    const m = initialWagerState(BOOT_POOL);
    expect(catalogue(m)).toEqual([{ denom: 5, count: 40 }]);
    expect(availableTotal(m)).toBe(200);
    expect(stagedTotal(m)).toBe(0);
  });

  it("staging pulls from the pool and unstaging returns it", () => {
    let m = initialWagerState(BOOT_POOL);
    m = stageChip(m, 5);
    m = stageChip(m, 5);
    m = stageChip(m, 5);
    expect(stagedTotal(m)).toBe(15);
    expect(availableTotal(m)).toBe(185);
    expect(catalogue(m)).toEqual([{ denom: 5, count: 37 }]);
    m = unstageChip(m, 5);
    expect(stagedTotal(m)).toBe(10);
    expect(availableTotal(m)).toBe(190);
  });

  it("staging a chip the pool cannot cover is a no-op", () => {
    const m = initialWagerState([5, 5, 25]);
    const staged = stageChip(m, 100);
    expect(staged).toBe(m); // same state — nothing moved
    const stagedTwice = stageChip(stageChip(m, 5), 5);
    const gone = stageChip(stagedTwice, 5);
    expect(stagedTotal(gone)).toBe(10); // only the two that existed
  });

  it("clearStaged returns every staged chip to the pool", () => {
    let m = initialWagerState(BOOT_POOL);
    m = stageChip(m, 5);
    m = stageChip(m, 5);
    m = clearStaged(m);
    expect(stagedTotal(m)).toBe(0);
    expect(availableTotal(m)).toBe(200);
  });

  it("mixed denominations catalogue high first — pieces ride along", () => {
    const m = initialWagerState([25, 0.5, 5, 1, 1, 100]);
    expect(catalogue(m).map((e) => e.denom)).toEqual([100, 25, 5, 1, 0.5]);
    expect(catalogue(m).find((e) => e.denom === 1)?.count).toBe(2);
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
