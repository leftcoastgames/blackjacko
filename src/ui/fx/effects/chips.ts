/**
 * The chip batch — the clink family's visuals: placement pops, stack ladders,
 * payout cascades, loss rakes, push nudges, trembling stacks, and the bet
 * spot's swirl. Demo stacks materialize at the live bet spot for review.
 */
import Phaser from "phaser";
import type { FxContext, FxDef } from "../types.ts";
import { betSpot, burst, dealerSpot, fxId, ripple } from "../helpers.ts";
import { image } from "../../kit.ts";
import { chipTexture, coinTexture, smokeTexture, sparkTexture } from "../textures.ts";

/** The demo stack's chip colors, bottom-up — the classic casino ladder. */
const CHIP_COLORS = [0xd63447, 0x2e86de, 0x1dd1a1, 0xf5c542, 0x9c88ff] as const;

/** Spawn one chip image at a point, at a stack height, with a unique id — reaped at ttl (the sweep's backstop stands behind it). */
function chipAt(ctx: FxContext, x: number, y: number, colorIndex: number, ttl: number): Phaser.GameObjects.Image {
  const r = ctx.layout().metrics.chipR;
  const color = CHIP_COLORS[colorIndex % CHIP_COLORS.length] as number;
  const id = fxId("chip");
  const img = image(ctx.scene, chipTexture(ctx.scene, color), x, y, { id, sr: "A casino chip effect sprite." });
  img.setDisplaySize(r * 2, r * 2);
  img.setDepth(ctx.layer - 8);
  ctx.transient(img, id);
  ctx.reap(img, id, ttl);
  return img;
}

/** The chip batch: the table's money language. */
export const CHIP_EFFECTS: FxDef[] = [
  {
    id: "chip-place-pop",
    label: "Chip place pop",
    category: "chips",
    desc: "A chip drops onto the spot: squash, ring ripple, pitched clack.",
    defaultEnabled: true,
    events: ["manual"],
    play: (ctx) => {
      const spot = betSpot(ctx);
      const r = ctx.layout().metrics.chipR;
      const chip = chipAt(ctx, spot.x, spot.y - r * 4, 0, 900);
      ctx.scene.tweens.add({ targets: chip, y: spot.y, duration: 220, ease: "Bounce.easeOut" });
      ctx.scene.tweens.add({
        targets: chip,
        scaleX: chip.scaleX * 1.15,
        scaleY: chip.scaleY * 0.8,
        duration: 90,
        delay: 220,
        yoyo: true,
      });
      ripple(ctx, spot.x, spot.y, 1.1, 420);
      ctx.sfx.play("chip-place");
    },
  },
  {
    id: "stack-ladder-fx",
    label: "Stack ladder",
    category: "chips",
    desc: "Five chips stack one by one, each landing a note up the pentatonic.",
    defaultEnabled: true,
    events: ["manual"],
    play: (ctx) => {
      const spot = betSpot(ctx);
      const r = ctx.layout().metrics.chipR;
      for (let i = 0; i < 5; i++) {
        const chip = chipAt(ctx, spot.x + Phaser.Math.Between(-3, 3), spot.y - r * 6 - i * r * 0.5, i, 1600);
        ctx.scene.tweens.add({ targets: chip, y: spot.y - r * 0.55 - i * r * 0.5, duration: 240, delay: i * 130, ease: "Bounce.easeOut" });
        ctx.scene.time.delayedCall(i * 130, () => ctx.sfx.play("chip-place"));
      }
      ctx.scene.time.delayedCall(5 * 130, () => ctx.sfx.play("chip-stack-ladder"));
    },
  },
  {
    id: "payout-cascade-fx",
    label: "Payout cascade (demo)",
    category: "chips",
    desc: "The house pays: chips fly from the dealer's tray to the bet spot, spinning.",
    defaultEnabled: true,
    events: ["manual"],
    play: (ctx, e) => {
      const delta = e?.type === "bankroll" ? e.units - e.prev : 5;
      if (delta <= 0) return; // pays only on gains — losses are the rake's, pushes are nobody's
      const from = dealerSpot(ctx);
      const to = betSpot(ctx);
      for (let i = 0; i < 5; i++) {
        const chip = chipAt(ctx, from.x, from.y, i + 2, 2400);
        ctx.scene.tweens.add({
          targets: chip,
          x: to.x + Phaser.Math.Between(-8, 8),
          y: to.y - i * ctx.layout().metrics.chipR * 0.5,
          angle: Phaser.Math.Between(-360, 360),
          duration: 420,
          delay: i * 90,
          ease: "Cubic.easeOut",
        });
      }
      ctx.sfx.play("payout-cascade");
    },
  },
  {
    id: "loss-rake-fx",
    label: "Loss rake (demo)",
    category: "chips",
    desc: "The house drags the bet away: chips slide dealer-ward and fade.",
    defaultEnabled: true,
    events: ["manual"],
    play: (ctx, e) => {
      const delta = e?.type === "bankroll" ? e.units - e.prev : -5;
      if (delta >= 0) return; // rakes only on losses — wins are the cascade's
      const to = dealerSpot(ctx);
      const spot = betSpot(ctx);
      const r = ctx.layout().metrics.chipR;
      for (let i = 0; i < 3; i++) {
        const chip = chipAt(ctx, spot.x, spot.y - i * r * 0.5, i, 2200);
        ctx.scene.tweens.add({
          targets: chip,
          x: to.x,
          y: to.y,
          alpha: 0.2,
          duration: 520,
          delay: i * 70,
          ease: "Quad.easeIn",
        });
      }
      ctx.sfx.play("loss-rake");
    },
  },
  {
    id: "push-nudge-fx",
    label: "Push nudge",
    category: "chips",
    desc: "A push bet does the lazy slide home — nobody won, everybody sighs.",
    defaultEnabled: true,
    events: ["manual"],
    play: (ctx) => {
      const spot = betSpot(ctx);
      const chip = chipAt(ctx, spot.x - 26, spot.y - 8, 1, 1200);
      ctx.scene.tweens.add({ targets: chip, x: spot.x, duration: 700, ease: "Bounce.easeOut" });
      ctx.sfx.play("push-bump");
    },
  },
  {
    id: "chip-tremble-fx",
    label: "Chip tremble",
    category: "chips",
    desc: "An at-risk stack vibrates — the longer the shot, the harder the rattle.",
    defaultEnabled: true,
    events: ["manual"],
    play: (ctx) => {
      const spot = betSpot(ctx);
      const r = ctx.layout().metrics.chipR;
      const stack: Phaser.GameObjects.Image[] = [];
      for (let i = 0; i < 3; i++) stack.push(chipAt(ctx, spot.x, spot.y - i * r * 0.5, i, 3800));
      for (const chip of stack) {
        const home = chip.x;
        ctx.scene.tweens.add({
          targets: chip,
          x: home + 2.2,
          duration: 55,
          yoyo: true,
          repeat: 26,
          ease: "Sine.easeInOut",
        });
      }
      ctx.sfx.play("chip-tremble");
    },
  },
  {
    id: "bet-spot-swirl",
    label: "Bet spot swirl",
    category: "chips",
    desc: "The empty spot breathes: a slow rotating sparkle ring marking home.",
    defaultEnabled: true,
    events: ["manual"],
    play: (ctx) => {
      const spot = betSpot(ctx);
      const r = ctx.layout().metrics.chipR;
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const id = fxId("swirl");
        const dot = image(ctx.scene, sparkTexture(ctx.scene), spot.x + Math.cos(a) * r * 1.5, spot.y + Math.sin(a) * r * 1.5, { id, sr: "A bet spot sparkle." });
        dot.setBlendMode(Phaser.BlendModes.ADD);
        dot.setScale(0.5);
        dot.setDepth(ctx.layer - 5);
        ctx.transient(dot, id);
        ctx.scene.tweens.add({
          targets: dot,
          angle: 360,
          duration: 1600,
          repeat: 1,
          onUpdate: () => {
            const k = (dot.angle / 360) % 1;
            dot.x = spot.x + Math.cos(a + k * Math.PI * 2) * r * 1.5;
            dot.y = spot.y + Math.sin(a + k * Math.PI * 2) * r * 1.5;
          },
          onComplete: () => ctx.reap(dot, id, 0),
        });
      }
    },
  },
  {
    id: "coin-rain",
    label: "Coin rain",
    category: "chips",
    desc: "The big-payout ceiling: coins fall across the whole player band.",
    defaultEnabled: true,
    events: ["manual"],
    play: (ctx) => {
      const l = ctx.layout();
      for (let i = 0; i < 3; i++) {
        burst(ctx, l.player.x + Phaser.Math.Between(0, l.player.w), l.player.y + 10, coinTexture(ctx.scene), {
          count: 14,
          speed: [30, 120],
          lifespan: 1600,
          scale: [0.9, 0.4],
          gravityY: 380,
          angle: { min: 260, max: 280 },
          blend: Phaser.BlendModes.NORMAL,
        });
      }
      ctx.sfx.play("kaching");
    },
  },
  {
    id: "smoke-puff",
    label: "Smoke puff",
    category: "chips",
    desc: "A soft grey bloom — the death puff shared by expiries and poofs.",
    defaultEnabled: true,
    events: ["manual"],
    play: (ctx) => {
      const spot = betSpot(ctx);
      burst(ctx, spot.x, spot.y, smokeTexture(ctx.scene), {
        count: 10,
        speed: [20, 80],
        lifespan: 1300,
        scale: [1.2, 0.2],
        blend: Phaser.BlendModes.NORMAL,
      });
      ctx.sfx.play("promo-poof");
    },
  },
];
