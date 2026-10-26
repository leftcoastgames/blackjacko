/**
 * The card-effects batch — landing snaps, felt ripples, motion streaks, hole
 * thunks, flip shine, burns, and the dealer upcard menace family. Each effect
 * resolves its own target: live sprite when wired, demo card at the pit.
 */
import Phaser from "phaser";
import type { FxContext, FxDef, FxEvent } from "../types.ts";
import { burst, fxId, glowSpot, ripple, settleTargets, shoeSpot } from "../helpers.ts";
import { image } from "../../kit.ts";
import { sigilTexture, sparkTexture, whiteTexture } from "../textures.ts";
import { isAce, isTenValue } from "../../../core/card.ts";

/** The sprite a deal event just landed, or a fresh demo card at the pit. */
function dealTarget(ctx: FxContext, e?: FxEvent): { img: Phaser.GameObjects.Image; demo: boolean } {
  if (e && e.type === "deal") {
    const live = e.dest === "player" ? ctx.lineSprites(e.line) : ctx.dealerSprites();
    const last = live[live.length - 1];
    if (last) return { img: last, demo: false };
  }
  return { img: ctx.demoCard(), demo: true };
}

/** Squash-and-stretch one landing card, with a micro camera drop. */
export function landSnap(ctx: FxContext, img: Phaser.GameObjects.Image, heavy = false): void {
  const sy = img.scaleY;
  const sx = img.scaleX;
  const drop = heavy ? 0.82 : 0.88;
  ctx.scene.tweens.add({
    targets: img,
    scaleY: sy * drop,
    scaleX: sx * 1.06,
    duration: 70,
    yoyo: true,
    ease: "Quad.easeOut",
  });
  ctx.shake(heavy ? 0.004 : 0.0012, heavy ? 160 : 90);
}

/** The card batch: deal juice, hole drama, dealer menace, and the burn whisk. */
export const CARD_EFFECTS: FxDef[] = [
  {
    id: "card-land-snap",
    label: "Landing snap + squash",
    category: "cards",
    desc: "Every card overshoots and squash-stretches on landing, with a micro camera drop.",
    defaultEnabled: true,
    events: ["deal"],
    play: (ctx, e) => {
      const { img } = dealTarget(ctx, e);
      landSnap(ctx, img);
      ctx.sfx.play("card-snap");
    },
  },
  {
    id: "card-felt-ripple",
    label: "Felt ripple",
    category: "cards",
    desc: "A ring ripples out from the landing point — the felt is physical.",
    defaultEnabled: true,
    events: ["deal"],
    play: (ctx, e) => {
      const { img } = dealTarget(ctx, e);
      ripple(ctx, img.x, img.y, 1.4, 420);
    },
  },
  {
    id: "card-motion-streak",
    label: "Motion streak",
    category: "cards",
    desc: "Glow dots streak from the shoe to the landing spot — the card leaves a wake.",
    defaultEnabled: true,
    events: ["deal"],
    play: (ctx, e) => {
      const from = shoeSpot(ctx);
      const { img } = dealTarget(ctx, e);
      const to = { x: img.x, y: img.y };
      const steps = 6;
      for (let i = 0; i < steps; i++) {
        const k = i / (steps - 1);
        const id = fxId("streak");
        const dot = image(ctx.scene, sparkTexture(ctx.scene), from.x + (to.x - from.x) * k, from.y + (to.y - from.y) * k, { id, sr: "A motion streak dot." });
        dot.setBlendMode(Phaser.BlendModes.ADD);
        dot.setScale(0.5);
        dot.setAlpha(0);
        dot.setDepth(ctx.layer - 4);
        ctx.transient(dot, id);
        ctx.scene.tweens.add({
          targets: dot,
          alpha: 0.7,
          duration: 90,
          delay: i * 28,
          yoyo: true,
          onComplete: () => ctx.reap(dot, id, 0),
        });
      }
    },
  },
  {
    id: "hole-thunk-fx",
    label: "Hole card thunk",
    category: "cards",
    desc: "The dealer's secret lands heavier: a deeper squash, a dark pulse, a thud.",
    defaultEnabled: true,
    events: ["deal"],
    play: (ctx, e) => {
      const isHole = e?.type === "deal" && e.role === "hole";
      const { img } = dealTarget(ctx, e);
      if (!isHole && e) return;
      landSnap(ctx, img, true);
      glowSpot(ctx, img.x, img.y, 1.2, 0x203040, 500);
      ctx.sfx.play("hole-thunk");
    },
  },
  {
    id: "shoe-glint",
    label: "Shoe glint",
    category: "cards",
    desc: "A spark flashes at the shoe's mouth every time a card leaves it.",
    defaultEnabled: true,
    events: ["deal"],
    play: (ctx) => {
      const s = shoeSpot(ctx);
      burst(ctx, s.x, s.y, sparkTexture(ctx.scene), { count: 5, speed: [20, 90], lifespan: 380, scale: [0.25, 0] });
      ctx.sfx.play("shoe-chik");
    },
  },
  {
    id: "flip-shine-fx",
    label: "Hole flip shine",
    category: "cards",
    desc: "The reveal: a light streak sweeps the hole card and the camera blinks.",
    defaultEnabled: true,
    events: ["hole-revealed"],
    play: (ctx) => {
      const dealer = ctx.dealerSprites();
      const hole = dealer[0] ?? ctx.demoCard(47);
      const id = fxId("sweep");
      const l = ctx.layout();
      const bar = image(ctx.scene, whiteTexture(ctx.scene), hole.x - l.metrics.cardW, hole.y, { id, sr: "A light sweep effect." });
      bar.setDisplaySize(l.metrics.cardW * 0.3, l.metrics.cardH * 1.3);
      bar.setAngle(-18);
      bar.setBlendMode(Phaser.BlendModes.ADD);
      bar.setAlpha(0.85);
      bar.setDepth(ctx.layer + 5);
      ctx.transient(bar, id);
      ctx.scene.tweens.add({
        targets: bar,
        x: hole.x + l.metrics.cardW,
        duration: 260,
        ease: "Cubic.easeOut",
        onComplete: () => ctx.reap(bar, id, 0),
      });
      ctx.scene.cameras.main.flash(120, 255, 255, 220);
      ctx.sfx.play("card-flip");
    },
  },
  {
    id: "burn-whisk",
    label: "Burn whisk",
    category: "cards",
    desc: "The burned card leaves a streak toward the discard and a smoke puff.",
    defaultEnabled: true,
    events: ["burn"],
    play: (ctx) => {
      const d = ctx.layout().discard;
      const from = shoeSpot(ctx);
      const to = { x: d.x + d.w / 2, y: d.y + d.h / 2 };
      for (let i = 0; i < 5; i++) {
        const k = i / 4;
        const id = fxId("whisk");
        const dot = image(ctx.scene, sparkTexture(ctx.scene), from.x + (to.x - from.x) * k, from.y + (to.y - from.y) * k, { id, sr: "A burn streak dot." });
        dot.setBlendMode(Phaser.BlendModes.ADD);
        dot.setAlpha(0.6);
        dot.setDepth(ctx.layer - 4);
        ctx.transient(dot, id);
        ctx.scene.tweens.add({ targets: dot, alpha: 0, duration: 300, delay: i * 40, onComplete: () => ctx.reap(dot, id, 0) });
      }
      ctx.sfx.play("card-slide");
    },
  },
  {
    id: "card-settle-tap",
    label: "Split settle tap",
    category: "cards",
    desc: "On a split, the surviving cards do a small reseat bounce and a tk-tk-tk.",
    defaultEnabled: true,
    events: ["line-created"],
    play: (ctx, e) => {
      const line = e?.type === "line-created" ? e.line : 0;
      const live = ctx.lineSprites(line);
      const cards = live.length > 0 ? live : settleTargets(ctx);
      for (const [i, c] of cards.entries()) {
        ctx.scene.tweens.add({
          targets: c,
          y: c.y - 6,
          duration: 80,
          delay: i * 60,
          yoyo: true,
          ease: "Quad.easeOut",
        });
      }
      ctx.sfx.play("settle-tk");
    },
  },
  {
    id: "dealer-ace-menace",
    label: "Dealer ace menace",
    category: "cards",
    desc: "The dealer's ace wears a slowly rotating red sigil halo and a drone.",
    defaultEnabled: true,
    events: ["deal"],
    play: (ctx, e) => {
      if (e && (e.type !== "deal" || e.dest !== "dealer" || e.role !== "up" || e.card === undefined || !isAce(e.card))) return;
      const dealer = ctx.dealerSprites();
      const up = dealer[1] ?? ctx.demoCard(0);
      const id = fxId("menace");
      const halo = image(ctx.scene, sigilTexture(ctx.scene), up.x, up.y, { id, sr: "The ace's menace halo." });
      halo.setTint(0xff2a2a);
      halo.setBlendMode(Phaser.BlendModes.ADD);
      halo.setAlpha(0.75);
      halo.setScale(1.15);
      halo.setDepth(ctx.layer - 1);
      ctx.transient(halo, id);
      ctx.scene.tweens.add({ targets: halo, angle: 360, duration: 3000, repeat: -1 });
      ctx.scene.tweens.add({
        targets: halo,
        alpha: 0,
        duration: 2600,
        delay: 400,
        ease: "Sine.easeIn",
        onComplete: () => ctx.reap(halo, id, 0),
      });
      ctx.sfx.play("ace-menace");
    },
  },
  {
    id: "dealer-ten-thud-fx",
    label: "Dealer ten thud",
    category: "cards",
    desc: "A ten-value upcard lands heavy: camera drop, dark flash, sub boom.",
    defaultEnabled: true,
    events: ["deal"],
    play: (ctx, e) => {
      if (e && (e.type !== "deal" || e.dest !== "dealer" || e.role !== "up" || e.card === undefined || !isTenValue(e.card))) return;
      ctx.shake(0.003, 140);
      ctx.sfx.play("ten-thud");
      const dealer = ctx.dealerSprites();
      const up = dealer[1] ?? ctx.demoCard(9);
      glowSpot(ctx, up.x, up.y, 1.5, 0x101820, 420);
    },
  },
];
