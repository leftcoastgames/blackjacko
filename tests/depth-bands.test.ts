import { describe, expect, it } from "vitest";
import { CEREMONY, CHIPS, CREDITS, FX } from "../src/config.ts";

/**
 * The depth-band law, pinned: the chips sit BELOW the cards (re-ruled
 * 2026-12-22 — the old above-cards band 150 and the flip's above-everything
 * ride are superseded by the sitting law). This pin exists because the flip
 * rode a fossil constant from the negative-depth chip era until 2026-11-12 —
 * the day the resting band moved, the coin silently sank beneath the stacks.
 * The cut ceremony's band joined the law on 2026-11-23: the ritual rides
 * above every chip and wash, and the ceremony's click curtain stands above
 * everything while it runs.
 */
describe('the depth bands (the sitting law, re-ruled 2026-12-22)', () => {
  const chipTop = CHIPS.depth + 20 * 0.1; // a full 20-stack's topmost chip (the per-chip step, stack.ts)

  it('chips sit under the cards — every chip band clears the lowest live card (2, the dealer hole)', () => {
    expect(chipTop).toBeLessThan(2);
    expect(CHIPS.dragDepth).toBeGreaterThan(chipTop); // a carried pile clears every resting chip
    expect(CHIPS.dragDepth).toBeLessThan(2); // and still under the cards
    expect(CHIPS.flipDepth).toBeGreaterThan(CHIPS.dragDepth); // the coin clears the carried pile
    expect(CHIPS.flipDepth).toBeLessThan(2); // a chip is a chip — under the cards
  });

  it('chips ride above the furniture — the shoe deck, the conveyor, and every felt print', () => {
    expect(CHIPS.depth).toBeGreaterThan(-6.5); // the shoe deck's and center deck's band
    expect(CHIPS.depth).toBeGreaterThan(-8); // the discard conveyor's band
    expect(CHIPS.depth).toBeGreaterThan(-14); // the felt furniture: circles, bays, bear
  });

  it('the cut ceremony rides above the felt — cards, chips, drags, and washes (ruled 2026-11-23)', () => {
    expect(CEREMONY.depth).toBeGreaterThan(30); // the mid-flight card band
    expect(CEREMONY.depth).toBeGreaterThan(260); // the washes' band
    expect(CEREMONY.curtainDepth).toBeGreaterThan(CEREMONY.depth); // the curtain swallows everything while it stands
  });

  it('the credits read above the ritual — the reading surface outlives it (re-ruled 2026-12-22)', () => {
    expect(CREDITS.depth).toBeGreaterThan(CEREMONY.depth); // the old -15 buried them under the chips (2c.4 superseded)
  });

  it('the FX layer keeps its headroom above the felt\'s readouts', () => {
    expect(FX.layer).toBeGreaterThan(100); // the readouts' band
    expect(CHIPS.flipDepth).toBeLessThan(FX.layer); // the coin is a chip — every FX stamp clears it
  });
});