/**
 * The replay battery's engine — a headless session mirroring the felt's exact
 * shoe lifecycle: salted derivation, ceremony shuffle-then-cut, standard 50% cut.
 * Records every shoe mutation so a fixed seed proves card-for-card against the driver.
 */
import { Shoe } from "../core/shoe.ts";
import { deriveStream, type RngFn } from "../core/rng.ts";
import { playRound } from "../core/resolver.ts";
import type { Ruleset } from "../core/rules.ts";
import type { Strategy } from "../core/strategy/view.ts";
import { SHOE_SALT } from "../config.ts";

/** One recorded shoe mutation: a dealt card, a shuffle, or the player's cut. */
export type ShoeOp = { op: "deal"; card: number } | { op: "shuffle" } | { op: "cut"; at: number } | { op: "reconstruct"; at: number };

/** A real Shoe that narrates every mutation — the transcript both sides of the battery record. */
export class RecordingShoe extends Shoe {
  /** every deal, shuffle, and cut since construction, in order */
  readonly ops: ShoeOp[] = [];

  /** Build the shoe exactly as the felt's makeShoe does; the constructor's own shuffle predates the transcript. */
  constructor(ruleset: Ruleset, rng: RngFn) {
    super(ruleset, rng);
  }

  /** Pop the next card, recorded. */
  override deal(): number {
    const c = super.deal();
    this.ops?.push({ op: "deal", card: c });
    return c;
  }

  /** Fisher-Yates, recorded — ceremonies and deep-split exhaustion land here alike. */
  override shuffle(): void {
    super.shuffle();
    this.ops?.push({ op: "shuffle" });
  }

  /** The player's rotation, recorded at the requested position (E15). */
  override cut(at: number): void {
    super.cut(at);
    this.ops?.push({ op: "cut", at });
  }

  /** The mid-hand reconstruction, recorded: the law's rebuild minus the live cards, rotated by the cut. */
  override reconstruct(live: readonly number[], seen: readonly number[], at: number): void {
    super.reconstruct(live, seen, at);
    this.ops?.push({ op: "reconstruct", at });
  }
}

/** The headless session's result: the transcript, the round count, and how many shuffles fired. */
export interface HeadlessSession {
  /** the shoe's full mutation transcript */
  ops: ShoeOp[];
  /** rounds played */
  rounds: number;
  /** shuffles recorded (ceremonies plus any exhaustion extras) */
  shuffles: number;
}

/** Run a headless session exactly as the felt would: salted shoe, ceremony when the cut card is due, standard 50% cut — and, ruled, a mid-run table change (the new shoe derives the next shoe-index stream, as the felt's makeShoe does). */
export async function runHeadlessSession(opts: {
  seed: number;
  hands: number;
  ruleset: Ruleset;
  strategy: Strategy;
  betUnits: number;
  /** the felt's mid-flight table change: at `hand`, the next shoe builds under the new ruleset */
  switchAt?: { hand: number; ruleset: Ruleset };
}): Promise<HeadlessSession> {
  const step = 0x1000193; // the felt's per-shoe stream step: makeShoe call #k builds shoe k = SHOE_SALT + k * step
  let current = opts.ruleset;
  let shoeIndex = 1;
  const shoes: RecordingShoe[] = [new RecordingShoe(current, deriveStream(opts.seed, SHOE_SALT + shoeIndex * step))];
  let shoe = shoes[0];
  // the ceremony's law (E15 + the driver's runCutCeremony): shuffle first, then the player's rotation
  const ceremony = (): void => {
    shoe.shuffle();
    shoe.cut(Math.floor(shoe.total / 2));
  };
  for (let i = 0; i < opts.hands; i++) {
    if (shoe.needsShuffle()) ceremony();
    await playRound({
      ruleset: current,
      shoe,
      strategy: opts.strategy,
      betUnits: opts.betUnits,
      unitDollars: 1,
      // the mirror's reconstruction law: the same standard cut the felt's ceremony resolves
      onExhaustion: async (live) => Math.floor((shoe.cards.length - live.length) / 2),
    });
    if (shoe.needsShuffle()) ceremony();
    // the table change lands after a hand completes (the shoe boundary) — hand N finishes on the old shoe
    if (opts.switchAt && i === opts.switchAt.hand) {
      current = opts.switchAt.ruleset;
      shoe = new RecordingShoe(current, deriveStream(opts.seed, SHOE_SALT + ++shoeIndex * step));
      shoes.push(shoe);
      ceremony(); // the swap always ceremony-shuffles, as the driver's refreshShoe does
    }
  }
  return {
    ops: shoes.flatMap((s) => s.ops),
    rounds: opts.hands,
    shuffles: shoes.flatMap((s) => s.ops).filter((o) => o.op === "shuffle").length,
  };
}
