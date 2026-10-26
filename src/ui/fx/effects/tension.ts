/**
 * The tension batch — the overlay family that sticks to the field: letterbox
 * pressure, heartbeats, vignette breaths, the thermal count grade, the corner
 * seismograph, dust motes, spotlight focus, camera creep, the cut-card banner.
 */
import Phaser from "phaser";
import type { FxDef } from "../types.ts";
import { betSpot, burst, dealerSpot, fxId, ripple, shoeSpot, stampText, vignettePulse, wash } from "../helpers.ts";
import { graphics, image } from "../../kit.ts";
import { darkHoleTexture, barTexture, glowTexture, sparkTexture } from "../textures.ts";
import { FX } from "../../../config.ts";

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
        ctx.transient(overlay, overlayId);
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

/** The count seismograph: a corner sparkline quivering per card revealed. */
function makeSeismograph(): FxDef {
  let g: Phaser.GameObjects.Graphics | undefined;
  let gId = "";
  const history: number[] = [];
  return {
    id: "count-seismograph",
    label: "Count seismograph",
    category: "tension",
    desc: "A corner sparkline of the running count — the needle quivers on every card.",
    defaultEnabled: true,
    events: ["counts"],
    play: (ctx, e) => {
      if (!g || !g.active) {
        gId = fxId("seismo");
        g = graphics(ctx.scene, { id: gId, sr: "A running-count sparkline graph." });
        g.setDepth(ctx.layer + 20);
        ctx.transient(g, gId);
      }
      if (e && e.type === "counts") {
        history.push(e.rc);
        if (history.length > 41) history.shift();
      } else {
        history.length = 0;
        for (let i = 0; i < 40; i++) history.push(Math.round(Math.sin(i / 3) * (2 + i / 12)));
      }
      const l = ctx.layout();
      const w = l.countHud.w;
      const h = l.countHud.h;
      const x0 = l.countHud.x + w + 8;
      const y0 = l.countHud.y - 4;
      g.clear();
      g.lineStyle(1, 0xffffff, 0.25);
      g.strokeRect(x0, y0, w, h);
      g.lineStyle(2, 0xeab308, 1);
      g.beginPath();
      const maxAbs = Math.max(4, ...history.map((v) => Math.abs(v)));
      for (const [i, v] of history.entries()) {
        const px = x0 + (i / 40) * w;
        const py = y0 + h / 2 - (v / maxAbs) * (h / 2 - 2);
        if (i === 0) g.moveTo(px, py);
        else g.lineTo(px, py);
      }
      g.strokePath();
      const last = history[history.length - 1] ?? 0;
      const px = x0 + ((history.length - 1) / 40) * w;
      const py = y0 + h / 2 - (last / maxAbs) * (h / 2 - 2);
      g.fillStyle(last >= 0 ? 0x22c55e : 0xef4444, 1);
      g.fillCircle(px, py, 2.5);
    },
    stop: (ctx) => {
      if (g) ctx.reap(g, gId, 0);
      g = undefined;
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
        ctx.transient(glow, glowId);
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

/** The tension batch: pressure, breath, and dread. */
export const TENSION_EFFECTS: FxDef[] = [
  makeThermalGrade(),
  makeSeismograph(),
  makeHotShoe(),
  makeCutCardBanner(),
  {
    id: "letterbox-pressure",
    label: "Table-limit letterbox",
    category: "tension",
    desc: "Cinematic bars close in, the camera leans, the heartbeat starts.",
    defaultEnabled: true,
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
    id: "heartbeat-fx",
    label: "Tension heartbeat",
    category: "tension",
    desc: "The camera thumps twice, the vignette breathes — everything is at stake.",
    defaultEnabled: true,
    events: ["manual"],
    play: (ctx) => {
      const cam = ctx.scene.cameras.main;
      const zoom = { z: 1 };
      ctx.scene.tweens.add({
        targets: zoom,
        z: 1.014,
        duration: 130,
        yoyo: true,
        repeat: 3,
        ease: "Sine.easeInOut",
        onUpdate: () => cam.setZoom(zoom.z),
        onComplete: () => cam.setZoom(1),
      });
      vignettePulse(ctx, 3, 0.4, 1300);
      ctx.sfx.play("heartbeat-tension");
    },
  },
  {
    id: "vignette-pulse-fx",
    label: "Vignette pulse",
    category: "tension",
    desc: "The edges close in and release — the spotlight narrows with the stakes.",
    defaultEnabled: true,
    events: ["round-start"],
    play: (ctx) => {
      vignettePulse(ctx, 2, 0.35, 1100);
      ctx.sfx.play("vignette-sub");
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
    id: "camera-creep",
    label: "Camera creep",
    category: "tension",
    desc: "The view drifts imperceptibly toward the dealer's turn, then snaps back.",
    defaultEnabled: true,
    events: ["manual"],
    play: (ctx) => {
      const cam = ctx.scene.cameras.main;
      const d = dealerSpot(ctx);
      const l = ctx.layout();
      cam.pan(d.x, d.y, 900, "Sine.easeInOut", false, () => {
        ctx.scene.time.delayedCall(700, () => cam.pan(l.width / 2, l.height / 2, 500, "Cubic.easeOut"));
      });
      cam.zoomTo(1.04, 900, "Sine.easeInOut", false, () => {
        ctx.scene.time.delayedCall(1200, () => cam.zoomTo(1, 500, "Cubic.easeOut"));
      });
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
      if (e && e.role !== "hit") return;
      ctx.sfx.play("dealer-draw-tick");
      const d = dealerSpot(ctx);
      ripple(ctx, d.x, d.y, 1.1, 350, 0xffffff);
    },
  },
];
