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

/** The scan's tuning: the column gap, and a floor band the solver never enters. */
export interface PlacementOpts {
  /** the breathing room between footprints, as a fraction of r (the tight-column look) */
  gapFrac?: number;
  /** everything below this y is spoken for — the saved-bet bays' floor band */
  keepOutBelow?: number;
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
  // first-fit, row-major from the tray's top-left: the tight-grid look emerges from the
  // area's real width — wide racks pack more columns, narrow ones wrap sooner
  const clear = (x: number, y: number): boolean =>
    reserved.every((s) => Math.hypot(s.x - x, s.y - y) >= r + s.r + gap * 0.5);
  for (let y = top; y <= floor + 1e-6; y += cell) {
    for (let x = left; x <= right + 1e-6; x += cell) {
      if (clear(x, y)) return { x, y };
    }
  }
  return null;
}
