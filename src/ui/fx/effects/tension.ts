/**
 * The tension batch — the overlay family that sticks to the field: letterbox
 * pressure, heartbeats, vignette breaths, the thermal count grade, dust motes,
 * spotlight focus, and the cut-card banner.
 */
import Phaser from "phaser";
import type { FxContext, FxDef } from "../types.ts";
import { isTenValue } from "../../../core/card.ts";
import { betSpot, burst, dealerSpot, fxId, ripple, shoeSpot, stampText, vignettePulse, wash } from "../helpers.ts";
import { image } from "../../kit.ts";
import { darkHoleTexture, barTexture, glowTexture, sparkTexture } from "../textures.ts";
import { FX } from "../../../config.ts";

/** The dealer-menace family's breath flag: one held breath per up card's draw window. */
let menaceBreath = false;

/** The thermal grade: a persistent wash lerping with the true count. */
function makeThermalGrade(): FxDef {
  let overlay: Phaser.GameObjects.Image | undefined;
  let overlayId = "";
  return {
    id: "thermal-grade",
    label: "Thermal count grade",
    category: "tension",
    desc: "The room's temperature tracks the count: icy blue, neutral, molten gold.",
    defaultEnabled: true,
    events: ["counts"],
    play: (ctx, e) => {
      if (!overlay || !overlay.active) {
        const l = ctx.layout();
        overlayId = fxId("grade");
        overlay = image(ctx.scene, glowTexture(ctx.scene), l.width / 2, l.height / 2, { id: overlayId, sr: "The count's thermal wash." });
        overlay.setDisplaySize(l.width * 1.5, l.height * 1.5);
        overlay.setBlendMode(Phaser.BlendModes.ADD);
        overlay.setAlpha(0);
        overlay.setDepth(ctx.layer + 58);
        ctx.transient(overlay, overlayId, Infinity);
      }
      if (e && e.type === "counts") {
        const tc = e.tc;
        const color = tc <= -1 ? 0x2a4a8a : tc >= 2 ? 0x8a5a10 : 0x0b5d3b;
        const alpha = Math.min(FX.washAlpha, 0.05 + Math.abs(tc) * 0.035);
        overlay.setTint(color);
        ctx.scene.tweens.killTweensOf(overlay);
        ctx.scene.tweens.add({ targets: overlay, alpha, duration: 1800, ease: "Sine.easeInOut" });
        return;
      }
      overlay.setTint(0x2a4a8a);
      ctx.scene.tweens.add({ targets: overlay, alpha: FX.washAlpha, duration: 900, ease: "Sine.easeInOut", yoyo: true, hold: 700,
        onYoyo: () => overlay?.setTint(0xc98a20) });
    },
    stop: (ctx) => {
      if (!overlay) return;
      const o = overlay;
      ctx.scene.tweens.add({ targets: o, alpha: 0, duration: 600, onComplete: () => ctx.reap(o, overlayId, 0) });
      overlay = undefined;
    },
  };
}

/** The hot shoe: the stack glints like treasure when the count is rich. */
function makeHotShoe(): FxDef {
  let glow: Phaser.GameObjects.Image | undefined;
  let glowId = "";
  return {
    id: "shoe-glow-hot",
    label: "Hot shoe glint",
    category: "tension",
    desc: "A high count makes the shoe itself glint — the treasure is in there.",
    defaultEnabled: true,
    events: ["counts"],
    play: (ctx, e) => {
      const hot = e && e.type === "counts" ? e.tc >= 2 : true;
      if (!hot) {
        if (glow) glow.setVisible(false);
        return;
      }
      if (!glow || !glow.active) {
        const s = shoeSpot(ctx);
        glowId = fxId("hotshoe");
        glow = image(ctx.scene, glowTexture(ctx.scene), s.x, s.y, { id: glowId, sr: "The hot shoe's glow." });
        glow.setTint(0xffd700);
        glow.setBlendMode(Phaser.BlendModes.ADD);
        glow.setAlpha(0);
        glow.setDisplaySize(ctx.layout().shoe.w * 1.8, ctx.layout().shoe.h * 3);
        glow.setDepth(ctx.layer - 6);
        ctx.transient(glow, glowId, Infinity);
      }
      glow.setVisible(true);
      glow.setAlpha(0);
      ctx.scene.tweens.killTweensOf(glow);
      ctx.scene.tweens.add({ targets: glow, alpha: 0.5, duration: 900, yoyo: true, repeat: e ? 0 : 2, ease: "Sine.easeInOut" });
    },
    stop: (ctx) => {
      if (glow) ctx.reap(glow, glowId, 0);
      glow = undefined;
    },
  };
}

/** The cut-card banner: one-shot at the crossing, with its own edge detect. */
function makeCutCardBanner(): FxDef {
  let prevDealt = 0;
  return {
    id: "cut-card-banner",
    label: "LAST HAND banner",
    category: "tension",
    desc: "The cut card surfaces: a banner, a klaxon-lite, the shoe's last hand.",
    defaultEnabled: true,
    events: ["counts"],
    play: (ctx, e) => {
      let fire = true;
      if (e && e.type === "counts") {
        fire = e.dealt >= e.cutAt && prevDealt < e.cutAt;
        prevDealt = e.dealt;
      }
      if (!fire) return;
      const l = ctx.layout();
      stampText(ctx, l.pit.x + l.pit.w / 2, l.pit.y + l.pit.h * 0.3, "LAST HAND", "#ffd700", 1400);
      ctx.sfx.play("cut-slice");
    },
  };
}

/** The tension heartbeat: a subtle vignette breath and the double-thump, looping until the hand resolves — the bold split's score. */
function makeHeartbeat(): FxDef {
  let timer: Phaser.Time.TimerEvent | undefined;
  const beat = (ctx: FxContext): void => {
    ctx.sfx.play("heartbeat-tension");
    vignettePulse(ctx, 1, 0.16, 850);
  };
  const stop = (ctx: FxContext): void => {
    if (timer) timer.remove();
    timer = undefined;
  };
  return {
    id: "heartbeat-fx",
    label: "Tension heartbeat",
    category: "tension",
    desc: "A subtle vignette breath with the double-thump, looping until the hand resolves — the bold split's score.",
    defaultEnabled: true,
    events: ["manual", "line-created", "settle", "round-end"],
    play: (ctx, e) => {
      if (e && (e.type === "settle" || e.type === "round-end")) {
        stop(ctx);
        return;
      }
      if (e && e.type === "line-created") {
        const p = e.pair;
        if (!p || !isTenValue(p[0] as number) || !isTenValue(p[1] as number)) return;
      }
      stop(ctx);
      beat(ctx);
      timer = ctx.scene.time.addEvent({ delay: 900, loop: true, callback: () => beat(ctx) });
    },
    stop: (ctx) => stop(ctx),
  };
}

/** The tension batch: pressure, breath, and dread. */
export const TENSION_EFFECTS: FxDef[] = [
  makeThermalGrade(),
  makeHotShoe(),
  makeCutCardBanner(),
  makeHeartbeat(),
  {
    id: "letterbox-pressure",
    label: "Table-limit letterbox",
    category: "tension",
    desc: "Cinematic bars close in, the camera leans, the heartbeat starts.",
    defaultEnabled: false, // the camera law: never zoom or lean — disarmed by default, re-armable in the menu
    events: ["manual"],
    play: (ctx) => {
      const l = ctx.layout();
      const h = Math.round(l.height * 0.09);
      const bars: Phaser.GameObjects.Image[] = [];
      const barIds: string[] = [];
      for (const [i, y] of [0, l.height - h].entries()) {
        const id = fxId(`bar${i}`);
        const bar = image(ctx.scene, barTexture(ctx.scene), l.width / 2, y + h / 2, { id, sr: "A cinematic letterbox bar." });
        bar.setDisplaySize(l.width, h);
        bar.setDepth(ctx.layer + 70);
        bar.setAlpha(0);
        ctx.transient(bar, id);
        bars.push(bar);
        barIds.push(id);
      }
      ctx.scene.tweens.add({ targets: bars, alpha: 1, duration: 420, ease: "Cubic.easeOut" });
      const cam = ctx.scene.cameras.main;
      const zoom = { z: 1 };
      ctx.scene.tweens.add({ targets: zoom, z: 1.03, duration: 420, yoyo: true, hold: 2400, onUpdate: () => cam.setZoom(zoom.z), onComplete: () => cam.setZoom(1) });
      ctx.sfx.play("letterbox-whumm");
      ctx.scene.time.delayedCall(300, () => ctx.sfx.play("heartbeat-tension"));
      ctx.scene.time.delayedCall(3600, () => {
        for (const [i, b] of bars.entries()) {
          const bid = barIds[i] as string;
          ctx.scene.tweens.add({ targets: b, alpha: 0, duration: 380, onComplete: () => ctx.reap(b, bid, 0) });
        }
      });
    },
  },
  {
    id: "dust-motes",
    label: "Spotlight dust",
    category: "tension",
    desc: "Slow dust motes drift through the table light — the room has air.",
    defaultEnabled: true,
    events: ["round-start"],
    play: (ctx) => {
      const l = ctx.layout();
      for (let i = 0; i < 10; i++) {
        const id = fxId("mote");
        const mote = image(ctx.scene, sparkTexture(ctx.scene), Phaser.Math.Between(l.safe.x, l.safe.x + l.safe.w), Phaser.Math.Between(l.pit.y, l.player.y + l.player.h), { id, sr: "A dust mote." });
        mote.setBlendMode(Phaser.BlendModes.ADD);
        mote.setScale(Phaser.Math.FloatBetween(0.1, 0.25));
        mote.setAlpha(Phaser.Math.FloatBetween(0.12, 0.3));
        mote.setDepth(ctx.layer - 20);
        ctx.transient(mote, id);
        ctx.scene.tweens.add({
          targets: mote,
          y: mote.y - Phaser.Math.Between(30, 90),
          x: mote.x + Phaser.Math.Between(-40, 40),
          alpha: 0,
          duration: Phaser.Math.Between(4000, 8000),
          onComplete: () => ctx.reap(mote, id, 0),
        });
      }
    },
  },
  {
    id: "spotlight-focus",
    label: "Spotlight focus",
    category: "tension",
    desc: "The room falls dark except one held circle on the bet.",
    defaultEnabled: true,
    events: ["manual"],
    play: (ctx) => {
      const l = ctx.layout();
      const spot = betSpot(ctx);
      const id = fxId("spotlight");
      const dark = image(ctx.scene, darkHoleTexture(ctx.scene), spot.x, spot.y, { id, sr: "A spotlight overlay." });
      const cover = Math.max(l.width, l.height) * 1.6;
      dark.setDisplaySize(cover, cover);
      dark.setAlpha(0);
      dark.setDepth(ctx.layer + 55);
      ctx.transient(dark, id);
      ctx.scene.tweens.add({
        targets: dark,
        alpha: 0.72,
        duration: 420,
        ease: "Cubic.easeOut",
        hold: 1400,
        yoyo: true,
        onComplete: () => ctx.reap(dark, id, 0),
      });
      ctx.sfx.play("crowd-hush");
    },
  },
  {
    id: "crowd-hush-fx",
    label: "Crowd hush",
    category: "tension",
    desc: "The murmur ducks to silence and the light dims a step — the held breath.",
    defaultEnabled: true,
    events: ["manual"],
    play: (ctx) => {
      wash(ctx, 0x000000, 0.22, 1100, Phaser.BlendModes.MULTIPLY);
      ctx.sfx.play("crowd-hush");
      ctx.scene.time.delayedCall(1100, () => ctx.sfx.play("crowd-rush"));
    },
  },
  {
    id: "fuse-fizz-fx",
    label: "Fuse filament",
    category: "tension",
    desc: "Sparks trickle at the bet spot — a decision burning down.",
    defaultEnabled: true,
    events: ["manual"],
    play: (ctx) => {
      const spot = betSpot(ctx);
      for (let i = 0; i < 8; i++) {
        ctx.scene.time.delayedCall(i * 220, () => {
          burst(ctx, spot.x + Phaser.Math.Between(-14, 14), spot.y + Phaser.Math.Between(-6, 6), sparkTexture(ctx.scene), { count: 4, speed: [20, 80], lifespan: 360, scale: [0.35, 0] });
        });
      }
      ctx.sfx.play("fuse-fizz");
    },
  },
  {
    id: "dealer-menace-fx",
    label: "Dealer draw percussion",
    category: "tension",
    desc: "The dealer's hits tick louder up the ladder — the table counts with them.",
    defaultEnabled: true,
    events: ["deal"],
    play: (ctx, e) => {
      if (e && (e.type !== "deal" || e.dest !== "dealer")) return;
      if (e && e.role === "up") menaceBreath = false; // a new up card opens a fresh bust window
      if (e && e.role !== "hit") return;
      ctx.sfx.play("dealer-draw-tick");
      if (!menaceBreath) {
        menaceBreath = true;
        ctx.sfx.play("held-breath"); // the first draw opens the bust window — the room holds its air
      }
      const d = dealerSpot(ctx);
      ripple(ctx, d.x, d.y, 1.1, 350, 0xffffff);
    },
  },
];
