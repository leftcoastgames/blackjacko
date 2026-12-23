/**
 * The animation engine (spec E14): a time-driven runner whose every animation
 * is skippable — any player input snaps all in-flight work to its end state.
 * Builders compose: place, flip, flash, slide — mixed and matched anywhere.
 */

/** An easing curve over normalized time. */
export type Ease = (t: number) => number;

/** Ease-out quad — the default for things arriving. */
export const easeOutQuad: Ease = (t) => t * (2 - t);

/** Ease-in-out sine — the default for things moving between two felt spots. */
export const easeInOutSine: Ease = (t) => -(Math.cos(Math.PI * t) - 1) / 2;

interface Item {
  t0: number;
  dur: number;
  ease: Ease;
  apply: (k: number) => void;
  resolve: () => void;
}

/** One animation on the runner's scaled clock — eased progress, resolved at done or skip. */
export class AnimRunner {
  // the clock accumulates scaled real time, so the a11y speed dial stretches and
  // contracts in-flight animations smoothly — no jumps when the dial moves.
  private items: Item[] = [];
  /** the scaled animation clock (ms) */
  private clock = 0;
  private lastReal: number | undefined;
  /** the a11y speed multiplier: 1 is max, 0.01 is the crawl */
  timeScale = 1;
  /** the pending whenIdle resolvers — drained the moment the items empty */
  private idleWaiters: (() => void)[] = [];

  constructor(private readonly now: () => number) {}

  /** Advance and return the scaled clock (first read primes it at zero elapsed). */
  private tick(): number {
    const real = this.now();
    if (this.lastReal !== undefined) this.clock += (real - this.lastReal) * this.timeScale;
    this.lastReal = real;
    return this.clock;
  }

  /** Add one animation; resolves when it completes or is skipped. */
  add(dur: number, apply: (k: number) => void, ease: Ease = easeOutQuad): Promise<void> {
    const t0 = this.tick();
    return new Promise((resolve) => {
      this.items.push({ t0, dur, ease, apply, resolve });
    });
  }

  /** Any player input: every active animation snaps to its end state. */
  skip(): void {
    this.skipCount++;
    for (const it of [...this.items]) this.finish(it);
  }

  /** How many generic skips have fired — flows poll it to end whole pieces. */
  skipCount = 0;

  /** Drive from the scene's update loop; completes and resolves finished items. */
  update(): void {
    const now = this.tick();
    for (const it of [...this.items]) {
      const k = Math.min(1, (now - it.t0) / it.dur);
      it.apply(it.ease(k));
      if (k >= 1) this.finish(it);
    }
    if (this.items.length === 0 && this.idleWaiters.length > 0) {
      const waiters = this.idleWaiters;
      this.idleWaiters = [];
      for (const resolve of waiters) resolve();
    }
  }

  /** True while anything is in flight. */
  get busy(): boolean {
    return this.items.length > 0;
  }

  /** Resolves once every in-flight animation has landed — the effects that anchor to a landing await it (the draw-to-21 timing law, 2026-12-22). */
  whenIdle(): Promise<void> {
    if (this.items.length === 0) return Promise.resolve();
    return new Promise((resolve) => this.idleWaiters.push(resolve));
  }

  /** Complete one item early: apply(1), resolve its promise, drop it. */
  private finish(it: Item): void {
    this.items = this.items.filter((x) => x !== it);
    it.apply(1);
    it.resolve();
  }
}

/** A minimal movable the builders reposition: anything with a transform. */
export interface Movable {
  x: number;
  y: number;
}

/** A squishable for the flip: anything with a horizontal scale. */
export interface Squishable {
  scaleX: number;
}

/** A tintable for the flash: anything that can take and clear a tint. */
export interface Tintable {
  setTint(top: number): void;
  clearTint(): void;
}

/** Fly a drawable from one point to another. */
export function place(
  runner: AnimRunner,
  d: Movable,
  from: { x: number; y: number },
  to: { x: number; y: number },
  ms: number,
): Promise<void> {
  d.x = from.x;
  d.y = from.y;
  return runner.add(ms, (k) => {
    d.x = from.x + (to.x - from.x) * k;
    d.y = from.y + (to.y - from.y) * k;
  }, easeInOutSine);
}

/** The ruled flip: the back squashes to a line, the face lerps out — relative to the sprite's own rest scale, one input skips both. */
export function flip(
  runner: AnimRunner,
  d: Squishable,
  swap: () => void,
  ms: number,
): Promise<void> {
  let swapped = false;
  let restX = d.scaleX; // the sprite's own resting scale — never animate to 1
  return runner.add(ms, (k) => {
    if (!swapped && k >= 0.5) {
      swapped = true;
      swap();
      restX = d.scaleX; // the face's natural size writes its own scale — re-capture
    }
    d.scaleX = restX * (k < 0.5 ? 1 - 2 * k : 2 * k - 1);
  }, easeInOutSine);
}

/** A resizable: anything with a display size. */
export interface Resizable {
  setDisplaySize(w: number, h: number): void;
  displayWidth: number;
  displayHeight: number;
}

/** Tween a drawable's display size from one box to another. */
export function resize(
  runner: AnimRunner,
  d: Resizable,
  from: { w: number; h: number },
  to: { w: number; h: number },
  ms: number,
): Promise<void> {
  d.setDisplaySize(from.w, from.h);
  return runner.add(ms, (k) => {
    d.setDisplaySize(from.w + (to.w - from.w) * k, from.h + (to.h - from.h) * k);
  }, easeInOutSine);
}

/** Pulse a tint over a drawable and settle back to clear. */
export function flash(
  runner: AnimRunner,
  d: Tintable,
  tint: number,
  ms: number,
): Promise<void> {
  return runner.add(ms, (k) => {
    if (k < 0.5) d.setTint(tint);
    else d.clearTint();
  }, easeInOutSine);
}

/** A point on the felt. */
export interface Pt {
  x: number;
  y: number;
}

/** Tween along a quadratic Bézier — from, bent through the control, to the end: the waterfall's arc (skip snaps to the end). */
export function curveTo(
  runner: AnimRunner,
  d: Movable,
  from: Pt,
  ctrl: Pt,
  to: Pt,
  ms: number,
): Promise<void> {
  d.x = from.x;
  d.y = from.y;
  return runner.add(ms, (k) => {
    const ax = from.x + (ctrl.x - from.x) * k;
    const ay = from.y + (ctrl.y - from.y) * k;
    const bx = ctrl.x + (to.x - ctrl.x) * k;
    const by = ctrl.y + (to.y - ctrl.y) * k;
    d.x = ax + (bx - ax) * k;
    d.y = ay + (by - ay) * k;
  }, easeInOutSine);
}

/** Stand still for ms — the stagger between a cascade's cards (skips fast, like every builder). */
export function delay(runner: AnimRunner, ms: number): Promise<void> {
  return runner.add(ms, () => {});
}

/** Fade a drawable out in place. */
export function fade(runner: AnimRunner, d: { setAlpha(n: number): void }, ms: number): Promise<void> {
  return runner.add(ms, (k) => d.setAlpha(1 - k), (t) => t);
}

/** A rotatable: anything with a settable angle (degrees, clockwise). */
export interface Rotatable {
  setAngle(a: number): void;
  angle: number;
}

/** Tween a rotatable's angle from one orientation to another — the shuffler's shoe turning horizontal (ruled 2026-10-30). */
export function turn(
  runner: AnimRunner,
  d: Rotatable,
  from: number,
  to: number,
  ms: number,
): Promise<void> {
  d.setAngle(from);
  return runner.add(ms, (k) => {
    d.setAngle(from + (to - from) * k);
  }, easeInOutSine);
}

/** The skip decision (ruled 2026-10-30): within the grace after any command press, input is that press's aftermath and stays inert; -Infinity means no command seen. */
export function shouldSkip(lastCommandAt: number, now: number, graceMs: number): boolean {
  return now - lastCommandAt >= graceMs;
}
