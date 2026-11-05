/**
 * The crowd under everything: activeLayers murmur loops play at once, each
 * breathing with its own slow sine drift, rotating to fresh keys with long
 * crossfades so the room never sounds quite the same twice.
 */
import type Phaser from 'phaser';
import type { AnySound, SoundAdapter } from './sound-adapter.ts';
import type { AmbienceBedConfig, ResolvedBedLayerConfig } from './types.ts';
import { ManagedInterval, ManagedTimeout, clamp01, maybeUnref, rand } from './util.ts';

interface LiveLayer {
  cfg: ResolvedBedLayerConfig;
  key: string;
  sound: AnySound | null;
  level: number; // current audibility incl. drift (0..1 scale factor)
  driftPhase: number;
  driftPeriodMs: number;
  envelope: number; // fade-in/out for rotation
  envelopeTarget: number;
  envelopeTimer: ReturnType<typeof setInterval> | null;
}

/** The layered, drifting, rotating crowd bed under the music. */
export class AmbienceBed {
  private layers: ResolvedBedLayerConfig[];
  private activeCount: number;
  private rotationSec: [number, number];
  private rotationFadeSec: number;
  private volume: number;

  private live: LiveLayer[] = [];
  private rotationTimer: ManagedTimeout | null = null;
  private driftInterval: ManagedInterval | null = null;

  /** Multipliers owned by the manager. */
  profileVolume = 1;
  masterVolume = 1;
  duckLevel = 1;

  private running = false;

  constructor(
    private readonly adapter: SoundAdapter,
    cfg: AmbienceBedConfig,
  ) {
    this.layers = cfg.layers.map((l) => ({
      key: l.key,
      level: l.level ?? 0.24,
      driftAmount: l.driftAmount ?? 0.18,
      driftPeriodSec: l.driftPeriodSec ?? 26,
    }));
    this.activeCount = Math.max(
      1,
      Math.min(cfg.activeLayers ?? Math.min(3, this.layers.length), this.layers.length),
    );
    this.rotationSec = cfg.rotationSec ?? [55, 110];
    this.rotationFadeSec = cfg.rotationFadeSec ?? 6;
    this.volume = cfg.volume ?? 1;
  }

  /** Live retarget to a new bed config (level change) — survivors keep playing, vanishers crossfade out. */
  reconfigure(cfg: AmbienceBedConfig, fadeSec = 5): void {
    const nextLayers = cfg.layers.map((l) => ({
      key: l.key,
      level: l.level ?? 0.24,
      driftAmount: l.driftAmount ?? 0.18,
      driftPeriodSec: l.driftPeriodSec ?? 26,
    }));
    this.rotationSec = cfg.rotationSec ?? [55, 110];
    this.rotationFadeSec = cfg.rotationFadeSec ?? 6;
    this.volume = cfg.volume ?? 1;
    const nextActive = Math.max(
      1,
      Math.min(cfg.activeLayers ?? Math.min(3, nextLayers.length), nextLayers.length),
    );

    if (!this.running) {
      this.layers = nextLayers;
      this.activeCount = nextActive;
      return;
    }

    const nextKeys = new Set(nextLayers.map((l) => l.key));

    // fade out + release live layers that are gone from the new config
    for (const layer of [...this.live]) {
      if (!nextKeys.has(layer.key)) {
        this.fadeLayer(layer, 0, fadeSec, () => this.releaseLayer(layer));
      } else {
        // retarget the surviving layer onto its new cfg (level, drift) -
        // keeps drift phase + random seek position, so the transition is
        // seamless rather than a hard restart of the room.
        layer.cfg = nextLayers.find((l) => l.key === layer.key)!;
      }
    }

    // spawn new layers until we reach the new active count
    // (layers currently fading OUT don't count toward it)
    const survivors = this.live.filter((l) => nextKeys.has(l.key));
    const survivorKeys = new Set(survivors.map((l) => l.key));
    let toSpawn = Math.max(0, nextActive - survivors.length);
    for (const l of nextLayers) {
      if (toSpawn <= 0) break;
      if (survivorKeys.has(l.key)) continue;
      this.spawnLayer({ ...l }, rand(0, 1.2));
      survivorKeys.add(l.key);
      toSpawn--;
    }

    this.layers = nextLayers;
    this.activeCount = nextActive;
    this.applyVolumes();
  }

  /** True while the bed is live. */
  get isRunning(): boolean {
    return this.running;
  }

  /** The live layers' keys, for HUDs and the tuning tab. */
  get activeKeys(): string[] {
    return this.live.map((l) => l.key);
  }

  /** Current audibility 0..1 per active layer (for debug HUDs). */
  get layerLevels(): number[] {
    return this.live.map((l) =>
      clamp01(l.cfg.level * l.level * l.envelope * this.volume * this.profileVolume * this.masterVolume),
    );
  }

  /** Spawn the active layers and schedule the rotations. */
  start(): void {
    if (this.running || this.layers.length === 0) return;
    this.running = true;

    // first N configured layers go live (they carry tuned levels);
    // the rest wait for rotation to swap them in.
    const initial = this.layers.slice(0, this.activeCount);
    initial.forEach((cfg, i) => this.spawnLayer(cfg, i * 1.7)); // stagger fade-ins

    this.driftInterval = new ManagedInterval(() => this.driftTick(), 100);
    this.scheduleRotation();
  }

  /** Fade everything out and stop the rotations. */
  stop(fadeSec = 2): void {
    if (!this.running) return;
    this.running = false;
    this.rotationTimer?.cancel();
    this.rotationTimer = null;
    for (const layer of this.live) {
      this.fadeLayer(layer, 0, fadeSec, () => this.releaseLayer(layer));
    }
    const t = setTimeout(() => {
      this.driftInterval?.destroy();
      this.driftInterval = null;
      this.live = [];
    }, fadeSec * 1000 + 80);
    maybeUnref(t);
  }

  /** Kill every timer and release every layer. */
  destroy(): void {
    this.rotationTimer?.cancel();
    this.rotationTimer = null;
    this.driftInterval?.destroy();
    this.driftInterval = null;
    for (const layer of this.live) this.releaseLayer(layer);
    this.live = [];
    this.running = false;
  }

  /** Tab hidden: freeze drift and rotation timers. */
  suspend(): void {
    this.rotationTimer?.pause();
    this.driftInterval?.pause();
    for (const layer of this.live) {
      try {
        layer.sound?.pause();
      } catch {
        /* noop */
      }
    }
  }

  /** Tab visible again: unfreeze. */
  resume(): void {
    this.rotationTimer?.resume();
    this.driftInterval?.resume();
    for (const layer of this.live) {
      try {
        if (layer.envelopeTarget > 0) layer.sound?.resume();
      } catch {
        /* noop */
      }
    }
  }

  // ------------------------------------------------------------------ layers
  /** Create one layer's sound at a random offset and fade it in. */
  private spawnLayer(cfg: ResolvedBedLayerConfig, fadeInDelaySec = 0): void {
    const layer: LiveLayer = {
      cfg,
      key: cfg.key,
      sound: null,
      level: 1,
      driftPhase: rand(0, Math.PI * 2),
      driftPeriodMs: (cfg.driftPeriodSec + rand(-4, 6)) * 1000,
      envelope: 0,
      envelopeTarget: 1,
      envelopeTimer: null,
    };

    try {
      layer.sound = this.adapter.create(cfg.key, { volume: 0, loop: true });
    } catch {
      return;
    }

    // random start offset so loop seams never line up between layers
    const dur = layer.sound.duration;
    const seek = dur > 6 ? rand(0, dur * 0.8) : 0;
    let played = false;
    try {
      const cfgPlay: Record<string, number | boolean> = { volume: 0, loop: true };
      if (seek > 0) cfgPlay.seek = seek;
      played = layer.sound.play(cfgPlay as Phaser.Types.Sound.SoundConfig);
    } catch {
      played = false;
    }
    if (!played) {
      try {
        layer.sound.destroy();
      } catch {
        /* noop */
      }
      return;
    }

    this.live.push(layer);
    const fade = Math.max(1.5, this.rotationFadeSec);
    const t = setTimeout(() => this.fadeLayer(layer, 1, fade), fadeInDelaySec * 1000);
    maybeUnref(t);
  }

  /** Stop, destroy, and forget one layer. */
  private releaseLayer(layer: LiveLayer): void {
    if (layer.envelopeTimer !== null) clearInterval(layer.envelopeTimer);
    layer.envelopeTimer = null;
    try {
      layer.sound?.stop();
    } catch {
      /* noop */
    }
    try {
      layer.sound?.destroy();
    } catch {
      /* noop */
    }
    layer.sound = null;
    this.live = this.live.filter((l) => l !== layer);
  }

  /** Ease one layer envelope toward a target, calling done at arrival. */
  private fadeLayer(
    layer: LiveLayer,
    target: number,
    sec: number,
    done?: () => void,
  ): void {
    if (layer.envelopeTimer !== null) clearInterval(layer.envelopeTimer);
    layer.envelopeTarget = target;
    const ticks = Math.max(1, Math.round((sec * 1000) / 100));
    const step = Math.abs(target - layer.envelope) / ticks || 0;
    layer.envelopeTimer = setInterval(() => {
      const dir = Math.sign(layer.envelopeTarget - layer.envelope);
      if (dir !== 0) {
        layer.envelope += dir * step;
        if (dir > 0 && layer.envelope > layer.envelopeTarget) layer.envelope = layer.envelopeTarget;
        if (dir < 0 && layer.envelope < layer.envelopeTarget) layer.envelope = layer.envelopeTarget;
      }
      this.applyVolumes();
      if (dir === 0 || layer.envelope === layer.envelopeTarget) {
        if (layer.envelopeTimer !== null) clearInterval(layer.envelopeTimer);
        layer.envelopeTimer = null;
        if (layer.envelopeTarget === 0 && layer.envelope === 0) done?.();
      }
    }, 100);
  }

  /** Swap one random live layer to a bed key that isn't currently playing. */
  private rotate(): void {
    if (!this.running) return;
    const playing = new Set(this.live.map((l) => l.key));
    const candidates = this.layers.filter((l) => !playing.has(l.key));
    if (candidates.length === 0 || this.live.length === 0) {
      this.scheduleRotation();
      return;
    }
    const nextCfg = candidates[Math.floor(Math.random() * candidates.length)];
    const victim = this.live[Math.floor(Math.random() * this.live.length)];

    this.fadeLayer(victim, 0, this.rotationFadeSec, () => this.releaseLayer(victim));
    this.spawnLayer({ ...nextCfg }); // spawns faded-in by rotationFadeSec
    this.scheduleRotation();
  }

  /** Queue the next rotation at a random point in the window. */
  private scheduleRotation(): void {
    this.rotationTimer?.cancel();
    const sec = rand(this.rotationSec[0], this.rotationSec[1]);
    this.rotationTimer = new ManagedTimeout(() => this.rotate(), sec * 1000);
  }

  // ------------------------------------------------------------------ levels
  /** Called by the manager's central tick (fast ducking response). */
  tick(): void {
    this.applyVolumes();
  }

  /** Advance every layer sine drift and re-apply volumes. */
  private driftTick(): void {
    const now = Date.now();
    for (const layer of this.live) {
      // slow sine drift, each layer at its own rate/phase
      const t = (now % layer.driftPeriodMs) / layer.driftPeriodMs;
      layer.level = 1 + layer.cfg.driftAmount * Math.sin(2 * Math.PI * t + layer.driftPhase);
    }
    this.applyVolumes();
  }

  /** Write each layer effective volume through the adapter. */
  private applyVolumes(): void {
    for (const layer of this.live) {
      if (!layer.sound) continue;
      const v = clamp01(
        layer.cfg.level *
          layer.level *
          layer.envelope *
          this.volume *
          this.profileVolume *
          this.masterVolume *
          this.duckLevel,
      );
      this.adapter.setVolume(layer.sound, v);
    }
  }
}
