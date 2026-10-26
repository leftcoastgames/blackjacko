/**
 * The settlement batch — result stamps, win hops, loss droops, bust scatters,
 * blackjack cascades, coin showers, odometers, streak fire and frost, and the
 * dealer-bust glass. Wins are loud, losses quiet dignity, pushes a shrug.
 */
import Phaser from "phaser";
import type { FxDef } from "../types.ts";
import type { LineOutcome } from "../../../core/resolver.ts";
import { burst, desaturate, floatText, fxId, glowSpot, outcomeWord, ripple, settleTargets, spotOf, stampText } from "../helpers.ts";
import { image, text } from "../../kit.ts";
import { coinTexture, flameTexture, shardTexture, sparkTexture } from "../textures.ts";

/** True when the outcome pays the player — the celebration family's gate. */
function isWin(o: LineOutcome): boolean {
  return o === "win" || o === "blackjack" || o === "twenty-one" || o === "super-bonus";
}

/** The settlement batch: one effect per emotional register. */
export const SETTLE_EFFECTS: FxDef[] = [
  {
    id: "result-stamp",
    label: "Result stamp",
    category: "settle",
    desc: "WIN / LOSE / PUSH / BLACKJACK / BUST slams in with rotation, ink, and shake.",
    defaultEnabled: true,
    events: ["settle"],
    play: (ctx, e) => {
      const o = e?.type === "settle" ? e.outcome : "win";
      const { word, color } = outcomeWord(o);
      const spot = spotOf(ctx, e);
      stampText(ctx, spot.x, spot.y, word, color);
      ctx.shake(0.003, 130);
    },
  },
  {
    id: "win-hop",
    label: "Win hop",
    category: "settle",
    desc: "Winning cards do a staggered happy hop, 60ms apart.",
    defaultEnabled: true,
    events: ["settle"],
    play: (ctx, e) => {
      const o = e?.type === "settle" ? e.outcome : "win";
      if (!isWin(o)) return;
      for (const [i, c] of settleTargets(ctx, e).entries()) {
        ctx.scene.tweens.add({
          targets: c,
          y: c.y - 22,
          duration: 160,
          delay: i * 60,
          yoyo: true,
          ease: "Quad.easeOut",
        });
      }
      ctx.sfx.play(o === "win" ? "win-m" : "win-s");
    },
  },
  {
    id: "loss-droop",
    label: "Loss droop",
    category: "settle",
    desc: "Losing cards desaturate to grey and physically droop a few degrees.",
    defaultEnabled: true,
    events: ["settle"],
    play: (ctx, e) => {
      const o = e?.type === "settle" ? e.outcome : "lose";
      if (o !== "lose" && o !== "surrender") return;
      for (const c of settleTargets(ctx, e)) {
        c.setTint(0x777777);
        ctx.scene.tweens.add({ targets: c, angle: c.angle + Phaser.Math.Between(4, 9), duration: 420, ease: "Quad.easeIn" });
      }
      ctx.sfx.play("lose-muffled");
    },
  },
  {
    id: "push-shrug",
    label: "Push shrug",
    category: "settle",
    desc: "Push cards do a synchronized left-right tilt — the 'eh' of outcomes.",
    defaultEnabled: true,
    events: ["settle"],
    play: (ctx, e) => {
      const o = e?.type === "settle" ? e.outcome : "push";
      if (o !== "push") return;
      for (const c of settleTargets(ctx, e)) {
        ctx.scene.tweens.add({ targets: c, angle: 5, duration: 140, yoyo: true, repeat: 1, ease: "Sine.easeInOut" });
      }
      ctx.sfx.play("push-bump");
    },
  },
  {
    id: "bust-scatter",
    label: "Bust scatter",
    category: "settle",
    desc: "The breaking card slams, then the whole hand flings off the table.",
    defaultEnabled: true,
    events: ["settle"],
    play: (ctx, e) => {
      const o = e?.type === "settle" ? e.outcome : "bust";
      if (o !== "bust") return;
      const cards = settleTargets(ctx, e);
      const slam = cards[cards.length - 1];
      if (slam) {
        ctx.shake(0.009, 240);
        glowSpot(ctx, slam.x, slam.y, 1.6, 0xff3020, 400);
      }
      ctx.sfx.play("bust-slam");
      for (const c of cards) {
        const dx = Phaser.Math.Between(-260, 260);
        ctx.scene.tweens.add({
          targets: c,
          x: c.x + dx,
          y: c.y + Phaser.Math.Between(120, 320),
          angle: Phaser.Math.Between(-160, 160),
          alpha: 0.15,
          duration: 620,
          delay: 120,
          ease: "Quad.easeIn",
        });
      }
      ctx.sfx.play("player-bust-splat");
    },
  },
  {
    id: "blackjack-cascade",
    label: "Blackjack cascade",
    category: "settle",
    desc: "A natural: synchronized card backflips, a gold ring burst, a camera flash.",
    defaultEnabled: true,
    events: ["settle"],
    play: (ctx, e) => {
      const o = e?.type === "settle" ? e.outcome : "blackjack";
      if (o !== "blackjack") return;
      const cards = settleTargets(ctx, e);
      for (const [i, c] of cards.entries()) {
        ctx.scene.tweens.add({
          targets: c,
          angle: 360,
          y: c.y - 30,
          duration: 480,
          delay: i * 90,
          ease: "Back.easeOut",
        });
      }
      const spot = spotOf(ctx, e);
      ripple(ctx, spot.x, spot.y, 3, 700, 0xffd700);
      burst(ctx, spot.x, spot.y, sparkTexture(ctx.scene), { count: 30, tint: 0xffd700, speed: [80, 320], lifespan: 800 });
      ctx.scene.cameras.main.flash(160, 255, 215, 120);
      ctx.sfx.play("blackjack-fanfare");
    },
  },
  {
    id: "win-coin-shower",
    label: "Coin shower",
    category: "settle",
    desc: "Coins erupt from the bet spot, scaled to the outcome's tier.",
    defaultEnabled: true,
    events: ["settle"],
    play: (ctx, e) => {
      const o = e?.type === "settle" ? e.outcome : "win";
      if (!isWin(o)) return;
      const spot = spotOf(ctx, e);
      const tier = o === "blackjack" || o === "super-bonus" ? 40 : o === "twenty-one" ? 30 : 20;
      burst(ctx, spot.x, spot.y, coinTexture(ctx.scene), {
        count: tier,
        speed: [140, 420],
        lifespan: 1100,
        scale: [0.9, 0.2],
        gravityY: 500,
        angle: { min: 240, max: 300 },
        blend: Phaser.BlendModes.NORMAL,
      });
      ctx.sfx.play("win-l");
    },
  },
  {
    id: "confetti-burst",
    label: "Confetti burst",
    category: "settle",
    desc: "Colored shards rain from above the line — the dealer-bust celebration.",
    defaultEnabled: true,
    events: ["settle"],
    play: (ctx, e) => {
      const isDealerBust = e?.type === "settle" ? e.dealerBust : true;
      const o = e?.type === "settle" ? e.outcome : "win";
      if (!isDealerBust && o !== "super-bonus") return;
      const spot = spotOf(ctx, e);
      const l = ctx.layout();
      for (let i = 0; i < 3; i++) {
        burst(ctx, spot.x + Phaser.Math.Between(-80, 80), l.pit.y - 20, shardTexture(ctx.scene), {
          count: 16,
          speed: [60, 180],
          lifespan: 1400,
          scale: [0.7, 0.3],
          gravityY: 420,
          angle: { min: 200, max: 340 },
          blend: Phaser.BlendModes.NORMAL,
        });
      }
      ctx.sfx.play("crowd-rush");
    },
  },
  {
    id: "dealer-bust-glass-fx",
    label: "Dealer bust — glass",
    category: "settle",
    desc: "The house breaks: white flash, shard explosion, detuning bells, big shake.",
    defaultEnabled: true,
    events: ["settle"],
    play: (ctx, e) => {
      const isDealerBust = e?.type === "settle" ? e.dealerBust : true;
      if (!isDealerBust) return;
      const l = ctx.layout();
      const x = l.dealer.x + l.dealer.w / 2;
      const y = l.dealer.y + l.dealer.h / 2;
      ctx.scene.cameras.main.flash(140, 210, 240, 255);
      ctx.shake(0.007, 300);
      burst(ctx, x, y, shardTexture(ctx.scene), { count: 36, speed: [180, 520], lifespan: 900, scale: [1.1, 0.1], gravityY: 600, blend: Phaser.BlendModes.ADD });
      ctx.sfx.play("dealer-bust-glass-big");
    },
  },
  {
    id: "player-21-shield",
    label: "Player 21 golden sheen",
    category: "settle",
    desc: "A 21 that cannot lose gets the gold sheen sweep and a shield ting.",
    defaultEnabled: true,
    events: ["settle"],
    play: (ctx, e) => {
      const o = e?.type === "settle" ? e.outcome : "twenty-one";
      if (o !== "twenty-one" && o !== "super-bonus") return;
      const cards = settleTargets(ctx, e);
      for (const [i, c] of cards.entries()) {
        ctx.scene.tweens.add({
          targets: c,
          scaleX: c.scaleX * 1.05,
          duration: 180,
          delay: i * 70,
          yoyo: true,
          ease: "Sine.easeInOut",
        });
        glowSpot(ctx, c.x, c.y, 1.1, 0xffd700, 600);
      }
      ctx.sfx.play("21-ting");
    },
  },
  {
    id: "split-mirror-zip",
    label: "Split mirror zips",
    category: "settle",
    desc: "On a split, two glow streaks fly apart and the felt takes a breath.",
    defaultEnabled: true,
    events: ["line-created"],
    play: (ctx, e) => {
      const line = e?.type === "line-created" ? e.line : 0;
      const spot = spotOf(ctx, { type: "settle", line, outcome: "win", dealerBust: false });
      const m = ctx.layout().metrics;
      for (const dir of [-1, 1]) {
        const id = fxId("zip");
        const zip = image(ctx.scene, sparkTexture(ctx.scene), spot.x, spot.y, { id, sr: "A split streak effect." });
        zip.setBlendMode(Phaser.BlendModes.ADD);
        zip.setScale(1.4);
        zip.setDepth(ctx.layer - 3);
        ctx.transient(zip, id);
        ctx.scene.tweens.add({
          targets: zip,
          x: spot.x + dir * m.cardW * 2.2,
          alpha: 0,
          duration: 380,
          ease: "Cubic.easeOut",
          onComplete: () => ctx.reap(zip, id, 0),
        });
      }
      ctx.sfx.play("act-split-zip");
    },
  },
  {
    id: "payout-odometer",
    label: "Payout odometer",
    category: "settle",
    desc: "The bankroll readout rolls: '+N' counts up with accelerating ticks.",
    defaultEnabled: true,
    events: ["bankroll"],
    play: (ctx, e) => {
      const delta = e && e.type === "bankroll" ? e.units - e.prev : 5;
      if (delta <= 0) return;
      const l = ctx.layout();
      const id = fxId("odo");
      const t = text(ctx.scene, l.bankrollPoint.x, l.bankrollPoint.y - 34, "+0", {
        id,
        sr: "A payout count-up readout.",
        color: "#7dffa0",
        size: Math.max(20, Math.floor(l.metrics.textSize * 1.5)),
        align: "center",
        stroke: "#000000",
        strokeWidth: 4,
      });
      t.setOrigin(0.5);
      t.setDepth(ctx.layer + 30);
      ctx.transient(t, id);
      const proxy = { n: 0 };
      ctx.scene.tweens.add({
        targets: proxy,
        n: delta,
        duration: 700,
        ease: "Cubic.easeOut",
        onUpdate: () => t.setText(`+${Math.round(proxy.n)}`),
        onComplete: () => {
          ctx.scene.tweens.add({ targets: t, alpha: 0, y: t.y - 18, duration: 350, onComplete: () => ctx.reap(t, id, 0) });
        },
      });
      ctx.sfx.play("odometer-ticks");
    },
  },
  {
    id: "bankroll-delta",
    label: "Bankroll delta float",
    category: "settle",
    desc: "'+N' rises green, '−N' falls red — the ledger has feelings.",
    defaultEnabled: true,
    events: ["bankroll"],
    play: (ctx, e) => {
      const delta = e && e.type === "bankroll" ? e.units - e.prev : 12;
      if (delta === 0) return;
      const l = ctx.layout();
      const word = delta > 0 ? `+${delta}` : `${delta}`;
      floatText(ctx, l.bankrollPoint.x, l.bankrollPoint.y - 12, word, delta > 0 ? "#7dffa0" : "#ff6b6b", delta > 0 ? -64 : 46, 1200);
    },
  },
  {
    id: "streak-flames",
    label: "Streak fire / frost",
    category: "settle",
    desc: "Two wins light nameplate fire; two losses bring the frost — the felt keeps score.",
    defaultEnabled: true,
    events: ["settle"],
    play: (ctx, e) => {
      const streak = ctx.streak();
      if (Math.abs(streak) < 2) return;
      const spot = spotOf(ctx, e);
      const hot = streak > 0;
      const n = Math.min(5, Math.abs(streak));
      burst(ctx, spot.x, spot.y, flameTexture(ctx.scene), {
        count: n * 6,
        tint: hot ? 0xffa030 : 0x8fd8ff,
        speed: [40, 160],
        lifespan: 1200,
        scale: [0.8, 0],
        angle: { min: 250, max: 290 },
      });
      ctx.sfx.play(hot ? "streak-note" : "cap-creak");
    },
  },
  {
    id: "slow-mo-reveal",
    label: "Micro slow-mo reveal",
    category: "settle",
    desc: "The hole flip in a big hand: a zoom pulse, a vignette breath, audio bending.",
    defaultEnabled: true,
    events: ["hole-revealed"],
    play: (ctx) => {
      const cam = ctx.scene.cameras.main;
      const zoom = { z: 1 };
      ctx.scene.tweens.add({
        targets: zoom,
        z: 1.05,
        duration: 320,
        yoyo: true,
        ease: "Sine.easeInOut",
        onUpdate: () => cam.setZoom(zoom.z),
        onComplete: () => cam.setZoom(1),
      });
      ctx.sfx.play("slowmo-duck");
    },
  },
  {
    id: "all-in-desaturate-fx",
    label: "All-in desaturation",
    category: "settle",
    desc: "Everything but the chips drains to grey, then floods back.",
    defaultEnabled: true,
    events: ["round-start"],
    play: (ctx) => {
      desaturate(ctx, 1600, 1);
      ctx.sfx.play("all-in-hush");
      ctx.scene.time.delayedCall(1400, () => ctx.sfx.play("hush-release"));
    },
  },
];
