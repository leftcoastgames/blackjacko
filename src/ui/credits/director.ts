/**
 * The credits director — one slot and the collision law (ruled 2026-11-04): a fire into a held
 * slot is dropped UNLOGGED and stays eligible for its next natural trigger; the winner is logged
 * at fire-time and shown. Timeline: in + hold, hide, out — the slot frees after the out-fade.
 */

import { LOWER_THIRD } from "../../config.ts";
import type { Creditable, CreditRegistry } from "./registry.ts";
import type { CreditsStore } from "./store.ts";

/** The presenter seam: the director owns the timeline, the DOM owns the pixels. */
export interface CreditPresenter {
  /** Show one credit's four lines (fade-in over LOWER_THIRD.inMs). */
  show(c: Creditable): void;
  /** Fade the current credit out (LOWER_THIRD.outMs). */
  hide(): void;
}

/** The director: fire(id) is the whole API; everything else is the law's machinery. */
export class CreditsDirector {
  private held = false;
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

  /** Fire a credit: free slot + unseen → show, log, hold; a held slot drops unlogged; a seen id never re-fires. True when this fire won the slot. */
  fire(id: string): boolean {
    if (this.held) return false;
    const c = this.registry.get(id);
    if (!c) return false;
    const seen = this.store.read();
    if (seen.includes(id)) return false;
    this.store.write([...seen, id]);
    this.held = true;
    this.presenter.show(c);
    this.hideTimer = setTimeout(() => {
      this.presenter.hide();
      this.freeTimer = setTimeout(() => {
        this.held = false;
        this.freeTimer = undefined;
      }, LOWER_THIRD.outMs);
    }, LOWER_THIRD.inMs + LOWER_THIRD.holdMs);
    return true;
  }

  /** Tear down pending timers and release the slot (scene shutdown). */
  destroy(): void {
    if (this.hideTimer !== undefined) clearTimeout(this.hideTimer);
    if (this.freeTimer !== undefined) clearTimeout(this.freeTimer);
    this.hideTimer = undefined;
    this.freeTimer = undefined;
    this.held = false;
  }
}
