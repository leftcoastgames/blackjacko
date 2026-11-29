/**
 * The rack's placement solver: every stack's base reserves a circle the width of
 * its footprint, and automatic placements claim the tightest free ground by
 * first-fit scan — pure math, no engine, testable headless.
 */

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

/** One promo seat in the shelf band: the stack's base, and the chip's visual top — the keep-out line's input. */
export interface ShelfSeat {
  /** the seat's center x */
  x: number;
  /** the seat's base y */
  y: number;
  /** the chip's visual top at this seat — the solver's floor rides above the band's lowest top */
  top: number;
}

/** The promo shelf's seats: a centered row hugging a bay band's top, wrapping upward when the row overflows — promos never open ground downward into the bays (ruled 2026-11-23). */
export function shelfBandSeats(
  areaW: number,
  r: number,
  chipH: number,
  band: number,
  bayTop: number,
  count: number,
): ShelfSeat[] {
  const gap = r * GAP_FRAC;
  const pitch = r * 2 + gap;
  const usableW = Math.max(pitch, areaW - r * 2);
  const perRow = Math.max(1, Math.floor((usableW + gap) / pitch));
  const baseY = bayTop - r * 0.4 + r + band - chipH / 2; // the chip's visible bottom clears the bay top by 0.4r
  const out: ShelfSeat[] = [];
  for (let i = 0; i < Math.max(0, count); i++) {
    const row = Math.floor(i / perRow);
    const rowCount = Math.min(perRow, count - row * perRow);
    const left = (areaW - (rowCount * pitch - gap)) / 2 + r;
    const y = baseY - row * (chipH + r * 0.5);
    out.push({ x: left + (i % perRow) * pitch, y, top: y - r - band - chipH / 2 });
  }
  return out;
}
