/**
 * The sound director — one registry of recipes, one engine, one master bus.
 * Effects and the debug menu play by id; the engine wakes on the first user
 * gesture. The injected-engine seam keeps the whole library testable headless.
 */
import { createEngine, type SfxEngine } from "./engine.ts";
import { SFX_DEFS, type SfxDef } from "./recipes.ts";
import { FX } from "../../config.ts";

/** The storage key the sound-enabled map persists under. */
const STORE_KEY = "numero.sfx";

/** One director: registry, enabled map, master levels, and the engine's door. */
export class SfxDirector {
  private defs = new Map<string, SfxDef>();
  private enabled = new Map<string, boolean>();
  private engine: SfxEngine | undefined;
  private injected: SfxEngine | undefined;
  private muted = false;
  private volume: number = FX.volume;

  /** Register the whole recipe book; safe to construct anywhere. */
  constructor() {
    for (const def of SFX_DEFS) {
      this.defs.set(def.id, def);
      this.enabled.set(def.id, def.defaultEnabled);
    }
  }

  /** The full registry in book order — the menu and catalog read it. */
  list(): readonly SfxDef[] {
    return [...this.defs.values()];
  }

  /** One recipe by id, or undefined. */
  byId(id: string): SfxDef | undefined {
    return this.defs.get(id);
  }

  /** Whether one sound is armed right now. */
  isEnabled(id: string): boolean {
    return this.enabled.get(id) ?? false;
  }

  /** Arm or disarm one sound; persists immediately. */
  setEnabled(id: string, on: boolean): void {
    this.enabled.set(id, on);
    this.save();
  }

  /** Play one recipe by id — muted, unknown, or disarmed ids are silence. */
  play(id: string): void {
    if (this.muted) return;
    if (!this.enabled.get(id)) return;
    const def = this.defs.get(id);
    if (!def) return;
    try {
      def.play(this.engineRef());
    } catch (err) {
      console.warn(`[sfx] ${id} threw`, err);
    }
  }

  /** The lazy engine — opened once, shared by every recipe. */
  private engineRef(): SfxEngine {
    if (this.injected) return this.injected;
    if (!this.engine) this.engine = createEngine();
    return this.engine;
  }

  /** The test seam: hand in a fake engine, take the real one out of play. */
  useEngine(engine: SfxEngine | undefined): void {
    this.injected = engine;
  }

  /** The master mute — one switch for the whole library. */
  setMuted(m: boolean): void {
    this.muted = m;
    this.engineRef().setMuted(m);
    this.save();
  }

  /** Whether the library is muted outright. */
  isMuted(): boolean {
    return this.muted;
  }

  /** The master level, 0..1 — persisted like the mute. */
  setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    this.engineRef().setVolume(this.volume);
    this.save();
  }

  /** The master level as set. */
  getVolume(): number {
    return this.volume;
  }

  /** Wake the AudioContext — wire to the first pointer or key gesture. */
  resume(): void {
    this.engineRef().resume();
  }

  /** Pass-through duck: effects call it for slow-mo and hush moments. */
  duck(db: number, ms: number): void {
    this.engineRef().duckDb(db, ms);
  }

  /** Pass-through unduck. */
  unduck(ms: number): void {
    this.engineRef().unduck(ms);
  }

  /** Pass-through filter sweep — the master lowpass bends for time dilation. */
  sweepFilter(freq: number, ms: number): void {
    this.engineRef().sweepFilter(freq, ms);
  }

  /** Load persisted overrides; safe where storage is absent. */
  load(): void {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw) as Record<string, boolean>;
      for (const k of Object.keys(parsed)) this.enabled.set(k, parsed[k] === true);
      const mutedRaw = localStorage.getItem(`${STORE_KEY}.muted`);
      if (mutedRaw === "1") this.setMuted(true);
      const volumeRaw = localStorage.getItem(`${STORE_KEY}.volume`);
      if (volumeRaw !== null) this.setVolume(Number(volumeRaw));
    } catch {
      // storage is a nicety, never a gate
    }
  }

  /** Persist the enabled map, mute state, and volume; safe where storage is absent. */
  save(): void {
    try {
      const out: Record<string, boolean> = {};
      for (const [k, v] of this.enabled) out[k] = v;
      localStorage.setItem(STORE_KEY, JSON.stringify(out));
      localStorage.setItem(`${STORE_KEY}.muted`, this.muted ? "1" : "0");
      localStorage.setItem(`${STORE_KEY}.volume`, String(this.volume));
    } catch {
      // same law as load
    }
  }

  /** Return every sound's arming to its code default — mute and volume ride untouched. */
  resetDefaults(): void {
    for (const [id, def] of this.defs) this.enabled.set(id, def.defaultEnabled);
    this.save();
  }
}
