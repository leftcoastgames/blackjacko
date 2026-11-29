/**
 * Rulesets (S2): all rules data-driven, per the locked spec.
 * US hole-card (peek) is the default; ENHC rides E22's noHoleCard flag (standard rulesets only).
 * The two factories return full Ruleset values; overrides patch any field but `name`.
 */

export type DoubleOn = 'any' | '9-11' | '10-11';

export interface Ruleset {
  name: string;
  decks: number;
  /** 48-card Spanish decks (no '10' rank) */
  spanish: boolean;
  /** fraction of the shoe dealt before the cut card forces a shuffle */
  pen: number;
  /** reshuffle before every round — measures off-the-top EV with zero cut-card effect */
  freshShoe: boolean;
  /** burn cards: one face-down card at every shoe start and before every hand — unseen, uncounted (ruled 2026-10-30) */
  burn: boolean;

  /** natural blackjack payout multiplier on the main bet (1.5 = 3:2, 1.2 = 6:5) */
  bjPayout: number;
  /** dealer stands on soft 17 */
  s17: boolean;

  doubleOn: DoubleOn;
  /** Spanish 21: double on any number of cards */
  doubleAnyNumberOfCards: boolean;
  das: boolean;
  /** resplit aces allowed */
  rsa: boolean;
  /** max total hands after splitting (2 = one split, 4 = up to three resplits) */
  resplitMax: number;
  /** may hit / double split aces (standard blackjack: false; Sp21: true) */
  hitSplitAces: boolean;

  /** late surrender allowed (Sp21: also gates double-down rescue) */
  surrender: boolean;
  /** Spanish 21 double-down rescue */
  rescue: boolean;
  /** Spanish 21 redoubling: the maximum total doubles per line (0 = off, 3 = the WoO liberal game) */
  redoubleMax: number;

  /** US hole-card game: dealer peeks on A/10 up */
  peek: boolean;

  // --- the heat effects' table rules (E22) — optional, off when absent ---
  /** Push 22: a dealer total of exactly 22 pushes every standing main line instead of busting (side bets read the raw total) */
  push22?: boolean;
  /** ENHC (E22's European Rules): no hole card — the dealer's second card comes after player action; a dealer natural takes doubled/split wagers in full; standard rulesets only */
  noHoleCard?: boolean;
  /** California Rules: a per-round collection in dollars, folded into the round net */
  collectionPerHand?: number;
  /** The Side Bet Renaissance (E22): every side wager is suspended — insurance is exempt and remains stakable */
  sideBetsSuspended?: boolean;
  /** Company at Third Base: an extra unseen, uncounted burn before every player-requested draw */
  shillBurn?: boolean;

  /** the CSM: a {decks}-deck machine that refills its discards every {refillEvery} hands — no cut card, the count resets at refill (E16's level 3) */
  csm?: { decks: number; refillEvery: number };

  // --- Spanish 21 flags ---
  player21AlwaysWins: boolean;
  playerBjBeatsDealerBj: boolean;
  bonus21: boolean;
  superBonus: boolean;
  /** design decision (D): bonuses void after split, matching most houses (~0.01%) */
  voidBonusAfterSplit: boolean;
  /** bonuses void after doubling (universal rule) */
  voidBonusAfterDouble: boolean;

  countSystem: 'hilo' | 'monkey';
}

export interface RulesetOverrides extends Partial<Omit<Ruleset, 'name'>> {}

/** Standard blackjack ruleset. */
export function blackjackRuleset(overrides: RulesetOverrides = {}): Ruleset {
  const base: Ruleset = {
    name: 'blackjack',
    decks: 6,
    spanish: false,
    pen: 0.75,
    freshShoe: false,
    burn: false,
    bjPayout: 1.5,
    s17: true,
    doubleOn: 'any',
    doubleAnyNumberOfCards: false,
    das: true,
    rsa: false,
    resplitMax: 4,
    hitSplitAces: false,
    surrender: false,
    rescue: false,
    redoubleMax: 0,
    peek: true,
    player21AlwaysWins: false,
    playerBjBeatsDealerBj: false,
    bonus21: false,
    superBonus: false,
    voidBonusAfterSplit: true,
    voidBonusAfterDouble: true,
    countSystem: 'hilo',
  };
  return { ...base, ...overrides };
}

/** Spanish 21 ruleset — full verified ruleset per design spec S10 (Wizard of Odds). */
export function spanish21Ruleset(overrides: RulesetOverrides = {}): Ruleset {
  const base: Ruleset = {
    name: 'spanish21',
    decks: 6,
    spanish: true,
    pen: 0.75,
    freshShoe: false,
    burn: false,
    bjPayout: 1.5,
    s17: true,
    doubleOn: 'any',
    doubleAnyNumberOfCards: true,
    das: true,
    rsa: true,
    resplitMax: 4,
    hitSplitAces: true,
    surrender: true,
    rescue: true,
    redoubleMax: 3,
    peek: true,
    player21AlwaysWins: true,
    playerBjBeatsDealerBj: true,
    bonus21: true,
    superBonus: true,
    voidBonusAfterSplit: true,
    voidBonusAfterDouble: true,
    countSystem: 'monkey',
  };
  return { ...base, ...overrides };
}

/** Human-readable one-line description of a ruleset (for console output). */
export function describeRuleset(r: Ruleset): string {
  const parts: string[] = [];
  parts.push(`${r.decks}D`);
  parts.push(r.spanish ? 'Sp21' : r.bjPayout === 1.5 ? '3:2' : '6:5');
  parts.push(r.s17 ? 'S17' : 'H17');
  if (r.doubleOn !== 'any') parts.push(`dbl ${r.doubleOn}`);
  if (r.das) parts.push('DAS');
  if (r.rsa) parts.push('RSA');
  if (r.surrender) parts.push('LS');
  if (!r.peek) parts.push('no-peek');
  if (r.freshShoe) parts.push('fresh');
  if (r.csm) parts.push(`CSM ${r.csm.decks}d refill ${r.csm.refillEvery}`);
  else parts.push(`pen ${(r.pen * 100).toFixed(0)}%`);
  if (r.burn) parts.push('burn');
  if (r.push22) parts.push('P22');
  if (r.noHoleCard) parts.push('ENHC');
  if (r.collectionPerHand) parts.push(`fee $${r.collectionPerHand}`);
  if (r.shillBurn) parts.push('shill');
  return parts.join(' ');
}
