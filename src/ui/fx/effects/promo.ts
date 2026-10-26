/**
 * The promo-chip batch — the wagered-chip lifecycle: beam drops, shockwaves,
 * sigil holograms, burning stakes, shatter fountains, porcelain deaths, void
 * stamps, quicksand, silence, scorch marks, mitosis, and the binary orbit.
 */
import Phaser from "phaser";
import type { FxContext, FxDef } from "../types.ts";
import { betSpot, burst, desaturate, fxId, ripple, stampText, wash } from "../helpers.ts";
import { image } from "../../kit.ts";
import { chipTexture, coinTexture, flameTexture, shardTexture, sigilTexture, smokeTexture, sparkTexture, whiteTexture } from "../textures.ts";

/** One demo promo chip image at a point — the family's shared actor. */
function promoChip(ctx: FxContext, x: number, y: number, color = 0x9c27b0): { img: Phaser.GameObjects.Image; id: string } {
  const r = ctx.layout().metrics.chipR * 1.6;
  const id = fxId("promo");
  const img = image(ctx.scene, chipTexture(ctx.scene, color), x, y, { id, sr: "A promotional chip." });
  img.setDisplaySize(r * 2, r * 2);
  img.setDepth(ctx.layer - 6);
  ctx.transient(img, id);
  return { img, id };
}

/** The promo batch: the chips that warp the game get a full life cycle. */
export const PROMO_EFFECTS: FxDef[] = [
  {
    id: "promo-beam-drop",
    label: "Beam drop",
    category: "promo",
    desc: "Time dilates: the chip descends in a light beam, lands with a bass drop.",
    defaultEnabled: true,
    events: ["manual"],
    play: (ctx) => {
      const spot = betSpot(ctx);
      const l = ctx.layout();
      const beamId = fxId("beam");
      const beam = image(ctx.scene, whiteTexture(ctx.scene), spot.x, spot.y - l.height * 0.25, { id: beamId, sr: "The promo chip's light beam." });
      beam.setDisplaySize(l.metrics.chipR * 2.6, l.height * 0.5);
      beam.setBlendMode(Phaser.BlendModes.ADD);
      beam.setAlpha(0);
      beam.setDepth(ctx.layer - 7);
      ctx.transient(beam, beamId);
      ctx.scene.tweens.add({ targets: beam, alpha: 0.5, duration: 300, yoyo: true, hold: 500 });
      const { img, id: chipId } = promoChip(ctx, spot.x, spot.y - l.height * 0.3);
      ctx.scene.tweens.add({ targets: img, y: spot.y, duration: 700, ease: "Sine.easeIn" });
      ctx.sfx.play("promo-activate");
      ctx.scene.time.delayedCall(700, () => {
        ripple(ctx, spot.x, spot.y, 3.2, 650, 0x9c27b0);
        ctx.shake(0.006, 240);
        ctx.sfx.play("promo-motif-mirage");
      });
      ctx.reap(img, chipId, 6000);
    },
  },
  {
    id: "promo-shockwave",
    label: "Shockwave slam",
    category: "promo",
    desc: "A double ring ripples the felt and nudges the whole table.",
    defaultEnabled: true,
    events: ["manual"],
    play: (ctx) => {
      const spot = betSpot(ctx);
      ripple(ctx, spot.x, spot.y, 3, 600, 0xffffff);
      ctx.scene.time.delayedCall(160, () => ripple(ctx, spot.x, spot.y, 4.6, 800, 0x9c27b0));
      ctx.shake(0.005, 200);
      ctx.sfx.play("promo-activate");
    },
  },
  {
    id: "promo-sigil-hologram",
    label: "Sigil hologram",
    category: "promo",
    desc: "The chip projects a rotating rune ring above the table while it lives.",
    defaultEnabled: true,
    events: ["manual"],
    play: (ctx) => {
      const spot = betSpot(ctx);
      promoChip(ctx, spot.x, spot.y);
      const id = fxId("sigil");
      const sig = image(ctx.scene, sigilTexture(ctx.scene), spot.x, spot.y - ctx.layout().metrics.cardH * 1.2, { id, sr: "The promo chip's hologram." });
      sig.setTint(0xb490ff);
      sig.setBlendMode(Phaser.BlendModes.ADD);
      sig.setAlpha(0);
      sig.setScale(1.4);
      sig.setDepth(ctx.layer + 2);
      ctx.transient(sig, id);
      ctx.scene.tweens.add({ targets: sig, alpha: 0.8, duration: 400 });
      ctx.scene.tweens.add({ targets: sig, angle: 360, duration: 2600, repeat: -1 });
      ctx.scene.tweens.add({ targets: sig, y: sig.y - 14, duration: 900, yoyo: true, repeat: -1, ease: "Sine.easeInOut" });
      ctx.sfx.play("promo-motif-mirage");
      ctx.reap(sig, id, 4200);
    },
  },
  {
    id: "promo-palette-possession",
    label: "Palette possession",
    category: "promo",
    desc: "The whole scene re-lights in the chip's family color while it's live.",
    defaultEnabled: true,
    events: ["manual"],
    play: (ctx) => {
      wash(ctx, 0x6a2fbf, 0.2, 3400);
      ctx.sfx.play("promo-motif-mirage");
    },
  },
  {
    id: "promo-burning-stake",
    label: "Burning stake",
    category: "promo",
    desc: "The wagered chip smolders at the edges — the stake is literally burning.",
    defaultEnabled: true,
    events: ["manual"],
    play: (ctx) => {
      const spot = betSpot(ctx);
      promoChip(ctx, spot.x, spot.y, 0xd98324);
      for (let i = 0; i < 5; i++) {
        ctx.scene.time.delayedCall(i * 700, () => {
          burst(ctx, spot.x + Phaser.Math.Between(-12, 12), spot.y - 6, flameTexture(ctx.scene), {
            count: 8,
            speed: [30, 110],
            lifespan: 800,
            scale: [0.55, 0],
            angle: { min: 250, max: 290 },
          });
        });
      }
      ctx.sfx.play("promo-crackle");
    },
  },
  {
    id: "promo-heartbeat-chip",
    label: "Chip heartbeat",
    category: "promo",
    desc: "The chip pulses like a heart, accelerating as the hand resolves.",
    defaultEnabled: true,
    events: ["manual"],
    play: (ctx) => {
      const spot = betSpot(ctx);
      const { img } = promoChip(ctx, spot.x, spot.y, 0x2f8fbf);
      const s = img.scaleX;
      const gaps = [0, 420, 760, 1020, 1220];
      for (const at of gaps) {
        ctx.scene.tweens.add({ targets: img, scaleX: s * 1.16, scaleY: s * 1.16, duration: 110, delay: at, yoyo: true, ease: "Quad.easeOut" });
      }
      ctx.sfx.play("promo-heartbeat");
    },
  },
  {
    id: "promo-shatter-fountain",
    label: "Shatter fountain (win)",
    category: "promo",
    desc: "The chip bursts: shards fountain up, coins rain, the motif resolves major.",
    defaultEnabled: true,
    events: ["manual"],
    play: (ctx) => {
      const spot = betSpot(ctx);
      ctx.scene.cameras.main.flash(130, 255, 220, 255);
      burst(ctx, spot.x, spot.y, shardTexture(ctx.scene), { count: 26, speed: [220, 520], lifespan: 1000, scale: [1, 0.1], gravityY: 700, blend: Phaser.BlendModes.ADD });
      ctx.scene.time.delayedCall(150, () => {
        burst(ctx, spot.x, spot.y - 10, coinTexture(ctx.scene), { count: 24, speed: [160, 400], lifespan: 1300, scale: [0.9, 0.3], gravityY: 600, angle: { min: 230, max: 310 }, blend: Phaser.BlendModes.NORMAL });
      });
      ctx.sfx.play("promo-shatter");
      ctx.sfx.play("promo-win");
    },
  },
  {
    id: "promo-porcelain-snap",
    label: "Porcelain snap (loss)",
    category: "promo",
    desc: "The chip cracks in half and the halves fall flat in slow motion.",
    defaultEnabled: true,
    events: ["manual"],
    play: (ctx) => {
      const spot = betSpot(ctx);
      const r = ctx.layout().metrics.chipR * 1.6;
      const halves: { img: Phaser.GameObjects.Image; id: string }[] = [];
      for (const dir of [-1, 1]) {
        const id = fxId("half");
        const half = image(ctx.scene, chipTexture(ctx.scene, 0x9c27b0), spot.x + dir * 2, spot.y, { id, sr: "A broken promo chip half." });
        half.setDisplaySize(r * 1.35, r * 2);
        half.setDepth(ctx.layer - 6);
        ctx.transient(half, id);
        halves.push({ img: half, id });
      }
      ctx.sfx.play("promo-porcelain");
      for (const [i, h] of halves.entries()) {
        const dir = i === 0 ? -1 : 1;
        ctx.scene.tweens.add({
          targets: h.img,
          x: h.img.x + dir * r * 2.2,
          y: h.img.y + 26,
          angle: dir * 80,
          duration: 900,
          delay: 120,
          ease: "Quad.easeIn",
          onComplete: () => ctx.reap(h.img, h.id, 0),
        });
      }
      ctx.shake(0.004, 200);
    },
  },
  {
    id: "promo-void-stamp",
    label: "VOID stamp (loss)",
    category: "promo",
    desc: "A red ink VOID slams across the dead chip and the table flinches.",
    defaultEnabled: true,
    events: ["manual"],
    play: (ctx) => {
      const spot = betSpot(ctx);
      promoChip(ctx, spot.x, spot.y, 0x555566);
      stampText(ctx, spot.x, spot.y - 30, "VOID", "#ff3b30", 1200);
      ctx.shake(0.005, 220);
      ctx.sfx.play("promo-loss");
    },
  },
  {
    id: "promo-quicksand-sink",
    label: "Quicksand sink (loss)",
    category: "promo",
    desc: "The chip slowly sinks into the felt, fighting all the way down.",
    defaultEnabled: true,
    events: ["manual"],
    play: (ctx) => {
      const spot = betSpot(ctx);
      const { img, id: chipId } = promoChip(ctx, spot.x, spot.y, 0x7a6a4f);
      ctx.sfx.play("promo-poof");
      ctx.scene.tweens.add({
        targets: img,
        scaleY: img.scaleY * 0.06,
        scaleX: img.scaleX * 1.15,
        alpha: 0.4,
        duration: 1500,
        delay: 250,
        ease: "Sine.easeIn",
        onComplete: () => ctx.reap(img, chipId, 0),
      });
      ctx.scene.time.delayedCall(1100, () => {
        burst(ctx, spot.x, spot.y, smokeTexture(ctx.scene), { count: 8, speed: [15, 60], lifespan: 1200, scale: [0.9, 0.1], blend: Phaser.BlendModes.NORMAL });
      });
    },
  },
  {
    id: "promo-moment-silence",
    label: "Moment of silence (loss)",
    category: "promo",
    desc: "The room ducks and desaturates; one high sine rings for the fallen chip.",
    defaultEnabled: true,
    events: ["manual"],
    play: (ctx) => {
      const spot = betSpot(ctx);
      promoChip(ctx, spot.x, spot.y, 0x444455);
      desaturate(ctx, 1800, 1);
      ctx.sfx.play("promo-silence");
    },
  },
  {
    id: "promo-scorch-mark",
    label: "Scorch mark (loss)",
    category: "promo",
    desc: "Where the chip died, a scorch stays on the felt for the whole session.",
    defaultEnabled: true,
    events: ["manual"],
    play: (ctx) => {
      const spot = betSpot(ctx);
      const id = fxId("scorch");
      const scorch = image(ctx.scene, smokeTexture(ctx.scene), spot.x, spot.y, { id, sr: "A scorch mark where a promo chip died." });
      scorch.setTint(0x1a1208);
      scorch.setDisplaySize(ctx.layout().metrics.chipR * 5, ctx.layout().metrics.chipR * 3.4);
      scorch.setAlpha(0);
      scorch.setDepth(-30);
      ctx.transient(scorch, id);
      ctx.scene.tweens.add({ targets: scorch, alpha: 0.85, duration: 900, ease: "Quad.easeOut" });
      ctx.sfx.play("promo-loss");
    },
  },
  {
    id: "promo-mitosis",
    label: "Mitosis (win)",
    category: "promo",
    desc: "The chip splits in two: you keep it AND win its twin.",
    defaultEnabled: true,
    events: ["manual"],
    play: (ctx) => {
      const spot = betSpot(ctx);
      const twins: { img: Phaser.GameObjects.Image; id: string }[] = [];
      for (let i = 0; i < 2; i++) {
        const t = promoChip(ctx, spot.x, spot.y, i === 0 ? 0x1dd1a1 : 0x18a886);
        twins.push(t);
      }
      ctx.sfx.play("promo-motif-gold");
      for (const [i, t] of twins.entries()) {
        const dir = i === 0 ? -1 : 1;
        ctx.scene.tweens.add({
          targets: t.img,
          x: t.img.x + dir * ctx.layout().metrics.chipR * 3,
          duration: 700,
          delay: 180,
          ease: "Back.easeOut",
          onComplete: () => ctx.reap(t.img, t.id, 2600),
        });
      }
      ctx.sfx.play("promo-win");
    },
  },
  {
    id: "promo-expiry-poof",
    label: "Expiry poof",
    category: "promo",
    desc: "A this-shoe-only chip evaporates at the shuffle — a tiny sad pfff.",
    defaultEnabled: true,
    events: ["manual"],
    play: (ctx) => {
      const spot = betSpot(ctx);
      const { img, id: chipId } = promoChip(ctx, spot.x, spot.y, 0x9c88ff);
      ctx.sfx.play("promo-poof");
      ctx.scene.tweens.add({ targets: img, alpha: 0, scaleX: img.scaleX * 0.5, scaleY: img.scaleY * 0.5, duration: 700, delay: 200, ease: "Quad.easeIn", onComplete: () => ctx.reap(img, chipId, 0) });
      ctx.scene.time.delayedCall(240, () => {
        burst(ctx, spot.x, spot.y, smokeTexture(ctx.scene), { count: 9, speed: [20, 70], lifespan: 1100, scale: [0.8, 0], blend: Phaser.BlendModes.NORMAL });
      });
    },
  },
  {
    id: "promo-binary-orbit",
    label: "Binary orbit",
    category: "promo",
    desc: "Two live chips orbit each other, then fuse in one chord and a shockwave.",
    defaultEnabled: true,
    events: ["manual"],
    play: (ctx) => {
      const spot = betSpot(ctx);
      const a = promoChip(ctx, spot.x, spot.y, 0x9c27b0);
      const b = promoChip(ctx, spot.x, spot.y, 0xf5a623);
      const r = ctx.layout().metrics.chipR * 2.2;
      const orbit = { t: 0 };
      ctx.sfx.play("promo-orbit");
      ctx.scene.tweens.add({
        targets: orbit,
        t: 1,
        duration: 2400,
        ease: "Sine.easeInOut",
        onUpdate: () => {
          const a1 = orbit.t * Math.PI * 6;
          a.img.x = spot.x + Math.cos(a1) * r;
          a.img.y = spot.y + Math.sin(a1) * r * 0.6;
          b.img.x = spot.x - Math.cos(a1) * r;
          b.img.y = spot.y - Math.sin(a1) * r * 0.6;
        },
        onComplete: () => {
          ripple(ctx, spot.x, spot.y, 3.4, 700, 0xffd700);
          burst(ctx, spot.x, spot.y, sparkTexture(ctx.scene), { count: 26, tint: 0xffd700, speed: [120, 380], lifespan: 800 });
          ctx.shake(0.004, 200);
          ctx.reap(a.img, a.id, 0);
          ctx.reap(b.img, b.id, 0);
        },
      });
    },
  },
];
