/**
 * The side-bet framework (erratum E21, the final roster on the E16 ladder):
 * ten data-driven bets, each a pure resolver over the round's visible cards —
 * paytables are the researched rulings, sources and fractions in docs/sidebets.md.
 */
import { cardRankIdx, cardSuit, cardValue, isAce, isTenValue } from './card.ts';
import { handTotal } from './hand.ts';

/** The ten-bet roster (E16): tutorial, levels 1-3, and the Spanish bonus pair. */
export type SideBetId =
  | 'over13'
  | 'under13'
  | 'perfect-pairs'
  | 'royal-match'
  | 'lucky-ladies'
  | 'buster'
  | 'lucky-lucky'
  | 'twenty-one-plus-three'
  | 'match-the-dealer'
  | 'buster-spanish';

/** When a bet resolves: 'initial' = right after the deal and peek; 'dealer' = at the dealer's completion. */
export type SideBetGroup = 'initial' | 'dealer';

/** One bet's identity: display names, resolution group, and the paytable note. */
export interface SideBetDef {
  id: SideBetId;
  /** the felt and menu name */
  name: string;
  /** the spot label on the felt (short) */
  short: string;
  group: SideBetGroup;
  /** the paytable in words — the debug menu and docs print this */
  note: string;
  /** the rules window's prose — which cards the bet reads and the ace law, in the operator's ruled voice (2026-11-13) */
  how: string;
}

/** The roster in level order (E16): Tutorial, 1, 2, 3, Bonus. */
export const SIDE_BETS: Record<SideBetId, SideBetDef> = {
  over13: {
    id: 'over13',
    name: 'Over 13',
    short: 'O13',
    group: 'initial',
    note: 'First two cards total 14 or more (aces count one): pays 1:1; exactly 13 loses',
    how: "This side bet pays 1:1 if your first two cards total above 13.  Aces always count as 1 for this side bet.",
  },
  under13: {
    id: 'under13',
    name: 'Under 13',
    short: 'U13',
    group: 'initial',
    note: 'First two cards total 12 or less (aces count one): pays 1:1; exactly 13 loses',
    how: "This side bet pays 1:1 if your first two cards total below 13.  Aces always count as 1 for this side bet.",
  },
  'perfect-pairs': {
    id: 'perfect-pairs',
    name: 'Twin Match',
    short: 'TWIN',
    group: 'initial',
    note: 'Suited pair 25:1, any other pair 10:1 (Pair Square 25-10 table, 2 decks)',
    how: "This side bet pays if your first two cards make a pair.  A suited pair pays 25:1; any other pair pays 10:1.",
  },
  'royal-match': {
    id: 'royal-match',
    name: 'Courtship',
    short: 'COURT',
    group: 'initial',
    note: 'Suited K-Q 25:1, suited blackjack 5:1, any other suited pair 5:2 (version 3)',
    how: "This side bet pays if your first two cards share a suit.  A suited King and Queen pays 25:1; a suited blackjack pays 5:1; any other suited pair pays 5:2.",
  },
  'lucky-ladies': {
    id: 'lucky-ladies',
    name: 'Sweethearts',
    short: 'SWEET',
    group: 'initial',
    note: 'Q of hearts pair 125:1 (1000:1 if dealer blackjack), matched 20 19:1, suited 20 9:1, unsuited 20 4:1 (table A)',
    how: "This side bet pays if your first two cards total 20, with aces counting high. A pair of queens of hearts pays 1000:1 when the dealer has blackjack, 125:1 otherwise.",
  },
  buster: {
    id: 'buster',
    name: 'Demolition',
    short: 'DEMO',
    group: 'dealer',
    note: 'Dealer busts with 3-4 cards 2:1, 5 cards 4:1, 6 cards 12:1, 7 cards 50:1, 8+ 250:1 (version 1)',
    how: "This side bet pays if the dealer busts.  The more cards in the dealer's hand, the more it pays.",
  },
  'lucky-lucky': {
    id: 'lucky-lucky',
    name: 'Trio Twenty-One',
    short: 'TRIO',
    group: 'initial',
    note: 'Player two + dealer up: suited 777 200:1, suited 678 100:1, 777 50:1, 678 30:1, suited 21 15:1, 21 3:1, 20 2:1, 19 2:1 (table 1; aces 1 or 11)',
    how: "This side bet pays if your first two cards and the dealer's up-card make one of the designated hands.  Aces count as 1 or 11 for this side bet.",
  },
  'twenty-one-plus-three': {
    id: 'twenty-one-plus-three',
    name: '3-Card Poker',
    short: 'POKER',
    group: 'initial',
    note: 'First three cards as a poker hand: flush, straight, three of a kind, straight flush, or suited pair all pay 9:1 (version 1, flat 9)',
    how: "This side bet pays if your first two cards and the dealer's up-card make one of the designated hands.",
  },
  'match-the-dealer': {
    id: 'match-the-dealer',
    name: "Dealer's Twin",
    short: 'TWIN-D',
    group: 'initial',
    note: 'Player cards matching the dealer up card: two suited 24:1, suited+unsuited 15:1, one suited 12:1, two unsuited 6:1, one unsuited 3:1 (8 Spanish decks)',
    how: "This side bet pays if one or both of your first two cards match the dealer's up-card.  Suited matches pay more than unsuited ones.",
  },
  'buster-spanish': {
    id: 'buster-spanish',
    name: 'Spanish Demolition',
    short: 'S-DEMO',
    group: 'dealer',
    note: 'Dealer busts on the Spanish shoe: 3-4 cards 2:1, 5 cards 4:1, 6 cards 12:1, 7 cards 50:1, 8+ 250:1 (derived — tuned by the battery)',
    how: "This side bet pays if the dealer busts.  The more cards in the dealer's hand, the more it pays.",
  },
};

/** The roster ids in level order. */
export const SIDE_BET_IDS: SideBetId[] = [
  'over13',
  'under13',
  'perfect-pairs',
  'royal-match',
  'lucky-ladies',
  'buster',
  'lucky-lucky',
  'twenty-one-plus-three',
  'match-the-dealer',
  'buster-spanish',
];

/** One staked side bet: which bet and how many units ride on it. */
export interface SideBetWager {
  bet: SideBetId;
  /** the stake in units (dollars on the felt) */
  stake: number;
  /** the felt ear the wager stands on (0 left, 1 right) — the settle routes back to it */
  spot?: 0 | 1;
}

/** The visible-card truth a side bet resolves against, gathered at its moment. */
export interface SideBetContext {
  /** the player's first two cards */
  player: number[];
  /** the dealer's up card */
  up: number;
  /** the dealer's whole hand at its completion (dealer-group bets) */
  dealerCards: number[];
  /** the dealer turned a natural (the peek's truth) */
  dealerNatural: boolean;
  /** the dealer busted (dealer-group bets) */
  dealerBusted: boolean;
}

/** One settled side bet: the tier label, the profit multiple, and the money. */
export interface SideBetOutcome {
  bet: SideBetId;
  stake: number;
  won: boolean;
  /** the winning tier's short human phrase, 'loss' when the bet loses */
  tier: string;
  /** the profit multiple on a win (0 on a loss) */
  pays: number;
  /** stake x pays on a win, -stake on a loss */
  net: number;
}

/** The hard two-card total with every ace counted as one — the Over/Under 13 law. */
function hardTotalAcesLow(cards: number[]): number {
  let sum = 0;
  for (const c of cards) {
    const v = cardValue(c);
    sum += v === 11 ? 1 : v;
  }
  return sum;
}

/** True when the two cards share a rank. */
function isPair(a: number, b: number): boolean {
  return cardRankIdx(a) === cardRankIdx(b);
}

/** True when the two cards share a suit. */
function isSuitedPair(a: number, b: number): boolean {
  return cardSuit(a) === cardSuit(b);
}

/** True when the card is the queen of hearts. */
function isQueenOfHearts(c: number): boolean {
  return cardRankIdx(c) === 11 && cardSuit(c) === 1;
}

/** True when the three cards are the 6-7-8 ranks in any order and suit mix. */
function isSixSevenEight(cards: number[]): boolean {
  const ranks = new Set(cards.map(cardRankIdx));
  return ranks.size === 3 && ranks.has(5) && ranks.has(6) && ranks.has(7);
}

/** True when all three cards share one suit. */
function allSuited(cards: number[]): boolean {
  return cardSuit(cards[0] as number) === cardSuit(cards[1] as number) && cardSuit(cards[1] as number) === cardSuit(cards[2] as number);
}

/** True when the three ranks are consecutive (aces low or high, no wraparound). */
function isRun(cards: number[]): boolean {
  const ranks = cards.map(cardRankIdx).sort((a, b) => a - b);
  const lo = ranks[0] as number;
  const hi = ranks[2] as number;
  if (ranks[1] === lo + 1 && hi === lo + 2) return true;
  return lo === 0 && ranks[1] === 11 && hi === 12; // the Q-K-A run
}

/** The Buster tier for a dealer's busted card count — the shared spine of both Buster bets. */
function busterTier(cards: number): { tier: string; pays: number } {
  if (cards >= 8) return { tier: 'bust with 8+ cards', pays: 250 };
  if (cards === 7) return { tier: 'bust with 7 cards', pays: 50 };
  if (cards === 6) return { tier: 'bust with 6 cards', pays: 12 };
  if (cards === 5) return { tier: 'bust with 5 cards', pays: 4 };
  return { tier: 'bust with 3-4 cards', pays: 2 };
}

/** The Spanish Buster tiers — the battery-tuned derivation (docs/sidebets.md). */
function busterSpanishTier(cards: number): { tier: string; pays: number } {
  if (cards >= 8) return { tier: 'bust with 8+ cards', pays: 250 };
  if (cards === 7) return { tier: 'bust with 7 cards', pays: 50 };
  if (cards === 6) return { tier: 'bust with 6 cards', pays: 12 };
  if (cards === 5) return { tier: 'bust with 5 cards', pays: 4 };
  return { tier: 'bust with 3-4 cards', pays: 2 };
}

/** Resolve one bet against its moment's visible cards: the winning tier and its profit multiple (0 on a loss). */
export function resolveSideBet(bet: SideBetId, ctx: SideBetContext): { tier: string; pays: number } {
  const p = ctx.player;
  const a = p[0] as number;
  const b = p[1] as number;
  switch (bet) {
    case 'over13':
      return hardTotalAcesLow(p) >= 14 ? { tier: 'over 13', pays: 1 } : { tier: 'loss', pays: 0 };
    case 'under13':
      return hardTotalAcesLow(p) <= 12 ? { tier: 'under 13', pays: 1 } : { tier: 'loss', pays: 0 };
    case 'perfect-pairs':
      if (isPair(a, b)) return isSuitedPair(a, b) ? { tier: 'perfect pair', pays: 25 } : { tier: 'any other pair', pays: 10 };
      return { tier: 'loss', pays: 0 };
    case 'royal-match': {
      if (!isSuitedPair(a, b)) return { tier: 'loss', pays: 0 };
      const ra = cardRankIdx(a);
      const rb = cardRankIdx(b);
      const royal = (ra === 11 && rb === 12) || (ra === 12 && rb === 11);
      if (royal) return { tier: 'royal match', pays: 25 };
      if ((isAce(a) && isTenValue(b)) || (isTenValue(a) && isAce(b))) return { tier: 'suited blackjack', pays: 5 };
      return { tier: 'easy match', pays: 2.5 };
    }
    case 'lucky-ladies': {
      if (handTotal(p).total !== 20) return { tier: 'loss', pays: 0 };
      if (isQueenOfHearts(a) && isQueenOfHearts(b)) {
        return ctx.dealerNatural ? { tier: 'queen of hearts pair with dealer blackjack', pays: 1000 } : { tier: 'queen of hearts pair', pays: 125 };
      }
      if (isPair(a, b) && isSuitedPair(a, b)) return { tier: 'matched 20', pays: 19 };
      if (isSuitedPair(a, b)) return { tier: 'suited 20', pays: 9 };
      return { tier: 'unsuited 20', pays: 4 };
    }
    case 'lucky-lucky': {
      const three = [a, b, ctx.up];
      const total = handTotal(three).total;
      const sevens = three.every((c) => cardRankIdx(c) === 6);
      if (sevens) return allSuited(three) ? { tier: 'suited 777', pays: 200 } : { tier: 'unsuited 777', pays: 50 };
      if (isSixSevenEight(three)) return allSuited(three) ? { tier: 'suited 678', pays: 100 } : { tier: 'unsuited 678', pays: 30 };
      if (total === 21) return allSuited(three) ? { tier: 'suited 21', pays: 15 } : { tier: '21', pays: 3 };
      if (total === 20) return { tier: '20', pays: 2 };
      if (total === 19) return { tier: '19', pays: 2 };
      return { tier: 'loss', pays: 0 };
    }
    case 'twenty-one-plus-three': {
      const three = [a, b, ctx.up];
      const suited = allSuited(three);
      const trips = isPair(a, b) && cardRankIdx(b) === cardRankIdx(ctx.up);
      const run = isRun(three);
      if (!suited && !trips && !run) return { tier: 'loss', pays: 0 };
      if (suited && run) return { tier: 'straight flush', pays: 9 };
      if (suited && trips) return { tier: 'suited three of a kind', pays: 9 };
      if (suited && isPair(a, b)) return { tier: 'suited pair', pays: 9 };
      if (suited) return { tier: 'flush', pays: 9 };
      if (trips) return { tier: 'three of a kind', pays: 9 };
      return { tier: 'straight', pays: 9 };
    }
    case 'match-the-dealer': {
      const upRank = cardRankIdx(ctx.up);
      const upSuit = cardSuit(ctx.up);
      const matchA = cardRankIdx(a) === upRank;
      const matchB = cardRankIdx(b) === upRank;
      if (matchA && matchB) {
        const suitedA = cardSuit(a) === upSuit;
        const suitedB = cardSuit(b) === upSuit;
        if (suitedA && suitedB) return { tier: 'two suited matches', pays: 24 };
        if (suitedA || suitedB) return { tier: 'suited and unsuited matches', pays: 15 };
        return { tier: 'two unsuited matches', pays: 6 };
      }
      if (matchA) return cardSuit(a) === upSuit ? { tier: 'suited match', pays: 12 } : { tier: 'unsuited match', pays: 3 };
      if (matchB) return cardSuit(b) === upSuit ? { tier: 'suited match', pays: 12 } : { tier: 'unsuited match', pays: 3 };
      return { tier: 'loss', pays: 0 };
    }
    case 'buster':
      return ctx.dealerBusted ? busterTier(ctx.dealerCards.length) : { tier: 'loss', pays: 0 };
    case 'buster-spanish':
      return ctx.dealerBusted ? busterSpanishTier(ctx.dealerCards.length) : { tier: 'loss', pays: 0 };
  }
}

/** Settle one wager against its moment: the full outcome with the money folded in. */
export function settleSideBet(wager: SideBetWager, ctx: SideBetContext): SideBetOutcome {
  const r = resolveSideBet(wager.bet, ctx);
  const won = r.pays > 0;
  return {
    bet: wager.bet,
    stake: wager.stake,
    won,
    tier: r.tier,
    pays: won ? r.pays : 0,
    net: won ? r.pays * wager.stake : -wager.stake,
  };
}

/** A per-bet accumulator the resolver can feed: one round's outcome at a time. */
export interface SideBetLedger {
  /** fold one settled wager into the per-bet tallies */
  add(outcome: SideBetOutcome): void;
  /** retract settled wagers — the rewind's journal drains backwards (the standing-window rework); ledgers that cannot unwind omit this */
  retract?(outcomes: readonly SideBetOutcome[]): void;
}

/** The headless accumulator: rounds, staked units, net, and net-squared per bet — the battery's truth. */
export class SideBetTally implements SideBetLedger {
  private rows = new Map<SideBetId, { rounds: number; staked: number; net: number; net2: number }>();

  /** Fold one settled wager into the per-bet tallies. */
  add(o: SideBetOutcome): void {
    const row = this.rows.get(o.bet) ?? { rounds: 0, staked: 0, net: 0, net2: 0 };
    row.rounds++;
    row.staked += o.stake;
    row.net += o.net;
    row.net2 += o.net * o.net;
    this.rows.set(o.bet, row);
  }

  /** Retract settled wagers — the rewind's journal drains backwards (the standing-window rework). */
  retract(outcomes: readonly SideBetOutcome[]): void {
    for (const o of outcomes) {
      const row = this.rows.get(o.bet);
      if (!row) continue;
      row.rounds--;
      row.staked -= o.stake;
      row.net -= o.net;
      row.net2 -= o.net * o.net;
    }
  }

  /** The measured EV for one bet as a fraction of its stake (NaN when never staked). */
  ev(bet: SideBetId): number {
    const row = this.rows.get(bet);
    if (!row || row.staked === 0) return Number.NaN;
    return row.net / row.staked;
  }

  /** The payout variance per staked unit (population, floored at zero). */
  variance(bet: SideBetId): number {
    const row = this.rows.get(bet);
    if (!row || row.staked === 0) return Number.NaN;
    return Math.max(0, (row.net2 / row.staked) - (row.net / row.staked) ** 2);
  }

  /** The standard error of ev() (NaN when never staked). */
  seEv(bet: SideBetId): number {
    const row = this.rows.get(bet);
    if (!row || row.rounds < 2) return Number.NaN;
    return Math.sqrt(this.variance(bet) / row.rounds);
  }

  /** The number of settled rounds for one bet. */
  rounds(bet: SideBetId): number {
    return this.rows.get(bet)?.rounds ?? 0;
  }

  /** The bets that have settled at least once, in roster order. */
  active(): SideBetId[] {
    return SIDE_BET_IDS.filter((id) => this.rows.has(id));
  }
}

/** The felt pay table for one bet — the winning tiers and their pay multiples, best first (the ruled record as data; the render prints it, the tests pin it). `short` is the print's concise label; `tier` speaks. */
export function paytableFor(id: SideBetId): { tier: string; short: string; pays: number }[] {
  switch (id) {
    case 'over13':
      return [{ tier: 'over 13', short: 'OVER 13', pays: 1 }];
    case 'under13':
      return [{ tier: 'under 13', short: 'UNDER 13', pays: 1 }];
    case 'perfect-pairs':
      return [{ tier: 'perfect pair', short: 'PERFECT PAIR', pays: 25 }, { tier: 'any other pair', short: 'OTHER PAIR', pays: 10 }];
    case 'royal-match':
      return [{ tier: 'royal match', short: 'ROYAL MATCH', pays: 25 }, { tier: 'suited blackjack', short: 'SUITED BJ', pays: 5 }, { tier: 'easy match', short: 'EASY MATCH', pays: 2.5 }];
    case 'lucky-ladies':
      return [
        { tier: 'queen of hearts pair with dealer blackjack', short: 'Q♥ PAIR + BJ', pays: 1000 },
        { tier: 'queen of hearts pair', short: 'Q♥ PAIR', pays: 125 },
        { tier: 'matched 20', short: 'MATCHED 20', pays: 19 },
        { tier: 'suited 20', short: 'SUITED 20', pays: 9 },
        { tier: 'unsuited 20', short: 'ANY 20', pays: 4 },
      ];
    case 'buster':
      return [{ tier: 'bust with 8+ cards', short: 'BUST 8+ CARDS', pays: 250 }, { tier: 'bust with 7 cards', short: 'BUST 7 CARDS', pays: 50 }, { tier: 'bust with 6 cards', short: 'BUST 6 CARDS', pays: 12 }, { tier: 'bust with 5 cards', short: 'BUST 5 CARDS', pays: 4 }, { tier: 'bust with 3-4 cards', short: 'BUST 3-4', pays: 2 }];
    case 'lucky-lucky':
      return [
        { tier: 'suited 777', short: 'SUITED 777', pays: 200 },
        { tier: 'suited 678', short: 'SUITED 678', pays: 100 },
        { tier: 'unsuited 777', short: 'UNSUITED 777', pays: 50 },
        { tier: 'unsuited 678', short: 'UNSUITED 678', pays: 30 },
        { tier: 'suited 21', short: 'SUITED 21', pays: 15 },
        { tier: '21', short: 'ANY 21', pays: 3 },
        { tier: '20', short: 'ANY 20', pays: 2 },
        { tier: '19', short: 'ANY 19', pays: 2 },
      ];
    case 'twenty-one-plus-three':
      return [
        { tier: 'straight flush', short: 'STR. FLUSH', pays: 9 },
        { tier: 'suited three of a kind', short: 'SUITED TRIPS', pays: 9 },
        { tier: 'suited pair', short: 'SUITED PAIR', pays: 9 },
        { tier: 'flush', short: 'FLUSH', pays: 9 },
        { tier: 'three of a kind', short: 'THREE KIND', pays: 9 },
        { tier: 'straight', short: 'STRAIGHT', pays: 9 },
      ];
    case 'match-the-dealer':
      return [
        { tier: 'two suited matches', short: 'TWO SUITED', pays: 24 },
        { tier: 'suited and unsuited matches', short: 'SUITED + ANY', pays: 15 },
        { tier: 'suited match', short: 'SUITED ONE', pays: 12 },
        { tier: 'two unsuited matches', short: 'TWO UNSUITED', pays: 6 },
        { tier: 'unsuited match', short: 'UNSUITED ONE', pays: 3 },
      ];
    case 'buster-spanish':
      return [{ tier: 'bust with 8+ cards', short: 'BUST 8+ CARDS', pays: 250 }, { tier: 'bust with 7 cards', short: 'BUST 7 CARDS', pays: 50 }, { tier: 'bust with 6 cards', short: 'BUST 6 CARDS', pays: 12 }, { tier: 'bust with 5 cards', short: 'BUST 5 CARDS', pays: 4 }, { tier: 'bust with 3-4 cards', short: 'BUST 3-4', pays: 2 }];
  }
}
