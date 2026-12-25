/**
 * The rack's placement solver: reservations, the tight first-fit scan, the
 * landing law, the sort's plan, and the promo rail's seats — pure math,
 * no engine, testable headless.
 */
import { LADDER, sumChips } from "./defs.ts";

/** The rack region placements are solved against — the chip tray's rect. */
export interface RackArea {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** One standing footprint: the circle a stack's base reserves as its own ground. */
export interface Reservation {
  x: number;
  y: number;
  r: number;
}

/** The scan's tuning: the column gap, a floor band the solver never enters, the locality law, and the cell walk's order. */
export interface PlacementOpts {
  /** the breathing room between footprints, as a fraction of r (the tight-column look) */
  gapFrac?: number;
  /** everything below this y is spoken for — the saved-bet bays' floor band */
  keepOutBelow?: number;
  /** order candidates by distance from this point instead of reading order — a re-solve moves a stack the minimum, never across the rack */
  near?: { x: number; y: number };
  /** the cell walk's order: "row" reads left-to-right (default), "column" stacks top-to-bottom — the sort's tight-rack law (ruled 2026-11-23) */
  scan?: "row" | "column";
}

/** The rack's one tight dial: the breathing room between footprints, as a fraction of r — shared by the scan and the capacity so they can never drift (ruled 2026-11-23). */
const GAP_FRAC = 0.12;

/** The rack's cell walk, shared by the scan and the capacity — columns centered in the area's usable width, rows riding high (ruled 2026-11-23). */
function trayCells(area: RackArea, r: number, opts: PlacementOpts = {}): { x: number; y: number }[] {
  const gap = r * (opts.gapFrac ?? GAP_FRAC);
  const cell = r * 2 + gap;
  const usableW = area.w - r * 2;
  const cols = Math.max(1, Math.floor(usableW / cell) + 1);
  const left = area.x + r + (usableW - (cols - 1) * cell) / 2; // the grid centers in the tray — no one-sided dead band
  const top = area.y + r * 1.2; // stacks ride slightly high — the cylinder's band reads as floor
  const floor =
    opts.keepOutBelow !== undefined ? opts.keepOutBelow - r * 1.1 : area.y + area.h - r * 1.4;
  const out: { x: number; y: number }[] = [];
  if (opts.scan === "column") {
    for (let i = 0; i < cols; i++) {
      for (let y = top; y <= floor + 1e-6; y += cell) out.push({ x: left + i * cell, y });
    }
    return out;
  }
  for (let y = top; y <= floor + 1e-6; y += cell) {
    for (let i = 0; i < cols; i++) out.push({ x: left + i * cell, y });
  }
  return out;
}

/** The rack's cell count — how many stacks the solver could ever place here (the sort's overflow law, ruled 2026-11-10). */
export function rackCapacity(area: RackArea, r: number, opts: PlacementOpts = {}): number {
  return Math.max(1, trayCells(area, r, opts).length);
}

/** The tightest free ground for one footprint of radius r, or null when the rack stands full. */
export function findFreeSpot(
  area: RackArea,
  reserved: readonly Reservation[],
  r: number,
  opts: PlacementOpts = {},
): { x: number; y: number } | null {
  const gap = r * (opts.gapFrac ?? GAP_FRAC);
  // first-fit from the tray's top-left by default — the tight-grid look emerges from the
  // area's real width; with `near`, distance orders the scan so a re-solve stays local
  const clear = (x: number, y: number): boolean =>
    reserved.every((s) => Math.hypot(s.x - x, s.y - y) >= r + s.r + gap * 0.5);
  const cells = trayCells(area, r, opts);
  if (opts.near) {
    const n = opts.near;
    cells.sort(
      (a, b) =>
        Math.hypot(a.x - n.x, a.y - n.y) - Math.hypot(b.x - n.x, b.y - n.y) ||
        a.y - b.y ||
        a.x - b.x,
    );
  }
  for (const c of cells) if (clear(c.x, c.y)) return c;
  return null;
}

/** The promo rail's seats: a tight vertical magazine hugging the band's left edge, filling downward, wrapping to a second column rightward — the promos' left-side home (the 2026-12-22 ruling; the shelf-band law this supersedes lives in git). Seats clamp inside the band. */
export function promoRailSeats(
  band: { x: number; y: number; w: number; h: number },
  r: number,
  count: number,
): { x: number; y: number }[] {
  const gap = r * GAP_FRAC;
  const pitch = r * 2 + gap;
  const perCol = Math.max(1, Math.floor((band.h - r * 0.4) / pitch) + 1);
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i < Math.max(0, count); i++) {
    const col = Math.floor(i / perCol);
    const row = i % perCol;
    out.push({
      x: Math.min(band.x + band.w - r, band.x + r + col * pitch),
      y: Math.min(band.y + band.h - r, band.y + r * 1.1 + row * pitch),
    });
  }
  return out;
}

/** One drop's resolution: merge into a nearby same-family stack, or park clamped to the region — the landing law (the chips rewrite, 2026-12-22). */
export type Landing<K> = { kind: "merge"; target: K } | { kind: "park"; x: number; y: number };

/** One merge candidate: the stack's identity, base, and footprint radius. */
export interface LandingCandidate<K> {
  key: K;
  x: number;
  y: number;
  r: number;
}

/** The landing law's inputs: the drop point, the held pile's radius, the merge candidates, the park clamp, and the snap dial. */
export interface LandingOpts<K> {
  point: { x: number; y: number };
  heldR: number;
  candidates: readonly LandingCandidate<K>[];
  clamp: { x: number; y: number; w: number; h: number };
  /** the merge radius's reach beyond edge contact, as a fraction of the held radius — 0.35 reads as "dropped on top" */
  snapFrac?: number;
}

/** Resolve a drop: the nearest candidate whose center sits within `heldR + r + snapFrac·heldR` merges (a generous "on top" — the pointer-in-silhouette case subsumes); nothing near parks exactly where it landed, clamped to the region. */
export function resolveLanding<K>(opts: LandingOpts<K>): Landing<K> {
  const snap = opts.snapFrac ?? 0.35;
  let best: { key: K; d: number } | undefined;
  for (const c of opts.candidates) {
    const d = Math.hypot(c.x - opts.point.x, c.y - opts.point.y);
    if (d <= opts.heldR + c.r + snap * opts.heldR && d < (best?.d ?? Number.POSITIVE_INFINITY)) {
      best = { key: c.key, d };
    }
  }
  if (best) return { kind: "merge", target: best.key };
  const x = Math.max(opts.clamp.x + opts.heldR, Math.min(opts.clamp.x + opts.clamp.w - opts.heldR, opts.point.x));
  const y = Math.max(opts.clamp.y + opts.heldR, Math.min(opts.clamp.y + opts.clamp.h - opts.heldR, opts.point.y));
  return { kind: "park", x, y };
}

/** The sort's pure plan: the chips grouped by denomination (high first, chunked at the stack cap), near-rank groups co-mingling under capacity pressure until the groups fit the cells, and one cell per group in the walk's order — sortRack's body, headless (the chips rewrite, 2026-12-22). */
export function planSort(
  values: readonly number[],
  cells: readonly { x: number; y: number }[],
  maxStack: number,
): { groups: number[][]; seats: { x: number; y: number }[] } {
  const sorted = [...values].sort((a, b) => b - a);
  const groups: number[][] = [];
  for (const v of sorted) {
    const last = groups[groups.length - 1];
    if (last && (last as number[]).length < maxStack && (last[0] as number) === v) (last as number[]).push(v);
    else groups.push([v]);
  }
  const rank = (d: number): number => {
    const i = LADDER.indexOf(d);
    return i < 0 ? LADDER.length : i;
  };
  while (groups.length > cells.length && groups.length > 1) {
    let best = -1;
    let bestOther = -1;
    let bestStep = Number.POSITIVE_INFINITY;
    let bestTotal = Number.POSITIVE_INFINITY;
    for (let i = 0; i < groups.length; i++) {
      for (let j = i + 1; j < groups.length; j++) {
        const step = Math.abs(rank(groups[i]![0]!) - rank(groups[j]![0]!));
        const total = groups[i]!.length + groups[j]!.length;
        if (step < bestStep || (step === bestStep && total < bestTotal)) {
          bestStep = step;
          bestTotal = total;
          best = groups[i]!.length <= groups[j]!.length ? i : j;
          bestOther = best === i ? j : i;
        }
      }
    }
    if (best < 0 || bestOther < 0) break; // one group left — it fits by definition
    const keep = groups[bestOther] as number[];
    keep.push(...(groups[best] as number[]));
    keep.sort((a, b) => b - a);
    groups.splice(best, 1); // only the donor leaves — the keeper holds the merged group (the two-splice version orphaned it: a latent sortRack bug this law fixes)
  }
  const fallback = cells[cells.length - 1] ?? { x: 0, y: 0 };
  const seats = groups.map((_, i) => cells[i] ?? fallback);
  return { groups, seats };
}

/** The over-max bet's trim plan: plain chips walk home first, promos stay staked, and the deficit names the change to make — the promo-sparing law (nit 25, 2026-12-22). The plain walk reads smallest-first (the pile's top-down pop order); when the promos alone overrun the table max, the last resort pops promos largest-first until the rest fits — a promo that fits the max survives (ruled 2026-12-23). */
export interface TrimPlan {
  /** the denoms to pop off the bet, in pop order — plain to the rack, promos to the shelf */
  walk: number[];
  /** the change to stake after the walk — the table max minus what remained */
  deficit: number;
}

/** Plan the trim: promos are sacred — every plain chip clears out, the refill recomposes the table max around them; only promos alone over the max touch a promo, largest first until the rest fits, so a promo that fits the max survives (ruled 2026-12-23). */
export function planTrim(
  entries: readonly { denom: number; promo: boolean }[],
  max: number,
): TrimPlan {
  const plain = entries.filter((e) => !e.promo).map((e) => e.denom).sort((a, b) => a - b);
  const promos = entries.filter((e) => e.promo).map((e) => e.denom).sort((a, b) => b - a); // largest first — the pop order that keeps a fitting promo alive
  const promoValue = sumChips(promos);
  if (promoValue <= max + 1e-9) {
    return { walk: plain, deficit: Math.max(0, Math.round((max - promoValue) * 2) / 2) };
  }
  const walk = [...plain];
  while (sumChips(promos) > max + 1e-9 && promos.length > 0) walk.push(promos.shift() as number);
  return { walk, deficit: 0 };
}

/** One promo seat in the shelf band: the stack's base, and the chip's visual top — the keep-out line's input. */
export interface ShelfSeat {
  /** the seat's center x */
  x: number;
  /** the seat's base y */
  y: number;
  /** the chip's visual top at this seat — the solver's floor rides above the band's lowest top */
  top: number;
}

/** The promo shelf's seats: a centered row hugging a bay band's top, wrapping upward when the row overflows — promos never open ground downward into the bays (ruled 2026-11-23). The climb caps at the safe rect's top and wraps to a second column toward the safe's center (re-ruled 2026-12-22 — the unbounded climb flew awards off the screen). Seats are absolute. The keep-outs (the bet circles) lift any seat that would squat on play furniture. */
export function shelfBandSeats(
  area: { x: number; w: number },
  r: number,
  chipH: number,
  band: number,
  bayTop: number,
  safe: { x: number; w: number },
  safeTop: number,
  keepOut: { x: number; y: number; w: number; h: number }[],
  count: number,
): ShelfSeat[] {
  const gap = r * GAP_FRAC;
  const pitch = r * 2 + gap;
  const usableW = Math.max(pitch, area.w - r * 2);
  const perRow = Math.max(1, Math.floor((usableW + gap) / pitch));
  const baseY = bayTop - r * 0.4 + r + band - chipH / 2; // the chip's visible bottom clears the bay top by 0.4r
  const floorY = safeTop + r; // a seat never climbs past the safe rect's top
  const rowPitch = chipH + r * 0.5;
  const rowsPerCol = Math.max(1, Math.floor((baseY - floorY) / rowPitch) + 1); // the rows that fit between the bays and the safe top
  const colDir = safe.x + safe.w / 2 > area.x + area.w / 2 ? 1 : -1; // the second column opens toward the safe's center
  const colPitch = area.w + gap;
  const cols = 2;
  const perCol = perRow * rowsPerCol;
  const out: ShelfSeat[] = [];
  for (let i = 0; i < Math.max(0, count); i++) {
    const col = Math.min(cols - 1, Math.floor(i / perCol));
    const j = i - col * perCol;
    const row = Math.min(rowsPerCol - 1, Math.floor(j / perRow));
    const rowCount = Math.min(perRow, count - col * perCol - row * perRow);
    const x0 = area.x + col * colDir * colPitch;
    const left = x0 + (area.w - (rowCount * pitch - gap)) / 2 + r;
    let y = Math.max(floorY, baseY - row * rowPitch);
    for (const ko of keepOut) {
      if (Math.abs(left - (ko.x + ko.w / 2)) < ko.w / 2 + r && y > ko.y - r && y < ko.y + ko.h + r) {
        y = ko.y - chipH / 2 - r * 0.5; // the seat lifts above the play furniture — the shelf never squats on a circle
      }
    }
    y = Math.max(floorY, y);
    out.push({ x: left + (j % perRow) * pitch, y, top: y - r - band - chipH / 2 });
  }
  return out;
}
