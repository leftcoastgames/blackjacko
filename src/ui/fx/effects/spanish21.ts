/**
 * The Spanish 21 bonus batch — countups for the card-count tiers, a three-reel
 * slot machine for the 6-7-8 / 7-7-7 combos, and the super bonus's fourth seven.
 * Every beat follows the recipes' own clock; the suit class stamps above the last.
 */
import Phaser from "phaser";
import type { FxContext, FxDef, FxEvent } from "../types.ts";
import type { Sp21Bonus } from "../../../core/hand.ts";
import { SP21_REEL_STOPS } from "../../sfx/recipes.ts";
import { burst, fxId, glowSpot, ripple, spotOf, stampText, wash } from "../helpers.ts";
import { graphics, text } from "../../kit.ts";
import { coinTexture, sparkTexture } from "../textures.ts";

/** The settle event's bonus payload: live hands celebrate only what paid; the menu's manual trigger demos; other events stay silent. */
export function settleBonus(e: FxEvent | undefined, demo: Sp21Bonus): Sp21Bonus | undefined {
  if (e?.type === "settle") return e.bonus;
  if (e) return undefined;
  return demo;
}

/** The countup's beat in ms — the countup recipes space their notes at 0.26s to match. */
const COUNT_BEAT = 260;

/** One stamped digit with a note: slams in oversized, settles, then dims beneath its successors. */
function countStamp(ctx: FxContext, spot: { x: number; y: number }, n: number, i: number): void {
  const id = fxId("count");
  const l = ctx.layout();
  const t = text(ctx.scene, spot.x + (i % 2 === 0 ? -6 : 6), spot.y - l.metrics.cardH * 0.55, String(i), {
    id,
    sr: `Bonus count: ${i}.`,
    color: "#ffd700",
    size: Math.max(30, Math.floor(l.metrics.textSize * 3)),
    align: "center",
    stroke: "#000000",
    strokeWidth: 5,
  });
  t.setOrigin(0.5, 0.5);
  t.setDepth(ctx.layer + 42);
  t.setAngle(i % 2 === 0 ? -7 : 7);
  t.setScale(1.5);
  ctx.transient(t, id);
  ctx.scene.tweens.add({ targets: t, scale: 1, duration: 150, ease: "Back.easeOut" });
  ctx.scene.tweens.add({ targets: t, alpha: 0.4, delay: COUNT_BEAT, duration: COUNT_BEAT });
  ctx.reap(t, id, (n + 1) * COUNT_BEAT + 1200);
}

/** The countup recipes by tier — literal ids so the wiring scan sees the pairing. */
const COUNTUP_RECIPE: Record<"cards5" | "cards6" | "cards7", string> = {
  cards5: "sp21-five-card",
  cards6: "sp21-six-card",
  cards7: "sp21-seven-card",
};

/** The three-reel machine over a hand: framed box, spinning digits, locks on the recipe's clock. */
function machine(
  ctx: FxContext,
  spot: { x: number; y: number },
  finals: string[],
  stops: readonly number[],
  sfxId: string,
  lifeMs?: number,
): { cols: Phaser.GameObjects.Text[]; endMs: number; cy: number; y0: number; boxH: number } {
  const l = ctx.layout();
  const colW = Math.max(26, Math.floor(l.metrics.cardW * 0.42));
  const boxW = colW * 3 + 20;
  const boxH = Math.max(60, Math.floor(l.metrics.cardH * 0.58));
  const x0 = Math.round(spot.x - boxW / 2);
  const y0 = Math.round(spot.y - boxH - l.metrics.cardH * 0.4);
  const cy = y0 + boxH / 2;
  const life = lifeMs ?? stops[2] * 1000 + 1900;
  const gid = fxId("slot-frame");
  const g = graphics(ctx.scene, { id: gid, sr: "A slot machine bonus frame." });
  g.fillStyle(0x02140a, 0.88);
  g.fillRoundedRect(x0, y0, boxW, boxH, 8);
  g.lineStyle(2, 0xffd700, 0.95);
  g.strokeRoundedRect(x0, y0, boxW, boxH, 8);
  g.setDepth(ctx.layer + 40);
  ctx.transient(g, gid);
  ctx.reap(g, gid, life);
  const faces = "2345679KQ";
  const cols = finals.map((fin, i) => {
    const id = fxId("slot-reel");
    const t = text(ctx.scene, x0 + 10 + colW * (i + 0.5), cy, "7", {
      id,
      sr: `Slot reel ${i + 1}.`,
      color: "#e8f5ee",
      size: Math.floor(boxH * 0.62),
      align: "center",
      stroke: "#000000",
      strokeWidth: 3,
    });
    t.setOrigin(0.5, 0.5);
    t.setDepth(ctx.layer + 41);
    ctx.transient(t, id);
    ctx.reap(t, id, life);
    const spin = ctx.scene.time.addEvent({
      delay: 64,
      loop: true,
      callback: () => t.setText(faces[Math.floor(Math.random() * faces.length)]),
    });
    ctx.scene.time.delayedCall(stops[i] * 1000, () => {
      spin.remove();
      t.setText(fin);
      t.setColor("#ffd700");
      ctx.scene.tweens.add({ targets: t, scale: { from: 1.45, to: 1 }, duration: 150, ease: "Back.easeOut" });
    });
    return t;
  });
  ctx.sfx.play(sfxId);
  return { cols, endMs: stops[2] * 1000 + 420, cy, y0, boxH };
}

/** The Spanish 21 bonus celebrations: the countup, the slot machine, and the fourth seven. */
export const SPANISH_EFFECTS: FxDef[] = [
  {
    id: "sp21-countup-fx",
    label: "Card-count bonus countup",
    category: "settle",
    desc: "The hand counts itself: 1, 2, 3… one stamp per card on the run's notes, then BONUS slams beneath.",
    defaultEnabled: true,
    events: ["settle"],
    play: (ctx, e) => {
      const b = settleBonus(e, { id: "cards5", suits: "mixed", tier: 1.5 });
      if (!b || (b.id !== "cards5" && b.id !== "cards6" && b.id !== "cards7")) return;
      const n = b.id === "cards5" ? 5 : b.id === "cards6" ? 6 : 7;
      const recipe = COUNTUP_RECIPE[b.id];
      const spot = spotOf(ctx, e);
      for (let i = 1; i <= n; i++) ctx.scene.time.delayedCall(i * COUNT_BEAT, () => countStamp(ctx, spot, n, i));
      ctx.scene.time.delayedCall((n + 1) * COUNT_BEAT + 60, () => {
        stampText(ctx, spot.x, spot.y + ctx.layout().metrics.cardH * 0.35, "BONUS", "#ffd700");
      });
      ctx.sfx.play(recipe);
    },
  },
  {
    id: "sp21-slot-fx",
    label: "Slot machine combo",
    category: "settle",
    desc: "Three reels spin over the hand and lock 6-7-8 or 7-7-7 on the recipe's clock — bells and coins for the sevens; the suit class stamps above.",
    defaultEnabled: true,
    events: ["settle"],
    play: (ctx, e) => {
      const b = settleBonus(e, { id: "678", suits: "mixed", tier: 1.5 });
      if (!b || (b.id !== "678" && b.id !== "777")) return;
      const spot = spotOf(ctx, e);
      const is777 = b.id === "777";
      const m = machine(ctx, spot, is777 ? ["7", "7", "7"] : ["6", "7", "8"], SP21_REEL_STOPS, is777 ? "sp21-777-bells" : "sp21-678-reels");
      ctx.scene.time.delayedCall(m.endMs, () => {
        if (is777) {
          burst(ctx, spot.x, m.cy, coinTexture(ctx.scene), {
            count: 20,
            speed: [70, 240],
            lifespan: 950,
            scale: [0.9, 0.25],
            gravityY: 430,
            angle: { min: 215, max: 325 },
          });
        } else {
          ripple(ctx, spot.x, m.cy, 1.5, 480, 0xffd700);
        }
        if (b.suits === "suited" || b.suits === "spades") {
          stampText(ctx, spot.x, m.y0 - 26, b.suits.toUpperCase(), b.suits === "spades" ? "#ffffff" : "#ffd700");
        }
      });
    },
  },
  {
    id: "sp21-super-fx",
    label: "SUPER BONUS — the fourth seven",
    category: "settle",
    desc: "The sevens lock fast, then a fourth 7 slams in and the numbers grow huge — shake, wash, coin storm, the siren underneath.",
    defaultEnabled: true,
    events: ["settle"],
    play: (ctx, e) => {
      const isSuper = e?.type === "settle" && e.outcome === "super-bonus";
      if (e && !isSuper) return;
      const spot = spotOf(ctx, e);
      const m = machine(ctx, spot, ["7", "7", "7"], [0.3, 0.5, 0.7], "sp21-777-bells", 4200);
      ctx.scene.time.delayedCall(1150, () => {
        ctx.sfx.play("sp21-super-bonus");
        const id = fxId("super-seven");
        const l = ctx.layout();
        const t = text(ctx.scene, spot.x + l.metrics.cardW * 0.75, m.y0 + m.boxH / 2, "7", {
          id,
          sr: "The fourth seven.",
          color: "#ffd700",
          size: Math.max(56, Math.floor(l.metrics.textSize * 5)),
          align: "center",
          stroke: "#000000",
          strokeWidth: 6,
        });
        t.setOrigin(0.5, 0.5);
        t.setDepth(ctx.layer + 50);
        t.setScale(0.2);
        t.setAlpha(0);
        ctx.transient(t, id);
        ctx.reap(t, id, 4200);
        ctx.scene.tweens.add({ targets: t, alpha: 1, scale: 1, duration: 240, ease: "Back.easeOut" });
        for (const c of m.cols) ctx.scene.tweens.add({ targets: c, scale: 2.1, duration: 420, ease: "Cubic.easeOut" });
        ctx.shake(0.012, 620);
        wash(ctx, 0xffd700, 0.22, 520);
        glowSpot(ctx, spot.x, m.y0 + m.boxH / 2, 3.2, 0xffd700, 1400);
        ripple(ctx, spot.x, m.y0 + m.boxH / 2, 2.4, 700, 0xffd700);
        burst(ctx, spot.x, m.y0 + m.boxH / 2, coinTexture(ctx.scene), {
          count: 30,
          speed: [80, 300],
          lifespan: 1200,
          scale: [1, 0.3],
          gravityY: 420,
          angle: { min: 200, max: 340 },
        });
        burst(ctx, spot.x, m.y0 + m.boxH / 2, sparkTexture(ctx.scene), {
          count: 24,
          speed: [120, 380],
          lifespan: 900,
          scale: [1, 0],
          blend: Phaser.BlendModes.ADD,
        });
      });
    },
  },
];