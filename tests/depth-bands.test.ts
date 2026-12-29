/**
 * The depth-band law, pinned: the flipping half-piece's band clears every
 * sprite band, the ceremony rides above the wash, and the click curtain
 * stands above everything while it runs (the 2026-11-12 fossil is dead).
 */
import { describe, expect, it } from "vitest";
import { CEREMONY, CHIPS, FX } from "../src/config.ts";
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
});