/**
 * The side-bet batch — one visual motif per bet, paired with its leitmotif:
 * the Over/Under mirror, Perfect Pairs unison, Royal Match coronation, Ladies'
 * flutter, Buster demolition, the wishing well, 21+3's kit, MTD's echo.
 */
import Phaser from "phaser";
import type { FxContext, FxDef } from "../types.ts";
import type { SideBetId } from "../../../core/sidebets.ts";
import { burst, dealerSpot, fxId, glowSpot, ripple, sideBetSpot, wash } from "../helpers.ts";
import { image } from "../../kit.ts";
import { coinTexture, heartTexture, shardTexture, sparkTexture, starTexture } from "../textures.ts";

/** A simple up or down arrow glyph image — the Over/Under mirror's tongue. */
function arrowGlyph(ctx: FxContext, x: number, y: number, up: boolean, color: number): { img: Phaser.GameObjects.Image; id: string } {
  const id = fxId("arrow");
  const r = ctx.layout().metrics.chipR;
  const img = image(ctx.scene, sparkTexture(ctx.scene), x, y, { id, sr: up ? "An up arrow glyph." : "A down arrow glyph." });
  img.setTint(color);
  img.setBlendMode(Phaser.BlendModes.ADD);
  img.setScale(1.6);
  img.setAngle(up ? 0 : 180);
  void r;
  return { img, id };
}

/** The tier's own recipe for the bets whose sounds are tier-named — the live event plays one tier, never the cascade (manual demos keep it). */
function tierRecipe(bet: SideBetId, tier: string): string | undefined {
  const t = tier.toLowerCase();
  if (bet === "perfect-pairs") return t.includes("perfect") ? "sb-pairs-perfect" : "sb-pairs-colored";
  if (bet === "twenty-one-plus-three") {
    if (t.includes("straight flush")) return "sb-213-sf";
    if (t.includes("three of a kind")) return "sb-213-trips";
    if (t.includes("straight")) return "sb-213-straight";
    return "sb-213-flush"; // flush, and the suited-pair fallback
  }
  return undefined; // the other motifs' sound beats are the motif itself, not tier showcases
}

/** The side-bet batch: every bet speaks its own visual dialect. */
export const SIDEBET_EFFECTS: FxDef[] = [
  {
    id: "sb-over-under-mirror",
    label: "Over/Under mirror",
    category: "sidebets",
    desc: "Over rises gold, Under sinks blue — two identical shapes, mirrored.",
    defaultEnabled: true,
    sideBets: ["over13", "under13"],
    events: ["sidebet", "manual"],
    play: (ctx, e) => {
      const spot = sideBetSpot(ctx, e);
      // the direction rides the bet id (over13 / under13 are separate bets); the manual demo shows both arrows
      const over = !e || e.type !== "sidebet" || e.bet === "over13";
      const under = !e || e.type !== "sidebet" || e.bet === "under13";
      if (over) {
        const up = arrowGlyph(ctx, spot.x - 60, spot.y - 40, true, 0xffd700);
        ctx.transient(up.img, up.id);
        ctx.scene.tweens.add({ targets: up.img, y: spot.y - 150, alpha: 0, duration: 900, ease: "Cubic.easeOut", onComplete: () => ctx.reap(up.img, up.id, 0) });
        ctx.sfx.play("sb-over");
      }
      if (under) {
        const down = arrowGlyph(ctx, spot.x + 60, spot.y - 40, false, 0x4aa8ff);
        ctx.transient(down.img, down.id);
        ctx.scene.tweens.add({ targets: down.img, y: spot.y + 60, alpha: 0, duration: 900, ease: "Cubic.easeOut", onComplete: () => ctx.reap(down.img, down.id, 0) });
        ctx.scene.time.delayedCall(500, () => ctx.sfx.play("sb-under"));
      }
      if (over && under) ctx.scene.time.delayedCall(1000, () => ctx.sfx.play("sb-teeter")); // the demo's mirror beat
    },
  },
  {
    id: "sb-pairs-unison",
    label: "Perfect Pairs unison",
    category: "sidebets",
    desc: "Two ghost cards pulse in perfect unison — the paytable as one audible idea.",
    defaultEnabled: true,
    sideBets: ["perfect-pairs"],
    events: ["sidebet", "manual"],
    play: (ctx, e) => {
      const spot = sideBetSpot(ctx, e);
      const m = ctx.layout().metrics;
      for (let i = 0; i < 2; i++) {
        const id = fxId("pair");
        const ghost = image(ctx.scene, sparkTexture(ctx.scene), spot.x + (i === 0 ? -m.cardW * 0.6 : m.cardW * 0.6), spot.y - m.cardH * 0.8, { id, sr: "A pairs unison pulse." });
        ghost.setTint(0xffd9f2);
        ghost.setBlendMode(Phaser.BlendModes.ADD);
        ghost.setScale(1.8);
        ghost.setAlpha(0);
        ctx.transient(ghost, id);
        ctx.scene.tweens.add({
          targets: ghost,
          alpha: 0.9,
          scale: 2.6,
          duration: 420,
          yoyo: true,
          repeat: 1,
          delay: i * 20,
          onComplete: () => ctx.reap(ghost, id, 0),
        });
      }
      // the tier's own recipe; the manual demo keeps the full cascade
      const live = e && e.type === "sidebet" ? tierRecipe(e.bet, e.tier) : undefined;
      if (live) {
        ctx.sfx.play(live);
      } else {
        ctx.sfx.play("sb-pairs-perfect");
        ctx.scene.time.delayedCall(900, () => ctx.sfx.play("sb-pairs-colored"));
        ctx.scene.time.delayedCall(1700, () => ctx.sfx.play("sb-pairs-mixed"));
      }
    },
  },
  {
    id: "sb-royal-match",
    label: "Royal Match coronation",
    category: "sidebets",
    desc: "A gold star shower and a trumpet fanfare — the court pays its respects.",
    defaultEnabled: true,
    sideBets: ["royal-match"],
    events: ["sidebet", "manual"],
    play: (ctx, e) => {
      const spot = sideBetSpot(ctx, e);
      burst(ctx, spot.x, spot.y - 40, starTexture(ctx.scene), { count: 18, tint: 0xffd700, speed: [120, 340], lifespan: 1200, scale: [1, 0.2], gravityY: 240 });
      ripple(ctx, spot.x, spot.y, 2.6, 600, 0xffd700);
      ctx.sfx.play("sb-royal-fanfare");
      ctx.scene.time.delayedCall(400, () => ctx.sfx.play("sb-royal-full"));
    },
  },
  {
    id: "sb-lucky-ladies",
    label: "Lucky Ladies flutter",
    category: "sidebets",
    desc: "Hearts flutter upward with a dreamy double-thump — the bet speaks in crushes.",
    defaultEnabled: true,
    sideBets: ["lucky-ladies"],
    events: ["sidebet", "manual"],
    play: (ctx, e) => {
      const spot = sideBetSpot(ctx, e);
      for (let i = 0; i < 10; i++) {
        ctx.scene.time.delayedCall(i * 110, () => {
          burst(ctx, spot.x + Phaser.Math.Between(-60, 60), spot.y + Phaser.Math.Between(-10, 20), heartTexture(ctx.scene), {
            count: 1,
            speed: [30, 90],
            lifespan: 1400,
            scale: [0.7, 0.1],
            angle: { min: 250, max: 290 },
            blend: Phaser.BlendModes.NORMAL,
          });
        });
      }
      ctx.sfx.play("sb-ladies-flutter");
    },
  },
  {
    id: "sb-buster-demolition",
    label: "Buster demolition",
    category: "sidebets",
    desc: "The dealer's house cracks and rains debris — tiered by their card count.",
    defaultEnabled: true,
    sideBets: ["buster"],
    events: ["sidebet", "manual"],
    play: (ctx) => {
      const d = dealerSpot(ctx);
      ctx.shake(0.006, 500);
      glowSpot(ctx, d.x, d.y, 2.4, 0x3a2a1a, 600);
      for (let i = 0; i < 3; i++) {
        ctx.scene.time.delayedCall(i * 260, () => {
          burst(ctx, d.x + Phaser.Math.Between(-70, 70), d.y + Phaser.Math.Between(-20, 20), shardTexture(ctx.scene), {
            count: 12,
            speed: [60, 200],
            lifespan: 1300,
            scale: [0.8, 0.2],
            gravityY: 520,
            blend: Phaser.BlendModes.NORMAL,
          });
        });
      }
      ctx.sfx.play("sb-buster-1");
      ctx.scene.time.delayedCall(700, () => ctx.sfx.play("sb-buster-2"));
      ctx.scene.time.delayedCall(1400, () => ctx.sfx.play("sb-buster-3"));
    },
  },
  {
    id: "sb-lucky-well",
    label: "Lucky Lucky wishing well",
    category: "sidebets",
    desc: "A coin arcs in, the well ripples, the stars twinkle their consent.",
    defaultEnabled: true,
    sideBets: ["lucky-lucky"],
    events: ["sidebet", "manual"],
    play: (ctx, e) => {
      const spot = sideBetSpot(ctx, e);
      const coinId = fxId("wellcoin");
      const coin = image(ctx.scene, coinTexture(ctx.scene), spot.x - 120, spot.y - 120, { id: coinId, sr: "A coin arcing into the well." });
      coin.setDepth(ctx.layer);
      ctx.transient(coin, coinId);
      ctx.scene.tweens.add({
        targets: coin,
        x: spot.x,
        y: spot.y,
        duration: 520,
        ease: "Quad.easeIn",
        onComplete: () => {
          ctx.reap(coin, coinId, 0);
          ripple(ctx, spot.x, spot.y, 2.4, 700, 0x66ccff);
          burst(ctx, spot.x, spot.y, starTexture(ctx.scene), { count: 10, tint: 0xaef1ff, speed: [60, 200], lifespan: 900, scale: [0.8, 0] });
        },
      });
      ctx.sfx.play("sb-lucky-well");
      ctx.scene.time.delayedCall(600, () => ctx.sfx.play("sb-lucky-777"));
    },
  },
  {
    id: "sb-213-poker-kit",
    label: "21+3 poker kit",
    category: "sidebets",
    desc: "The poker hand stings in sequence: flush wash, straight rungs, trips knocks, the fusion.",
    defaultEnabled: true,
    sideBets: ["twenty-one-plus-three"],
    events: ["sidebet", "manual"],
    play: (ctx, e) => {
      const spot = sideBetSpot(ctx, e);
      const steps: Record<string, { t: number; go: () => void }> = {
        "sb-213-flush": { t: 0, go: () => { wash(ctx, 0x2f7fd6, 0.16, 700); ctx.sfx.play("sb-213-flush"); } },
        "sb-213-straight": { t: 0, go: () => { ctx.sfx.play("sb-213-straight"); for (let i = 0; i < 3; i++) glowSpot(ctx, spot.x + (i - 1) * 46, spot.y - 30, 1, 0x7dffa0, 420); } },
        "sb-213-trips": { t: 0, go: () => { ctx.sfx.play("sb-213-trips"); for (let i = 0; i < 3; i++) ctx.scene.time.delayedCall(i * 130, () => ctx.shake(0.004, 90)); } },
        "sb-213-sf": { t: 0, go: () => { wash(ctx, 0xffd700, 0.2, 900); ctx.sfx.play("sb-213-sf"); } },
        "sb-213-suited": { t: 0, go: () => { ctx.sfx.play("sb-213-suited"); burst(ctx, spot.x, spot.y, shardTexture(ctx.scene), { count: 20, speed: [150, 400], lifespan: 900, scale: [0.9, 0.1], blend: Phaser.BlendModes.ADD }); } },
      };
      // the live event plays the won tier's own sting; the manual demo keeps the full cascade
      const live = e && e.type === "sidebet" ? tierRecipe(e.bet, e.tier) : undefined;
      const run = live && steps[live] ? [steps[live]] : Object.values(steps);
      for (const [i, step] of run.entries()) ctx.scene.time.delayedCall(i * 800, step.go);
    },
  },
  {
    id: "sb-match-dealer-echo",
    label: "Match the Dealer echo",
    category: "sidebets",
    desc: "A pulse pings between your cards and the dealer's, converging in unison.",
    defaultEnabled: true,
    sideBets: ["match-the-dealer"],
    events: ["sidebet", "manual"],
    play: (ctx, e) => {
      const from = sideBetSpot(ctx, e);
      const to = dealerSpot(ctx);
      for (let i = 0; i < 3; i++) {
        ctx.scene.time.delayedCall(i * 380, () => {
          const id = fxId("echo");
          const dot = image(ctx.scene, sparkTexture(ctx.scene), from.x, from.y, { id, sr: "A match echo pulse." });
          dot.setBlendMode(Phaser.BlendModes.ADD);
          dot.setScale(1.2);
          ctx.transient(dot, id);
          ctx.scene.tweens.add({
            targets: dot,
            x: to.x,
            y: to.y,
            alpha: 0,
            duration: 340,
            ease: "Cubic.easeInOut",
            onComplete: () => ctx.reap(dot, id, 0),
          });
        });
      }
      ctx.sfx.play("sb-mtd-echo");
      ctx.scene.time.delayedCall(1100, () => ctx.sfx.play("sb-mtd-suited"));
    },
  },
  {
    id: "sb-flamenco",
    label: "Buster Spanish flamenco",
    category: "sidebets",
    desc: "Castanet flash-pairs and strum streaks — the one side bet with a genre.",
    defaultEnabled: true,
    sideBets: ["buster-spanish"],
    events: ["sidebet", "manual"],
    play: (ctx) => {
      const d = dealerSpot(ctx);
      const l = ctx.layout();
      for (let i = 0; i < 4; i++) {
        ctx.scene.time.delayedCall(i * 300, () => {
          glowSpot(ctx, d.x + Phaser.Math.Between(-80, 80), d.y, 1.2, 0xff5a5a, 260);
          ctx.shake(0.002, 80);
        });
      }
      for (let i = 0; i < 4; i++) {
        const id = fxId("strum");
        const strum = image(ctx.scene, sparkTexture(ctx.scene), d.x - l.metrics.cardW, d.y + 30 + i * 14, { id, sr: "A flamenco strum streak." });
        strum.setTint(0xffb347);
        strum.setBlendMode(Phaser.BlendModes.ADD);
        strum.setScale(1.6, 0.4);
        strum.setAlpha(0.85);
        ctx.transient(strum, id);
        ctx.scene.tweens.add({ targets: strum, x: d.x + l.metrics.cardW * 1.5, alpha: 0, duration: 360, delay: 1200 + i * 60, ease: "Cubic.easeOut", onComplete: () => ctx.reap(strum, id, 0) });
      }
      ctx.sfx.play("sb-busterspanish");
      ctx.scene.time.delayedCall(1600, () => ctx.sfx.play("sb-busterspanish-ole"));
      ctx.scene.time.delayedCall(1600, () => {
        burst(ctx, d.x, d.y, shardTexture(ctx.scene), { count: 18, tint: 0xff5a5a, speed: [120, 320], lifespan: 1000, scale: [0.9, 0.1], gravityY: 420, blend: Phaser.BlendModes.NORMAL });
      });
    },
  },
];
