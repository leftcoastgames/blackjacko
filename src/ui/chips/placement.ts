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

/** The scan's tuning: the column gap, a floor band the solver never enters, and the locality law. */
export interface PlacementOpts {
  /** the breathing room between footprints, as a fraction of r (the tight-column look) */
  gapFrac?: number;
  /** everything below this y is spoken for — the saved-bet bays' floor band */
  keepOutBelow?: number;
  /** order candidates by distance from this point instead of reading order — a re-solve moves a stack the minimum, never across the rack */
  near?: { x: number; y: number };
}

/** The rack's cell count — how many stacks the solver could ever place here (the sort's overflow law, ruled 2026-11-10). */
export function rackCapacity(area: RackArea, r: number, opts: PlacementOpts = {}): number {
  const gap = r * (opts.gapFrac ?? 0.3);
  const cell = r * 2 + gap;
  const left = area.x + r;
  const right = area.x + area.w - r;
  const top = area.y + r * 1.2; // stacks ride slightly high — the cylinder's band reads as floor
  const floor =
    opts.keepOutBelow !== undefined ? opts.keepOutBelow - r * 1.1 : area.y + area.h - r * 1.4;
  let n = 0;
  for (let y = top; y <= floor + 1e-6; y += cell) {
    for (let x = left; x <= right + 1e-6; x += cell) n++;
  }
  return Math.max(1, n);
}

/** The tightest free ground for one footprint of radius r, or null when the rack stands full. */
export function findFreeSpot(
  area: RackArea,
  reserved: readonly Reservation[],
  r: number,
  opts: PlacementOpts = {},
): { x: number; y: number } | null {
  const gap = r * (opts.gapFrac ?? 0.3);
  const cell = r * 2 + gap;
  const left = area.x + r;
  const right = area.x + area.w - r;
  const top = area.y + r * 1.2; // stacks ride slightly high — the cylinder's band reads as floor
  const floor =
    opts.keepOutBelow !== undefined ? opts.keepOutBelow - r * 1.1 : area.y + area.h - r * 1.4;
  // first-fit from the tray's top-left by default — the tight-grid look emerges from the
  // area's real width; with `near`, distance orders the scan so a re-solve stays local
  const clear = (x: number, y: number): boolean =>
    reserved.every((s) => Math.hypot(s.x - x, s.y - y) >= r + s.r + gap * 0.5);
  const cells: { x: number; y: number }[] = [];
  for (let y = top; y <= floor + 1e-6; y += cell) {
    for (let x = left; x <= right + 1e-6; x += cell) cells.push({ x, y });
  }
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
