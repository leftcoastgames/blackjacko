import { describe, expect, it } from "vitest";
import { CEREMONY, CHIPS, CREDITS, FX } from "../src/config.ts";

/**
 * The depth-band law, pinned: the flipping half-piece's top band must clear
 * every known sprite band on the felt. This pin exists because the flip rode
 * a fossil constant from the negative-depth chip era until 2026-11-12 — the
 * day the resting band moved, the coin silently sank beneath the stacks.
 * The cut ceremony's band joined the law on 2026-11-23: the ritual rides
 * above every chip and wash, and the ceremony's click curtain stands above
 * everything while it runs.
 */
describe('the depth bands (ruled 2026-11-12)', () => {
  it('the flipping piece clears every known sprite band until it lands', () => {
    expect(CHIPS.flipDepth).toBeGreaterThan(CHIPS.depth + 20); // the resting stacks
    expect(CHIPS.flipDepth).toBeGreaterThan(CHIPS.dragDepth + 20); // the carried stacks
    expect(CHIPS.flipDepth).toBeGreaterThan(FX.layer + 60); // the washes ride the FX layer's top offset
    expect(CHIPS.flipDepth).toBeGreaterThan(260); // the shoe-intro title's band
  });

  it('the cut ceremony rides above the felt — chips, drags, and washes — under the mid-flip coin (ruled 2026-11-23)', () => {
    expect(CEREMONY.depth).toBeGreaterThan(CHIPS.depth + 20); // the resting stacks
    expect(CEREMONY.depth).toBeGreaterThan(CHIPS.dragDepth + 20); // a carried pile never covers the ritual
    expect(CEREMONY.depth).toBeGreaterThan(260); // the washes' band
    expect(CHIPS.flipDepth).toBeGreaterThan(CEREMONY.depth); // the coin stays the ceremony's ceiling
    expect(CEREMONY.curtainDepth).toBeGreaterThan(CHIPS.flipDepth); // the curtain swallows everything while it stands
  });

  it('the credits read above the ritual — the reading surface outlives it (re-ruled 2026-12-22)', () => {
    expect(CREDITS.depth).toBeGreaterThan(CEREMONY.depth); // the old -15 buried them under the chips (2c.4 superseded)
    expect(CREDITS.depth).toBeLessThan(CHIPS.flipDepth); // the coin stays the ceiling
  });
});