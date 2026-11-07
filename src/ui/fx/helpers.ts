/**
 * The FX composition kit — the shared moves every effect is built from:
 * stamps, bursts, washes, floats, vignette pulses, desaturation, and focus
 * points. Creation flows through the render kit; lifetimes through reap.
 */
import Phaser from "phaser";
import type { FxContext, FxEvent } from "./types.ts";
import { image, destroy, particles, text } from "../kit.ts";
import { glowTexture, ringTexture, starTexture, whiteTexture } from "./textures.ts";
import { cardSprite } from "../cardart.ts";
import type { LineOutcome } from "../../core/resolver.ts";

/** A transient counter for unique kit ids — every object registers with the shell. */
let seq = 0;

/** One unique kit id for a transient FX object. */
export function fxId(prefix: string): string {
  seq += 1;
  return `fx-${prefix}-${seq}`;
}

/** The outcome's display word and ink — the stamp and float vocabulary. */
export function outcomeWord(o: LineOutcome): { word: string; color: string } {
  const table: Record<LineOutcome, { word: string; color: string }> = {
    blackjack: { word: "BLACKJACK", color: "#ffd700" },
    "twenty-one": { word: "21", color: "#ffd700" },
    "super-bonus": { word: "SUPER BONUS", color: "#ffd700" },
    win: { word: "WIN", color: "#7dffa0" },
    push: { word: "PUSH", color: "#dddddd" },
    lose: { word: "LOSE", color: "#ff6b6b" },
    bust: { word: "BUST", color: "#ff4444" },
    surrender: { word: "SURRENDER", color: "#aaaaaa" },
    rescue: { word: "RESCUE", color: "#dddddd" },
  };
  return table[o];
}

/** The effect's focal point: the live line's home, or the bet spot in demo mode. */
export function spotOf(ctx: FxContext, e?: FxEvent): { x: number; y: number } {
  const l = ctx.layout();
  if (e && e.type === "settle") {
    const slot = l.lineSlots[Math.min(e.line, l.lineSlots.length - 1)];
    return { x: slot.x + slot.w / 2, y: slot.y + slot.h / 2 };
  }
  const p = l.player;
  return { x: p.x + p.w / 2, y: p.y + p.h / 2 };
}

/** The live line's card sprites; three demo cards only when unwired (the menu's trigger) — a live miss returns nothing. */
export function settleTargets(ctx: FxContext, e?: FxEvent): Phaser.GameObjects.Image[] {
  if (e && e.type === "settle") {
    const live = ctx.lineSprites(e.line);
    if (live.length > 0) return live;
    return []; // a live settle without its sprites fabricates nothing
  }
  const l = ctx.layout();
  const box = { x: l.pit.x + l.pit.w / 2 - l.metrics.cardW * 2, y: l.pit.y + l.pit.h / 2 - l.metrics.cardH / 2, w: l.metrics.cardW, h: l.metrics.cardH };
  const out: Phaser.GameObjects.Image[] = [];
  for (let i = 0; i < 3; i++) {
    const did = fxId("demo-card");
    const card = cardSprite(ctx.scene, ctx.deck(), 4 + i * 9, { x: box.x + i * (l.metrics.cardW + 8), y: box.y, w: box.w, h: box.h }, { id: did, debug: false });
    card.setDepth(ctx.layer - 10);
    ctx.transient(card, did);
    ctx.reap(card, did, 4000);
    out.push(card);
  }
  return out;
}

/** The dealer's live card sprites; two demo cards only when unwired (the menu's trigger) — a live miss returns nothing. */
export function dealerTargets(ctx: FxContext, e?: FxEvent): Phaser.GameObjects.Image[] {
  const live = ctx.dealerSprites();
  if (live.length > 0) return live;
  if (e) return []; // a live event without dealer sprites fabricates nothing
  const l = ctx.layout();
  const out: Phaser.GameObjects.Image[] = [];
  for (let i = 0; i < 2; i++) {
    const did = fxId("demo-dealer");
    const card = cardSprite(ctx.scene, ctx.deck(), 20 + i * 8, { x: l.dealer.x + l.dealer.w / 2 - l.metrics.cardW + i * (l.metrics.cardW + 10), y: l.dealer.y + l.dealer.h / 2 - l.metrics.cardH / 2, w: l.metrics.cardW, h: l.metrics.cardH }, { id: did, debug: false });
    card.setDepth(ctx.layer - 10);
    ctx.transient(card, did);
    ctx.reap(card, did, 4000);
    out.push(card);
  }
  return out;
}

/** A center point of the dealer zone — menace halos and demolition anchors. */
export function dealerSpot(ctx: FxContext): { x: number; y: number } {
  const d = ctx.layout().dealer;
  return { x: d.x + d.w / 2, y: d.y + d.h / 2 };
}

/** The shoe's mouth — trails and glints launch from here. */
export function shoeSpot(ctx: FxContext): { x: number; y: number } {
  const s = ctx.layout().shoe;
  return { x: s.x + s.w / 2, y: s.y + s.h / 2 };
}

/** The bet circle's center — chips, stomps, and shockwaves call it home. */
export function betSpot(ctx: FxContext): { x: number; y: number } {
  const p = ctx.layout().player;
  return { x: p.x + p.w / 2, y: p.y + p.h };
}

/** The side-bet spot a settle belongs to — the event's ear's center; the main circle when unwired (the menu's demo). */
export function sideBetSpot(ctx: FxContext, e?: FxEvent): { x: number; y: number } {
  const l = ctx.layout();
  const s = e?.type === "sidebet" ? l.sideBetSpots[Math.min(Math.max(e.spot, 0), l.sideBetSpots.length - 1)] : undefined;
  return s ? { x: s.x + s.w / 2, y: s.y + s.h / 2 } : betSpot(ctx);
}

/** Slam a rubber-stamp word at a point: big ink, back-ease scale, shake, fade. */
export function stampText(ctx: FxContext, x: number, y: number, word: string, color: string, ms = 1100): void {
  const id = fxId("stamp");
  const t = text(ctx.scene, x, y, word, {
    id,
    sr: `Effect stamp: ${word}.`,
    color,
    size: Math.max(28, Math.floor(ctx.layout().metrics.textSize * 2.4)),
    align: "center",
    stroke: "#000000",
    strokeWidth: 6,
  });
  t.setOrigin(0.5);
  t.setDepth(ctx.layer + 40);
  t.setScale(2.6);
  t.setAlpha(0.95);
  t.setAngle(Phaser.Math.Between(-7, 7));
  ctx.transient(t, id);
  ctx.scene.tweens.add({
    targets: t,
    scale: 1,
    duration: 170,
    ease: "Back.easeOut",
    onComplete: () => {
      ctx.scene.tweens.add({
        targets: t,
        alpha: 0,
        y: y - 14,
        delay: ms - 220,
        duration: 220,
        onComplete: () => ctx.reap(t, id, 0),
      });
    },
  });
}

/** Float a short line of text up or down from a point, then vanish — the spawn clamps onto the felt (a float never leaves it). */
export function floatText(ctx: FxContext, x: number, y: number, word: string, color: string, dy = -60, ms = 1300): void {
  const id = fxId("float");
  const t = text(ctx.scene, x, y, word, {
    id,
    sr: `Effect readout: ${word}.`,
    color,
    size: Math.max(20, Math.floor(ctx.layout().metrics.textSize * 1.5)),
    align: "center",
    stroke: "#000000",
    strokeWidth: 4,
  });
  t.setOrigin(0.5);
  const s = ctx.layout().safe;
  t.x = Math.max(s.x + t.width / 2 + 2, Math.min(x, s.x + s.w - t.width / 2 - 2));
  t.setDepth(ctx.layer + 30);
  ctx.transient(t, id);
  ctx.scene.tweens.add({
    targets: t,
    y: y + dy,
    alpha: 0,
    duration: ms,
    ease: dy < 0 ? "Cubic.easeOut" : "Quad.easeIn",
    onComplete: () => ctx.reap(t, id, 0),
  });
}

/** A pair of golden stars firing up-left and up-right in little gravity arcs — the 21 celebration. */
export function starArcPair(ctx: FxContext, x: number, y: number, ms = 950): void {
  const m = ctx.layout().metrics;
  const key = starTexture(ctx.scene);
  for (const dir of [-1, 1]) {
    const id = fxId("star");
    const t = image(ctx.scene, key, x, y, { id, sr: "Effect: a golden star arcs away." });
    t.setTint(0xffd700); // the bakery's star is white — the celebration tints it gold
    t.setDepth(ctx.layer + 40);
    t.setScale(0.3);
    t.setAlpha(0.95);
    const apex = y - (1.6 + Math.random() * 0.5) * m.cardH;
    const drift = dir * (1.5 + Math.random() * 0.5) * m.cardW;
    ctx.scene.tweens.add({ targets: t, scale: 1, duration: 90, ease: "Quad.easeOut" });
    ctx.scene.tweens.add({ targets: t, x: x + drift, duration: ms, ease: "Sine.easeOut" });
    ctx.scene.tweens.add({ targets: t, y: apex, duration: ms / 2, ease: "Quad.easeOut", yoyo: true });
    ctx.scene.tweens.add({ targets: t, angle: dir * (360 + Math.random() * 180), duration: ms });
    ctx.scene.tweens.add({
      targets: t,
      alpha: 0,
      delay: ms * 0.7,
      duration: ms * 0.3,
      onComplete: () => destroy(ctx.scene, t, id),
    });
  }
}

/** One particle explosion at a point; the emitter destroys itself after. */
export function burst(
  ctx: FxContext,
  x: number,
  y: number,
  key: string,
  opts: {
    count?: number;
    speed?: [number, number];
    lifespan?: number;
    scale?: [number, number];
    gravityY?: number;
    tint?: number;
    blend?: Phaser.BlendModes;
    angle?: { min: number; max: number };
    rotate?: { min: number; max: number };
  } = {},
): void {
  const id = fxId("burst");
  const em = particles(ctx.scene, x, y, key, {
    emitting: false,
    speed: { min: opts.speed?.[0] ?? 60, max: opts.speed?.[1] ?? 260 },
    lifespan: opts.lifespan ?? 900,
    scale: { start: opts.scale?.[0] ?? 0.9, end: opts.scale?.[1] ?? 0 },
    gravityY: opts.gravityY ?? 0,
    rotate: opts.rotate,
    angle: opts.angle,
    blendMode: opts.blend ?? Phaser.BlendModes.ADD,
  }, { id, sr: "A particle burst effect." });
  em.setDepth(ctx.layer);
  ctx.transient(em, id);
  if (opts.tint !== undefined) em.setParticleTint(opts.tint);
  em.explode(opts.count ?? 24, x, y);
  ctx.reap(em, id, (opts.lifespan ?? 900) + 240);
}

/** A full-screen color wash: fade in, hold, fade out (alpha peaks at peak). */
export function wash(ctx: FxContext, color: number, peak: number, ms: number, blend: Phaser.BlendModes = Phaser.BlendModes.ADD): void {
  const id = fxId("wash");
  const l = ctx.layout();
  const img = image(ctx.scene, whiteTexture(ctx.scene), l.width / 2, l.height / 2, { id, sr: "A screen color wash." });
  img.setDisplaySize(l.width + 8, l.height + 8);
  img.setTint(color);
  img.setAlpha(0);
  img.setBlendMode(blend);
  img.setDepth(ctx.layer + 60);
  ctx.transient(img, id);
  ctx.scene.tweens.add({
    targets: img,
    alpha: peak,
    duration: Math.round(ms * 0.25),
    yoyo: true,
    hold: Math.round(ms * 0.5),
    ease: "Sine.easeInOut",
    onComplete: () => ctx.reap(img, id, 0),
  });
}

/** An expanding ring at a point — the felt ripple and shockwave. */
export function ripple(ctx: FxContext, x: number, y: number, size: number, ms = 500, color?: number): void {
  const id = fxId("ripple");
  const img = image(ctx.scene, ringTexture(ctx.scene), x, y, { id, sr: "An expanding ring effect." });
  if (color !== undefined) img.setTint(color);
  img.setAlpha(0.9);
  img.setScale(0.1);
  img.setDepth(ctx.layer - 2);
  img.setBlendMode(Phaser.BlendModes.ADD);
  ctx.transient(img, id);
  ctx.scene.tweens.add({
    targets: img,
    scale: size,
    alpha: 0,
    duration: ms,
    ease: "Cubic.easeOut",
    onComplete: () => ctx.reap(img, id, 0),
  });
}


/** Pulse the camera's vignette: add, breathe, remove — WebGL only. */
export function vignettePulse(ctx: FxContext, pulses = 3, strength = 0.45, ms = 1400): void {
  if (!ctx.webgl()) return;
  const cam = ctx.scene.cameras.main;
  const ctrl = cam.filters.internal.addVignette(0.5, 0.5, 0.62, 0);
  const proxy = { s: 0 };
  ctx.scene.tweens.add({
    targets: proxy,
    s: strength,
    duration: ms,
    ease: "Sine.easeInOut",
    onUpdate: () => {
      ctrl.strength = proxy.s * (0.6 + 0.4 * Math.abs(Math.sin((proxy.s / strength) * Math.PI * pulses)));
    },
    onComplete: () => {
      ctrl.strength = 0;
      cam.filters.internal.remove(ctrl);
    },
  });
}

/** Desaturate the whole camera and back — the loss and silence treatment. */
export function desaturate(ctx: FxContext, ms = 900, strength = 1): void {
  if (!ctx.webgl()) {
    wash(ctx, 0x606060, 0.3 * strength, ms, Phaser.BlendModes.MULTIPLY);
    return;
  }
  const cam = ctx.scene.cameras.main;
  const ctrl = cam.filters.internal.addColorMatrix();
  const proxy = { v: 0 };
  ctx.scene.tweens.add({
    targets: proxy,
    v: strength,
    duration: Math.round(ms * 0.35),
    yoyo: true,
    hold: Math.round(ms * 0.3),
    ease: "Sine.easeInOut",
    onUpdate: () => {
      ctrl.colorMatrix.grayscale(proxy.v, false);
    },
    onComplete: () => {
      ctrl.colorMatrix.grayscale(0, false);
      cam.filters.internal.remove(ctrl);
    },
  });
}

/** A soft glow spot that pulses and fades — halos, glints, hearts of scenes. */
export function glowSpot(ctx: FxContext, x: number, y: number, size: number, color: number, ms = 900): void {
  const id = fxId("glow");
  const img = image(ctx.scene, glowTexture(ctx.scene), x, y, { id, sr: "A soft glow effect." });
  img.setTint(color);
  img.setScale(size);
  img.setAlpha(0);
  img.setBlendMode(Phaser.BlendModes.ADD);
  img.setDepth(ctx.layer - 1);
  ctx.transient(img, id);
  ctx.scene.tweens.add({
    targets: img,
    alpha: 0.85,
    duration: Math.round(ms * 0.3),
    yoyo: true,
    hold: Math.round(ms * 0.4),
    ease: "Sine.easeInOut",
    onComplete: () => ctx.reap(img, id, 0),
  });
}
