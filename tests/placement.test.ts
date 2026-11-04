// @vitest-environment node
import { describe, expect, it } from "vitest";
import { findFreeSpot, type Reservation } from "../src/ui/chips/placement.ts";

const AREA = { x: 0, y: 0, w: 400, h: 300 };
const R = 20;

describe("the rack's placement solver", () => {
  it("plants the first footprint at the tray's top-left, riding slightly high", () => {
    const p = findFreeSpot(AREA, [], R);
    expect(p).toEqual({ x: R, y: R * 1.2 });
  });

  it("walks right along the row — the second footprint lands one cell over, never overlapping", () => {
    const first = findFreeSpot(AREA, [], R) as { x: number; y: number };
    const second = findFreeSpot(AREA, [{ x: first.x, y: first.y, r: R }], R) as { x: number; y: number };
    expect(second.x).toBeCloseTo(first.x + R * 2 + R * 0.3, 5);
    expect(second.y).toBe(first.y);
    expect(Math.hypot(second.x - first.x, second.y - first.y)).toBeGreaterThanOrEqual(R * 2);
  });

  it("wraps to the next row when the row's width runs out — the area's real width sets the columns", () => {
    const narrow = { x: 0, y: 0, w: R * 5.2, h: 400 };
    const placed: Reservation[] = [];
    for (let i = 0; i < 4; i++) {
      const p = findFreeSpot(narrow, placed, R);
      expect(p).not.toBeNull();
      placed.push({ x: (p as { x: number; y: number }).x, y: (p as { x: number; y: number }).y, r: R });
    }
    const ys = new Set(placed.map((p) => p.y));
    expect(ys.size).toBe(2); // two rows — a wide tray would have kept one
  });

  it("never places into the keep-out floor band — the saved-bet bays stay clear", () => {
    const p = findFreeSpot(AREA, [], R, { keepOutBelow: 120 }) as { x: number; y: number };
    expect(p.y).toBeLessThan(120 - R);
  });

  it("returns null when the rack stands full — the caller keeps its own counsel", () => {
    const tiny = { x: 0, y: 0, w: R * 2, h: R * 4 };
    expect(findFreeSpot(tiny, [], R)).not.toBeNull(); // one footprint fits its own ground
    expect(findFreeSpot(tiny, [{ x: R, y: R * 1.2, r: R }], R)).toBeNull();
  });

  it("keeps the clearance law — a reservation near a candidate rejects it", () => {
    const near = { x: R + R * 2.1, y: R * 1.2, r: R }; // just over a cell right of the first fit
    const p = findFreeSpot(AREA, [near], R) as { x: number; y: number };
    expect(Math.hypot(p.x - near.x, p.y - near.y)).toBeGreaterThanOrEqual(R * 2);
  });

  it("with `near`, re-solves locally — the nearest free cell wins over the reading order", () => {
    const wide = { x: 0, y: 0, w: R * 40, h: R * 6 };
    const occupied = { x: R * 30, y: R * 1.2, r: R }; // far right of the rack
    const p = findFreeSpot(wide, [occupied], R, { near: { x: R * 30, y: R * 1.2 } }) as {
      x: number;
      y: number;
    };
    // the reading-order first fit would answer the tray's top-left; locality answers beside the stack
    expect(p.x).toBeGreaterThan(R * 20);
    expect(Math.hypot(p.x - occupied.x, p.y - occupied.y)).toBeLessThan(R * 5);
  });
});
