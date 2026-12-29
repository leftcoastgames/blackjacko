/**
 * The color-up's value law: matching shapes pass through, a lesser shape
 * mints the value's minimal breakdown — never a shortfall — and illegal
 * shapes are refused loudly.
 */
import { describe, expect, it } from "vitest";
import { safeShape } from "../src/ui/chips/defs.ts";

describe("safeShape — the color-up's value law", () => {
  it("the matching shape passes through untouched", () => {
    expect(safeShape([100], 100)).toEqual([100]);
    expect(safeShape([25, 5, 5, 5, 5, 5], 50)).toEqual([25, 5, 5, 5, 5, 5]);
    expect(safeShape([1, 0.5, 0.5], 2)).toEqual([1, 0.5, 0.5]);
  });

  it("a shape worth less than the stack mints the value's minimal breakdown — never a shortfall", () => {
    expect(safeShape([100], 200)).toEqual([100, 100]);
    expect(safeShape([1, 0.5, 0.5], 3)).toEqual([2.5, 0.5]);
    expect(safeShape([5], 100)).toEqual([100]);
  });

  it("a shape worth more than the stack mints the value's minimal breakdown — never a phantom", () => {
    expect(safeShape([100, 100], 100)).toEqual([100]);
    expect(safeShape([25, 25], 5)).toEqual([5]);
  });

  it("an undefined or empty shape falls to the minimal breakdown", () => {
    expect(safeShape(undefined, 2)).toEqual([1, 1]);
    expect(safeShape([], 2)).toEqual([1, 1]);
    expect(safeShape(undefined, 2.5)).toEqual([2.5]);
  });

  it("pieces ride the half-grid exactly — the epsilon never rounds money", () => {
    expect(safeShape([0.5, 0.5], 1)).toEqual([0.5, 0.5]);
    expect(safeShape([0.5], 1)).toEqual([1]);
    expect(safeShape([1, 1, 1, 0.5, 0.5, 0.5], 4)).toEqual([2.5, 1, 0.5]);
  });
});
