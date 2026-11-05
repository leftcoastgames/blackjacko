/**
 * The credits director — one slot and the ruled laws: kind priority (song 3 >
 * deck 2 > sound/asset 1) with preemption, the unlogged-drop retrigger for
 * yielders, a 12s cooldown on the low class (ruled 2026-11-05), and the
 * per-save seen-log. Timeline: in + hold, hide, out — the slot frees after the
 * out-fade.
 */

import { LOWER_THIRD, CREDIT_COOLDOWN_MS } from "../../config.ts";
import type { Creditable, CreditRegistry } from "./registry.ts";
import type { CreditsStore } from "./store.ts";

/** The presenter seam: the director owns the timeline, the canvas owns the pixels. */
export interface CreditPresenter {
  /** Show one credit's four lines (fade-in over LOWER_THIRD.inMs). */
  show(c: Creditable): void;
  /** Fade the current credit out (LOWER_THIRD.outMs). */
  hide(): void;
}

/** The kind's priority class — songs outrank decks, decks outrank sounds and assets. */
function classOf(kind: Creditable["kind"]): number {
  return kind === "song" ? 3 : kind === "deck" ? 2 : 1;
}

/** The director: fire(id) is the whole API; everything else is the law's machinery. */
export class CreditsDirector {
  private held = false;
  private showingClass = 0;
  /** Each kind-class's own cooldown clock — a fire inside its kind's window defers to the next trigger (ruled 2026-11-05: the throttle is per kind, universal across kinds). */
  private lastShownAt: Record<number, number> = {};
  private hideTimer?: ReturnType<typeof setTimeout>;
  private freeTimer?: ReturnType<typeof setTimeout>;

  /** Wire the law to its data and its pixels. */
  constructor(
    private registry: CreditRegistry,
    private store: CreditsStore,
    private presenter: CreditPresenter,
  ) {}

  /** True when the id has already been credited this save. */
  seen(id: string): boolean {
    return this.store.read().includes(id);
  }

  /** Fire a credit under the priority law: a higher class preempts a held slot, an equal-or-lower class drops unlogged (staying eligible), and every kind throttles to one credit per its own cooldown window. True when this fire won the slot. */
  fire(id: string): boolean {
    const c = this.registry.get(id);
    if (!c) return false;
    const cls = classOf(c.kind);
    const now = Date.now();
    if (now - (this.lastShownAt[cls] ?? 0) < CREDIT_COOLDOWN_MS) return false;
    const seen = this.store.read();
    if (seen.includes(id)) return false;
    if (this.held) {
      if (cls <= this.showingClass) return false;
      // preemption: the lower-priority credit's window ends now — the presenter restarts cleanly
      this.clearTimers();
      this.presenter.hide();
      this.held = false;
    }
    this.store.write([...seen, id]);
    this.held = true;
    this.showingClass = cls;
    this.lastShownAt[cls] = now;
    this.presenter.show(c);
    this.hideTimer = setTimeout(() => {
      this.presenter.hide();
      this.freeTimer = setTimeout(() => {
        this.held = false;
        this.showingClass = 0;
        this.freeTimer = undefined;
      }, LOWER_THIRD.outMs);
    }, LOWER_THIRD.inMs + LOWER_THIRD.holdMs);
    return true;
  }

  /** Tear down pending timers and release the slot (scene shutdown). */
  destroy(): void {
    this.clearTimers();
    this.held = false;
    this.showingClass = 0;
  }

  /** Cancel the timeline's pending timers. */
  private clearTimers(): void {
    if (this.hideTimer !== undefined) clearTimeout(this.hideTimer);
    if (this.freeTimer !== undefined) clearTimeout(this.freeTimer);
    this.hideTimer = undefined;
    this.freeTimer = undefined;
  }
}
