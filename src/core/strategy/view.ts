/**
 * Strategy contract: the resolver asks a Strategy what to do; the resolver
 * owns legality (canDouble/canSplit/... flags) and clamps illegal picks with
 * standard fallbacks (D->H, Ds->S).
 */
import type { Ruleset } from '../rules.ts';

export type Action = 'H' | 'S' | 'D' | 'P' | 'R' | 'RESCUE' | 'REDOUBLE' | 'M';

export interface PlayerView {
  ruleset: Ruleset;
  /** the acting line's index — the felt's contextual promo buttons position by it (E6) */
  line?: number;
  /** player cards (card bytes) for the active line */
  cards: number[];
  total: number;
  soft: boolean;
  cardCount: number;
  doubled: boolean;
  /** total doubles on the line (1 after the double, more with Sp21 redoubling) */
  doubles: number;
  fromSplit: boolean;
  /** the pair rank being played when fromSplit (face value), else 0 */
  splitOf: number;
  upcard: number;
  /** face value of dealer upcard: 2..9, 10, 11 (ace) */
  up: number;
  canDouble: boolean;
  /** Spanish 21 redoubling available on this doubled hand */
  canRedouble: boolean;
  canSplit: boolean;
  canSurrender: boolean;
  /** Spanish 21 double-down rescue available on this doubled hand */
  canRescue: boolean;
  /** a staked Mulligan has a use left on this line — discard the last card and rehit (E6) */
  canMulligan: boolean;
  /** the resolution interrupt (ruled 2026-11-10): this prompt is the hand's last word — play the Mulligan, or press Deal to continue */
  mulliganOffer: boolean;
  /** floored true count at the moment the hand is being played, null if count off */
  tc: number | null;
  /** raw (unfloored) true count */
  rawTc: number | null;
  runningCount: number | null;
  decksRemaining: number | null;
}

export interface InsuranceView {
  ruleset: Ruleset;
  upcard: number;
  /** main bet in units */
  betUnits: number;
  tc: number | null;
  rawTc: number | null;
  /** the player's first two cards — visible to them; the even-money phrasing derives from it */
  playerCards: number[];
}

/** A value or a promise of it — the resolver awaits either, so sync sims and async humans share one interface. */
export type MaybePromise<T> = T | Promise<T>;

export interface Strategy {
  /** Called when dealer shows an ace, before peek. Return true to take insurance. */
  insurance(view: InsuranceView): MaybePromise<boolean>;
  /** Decide the action for the active line. */
  play(view: PlayerView): MaybePromise<Action>;
}
