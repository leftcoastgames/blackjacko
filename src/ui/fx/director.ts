/**
 * The effect director — one registry, one context, one router. Live events and
 * the debug menu both funnel through here; persistence, the panic sweep, the
 * shake budget, and the demo factories all live behind it.
 */
import Phaser from "phaser";
import type { FxContext, FxDef, FxEvent, FxObject, SfxDirectorLike } from "./types.ts";
import type { TableLayout } from "../../layout/table.ts";
import type { Deck } from "../decks/deck.ts";
import { destroy, image } from "../kit.ts";
import { cardSprite } from "../cardart.ts";
import { chipTexture } from "./textures.ts";
import { stampText } from "./helpers.ts";
import { FX } from "../../config.ts";

/** The director's scene-side dependencies, injected by the felt scene. */
export interface FxDeps {
  scene: Phaser.Scene;
  layout: () => TableLayout;
  deck: () => Deck;
  lineSprites: (line: number) => Phaser.GameObjects.Image[];
  dealerSprites: () => Phaser.GameObjects.Image[];
  sfx: SfxDirectorLike;
}

/** The storage key every enabled-override map persists under. */
const STORE_KEY = "numero.vfx";

/** The default transient deadline (ms) — the sweep's backstop; nothing FX-spawned outlives it. */
const TRANSIENT_TTL = 12000;

/** One director: the registry, the live context, and the routing law. */
export class EffectDirector {
  private defs: FxDef[] = [];
  private enabled = new Map<string, boolean>();
  private transients = new Map<string, FxObject>();
  /** Deadline per transient id — the sweep's truth (absent for Infinity-registered ambients). */
  private expiry = new Map<string, number>();
  /** The reaper interval, started lazily on first use — the constructor stays side-effect free. */
  private sweeper?: Phaser.Time.TimerEvent;
  private streak = 0;
  private lastShakeAt = 0;
  private lastShakeIntensity = 0;
  private readonly ctx: FxContext;
  private uid = 0;

  /** Build the director around its scene dependencies; nothing runs yet. */
  constructor(private readonly deps: FxDeps) {
    const self = this;
    this.ctx = {
      scene: deps.scene,
      layout: deps.layout,
      deck: deps.deck,
      lineSprites: deps.lineSprites,
      dealerSprites: deps.dealerSprites,
      layer: FX.layer,
      sfx: deps.sfx,
      streak: () => self.streak,
      shake: (intensity: number, ms: number) => self.shake(intensity, ms),
      webgl: () => self.webgl(),
      demoCard: (card?: number) => self.demoCard(card),
      demoChips: (n?: number) => self.demoChips(n),
      transient: (obj: FxObject, id?: string, ttl?: number) => self.transient(obj, id, ttl),
      reap: (obj: { destroy(): void }, id: string, ms: number) => self.reap(obj, id, ms),
    };
  }

  /** Register one effect definition; ids must be unique across the library. */
  register(def: FxDef): void {
    this.defs.push(def);
    if (!this.enabled.has(def.id)) this.enabled.set(def.id, def.defaultEnabled);
  }

  /** The full registry, in registration order — the menu and catalog read it. */
  list(): readonly FxDef[] {
    return this.defs;
  }

  /** One definition by id, or undefined. */
  byId(id: string): FxDef | undefined {
    return this.defs.find((d) => d.id === id);
  }

  /** Whether one effect is live-wired on right now. */
  isEnabled(id: string): boolean {
    return this.enabled.get(id) ?? false;
  }

  /** Toggle one effect's live wiring; ambient effects stop when switched off. */
  setEnabled(id: string, on: boolean): void {
    this.enabled.set(id, on);
    if (!on) this.byId(id)?.stop?.(this.ctx);
    this.save();
  }

  /** Load persisted overrides over the defaults; safe where storage is absent. */
  load(): void {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Record<string, boolean>;
      for (const d of this.defs) {
        if (d.id in parsed) this.enabled.set(d.id, parsed[d.id] === true);
      }
    } catch {
      // storage is a nicety, never a gate — defaults stand
    }
  }

  /** Persist the enabled map; safe where storage is absent. */
  save(): void {
    try {
      const out: Record<string, boolean> = {};
      for (const [k, v] of this.enabled) out[k] = v;
      localStorage.setItem(STORE_KEY, JSON.stringify(out));
    } catch {
      // same law as load: ignore absent storage
    }
  }

  /** Return every effect's arming to its code default — the operator's door back after a persisted drift. */
  resetDefaults(): void {
    for (const def of this.defs) this.enabled.set(def.id, def.defaultEnabled);
    this.save();
  }

  /** Play one effect by id regardless of wiring — the debug menu's door. */
  play(id: string, e?: FxEvent): void {
    this.ensureSweeper();
    const def = this.byId(id);
    if (!def) return;
    try {
      def.play(this.ctx, e);
    } catch (err) {
      console.warn(`[fx] ${id} threw`, err);
    }
  }

  /** A one-off felt stamp — the refusal family's door (the BET TOO LOW family, ruled 2026-11-13). */
  stampAt(word: string, x: number, y: number, color = "#ffd700", ms = 1400): void {
    stampText(this.ctx, x, y, word, color, ms);
  }

  /** Route one live event to every enabled, wired definition. */
  handle(e: FxEvent): void {
    this.ensureSweeper();
    if (e.type === "settle") this.trackStreak(e.outcome);
    for (const def of this.defs) {
      if (!this.enabled.get(def.id)) continue;
      if (!def.events.includes(e.type)) continue;
      // the side-bet law: one motif per WON bet — the event's payload picks the def, losses keep the spot's red flash
      if (e.type === "sidebet" && (!def.sideBets?.includes(e.bet) || !e.won)) continue;
      try {
        def.play(this.ctx, e);
      } catch (err) {
        console.warn(`[fx] ${def.id} threw on ${e.type}`, err);
      }
    }
  }

  /** Destroy every transient and stop every ambient effect — the panic sweep. */
  panic(): void {
    for (const [id, obj] of [...this.transients]) {
      destroy(this.deps.scene, obj as Parameters<typeof destroy>[1], id);
      this.transients.delete(id);
    }
    this.expiry.clear();
    for (const def of this.defs) {
      try {
        def.stop?.(this.ctx);
      } catch (err) {
        console.warn(`[fx] stop threw for ${def.id}`, err);
      }
    }
  }

  /** Track the win/loss streak from settle outcomes — the flame gauge's truth. */
  private trackStreak(outcome: string): void {
    if (outcome === "win" || outcome === "blackjack" || outcome === "twenty-one" || outcome === "super-bonus") {
      this.streak = Math.max(this.streak, 0) + 1;
    } else if (outcome === "lose" || outcome === "bust") {
      this.streak = Math.min(this.streak, 0) - 1;
    }
  }

  /** Camera shake through the coalescing budget: near-simultaneous shakes merge. */
  private shake(intensity: number, ms: number): void {
    const now = performance.now();
    if (now - this.lastShakeAt < 90 && intensity <= this.lastShakeIntensity) return;
    this.lastShakeAt = now;
    this.lastShakeIntensity = intensity;
    this.deps.scene.cameras.main.shake(ms, intensity, true);
  }

  /** True when the renderer is WebGL — the camera filters' gate. */
  private webgl(): boolean {
    return this.deps.scene.game.renderer.type === Phaser.WEBGL;
  }

  /** Spawn one demo card at the pit's center, registered and transient. */
  private demoCard(card?: number): Phaser.GameObjects.Image {
    const l = this.deps.layout();
    const m = l.metrics;
    const box = { x: l.pit.x + l.pit.w / 2 - m.cardW / 2, y: l.pit.y + l.pit.h / 2 - m.cardH / 2, w: m.cardW, h: m.cardH };
    const id = `fx-demo-card-${++this.uid}`;
    const img = cardSprite(this.deps.scene, this.deps.deck(), card ?? 31, box, { id, debug: false });
    img.setDepth(FX.layer - 10);
    this.transient(img, id, 4000);
    return img;
  }

  /** Spawn a demo chip stack at the bet spot: n chips, bottom-up, jittered. */
  private demoChips(n = 3): Phaser.GameObjects.Image[] {
    const l = this.deps.layout();
    const r = l.metrics.chipR;
    const cx = l.player.x + l.player.w / 2;
    const cy = l.player.y + l.player.h;
    const out: Phaser.GameObjects.Image[] = [];
    const colors = [0xd63447, 0x2e86de, 0x1dd1a1, 0xf5c542, 0x9c88ff];
    for (let i = 0; i < n; i++) {
      const id = `fx-demo-chip-${++this.uid}`;
      const img = image(this.deps.scene, chipTexture(this.deps.scene, colors[i % colors.length] as number), cx + Phaser.Math.Between(-3, 3), cy - r * 0.55 - i * r * 0.5, { id, sr: "A demo casino chip." });
      img.setDisplaySize(r * 2, r * 2);
      img.setDepth(FX.layer - 8);
      this.transient(img, id, 4000);
      out.push(img);
    }
    return out;
  }

  /** Register a transient under its kit id (or a fresh one); ttl defaults to the sweep deadline, Infinity opts out (ambient-owned). */
  private transient(obj: FxObject, id?: string, ttl = TRANSIENT_TTL): string {
    const key = id ?? `fx-t-${++this.uid}`;
    this.transients.set(key, obj);
    if (Number.isFinite(ttl)) this.expiry.set(key, performance.now() + ttl);
    return key;
  }

  /** Start the one reaper interval — lazily, on first use: the constructor stays side-effect free. */
  private ensureSweeper(): void {
    if (this.sweeper || !this.deps.scene.time) return;
    this.sweeper = this.deps.scene.time.addEvent({ delay: 2000, loop: true, callback: () => this.sweepTransients() });
  }

  /** Reap every transient past its deadline — the backstop that nothing FX-spawned ever sticks. */
  private sweepTransients(): void {
    const now = performance.now();
    for (const [id, at] of [...this.expiry]) {
      if (at > now) continue;
      const obj = this.transients.get(id);
      this.expiry.delete(id);
      if (!obj) continue;
      this.transients.delete(id);
      destroy(this.deps.scene, obj as Parameters<typeof destroy>[1], id);
    }
  }

  /** Destroy a kit object after ms, unregistering it; 0 destroys immediately. */
  private reap(obj: { destroy(): void }, id: string, ms: number): void {
    if (ms > 0) {
      this.deps.scene.time.delayedCall(ms, () => this.reapNow(obj, id));
    } else {
      this.reapNow(obj, id);
    }
  }

  /** The reap's landing: one destroy, one unregister, one map delete. */
  private reapNow(obj: { destroy(): void }, id: string): void {
    if (this.transients.has(id)) {
      this.transients.delete(id);
      this.expiry.delete(id);
      destroy(this.deps.scene, obj as Parameters<typeof destroy>[1], id);
    } else {
      obj.destroy();
    }
  }
}
