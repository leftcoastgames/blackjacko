/**
 * The life of the floor: per-category random timers with uniform or
 * exponential gaps, every fire applying weighted key picks and
 * volume/rate/detune/pan variance, category overlap caps, and music ducking.
 */
import type { AnySound, SoundAdapter } from './sound-adapter.ts';
import type {
  DuckConfig,
  EventCategoryConfig,
  EventKeySpec,
  ResolvedEventCategoryConfig,
} from './types.ts';
import { ManagedTimeout, clamp01, pickWeighted, rand, randSym, sampleGap } from './util.ts';

interface Variant {
  key: string;
  weight: number;
}

interface CategoryRuntime {
  cfg: ResolvedEventCategoryConfig;
  variants: Variant[];
  timer: ManagedTimeout | null;
  active: AnySound[]; // in-flight sounds
  fireCount: number;
  /** Multipliers owned by the manager. */
  profileGapScale: number;
  profileVolume: number;
  masterVolume: number;
  duckLevel: number; // unused per shot (shots don't duck) - kept for symmetry
}

export interface SpawnerHooks {
  onFire?: (category: string, key: string) => void;
  onDuck?: (duck: DuckConfig) => void;
}

/** The peppered one-shots: per-category timers, variance on every fire, optional ducking. */
export class AmbientEventSpawner {
  private readonly categories = new Map<string, CategoryRuntime>();
  private running = false;

  constructor(
    private readonly adapter: SoundAdapter,
    configs: EventCategoryConfig[],
    private readonly hooks: SpawnerHooks = {},
  ) {
    for (const cfg of configs) {
      this.categories.set(cfg.name, {
        cfg: {
          name: cfg.name,
          keys: cfg.keys,
          minGapSec: cfg.minGapSec,
          maxGapSec: cfg.maxGapSec,
          volume: cfg.volume ?? 0.5,
          volumeVariance: cfg.volumeVariance ?? 0.25,
          rateVariance: cfg.rateVariance ?? 0.06,
          detuneVariance: cfg.detuneVariance ?? 80,
          panVariance: cfg.panVariance ?? 0.6,
          maxConcurrent: cfg.maxConcurrent ?? 2,
          seekWindowSec: cfg.seekWindowSec ?? 0,
          distribution: cfg.distribution ?? 'exponential',
          enabled: cfg.enabled ?? true,
          duck: cfg.duck ?? null,
        },
        variants: cfg.keys.map((k: EventKeySpec) =>
          typeof k === 'string' ? { key: k, weight: 1 } : { key: k.key, weight: k.weight ?? 1 },
        ),
        timer: null,
        active: [],
        fireCount: 0,
        profileGapScale: 1,
        profileVolume: 1,
        masterVolume: 1,
        duckLevel: 1,
      });
    }
  }

  /** Every category name, for HUDs and per-sound toggles. */
  get categoryNames(): string[] {
    return [...this.categories.keys()];
  }

  /** Seconds until the next scheduled fire per category (for HUDs). */
  nextIn(name: string): number | null {
    const c = this.categories.get(name);
    if (!c || !c.timer) return null;
    return c.timer.isDone ? 0 : c.timer.secondsLeft;
  }

  /** Lifetime fires for one category (HUDs and the tuning tab). */
  fireCount(name: string): number {
    return this.categories.get(name)?.fireCount ?? 0;
  }

  /** In-flight shots for one category. */
  activeCount(name: string): number {
    return this.categories.get(name)?.active.length ?? 0;
  }

  // ------------------------------------------------------------------ control
  /** Schedule every enabled category. */
  start(): void {
    if (this.running) return;
    this.running = true;
    for (const c of this.categories.values()) {
      if (c.cfg.enabled) this.schedule(c, rand(0.4, 1) * c.cfg.minGapSec);
    }
  }

  /** Cancel every timer; in-flight shots finish naturally. */
  stop(): void {
    this.running = false;
    for (const c of this.categories.values()) {
      c.timer?.cancel();
      c.timer = null;
      this.pruneActive(c, true);
    }
  }

  /** Cancel everything; the spawner is dead after this. */
  destroy(): void {
    this.stop();
  }

  /** Tab hidden: freeze the timers. */
  suspend(): void {
    for (const c of this.categories.values()) c.timer?.pause();
  }

  /** Tab visible again: unfreeze. */
  resume(): void {
    for (const c of this.categories.values()) {
      if (c.cfg.enabled) c.timer?.resume();
    }
  }

  /** Manual trigger (debug panel / scripted moments like a hot streak). */
  trigger(name: string): boolean {
    const c = this.categories.get(name);
    if (!c) return false;
    this.fire(c, true);
    return true;
  }

  /** Apply profile multipliers to all categories. */
  setProfile(gapScale: number, eventVolume: number): void {
    for (const c of this.categories.values()) {
      c.profileGapScale = gapScale;
      c.profileVolume = eventVolume;
    }
  }

  /**
   * Live retarget to a new event set (level change). Categories that survive
   * keep their fire counts; their gaps/volumes/variants update in place and
   * timers reschedule on the new cadence. New categories stagger in; removed
   * categories cancel their timers and release in-flight shots.
   */
  /** Live retarget to a new event mix - matching categories reschedule, new ones spawn in. */
  reconfigure(configs: EventCategoryConfig[]): void {
    const next = new Map<string, EventCategoryConfig>();
    for (const cfg of configs) next.set(cfg.name, cfg);

    // remove categories that are gone from the new config
    for (const [name, c] of [...this.categories]) {
      if (!next.has(name)) {
        c.timer?.cancel();
        c.timer = null;
        this.pruneActive(c, true);
        this.categories.delete(name);
      }
    }

    for (const [name, cfg] of next) {
      const existing = this.categories.get(name);
      if (existing) {
        // update in place: keep runtime (fireCount, active shots, timer)
        existing.cfg = {
          name: cfg.name,
          keys: cfg.keys,
          minGapSec: cfg.minGapSec,
          maxGapSec: cfg.maxGapSec,
          volume: cfg.volume ?? 0.5,
          volumeVariance: cfg.volumeVariance ?? 0.25,
          rateVariance: cfg.rateVariance ?? 0.06,
          detuneVariance: cfg.detuneVariance ?? 80,
          panVariance: cfg.panVariance ?? 0.6,
          maxConcurrent: cfg.maxConcurrent ?? 2,
          seekWindowSec: cfg.seekWindowSec ?? 0,
          distribution: cfg.distribution ?? 'exponential',
          enabled: cfg.enabled ?? true,
          duck: cfg.duck ?? null,
        };
        existing.variants = cfg.keys.map((k: EventKeySpec) =>
          typeof k === 'string' ? { key: k, weight: 1 } : { key: k.key, weight: k.weight ?? 1 },
        );
        // reschedule on the new cadence; newly enabled categories stagger in
        if (this.running && existing.cfg.enabled) {
          this.schedule(existing, rand(0.3, 1) * existing.cfg.minGapSec);
        } else if (!existing.cfg.enabled) {
          existing.timer?.cancel();
          existing.timer = null;
        }
      } else {
        // brand-new category
        this.categories.set(name, {
          cfg: {
            name: cfg.name,
            keys: cfg.keys,
            minGapSec: cfg.minGapSec,
            maxGapSec: cfg.maxGapSec,
            volume: cfg.volume ?? 0.5,
            volumeVariance: cfg.volumeVariance ?? 0.25,
            rateVariance: cfg.rateVariance ?? 0.06,
            detuneVariance: cfg.detuneVariance ?? 80,
            panVariance: cfg.panVariance ?? 0.6,
            maxConcurrent: cfg.maxConcurrent ?? 2,
            seekWindowSec: cfg.seekWindowSec ?? 0,
            distribution: cfg.distribution ?? 'exponential',
            enabled: cfg.enabled ?? true,
            duck: cfg.duck ?? null,
          },
          variants: cfg.keys.map((k: EventKeySpec) =>
            typeof k === 'string' ? { key: k, weight: 1 } : { key: k.key, weight: k.weight ?? 1 },
          ),
          timer: null,
          active: [],
          fireCount: 0,
          profileGapScale: 1,
          profileVolume: 1,
          masterVolume: 1,
          duckLevel: 1,
        });
        const c = this.categories.get(name)!;
        // inherit current profile/master multipliers
        const anyCat = this.categories.values().next().value;
        if (anyCat && anyCat !== c) {
          c.profileGapScale = anyCat.profileGapScale;
          c.profileVolume = anyCat.profileVolume;
          c.masterVolume = anyCat.masterVolume;
        }
        if (this.running && c.cfg.enabled) this.schedule(c, rand(0.4, 1) * c.cfg.minGapSec);
      }
    }
  }

  /** The ambience master volume multiplier. */
  /** True while a category's toggle is on. */
  isEnabled(name: string): boolean {
    return this.categories.get(name)?.cfg.enabled ?? false;
  }

  /** One random variant key from a category — the tuning tab's play buttons. */
  sampleKey(name: string): string | null {
    const c = this.categories.get(name);
    if (!c || c.variants.length === 0) return null;
    const v = pickWeighted(c.variants, (v) => v.weight);
    return v.key;
  }

  /** The ambience master volume multiplier. */
  setMasterVolume(v: number): void {
    for (const c of this.categories.values()) c.masterVolume = v;
  }

  /** Per-category toggle - cancels or reschedules its timer. */
  setEnabled(name: string, enabled: boolean): void {
    const c = this.categories.get(name);
    if (!c) return;
    c.cfg.enabled = enabled;
    if (!enabled) {
      c.timer?.cancel();
      c.timer = null;
    } else if (this.running && !c.timer) {
      this.schedule(c, rand(0.5, 1) * c.cfg.minGapSec);
    }
  }

  // ------------------------------------------------------------------ engine
  /** Queue one category next fire. */
  private schedule(c: CategoryRuntime, delaySec?: number): void {
    c.timer?.cancel();
    const gap =
      delaySec ??
      sampleGap(
        c.cfg.minGapSec * c.profileGapScale,
        c.cfg.maxGapSec * c.profileGapScale,
        c.cfg.distribution,
      );
    c.timer = new ManagedTimeout(() => this.onTimer(c), Math.max(0.05, gap) * 1000);
  }

  /** Fire and reschedule - the category heartbeat. */
  private onTimer(c: CategoryRuntime): void {
    this.fire(c, false);
    if (this.running && c.cfg.enabled) this.schedule(c);
  }

  /** Apply the variance law and play one shot through the adapter. */
  private fire(c: CategoryRuntime, manual: boolean): void {
    if (!manual && (!this.running || !c.cfg.enabled)) return;
    this.pruneActive(c);

    if (c.active.length >= c.cfg.maxConcurrent) {
      return; // too busy - skip this event (timer will reschedule)
    }

    const variant = pickWeighted(c.variants, (v) => v.weight);
    const volume = clamp01(
      c.cfg.volume *
        (1 + randSym(c.cfg.volumeVariance)) *
        c.profileVolume *
        c.masterVolume,
    );
    const rate = 1 + randSym(c.cfg.rateVariance);
    const detune = Math.round(randSym(c.cfg.detuneVariance));
    const pan = randSym(c.cfg.panVariance);

    const sound = this.adapter.playOneShot(
      variant.key,
      { volume, rate, detune, pan, seekWindowSec: c.cfg.seekWindowSec },
      (s) => this.onShotComplete(c, s),
    );
    if (!sound) return;

    c.active.push(sound);
    c.fireCount++;
    this.hooks.onFire?.(c.cfg.name, variant.key);
    if (c.cfg.duck) this.hooks.onDuck?.(c.cfg.duck);
  }

  /** Retire one finished shot from the active list. */
  private onShotComplete(c: CategoryRuntime, sound: AnySound): void {
    c.active = c.active.filter((s) => s !== sound);
  }

  /** Remove sounds that finished without calling back (safety sweep). */
  private pruneActive(c: CategoryRuntime, destroyAll = false): void {
    if (destroyAll) {
      for (const s of c.active) {
        try {
          s.destroy();
        } catch {
          /* noop */
        }
      }
      c.active = [];
      return;
    }
    c.active = c.active.filter((s) => {
      if (!s.isPlaying) {
        try {
          s.destroy();
        } catch {
          /* noop */
        }
        return false;
      }
      return true;
    });
  }
}
