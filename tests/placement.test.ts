// @vitest-environment node
import { describe, expect, it } from "vitest";
import { findFreeSpot, planSort, planTrim, promoRailSeats, rackCapacity, resolveLanding, shelfBandSeats, type Reservation } from "../src/ui/chips/placement.ts";

const AREA = { x: 0, y: 0, w: 400, h: 300 };
const R = 20;

describe("the rack's placement solver", () => {
  it("plants the first footprint on the centered grid's top row, riding slightly high", () => {
    const p = findFreeSpot(AREA, [], R);
    const cell = R * 2 + R * 0.12; // the tight dial (ruled 2026-11-23)
    const cols = Math.floor((AREA.w - R * 2) / cell) + 1;
    const left = R + ((AREA.w - R * 2) - (cols - 1) * cell) / 2; // the remainder splits across both rails
    expect(p).toEqual({ x: left, y: R * 1.2 });
  });

  it("walks right along the row — the second footprint lands one cell over, never overlapping", () => {
    const first = findFreeSpot(AREA, [], R) as { x: number; y: number };
    const second = findFreeSpot(AREA, [{ x: first.x, y: first.y, r: R }], R) as { x: number; y: number };
    expect(second.x).toBeCloseTo(first.x + R * 2.12, 5);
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

  it("column scan stacks the walk downward — the sort's tight-rack law (ruled 2026-11-23)", () => {
    const first = findFreeSpot(AREA, [], R, { scan: "column" }) as { x: number; y: number };
    const second = findFreeSpot(AREA, [{ x: first.x, y: first.y, r: R }], R, { scan: "column" }) as {
      x: number;
      y: number;
    };
    expect(second.x).toBeCloseTo(first.x, 5); // straight down — the column fills before it widens
    expect(second.y).toBeCloseTo(first.y + R * 2.12, 5);
    expect(second.y).toBeGreaterThan(first.y);
  });

  it("the capacity and the scan agree — the rack fills to exactly the capacity's count, then stands full", () => {
    const placed: Reservation[] = [];
    const cap = rackCapacity(AREA, R);
    for (let i = 0; i < cap; i++) {
      const p = findFreeSpot(AREA, placed, R);
      expect(p).not.toBeNull();
      placed.push({ x: (p as { x: number; y: number }).x, y: (p as { x: number; y: number }).y, r: R });
    }
    expect(findFreeSpot(AREA, placed, R)).toBeNull();
  });

  it("a re-solve into a narrower tray keeps every pair clear — the overlap law (ruled 2026-11-23)", () => {
    const wide = { x: 0, y: 0, w: R * 20, h: R * 4 };
    const narrow = { x: 0, y: 0, w: R * 6, h: R * 14 };
    const placed: Reservation[] = [];
    for (let i = 0; i < 6; i++) {
      const p = findFreeSpot(wide, placed, R) as { x: number; y: number };
      placed.push({ x: p.x, y: p.y, r: R });
    }
    const moved: Reservation[] = [];
    for (const old of placed) {
      const p = findFreeSpot(narrow, moved, R, { near: { x: old.x, y: old.y } }) as { x: number; y: number };
      moved.push({ x: p.x, y: p.y, r: R });
    }
    for (let i = 0; i < moved.length; i++)
      for (let j = i + 1; j < moved.length; j++)
        expect(Math.hypot(moved[i]!.x - moved[j]!.x, moved[i]!.y - moved[j]!.y)).toBeGreaterThanOrEqual(R * 2);
  });
});

describe("the promo shelf band (ruled 2026-11-23; the wrap re-ruled 2026-12-22)", () => {
  const X = R * 40; // the tray column's absolute left — the seats are absolute, never column-relative
  const W = R * 15;
  const CHIP_H = R * 0.9;
  const BAND = R * 0.16;
  const BAY_TOP = R * 20;
  const SAFE = { x: 0, w: X + W + R * 15 }; // the safe spans the felt — the second column opens leftward, toward the safe's center
  const SAFE_TOP = 0; // no cap in the base tests — the rows fit

  it("the seats are absolute — the row centers across the tray column, not the screen's left edge", () => {
    const seats = shelfBandSeats({ x: X, w: W }, R, CHIP_H, BAND, BAY_TOP, SAFE, SAFE_TOP, [], 1);
    expect(seats[0]!.x).toBeGreaterThan(X); // the old column-relative seats rendered at the screen's left edge
  });

  it("the first seat hugs the bays — the chip's visible bottom clears the bay top by a fraction of r", () => {
    const seats = shelfBandSeats({ x: X, w: W }, R, CHIP_H, BAND, BAY_TOP, SAFE, SAFE_TOP, [], 1);
    expect(seats).toHaveLength(1);
    const seat = seats[0] as { x: number; y: number; top: number };
    const bottom = seat.y - R - BAND + CHIP_H / 2; // the chip's face center rides slotRel(0) above the base
    expect(bottom).toBeCloseTo(BAY_TOP - R * 0.4, 5);
    expect(seat.top).toBeLessThan(BAY_TOP); // the band's top line rides above the bays
  });

  it("the row centers across the tray column and fills left-to-right at the rack's pitch", () => {
    const seats = shelfBandSeats({ x: X, w: W }, R, CHIP_H, BAND, BAY_TOP, SAFE, SAFE_TOP, [], 3);
    const pitch = R * 2 + R * 0.12;
    expect(seats[0]!.x).toBeCloseTo(X + W / 2 - pitch, 5);
    expect(seats[1]!.x).toBeCloseTo(X + W / 2, 5);
    expect(seats[2]!.x).toBeCloseTo(X + W / 2 + pitch, 5);
    expect(seats[0]!.y).toBe(seats[2]!.y);
  });

  it("the overflow wraps upward — the band's top rises, never downward into the bays", () => {
    const seats = shelfBandSeats({ x: X, w: W }, R, CHIP_H, BAND, BAY_TOP, SAFE, SAFE_TOP, [], 7);
    expect(seats).toHaveLength(7);
    expect(seats[6]!.y).toBeLessThan(seats[0]!.y); // the wrapped row sits above, never below
    for (const seat of seats) {
      const bottom = seat.y - R - BAND + CHIP_H / 2;
      expect(bottom).toBeLessThanOrEqual(BAY_TOP - R * 0.4 + 0.5); // every row's chip clears the bay top
    }
    expect(Math.min(...seats.map((s) => s.top))).toBe(seats[6]!.top); // the band's top follows the wrap
  });

  it("an empty shelf opens no band — the rack's floor stays at the bays", () => {
    expect(shelfBandSeats({ x: X, w: W }, R, CHIP_H, BAND, BAY_TOP, SAFE, SAFE_TOP, [], 0)).toEqual([]);
  });

  it("the climb caps at the safe top and wraps to a second column — a seat never leaves the felt (re-ruled 2026-12-22)", () => {
    const safeTop = BAY_TOP - R * 4; // a tight ceiling: roughly three rows fit
    const seats = shelfBandSeats({ x: X, w: W }, R, CHIP_H, BAND, BAY_TOP, SAFE, safeTop, [], 60);
    for (const seat of seats) expect(seat.y).toBeGreaterThanOrEqual(safeTop + R); // no seat climbs past the safe top
    const firstCol = seats.filter((s) => s.x > X); // column one: inside the tray column
    const secondCol = seats.filter((s) => s.x <= X); // column two: the wrap leftward
    expect(firstCol.length).toBeGreaterThan(0);
    expect(secondCol.length).toBeGreaterThan(0); // the second column formed
    expect(secondCol.every((s) => s.x > 0)).toBe(true); // and it stays on the felt
  });

  it("the keep-outs lift column-two seats above the bet circle — the shelf never squats on play furniture (nit 16, 2026-12-22)", () => {
    const circle = { x: X - R * 6, y: BAY_TOP - R * 6, w: R * 4, h: R * 5 }; // the bet circle: left of the tray column, at the band's height
    const seats = shelfBandSeats({ x: X, w: W }, R, CHIP_H, BAND, BAY_TOP, SAFE, SAFE_TOP, [circle], 40);
    const squatters = seats.filter((s) => s.x > circle.x - R && s.x < circle.x + circle.w + R && s.y > circle.y - R && s.y < circle.y + circle.h + R);
    expect(squatters).toHaveLength(0); // no seat squats inside the circle's neighborhood
    expect(seats.length).toBe(40); // and every seat still exists — the lift, not the loss
  });
});

describe("the landing law (the chips rewrite, 2026-12-22)", () => {
  const CLAMP = { x: 0, y: 0, w: 800, h: 600 };
  const HELD = 20;

  it("merges when the drop lands on a candidate — the generous on-top radius", () => {
    const landing = resolveLanding({ point: { x: 100, y: 100 }, heldR: HELD, candidates: [{ key: "a", x: 120, y: 110, r: HELD }], clamp: CLAMP });
    expect(landing).toEqual({ kind: "merge", target: "a" });
  });

  it("subsumes the old pointer-in-silhouette drop — a point inside the target's bounds merges", () => {
    const landing = resolveLanding({ point: { x: 104, y: 96 }, heldR: HELD, candidates: [{ key: "a", x: 100, y: 100, r: HELD }], clamp: CLAMP });
    expect(landing).toEqual({ kind: "merge", target: "a" });
  });

  it("parks exactly where it landed when nothing is near — clamped to the region", () => {
    const landing = resolveLanding({ point: { x: 700, y: 550 }, heldR: HELD, candidates: [{ key: "a", x: 120, y: 110, r: HELD }], clamp: CLAMP });
    expect(landing).toEqual({ kind: "park", x: 700, y: 550 });
    const clamped = resolveLanding({ point: { x: -50, y: 900 }, heldR: HELD, candidates: [], clamp: CLAMP });
    expect(clamped).toEqual({ kind: "park", x: HELD, y: CLAMP.h - HELD });
  });

  it("the nearest candidate wins when two sit in range", () => {
    const landing = resolveLanding({
      point: { x: 150, y: 150 },
      heldR: HELD,
      candidates: [
        { key: "far", x: 100, y: 100, r: HELD },
        { key: "near", x: 165, y: 158, r: HELD },
      ],
      clamp: CLAMP,
    });
    expect(landing).toEqual({ kind: "merge", target: "near" });
  });

  it("the snap dial governs the reach — zero means edge contact only, and a hair past it parks", () => {
    const point = { x: 100, y: 100 + HELD * 2 + 2 }; // two pixels past edge contact
    const zero = resolveLanding({ point, heldR: HELD, candidates: [{ key: "a", x: 100, y: 100, r: HELD }], clamp: CLAMP, snapFrac: 0 });
    expect(zero).toEqual({ kind: "park", x: point.x, y: point.y });
    const dial = resolveLanding({ point, heldR: HELD, candidates: [{ key: "a", x: 100, y: 100, r: HELD }], clamp: CLAMP, snapFrac: 0.35 });
    expect(dial).toEqual({ kind: "merge", target: "a" });
  });
});

describe("the sort's plan (the chips rewrite, 2026-12-22)", () => {
  const CELLS = [
    { x: 10, y: 10 },
    { x: 10, y: 60 },
    { x: 10, y: 110 },
    { x: 60, y: 10 },
  ];

  it("groups by denomination, high first, chunked at the stack cap", () => {
    const { groups } = planSort([5, 25, 5, 5, 100, 25, 5, 5, 5, 5, 5], CELLS, 4);
    expect(groups).toEqual([[100], [25, 25], [5, 5, 5, 5], [5, 5, 5, 5]]);
  });

  it("co-mingles the nearest ladder ranks when the groups outnumber the cells", () => {
    // three denominations, two cells: the $5 (rank-adjacent to the piece family, nearest to $2.5/$1 absent — nearest rank to $25 is $5) pair merges toward $25's group
    const { groups, seats } = planSort([25, 25, 5, 5, 1], CELLS.slice(0, 2), 20);
    expect(groups.length).toBe(2);
    expect(seats.length).toBe(2);
    const all = groups.flat().sort((a, b) => b - a);
    expect(all).toEqual([25, 25, 5, 5, 1]); // the money never moves — only the grouping
  });

  it("an exact fit never co-mingles — every denomination keeps its own cell", () => {
    const { groups, seats } = planSort([100, 25, 5], CELLS, 20);
    expect(groups).toEqual([[100], [25], [5]]);
    expect(seats[0]).toEqual(CELLS[0]);
    expect(seats[1]).toEqual(CELLS[1]);
    expect(seats[2]).toEqual(CELLS[2]);
  });

  it("the seats read the cells in walk order — column-major fills the magazine", () => {
    const { seats } = planSort([5, 1], CELLS, 20);
    expect(seats).toHaveLength(2);
    expect(seats[0]).toEqual(CELLS[0]);
    expect(seats[1]).toEqual(CELLS[1]);
  });
});

describe("the promo rail's seats (the 2026-12-22 left-side ruling)", () => {
  const BAND = { x: 12, y: 250, w: 120, h: 220 };

  it("fills a tight vertical magazine hugging the band's left edge, top down", () => {
    const seats = promoRailSeats(BAND, 20, 3);
    expect(seats).toHaveLength(3);
    expect(seats[0]!.x).toBe(12 + 20); // one radius in from the band's left
    expect(seats[1]!.y).toBeGreaterThan(seats[0]!.y);
    expect(seats[2]!.y).toBeGreaterThan(seats[1]!.y);
    expect(seats[0]!.x).toBe(seats[2]!.x); // one column
  });

  it("wraps to a second column rightward when the band's height runs out", () => {
    const seats = promoRailSeats(BAND, 20, 10); // five rows per column — ten seats open exactly two
    const cols = new Set(seats.map((s) => s.x));
    expect(cols.size).toBe(2); // two columns — the band held one and the wrap opened the next
    for (const seat of seats) {
      expect(seat.x).toBeLessThanOrEqual(BAND.x + BAND.w); // clamped inside the band
      expect(seat.y).toBeLessThanOrEqual(BAND.y + BAND.h);
    }
  });

  it("an empty rail opens no seats", () => {
    expect(promoRailSeats(BAND, 20, 0)).toEqual([]);
  });
});

describe("the trim's plan (nit 25, 2026-12-22)", () => {
  it("spares the promos — plain walks home, the refill recomposes the max around them", () => {
    const plan = planTrim([{ denom: 25, promo: false }, { denom: 5, promo: false }, { denom: 1, promo: true }], 25);
    expect(plan.walk).toEqual([5, 25]); // plain clears, smallest first — the promo never moves
    expect(plan.deficit).toBe(24); // the max minus the promo's own worth — the change to make
  });

  it("makes change when the whole bet is one big chip", () => {
    const plan = planTrim([{ denom: 100, promo: false }], 50);
    expect(plan.walk).toEqual([100]);
    expect(plan.deficit).toBe(50);
  });

  it("a plain-only over-max bet clears out and names the full max as change", () => {
    const plan = planTrim([{ denom: 25, promo: false }, { denom: 25, promo: false }], 25);
    expect(plan.walk).toEqual([25, 25]);
    expect(plan.deficit).toBe(25);
  });

  it("the promos alone over the max pop largest-first — a promo that fits the max survives", () => {
    const plan = planTrim([{ denom: 50, promo: true }, { denom: 50, promo: true }, { denom: 25, promo: true }], 25);
    expect(plan.walk).toEqual([50, 50]); // the $25 promo survives — the two $50s pop, largest first
    expect(plan.deficit).toBe(0);
  });

  it("no promo fits the max — every promo pops, the bet empties", () => {
    const plan = planTrim([{ denom: 100, promo: true }], 25);
    expect(plan.walk).toEqual([100]);
    expect(plan.deficit).toBe(0);
  });
});
