/**
 * The riffle fidget — the poker player's idle shuffle as one animation:
 * the held stack splits in half (bottom left, top right), then the chips
 * interleave back into one pile, offsets relative to the live base.
 */
import type Phaser from "phaser";
import { CHIPS } from "../../config.ts";
import type { SfxDirectorLike } from "../fx/types.ts";
import type { Chip, ChipStack } from "./stack.ts";
import { slotRel } from "./stack.ts";

/** The riffle's dependencies: the scene's tween engine and the sound door. */
export interface RiffleDeps {
  scene: Phaser.Scene;
  sfx: SfxDirectorLike;
}

/** Interleave two half-lists bottom-up, bottom half leading — the riffle's landing order. */
function interleave(bottom: Chip[], top: Chip[]): Chip[] {
  const out: Chip[] = [];
  const n = Math.max(bottom.length, top.length);
  for (let i = 0; i < n; i++) {
    const b = bottom[i];
    if (b) out.push(b);
    const t = top[i];
    if (t) out.push(t);
  }
  return out;
}

/** Tween one chip's transient x offset, syncing the stack as it moves. */
function tweenOx(deps: RiffleDeps, stack: ChipStack, chip: Chip, to: number, ms: number): Promise<void> {
  return new Promise((resolve) => {
    deps.scene.tweens.add({
      targets: chip,
      ox: to,
      duration: ms,
      ease: "Cubic.easeOut",
      onUpdate: () => stack.sync(),
      onComplete: () => resolve(),
    });
  });
}

/** Play one riffle on a stack of two or more chips; resolves when the pile settles. */
export async function riffleStack(deps: RiffleDeps, stack: ChipStack): Promise<void> {
  const n = stack.chips.length;
  if (n < 2) return;
  const g = stack.geom;
  const spread = g.r * CHIPS.riffle.spread;
  const bottomCount = Math.ceil(n / 2);
  const bottom = stack.chips.slice(0, bottomCount);
  const top = stack.chips.slice(bottomCount);
  const order = interleave(bottom, top);
  deps.sfx.play("chip-riffle");
  // phase 1 — the split: bottom half left, top half right, side by side
  const flights = stack.chips.map((chip) =>
    tweenOx(deps, stack, chip, bottom.includes(chip) ? -spread : spread, 190),
  );
  await Promise.all(flights);
  // phase 2 — the riffle home: every chip slides to its landing slot, staggered bottom-up
  await Promise.all(
    order.map((chip, finalIndex) => {
      const currentIndex = stack.chips.indexOf(chip);
      const dy = slotRel(finalIndex, g) - slotRel(currentIndex, g);
      return new Promise<void>((resolve) => {
        deps.scene.tweens.add({
          targets: chip,
          ox: 0,
          oy: dy,
          duration: 150,
          delay: finalIndex * CHIPS.riffle.step,
          ease: "Sine.easeInOut",
          onUpdate: () => stack.sync(),
          onComplete: () => resolve(),
        });
      });
    }),
  );
  // phase 3 — the settle: commit the landing order only if the stack still holds
  // exactly the riffled chips — a concurrent rewrite (a color-up mid-riffle) wins,
  // and the riffle must never resurrect chips the stack has since spent or burned
  const stillRiffled =
    stack.chips.length === order.length && stack.chips.every((chip) => order.includes(chip));
  if (stillRiffled) stack.chips = order;
  stack.clearOffsets();
  for (const chip of stack.chips) {
    deps.scene.tweens.add({
      targets: chip.img,
      scaleY: chip.img.scaleY * 0.9,
      duration: 70,
      yoyo: true,
      ease: "Quad.easeOut",
    });
  }
  await new Promise<void>((resolve) => deps.scene.time.delayedCall(CHIPS.riffle.settle, () => resolve()));
  stack.sync();
}
