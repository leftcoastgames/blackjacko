/**
 * The drop tape — the mint's rolls pinned per round and call (the standing-window rework).
 * Produces: the recorded gates re-served on replay — a replayed mint never re-rolls (no scum).
 * Consumes: the fresh gates from the caller's roll — the round moves only at beginRound.
 */
import type { PromoDef } from "../../core/promos.ts";

export interface DropGate {
  chip: PromoDef | null;
  declined: boolean;
}

/** The tape's owner: one sitting's recorded mint rolls — the window's open pins the cursor, the rewind restores it. */
export class DropTape {
  private tapes = new Map<number, DropGate[]>();
  private round = 0;
  private calls = 0;

  /** A new round: the call counter resets and the two-back tape dies — the window died with the deal (the standing-window rework). */
  beginRound(): void {
    this.round++;
    this.calls = 0;
    this.tapes.delete(this.round - 2);
  }

  /** The gate for the current mint call — recorded on first mint, re-served on the replay. */
  serve(fresh: () => DropGate): DropGate {
    const tape = this.tapes.get(this.round) ?? [];
    const recorded = tape[this.calls];
    if (recorded) {
      this.calls++;
      return recorded;
    }
    const gate = fresh();
    tape[this.calls] = gate;
    this.calls++;
    this.tapes.set(this.round, tape);
    return gate;
  }

  /** The anchor's call position — captured at the window's open. */
  cursor(): number {
    return this.calls;
  }

  /** Rewind the call counter — the replay's mints re-serve from the anchor's tape (the standing-window rework). */
  restoreCursor(n: number): void {
    this.calls = n;
  }
}