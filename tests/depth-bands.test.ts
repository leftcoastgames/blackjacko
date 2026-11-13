import { describe, expect, it } from "vitest";
import { CHIPS, FX } from "../src/config.ts";

/**
 * The depth-band law, pinned: the flipping half-piece's top band must clear
 * every known sprite band on the felt. This pin exists because the flip rode
 * a fossil constant from the negative-depth chip era until 2026-11-12 — the
 * day the resting band moved, the coin silently sank beneath the stacks.
 */
describe('the depth bands (ruled 2026-11-12)', () => {
  it('the flipping piece clears every known sprite band until it lands', () => {
    expect(CHIPS.flipDepth).toBeGreaterThan(CHIPS.depth + 20); // the resting stacks
    expect(CHIPS.flipDepth).toBeGreaterThan(CHIPS.dragDepth + 20); // the carried stacks
    expect(CHIPS.flipDepth).toBeGreaterThan(FX.layer + 60); // the washes ride the FX layer's top offset
    expect(CHIPS.flipDepth).toBeGreaterThan(260); // the shoe-intro title's band
  });
});