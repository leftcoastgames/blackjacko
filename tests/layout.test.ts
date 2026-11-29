/**
 * The quartered grid's contract (spec E14): one layout at every aspect under
 * the margin law — dealer top, player bottom, the chip column beside the
 * player, the full-width control panel, and the one-size law: the cards and
 * the buttons share the control panel's single calculated value.
 */
import { describe, it, expect } from "vitest";
import { bumpClearOf, dealerPitch, solveTable, type Rect, type TableLayout } from "../src/layout/table.ts";

/** True when inner sits fully inside outer (with a float tolerance). */
function contains(outer: Rect, inner: Rect): boolean {
  return (
    inner.x >= outer.x - 0.01 &&
    inner.y >= outer.y - 0.01 &&
    inner.x + inner.w <= outer.x + outer.w + 0.01 &&
    inner.y + inner.h <= outer.y + outer.h + 0.01
  );
}

/** Every named zone of a layout, for the on-screen invariant. */
function zonesOf(l: TableLayout): Record<string, Rect> {
  return {
    safe: l.safe,
    pit: l.pit,
    discard: l.discard,
    shoe: l.shoe,
    deckExtra: l.deckExtra,
    dealer: l.dealer,
    player: l.player,
    countHud: l.countHud,
    controls: l.controls,
    chipTray: l.chipTray,
  };
}

/** The ruled ratio ladder, 21:9 landscape through 9:21 portrait. */
const SIZES: [number, number][] = [
  [2520, 1080],
  [1680, 720],
  [1920, 1080],
  [1280, 720],
  [1024, 768],
  [768, 768],
  [768, 1024],
  [720, 1600],
  [360, 800],
  [360, 840],
  [480, 216],
  [216, 480],
  [100, 180],
];

describe("layout: the collection seat (Addendum 163)", () => {
  it("the fee spot sits right of the bet cluster, clamped into the player zone's width, at every aspect", () => {
    for (const [w, h] of SIZES) {
      for (const axisFlip of [false, true]) {
        for (const hands of [1, 2, 4]) {
          const l = solveTable(w, h, { axisFlip, hands });
          const where = `${w}x${h} flip=${axisFlip} hands=${hands}`;
          const c = l.collection;
          const b = l.betSpots[0];
          const clamped = Math.abs(c.x + c.w - (l.player.x + l.player.w - 2)) < 0.01; // flush right — the clamp law
          if (!clamped) expect(c.x, where).toBeGreaterThan(b.x + b.w); // right of the bet circle's right edge when the zone has room
          expect(c.x, where).toBeGreaterThanOrEqual(l.player.x); // the clamp's left law
          expect(c.x + c.w, where).toBeLessThanOrEqual(l.player.x + l.player.w); // the clamp's right law — the bear rides the readout line like every circle (Y is the circles' law, not the clamp's)
          expect(c.w, where).toBeCloseTo(b.w * 0.8, 5); // the spot's size law, unchanged (E22)
        }
      }
    }
  });
});

describe("layout: the ratio sweep", () => {
  for (const [w, h] of SIZES) {
    it(`holds the law at ${w}x${h}`, () => {
      for (const axisFlip of [false, true]) {
        for (const hands of [1, 2, 4]) {
          const l = solveTable(w, h, { axisFlip, hands });
          const where = `${w}x${h} flip=${axisFlip} hands=${hands}`;
          const bandH = l.safe.h / 5;
          const q = l.safe.w / 4;

          // orientation is reported; the grid never branches on it
          expect(l.orientation, where).toBe(h > w ? "portrait" : "landscape");

          // the quartered bands: 1/5 | 1/5 | 2/5 | 1/5, touching
          expect(l.shoe.y, where).toBeCloseTo(l.safe.y);
          expect(l.pit.y, where).toBeCloseTo(l.safe.y);
          expect(l.discard.y, where).toBeCloseTo(l.safe.y);
          expect(l.countHud.y, where).toBeCloseTo(l.safe.y + bandH);
          expect(l.dealer.y, where).toBeCloseTo(l.safe.y + bandH);
          expect(l.deckExtra.y, where).toBeCloseTo(l.safe.y + bandH);
          expect(l.player.y, where).toBeCloseTo(l.safe.y + bandH * 2);
          expect(l.chipTray.y, where).toBeCloseTo(l.safe.y + bandH * 2);
          expect(l.controls.y, where).toBeCloseTo(l.safe.y + bandH * 4);
          expect(l.shoe.h, where).toBeCloseTo(bandH);
          expect(l.dealer.h, where).toBeCloseTo(bandH);
          expect(l.countHud.h, where).toBeCloseTo(bandH);
          expect(l.player.h, where).toBeCloseTo(bandH * 2);
          expect(l.chipTray.h, where).toBeCloseTo(bandH * 2);
          expect(l.controls.h, where).toBeCloseTo(bandH);

          // the width fractions: ends at quarters, middles at halves
          expect(l.shoe.w, where).toBeCloseTo(q);
          expect(l.discard.w, where).toBeCloseTo(q);
          expect(l.pit.w, where).toBeCloseTo(q * 2);
          expect(l.countHud.w, where).toBeCloseTo(q);
          expect(l.deckExtra.w, where).toBeCloseTo(q);
          expect(l.dealer.w, where).toBeCloseTo(q * 2);
          expect(l.player.w, where).toBeCloseTo(q * 3);
          expect(l.chipTray.w, where).toBeCloseTo(q);
          expect(l.controls.w, where).toBeCloseTo(l.safe.w);

          // the ends mirror with the axis; the middles never move
          expect(l.shoe.x + l.shoe.w, where).toBeCloseTo(axisFlip ? l.safe.x + q : l.safe.x + l.safe.w);
          expect(l.discard.x, where).toBeCloseTo(axisFlip ? l.safe.x + l.safe.w - q : l.safe.x);
          expect(l.deckExtra.x, where).toBeCloseTo(l.shoe.x);
          expect(l.countHud.x + l.countHud.w, where).toBeCloseTo(axisFlip ? l.safe.x + l.safe.w : l.safe.x + q);
          expect(l.pit.x, where).toBeCloseTo(l.safe.x + q);
          expect(l.dealer.x, where).toBeCloseTo(l.safe.x + q);
          expect(l.player.x, where).toBeCloseTo(axisFlip ? l.safe.x + q : l.safe.x);
          expect(l.chipTray.x + l.chipTray.w, where).toBeCloseTo(axisFlip ? l.safe.x + q : l.safe.x + l.safe.w);

          // the deck extra sits directly under the shoe cell, always
          expect(l.deckExtra.y, where).toBeCloseTo(l.shoe.y + l.shoe.h);

          // every zone inside the safe area
          for (const [name, r] of Object.entries(zonesOf(l))) {
            expect(contains(l.safe, r), `${name} off-screen ${where}`).toBe(true);
          }

          // the one-size law: cards and buttons share one calculated value
          const heightFit = (l.controls.h * 0.96) / 1.4;
          const widthFit = l.controls.w / 6.3;
          const slotCap = l.lineSlots[0].w / 1.2;
          expect(l.metrics.cardW, where).toBeCloseTo(Math.min(heightFit, widthFit, slotCap));
          expect(l.metrics.cardH, where).toBeCloseTo(l.metrics.cardW * 1.4);
          expect(l.metrics.buttonGap, where).toBeCloseTo(l.metrics.cardW * 0.06);

          // the insurance line rides just under the dealer zone, across the player's width
          expect(l.insuranceLine.y, where).toBeGreaterThanOrEqual(l.dealer.y + l.dealer.h - 0.01);
          expect(l.insuranceLine.x, where).toBeGreaterThanOrEqual(l.player.x - 0.01);
          expect(l.insuranceLine.x + l.insuranceLine.w, where).toBeLessThanOrEqual(l.player.x + l.player.w + 0.01);

          // the solver's points
          expect(l.captionPoint.x, where).toBeCloseTo(l.safe.x + l.safe.w / 2);
          expect(l.captionPoint.y, where).toBeCloseTo(l.safe.y + bandH * 4);
          // the bankroll anchors at the felt border on the chip column's side, growing inward —
          // it stands on the shared readout line, the same distance above the controls panel (ruled 2026-11-07)
          expect(l.bankrollPoint.x, where).toBeCloseTo(axisFlip ? l.safe.x + 4 : l.safe.x + l.safe.w - 4);
          expect(l.bankrollPoint.y, where).toBeCloseTo(l.readoutLineY); // the shared readout line (ruled 2026-11-07)
          expect(l.readoutLineY, where).toBeCloseTo(l.controls.y - l.metrics.textSize * 0.15);
          expect(l.stakesPoint.x, where).toBeCloseTo(l.pit.x + l.pit.w / 2);
          expect(l.stakesPoint.y, where).toBeCloseTo(l.pit.y + l.pit.h);
          // the rules ledger's square (Addendum 163, re-ruled): dead-center in the window — both
          // axes on the safe's middle, square, the same construction at every orientation
          expect(l.rules.w, where).toBe(l.rules.h);
          expect(l.rules.x + l.rules.w / 2, where).toBeCloseTo(l.safe.x + l.safe.w / 2);
          expect(l.rules.y + l.rules.h / 2, where).toBeCloseTo(l.safe.y + l.safe.h / 2);
        }
      }
    });
  }

  it("dealer + player never move vertically: only the ends mirror sideways", () => {
    const l = solveTable(1280, 720);
    const f = solveTable(1280, 720, { axisFlip: true });
    expect(f.dealer.y).toBe(l.dealer.y);
    expect(f.player.y).toBe(l.player.y);
    expect(f.dealer.x).toBe(l.dealer.x);
    // the player band is an end cell now: it mirrors sideways
    expect(f.player.x).toBeCloseTo(l.safe.x + l.safe.w - l.player.w);
  });

  it("line slots are context-sensitive: one at rest, subdividing to the cap", () => {
    expect(solveTable(360, 800, { hands: 1 }).lineSlots).toHaveLength(1);
    expect(solveTable(360, 800, { hands: 2 }).lineSlots).toHaveLength(2);
    const four = solveTable(360, 800, { hands: 4 });
    expect(four.lineSlots).toHaveLength(4);
    let right = four.player.x + four.player.w;
    for (const s of four.lineSlots) {
      expect(s.x + s.w).toBeCloseTo(right); // dealt first-base-first: line 0 on the player's right
      expect(s.y).toBe(four.player.y);
      expect(s.h).toBeCloseTo(four.player.h);
      right -= s.w;
    }
    expect(right).toBeCloseTo(four.player.x);
  });

  it("cards resize when hands split", () => {
    const one = solveTable(360, 800, { hands: 1 });
    const four = solveTable(360, 800, { hands: 4 });
    expect(four.metrics.cardW).toBeLessThanOrEqual(one.metrics.cardW);
  });

  it("goldens: canonical sizes under the margin law", () => {
    const d = solveTable(1280, 720);
    expect(d.safe).toEqual({ x: 12.8, y: 7.2, w: 1254.4, h: 705.6 });
    const bandH = 141.12;
    expect(d.metrics.cardW).toBeCloseTo(Math.min((bandH * 0.96) / 1.4, 1254.4 / 6.3, (1254.4 * 0.75) / 1.2));
    expect(d.metrics.cardW).toBeCloseTo(96.77, 2);
    expect(d.metrics.cardH).toBeCloseTo(135.48, 2);
    expect(d.controls.w).toBeCloseTo(1254.4);
    expect(d.countHud.w).toBeCloseTo(313.6);
    expect(d.shoe.w).toBeCloseTo(313.6);
    expect(d.discard.w).toBeCloseTo(313.6);
    expect(d.pit.w).toBeCloseTo(627.2);
    expect(d.dealer.w).toBeCloseTo(627.2);
    expect(d.player.h).toBeCloseTo(bandH * 2);
    expect(d.chipTray.w).toBeCloseTo(313.6);
    expect(d.metrics.dealerFits).toBe(9);
    const p = solveTable(720, 1600);
    expect(p.safe).toEqual({ x: 7.2, y: 16, w: 705.6, h: 1568 });
    expect(p.metrics.cardW).toBeCloseTo(705.6 / 6.3, 2);
    expect(p.metrics.cardW).toBeCloseTo(112.0, 2);
    expect(p.metrics.cardH).toBeCloseTo(156.8, 2);
  });

  it("the margin frames the table: 1% per window edge, insets compose", () => {
    const bare = solveTable(1000, 1000);
    expect(bare.safe).toEqual({ x: 10, y: 10, w: 980, h: 980 });
    const notched = solveTable(1000, 1000, { insets: { top: 40, right: 0, bottom: 0, left: 0 } });
    expect(notched.safe).toEqual({ x: 10, y: 50, w: 980, h: 940 });
  });

  it("the one-size law: height binds at landscape, width at portrait", () => {
    const wide = solveTable(1280, 720);
    expect(wide.metrics.cardW).toBeCloseTo((wide.controls.h * 0.96) / 1.4);
    const tall = solveTable(720, 1600);
    expect(tall.metrics.cardW).toBeCloseTo(tall.controls.w / 6.3);
    expect(tall.metrics.cardH).toBeLessThan(tall.controls.h * 0.96);
  });

  it("the dealer row squashes before leaving its cell-plus-hud bleed", () => {
    const l = solveTable(1280, 720);
    const rowW = l.metrics.dealerFits * l.metrics.cardW * 1.08;
    expect(rowW).toBeLessThanOrEqual(l.dealer.w + l.countHud.w + 0.01);
  });
});


describe("dealerPitch — the row's compression law (ruled 2c.7)", () => {
  const W = 100;
  const G = 8;
  it("full pitch at and below the natural limit", () => {
    expect(dealerPitch(1, 10000, W, G)).toBe(108);
    expect(dealerPitch(5, 10000, W, G)).toBe(108);
  });
  it("inverse-linear over the limit — a little per card", () => {
    expect(dealerPitch(6, 640, W, G)).toBeCloseTo(90);
    expect(dealerPitch(7, 640, W, G)).toBeCloseTo(540 / 7);
    expect(dealerPitch(7, 640, W, G)).toBeLessThan(dealerPitch(6, 640, W, G));
  });
  it("floored so a corner number stays visible", () => {
    expect(dealerPitch(50, 640, W, G)).toBeCloseTo(22);
  });
});

describe("the rules print's contextual bump (Addendum 163)", () => {
  const base: Rect = { x: 100, y: 200, w: 120, h: 120 };

  it("no overlap — the box stays exactly where the solve put it", () => {
    expect(bumpClearOf(base, [])).toEqual(base);
    expect(bumpClearOf(base, [{ x: 400, y: 100, w: 50, h: 50 }])).toEqual(base); // clear above
    expect(bumpClearOf(base, [{ x: 0, y: 200, w: 60, h: 60 }])).toEqual(base); // beside, not under
  });

  it("a pay table over the box bumps it down to clear, plus the gap — x and size untouched", () => {
    const bumped = bumpClearOf(base, [{ x: 120, y: 260, w: 100, h: 80 }]); // hangs over the box's top half
    expect(bumped.y).toBe(260 + 80 + 6);
    expect(bumped.x).toBe(base.x);
    expect(bumped.w).toBe(base.w);
    expect(bumped.h).toBe(base.h);
  });

  it("multiple obstacles take the deepest bottom — one move clears everything below", () => {
    const bumped = bumpClearOf(base, [
      { x: 120, y: 240, w: 80, h: 20 }, // shallow graze
      { x: 150, y: 280, w: 60, h: 60 }, // hangs deeper
    ]);
    expect(bumped.y).toBe(280 + 60 + 6);
    expect(bumped.y).toBeGreaterThan(base.y); // downward-only, never up
  });

  it("a bump that lands on a lower obstacle keeps going until clear", () => {
    const bumped = bumpClearOf(base, [
      { x: 120, y: 220, w: 80, h: 30 }, // pushes the box to y=256
      { x: 120, y: 260, w: 80, h: 40 }, // the landed-on box: overlap at y=256..300
    ]);
    expect(bumped.y).toBe(260 + 40 + 6);
  });

  it("a side bet with no horizontal share never moves the box", () => {
    expect(bumpClearOf(base, [{ x: 400, y: 220, w: 80, h: 80 }])).toEqual(base);
  });
});
