/**
 * The soundscape's pure utilities: RNG helpers, weighted picks, gap
 * sampling, and the pausable wall-clock timers (ManagedTimeout,
 * ManagedInterval). No Phaser dependencies in here — pure TS, headless.
 */

/** A random float in [min, max). */
export function rand(min: number, max: number): number {
  return min + Math.random() * (max - min);
}

/** Symmetric random around 0: randSym(0.1) -> -0.1 .. +0.1 */
export function randSym(spread: number): number {
  return (Math.random() * 2 - 1) * spread;
}

/** Clamp to [0, 1]. */
export function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

export interface WeightedItem<T> {
  value: T;
  weight: number;
}

/** Pick one item by weight; falls back to a uniform pick at zero total weight. */
export function pickWeighted<T>(items: T[], weightOf: (t: T) => number): T {
  let total = 0;
  for (const it of items) total += Math.max(0, weightOf(it));
  if (total <= 0) return items[Math.floor(Math.random() * items.length)];
  let roll = Math.random() * total;
  for (const it of items) {
    roll -= Math.max(0, weightOf(it));
    if (roll <= 0) return it;
  }
  return items[items.length - 1];
}

/** A Fisher-Yates copy — the input array is untouched. */
export function shuffle<T>(arr: T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/**
 * Sample a gap:
 *  - 'uniform'      : even distribution between min and max.
 *  - 'exponential'  : memoryless gaps -> natural clustering and lulls,
 *                     clamped into [min, max].
 */
/** Sample a gap - uniform, or exponential for natural clustering and lulls. */
export function sampleGap(
  min: number,
  max: number,
  distribution: 'uniform' | 'exponential',
): number {
  if (distribution === 'uniform' || max <= min) return rand(min, max);
  const mean = (min + max) / 2;
  const raw = -Math.log(1 - Math.random()) * mean;
  return Math.min(max, Math.max(min, raw));
}

/**
 * setTimeout wrapper that can be paused/resumed and queried.
 * The engine uses wall-clock timers (not Phaser time events) on purpose:
 * the soundscape should survive scene changes and keep breathing while the
 * player sits at any table.
 */
  /** The ManagedTimeout law. */
export class ManagedTimeout {
  private id: ReturnType<typeof setTimeout> | null = null;
  private endsAt = 0;
  private remaining = 0;
  private running = false;
  private done = false;

  constructor(private readonly fn: () => void, ms: number) {
    this.start(ms);
  }

  /** Arm (or re-arm) the timer. */
  private start(ms: number): void {
    this.cancel();
    if (ms <= 0) {
      this.fire();
      return;
    }
    this.remaining = ms;
    this.running = true;
    this.done = false;
    this.endsAt = Date.now() + ms;
    this.id = setTimeout(() => this.fire(), ms);
  }

  /** Run the callback and mark done. */
  private fire(): void {
    this.running = false;
    this.done = true;
    this.id = null;
    this.remaining = 0;
    this.fn();
  }

  /** True once fired. */
  get isDone(): boolean {
    return this.done;
  }

  /** Seconds until fire (0 if not running). */
  get secondsLeft(): number {
    if (!this.running) return 0;
    return Math.max(0, this.endsAt - Date.now()) / 1000;
  }

  /** Freeze, remembering the remaining time. */
  pause(): void {
    if (!this.running) return;
    if (this.id !== null) clearTimeout(this.id);
    this.id = null;
    this.remaining = Math.max(0, this.endsAt - Date.now());
    this.running = false;
  }

  /** Re-arm with the remembered remainder. */
  resume(): void {
    if (this.done || this.running) return;
    this.start(this.remaining);
  }

  /** Kill it for good. */
  cancel(): void {
    if (this.id !== null) clearTimeout(this.id);
    this.id = null;
    this.running = false;
    this.remaining = 0;
    this.done = true;
  }
}

/** Simple recurring interval that can be paused. */
export class ManagedInterval {
  private id: ReturnType<typeof setInterval> | null = null;
  private paused = false;

  constructor(private readonly fn: () => void, private readonly ms: number) {
    this.id = setInterval(fn, ms);
  }

  /** Freeze, remembering the remaining time. */
  pause(): void {
    if (this.paused) return;
    this.paused = true;
    if (this.id !== null) clearInterval(this.id);
    this.id = null;
  }

  /** Re-arm with the remembered remainder. */
  resume(): void {
    if (!this.paused) return;
    this.paused = false;
    this.id = setInterval(this.fn, this.ms);
  }

  /** Kill the interval. */
  destroy(): void {
    if (this.id !== null) clearInterval(this.id);
    this.id = null;
    this.paused = true;
  }
}

/** Format seconds as m:ss. */
export function formatClock(sec: number): string {
  if (!isFinite(sec) || sec < 0) sec = 0;
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  return `${m}:${s.toString().padStart(2, '0')}`;
}

/** Node keeps processes alive on pending timers; drop the handle where unref exists. */
export function maybeUnref(t: ReturnType<typeof setTimeout>): void {
  (t as unknown as { unref?: () => void }).unref?.();
}
