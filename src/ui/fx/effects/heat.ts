/**
 * The heat batch (E24) — the placard title: the effect's diegetic name bloomed
 * center felt over a dark wash, its favor line beneath, and the tier's dread
 * scaling the hold, the shake, and the sting. The favor ships loud now.
 */
import type { FxDef } from "../types.ts";
import type { HeatTier } from "../../../core/heat.ts";
import { image, text } from "../../kit.ts";
import { whiteTexture } from "../textures.ts";
import { fxId } from "../helpers.ts";

/** The per-tier read: the title's ink and the hold's length — tier 4 arrives with the full dread. */
function tierLook(tier: HeatTier): { ink: string; holdMs: number } {
  const ink = (["#8fd8b0", "#ffd700", "#ff9a6b", "#ff5a5a"] as const)[tier - 1] ?? "#cfe8da";
  return { ink, holdMs: 2100 + tier * 150 };
}

/** The placard title: the incoming effect announced the way the house announces a favor — loudly. */
function makeTitle(): FxDef {
  return {
    id: "heat-placard-title",
    label: "Heat placard title",
    category: "heat",
    desc: "The effect's name blooms center felt over a dark wash, its favor line beneath — the tier sets the dread.",
    defaultEnabled: true,
    events: ["heat-placard"],
    play: (ctx, e) => {
      const name = e?.type === "heat-placard" ? e.name : "New Player Orientation Pamphlet";
      const line = e?.type === "heat-placard" ? e.line : "Welcome to the family!";
      const tier: HeatTier = e?.type === "heat-placard" ? e.tier : 1;
      const { ink, holdMs } = tierLook(tier);
      const l = ctx.layout();
      const cx = l.safe.x + l.safe.w / 2;
      const cy = l.safe.y + l.safe.h / 2;
      const washId = fxId("heat-wash");
      const wash = image(ctx.scene, whiteTexture(ctx.scene), l.width / 2, l.height / 2, { id: washId, sr: "The placard's dark wash." });
      wash.setDisplaySize(l.width * 2, l.height * 2);
      wash.setTint(0x000000);
      wash.setAlpha(0);
      wash.setDepth(ctx.layer + 38);
      ctx.transient(wash, washId);
      ctx.scene.tweens.add({ targets: wash, alpha: 0.55, duration: 320, ease: "Quad.easeOut" });
      const wrapW = Math.min(l.safe.w * 0.88, l.safe.h * 0.9); // the wrapped block reads as a roughly square paragraph, never off-window (E24)
      const nameId = fxId("heat-name");
      const nameSize = Math.max(30, Math.floor(l.metrics.textSize * 2.6)); // always above the table's text size
      const title = text(ctx.scene, cx, cy - l.metrics.textSize * 0.6, name.toUpperCase(), { id: nameId, sr: `A heat effect begins: ${name}.`, color: ink, size: nameSize, align: "center", stroke: "#000000", strokeWidth: 6, wrap: wrapW });
      title.setOrigin(0.5, 1); // the name grows upward from the felt's center — multi-line stays a centered block
      title.setAlpha(0);
      title.setScale(0.4);
      title.setDepth(ctx.layer + 40);
      ctx.transient(title, nameId);
      const lineId = fxId("heat-line");
      const sub = text(ctx.scene, cx, cy + l.metrics.textSize * 0.6, `"${line}"`, { id: lineId, sr: "The house's line for the heat effect.", color: "#cfe8da", size: Math.max(13, Math.floor(l.metrics.textSize * 1.15)), align: "center", stroke: "#000000", strokeWidth: 4, wrap: wrapW });
      sub.setOrigin(0.5, 0); // the favor grows downward
      sub.setAlpha(0);
      sub.setDepth(ctx.layer + 40);
      ctx.transient(sub, lineId);
      // the last-resort fit: a block taller than the safe's half scales uniformly, never below the table's text size
      const blockH = title.height + sub.height + l.metrics.textSize;
      const fit = Math.min(1, Math.max((l.safe.h * 0.55) / blockH, (l.metrics.textSize + 2) / nameSize));
      title.setScale(0.4 * fit);
      sub.setScale(fit);
      ctx.scene.tweens.add({ targets: title, alpha: 1, scale: fit, duration: 480, ease: "Back.easeOut" });
      ctx.scene.tweens.add({ targets: sub, alpha: 1, duration: 420, delay: 260 });
      if (tier >= 3) ctx.shake(tier === 4 ? 0.008 : 0.004, 320);
      ctx.sfx.play(`heat-tier-${tier}`);
      ctx.scene.time.delayedCall(holdMs, () => {
        ctx.scene.tweens.add({ targets: [title, sub], alpha: 0, y: "-=26", duration: 420, ease: "Quad.easeIn" });
        ctx.scene.tweens.add({
          targets: wash,
          alpha: 0,
          duration: 520,
          onComplete: () => {
            ctx.reap(wash, washId, 0);
            ctx.reap(title, nameId, 0);
            ctx.reap(sub, lineId, 0);
          },
        });
      });
    },
  };
}

/** The heat batch: the arrival ceremony. */
export const HEAT_FX: FxDef[] = [makeTitle()];