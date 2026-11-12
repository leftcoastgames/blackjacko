/**
 * The card-effects batch — landing snaps, felt ripples, motion streaks, hole
 * thunks, burns, and the dealer upcard menace family. Each effect resolves its
 * own target: live sprite when wired, demo card at the pit (menu only).
 */
import Phaser from "phaser";
import type { FxContext, FxDef, FxEvent } from "../types.ts";
import { burst, dealerTargets, fxId, glowSpot, ripple, settleTargets, shoeSpot, stampText } from "../helpers.ts";
import { image } from "../../kit.ts";
import { sigilTexture, sparkTexture } from "../textures.ts";
import { isAce, isTenValue } from "../../../core/card.ts";

/** The sprite a deal event just landed; a demo card only when unwired (the menu's trigger) — live play never fabricates. */
function dealTarget(ctx: FxContext, e?: FxEvent): { img: Phaser.GameObjects.Image; demo: boolean } | undefined {
  if (e && e.type === "deal") {
    const live = e.dest === "player" ? ctx.lineSprites(e.line) : ctx.dealerSprites();
    const last = live[live.length - 1];
    if (last) return { img: last, demo: false };
    return undefined; // a live event without its sprite skips the visual — the sound still plays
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
      const t = dealTarget(ctx, e);
      if (!t) return;
      landSnap(ctx, t.img);
      ctx.sfx.play("card-snap");
    },
  },
  {
    id: "card-flight-fx",
    label: "Card flights",
    category: "cards",
    desc: "Every card's flight gets its whoosh — the player's flit, the dealer's own voice.",
    defaultEnabled: true,
    events: ["deal-start"],
    play: (ctx, e) => {
      const dest = e?.type === "deal-start" ? e.dest : "player";
      const role = e?.type === "deal-start" ? e.role : "initial";
      if (dest === "dealer" && role === "up") ctx.sfx.play("dealer-ack"); // the grudging tip of the visor as the dealer shows
      ctx.sfx.play(dest === "dealer" ? "dealer-flit" : "card-flit");
    },
  },
  {
    id: "peek-fx",
    label: "The peek",
    category: "cards",
    desc: "The dealer checks the hole: the hiss and a yellow Peeking… stamp over the hand.",
    defaultEnabled: true,
    events: ["peek"],
    play: (ctx) => {
      const sprites = dealerTargets(ctx);
      if (sprites.length > 0) {
        const x = sprites.reduce((sum, s) => sum + s.x, 0) / sprites.length;
        const top = Math.min(...sprites.map((s) => s.y));
        stampText(ctx, x, top - 26, "Peeking…", "#ffd700", 900);
      }
      ctx.sfx.play("peek-hiss");
    },
  },
  {
    id: "peek-clean-fx",
    label: "The peek is clean",
    category: "cards",
    desc: "No natural under the ace: the dealer's exhale and a soft relief glow.",
    defaultEnabled: true,
    events: ["peek-clean"],
    play: (ctx) => {
      const hole = ctx.dealerSprites()[0];
      if (hole) glowSpot(ctx, hole.x, hole.y, 1.1, 0x7dffa0, 600);
      ctx.sfx.play("dealer-exhale");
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
      const t = dealTarget(ctx, e);
      if (!t) return;
      ripple(ctx, t.img.x, t.img.y, 1.4, 420);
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
      const t = dealTarget(ctx, e);
      if (!t) return;
      const to = { x: t.img.x, y: t.img.y };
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
      const t = dealTarget(ctx, e);
      if (!isHole && e) return;
      if (!t) return;
      landSnap(ctx, t.img, true);
      glowSpot(ctx, t.img.x, t.img.y, 1.2, 0x203040, 500);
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
    id: "double-impact-fx",
    label: "Double impact",
    category: "cards",
    desc: "The doubled card lands like a commitment: a meaty boom and the whole hand rumbles.",
    defaultEnabled: true,
    events: ["deal"],
    play: (ctx, e) => {
      if (e && (e.type !== "deal" || e.dest !== "player" || e.role !== "double")) return;
      const t = dealTarget(ctx, e);
      if (!t) return;
      const line = e?.type === "deal" ? e.line : 0;
      for (const c of ctx.lineSprites(line)) {
        ctx.scene.tweens.add({ targets: c, x: c.x + Phaser.Math.Between(-2.5, 2.5), duration: 45, yoyo: true, repeat: 5, ease: "Sine.easeInOut" });
      }
      ripple(ctx, t.img.x, t.img.y, 2.2, 520, 0xffd27a);
      ctx.sfx.play("double-impact");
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
    id: "shuffle-soundscape-fx",
    label: "Shuffle soundscape",
    category: "cards",
    desc: "The shuffle gets a voice: waterfall fwips, then the arcs and the riffle.",
    defaultEnabled: true,
    events: ["shuffle-start", "shuffle"],
    play: (ctx, e) => {
      if (e && e.type === "shuffle") {
        ctx.sfx.play("session-tally"); // the shoe is spent — the shoe's own tally
        return;
      }
      ctx.sfx.play("riffle-shuffle");
      ctx.scene.time.delayedCall(2200, () => ctx.sfx.play("shuffle-arcs"));
      ctx.scene.time.delayedCall(3600, () => ctx.sfx.play("shuffle-fwips"));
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
      const from = e?.type === "line-created" ? e.from : 0;
      const live = ctx.lineSprites(from);
      if (e && live.length === 0) return; // a live event without its sprites fabricates nothing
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
      ctx.scene.time.delayedCall(200, () => ctx.sfx.play("split-pingpong"));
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
      const up = dealer[dealer.length - 1] ?? (e ? undefined : ctx.demoCard(0)); // live play anchors to the row's newest sprite — only the menu fabricates
      if (!up) return;
      const id = fxId("menace");
      const halo = image(ctx.scene, sigilTexture(ctx.scene), up.x, up.y, { id, sr: "The ace's menace halo." });
      halo.setTint(0xff2a2a);
      halo.setBlendMode(Phaser.BlendModes.ADD);
      halo.setAlpha(0.85);
      halo.setScale(1.25);
      halo.setDepth(ctx.layer - 1);
      ctx.transient(halo, id);
      ctx.scene.tweens.add({ targets: halo, angle: 360, duration: 3000, repeat: -1 });
      ctx.scene.tweens.add({
        targets: halo,
        alpha: 0,
        duration: 3800,
        delay: 900,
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
      const up = dealer[dealer.length - 1] ?? (e ? undefined : ctx.demoCard(9)); // the up card is the row's newest sprite at its own beat
      if (!up) return;
      glowSpot(ctx, up.x, up.y, 1.5, 0x101820, 420);
    },
  },
];
