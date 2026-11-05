/**
 * The pixel chip set's contract: every denomination and the half-dollar piece
 * have a baked png on disk (the 32x36 pixel cylinder), so the runtime can
 * preload the whole set under the house texture keys.
 */
import { describe, it, expect } from "vitest";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { DENOMS } from "../src/ui/chips/defs.ts";
import { pxChipKey, pxHalfKey } from "../src/ui/chips/art.ts";

describe("the pixel chip pngs", () => {
  const onDisk = new Set(readdirSync(join("public", "assets", "chips", "pixel")));

  it("every denomination has a baked png", () => {
    for (const d of DENOMS) expect(onDisk.has(`${d.value}.png`), `${d.value}.png`).toBe(true);
  });

  it("the half-dollar piece has both sides", () => {
    expect(onDisk.has("0.5-heads.png")).toBe(true);
    expect(onDisk.has("0.5-tails.png")).toBe(true);
  });

  it("the px texture keys map one-to-one onto the baked files", () => {
    for (const d of DENOMS) {
      const key = pxChipKey(d.value);
      expect(key).toBe(`bjchip-px-${d.value}`);
      expect(onDisk.has(`${d.value}.png`)).toBe(true);
    }
    expect(pxHalfKey("heads")).toBe("bjhalf-px-heads");
  });
});
