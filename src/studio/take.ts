/**
 * The take format — the studio's declarative script for one recorded bit: a
 * pinned card-by-card shoe whose retakes are identical and whose dry-run
 * transcript is the voiceover script. compile.ts compiles, ScriptedShoe deals.
 */

import type { TableConfig } from "../ui/table/table.ts";

/** The scripted slot where any card will do — the compiler emits it for burns and don't-cares. */
export const WILDCARD = -1;

/**
 * One scripted decision, in the resolver's action vocabulary. Splits skip
 * takes entirely (multi-line draw plans are v2). On an already-doubled hand
 * a Spanish 21 take's "D" means redouble (the resolver's post-double
 * re-prompt), and "S" declines the rescue and stands.
 */
export type TakeAction = "H" | "S" | "D";

/** One scripted round: the four opening cards, the decisions, the draws. */
export interface TakeHand {
  /** the player's first two cards — "6S+5H"; tokens are "AS"/"10H"/"KD" or a bare rank ("6") for any suit */
  player: string;
  /** the dealer's upcard token */
  dealerUp: string;
  /** the dealer's hole card token — pinned, because the resolver deals it before the player acts */
  dealerHole: string;
  /** the dealer's completion draws in order — required whenever up+hole sits under 17 */
  dealerHits?: string[];
  /** the player's draw cards in decision order — exactly one per H/D action */
  playerDraws?: string[];
  /** the player's decisions in prompt order; empty for a natural */
  actions: TakeAction[];
  /** whether the hand buys insurance (only ever asked on an ace up) — default false */
  insurance?: boolean;
  /**
   * The floored true count the table must show at this hand's first decision
   * prompt (the insurance prompt counts — the hole is still hidden there).
   * The shoe is restaged between hands: unseen cards leave play, counted as
   * seen, until the decision-point count reads exactly this. The hand's first
   * three cards (p1, up, p2) must be pinned — wildcards cannot carry a count.
   */
  tc?: number;
  /** a free label the dry-run and the cue bar print — default "13 v 10 — D" */
  label?: string;
}

/** The studio's full script for one recording session. */
export interface Take {
  id: string;
  title: string;
  /** the bit, in one line — the dry-run header and the cue bar's caption */
  blurb: string;
  /** the table the bit plays on, merged over Corey's defaults for this session only (never persisted) */
  table: Partial<TableConfig>;
  /** the session seed — the same seed plus the same take is the same take, every time */
  seed: number;
  /** the boot shoe's forced opening true count (removals counted as seen); scripted cards are never removed — per-hand `tc` stages deeper into the shoe */
  tc?: number;
  /** the flat bet in units for every round (default: the table minimum) */
  betUnits?: number;
  hands: TakeHand[];
}
