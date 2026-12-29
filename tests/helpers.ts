/**
 * Test helpers: forced deal sequences and view construction — the exact
 * deals the batteries pin, seeded shoes, and the PlayerViews with every
 * default filled in.
 */
import { Shoe } from '../src/core/shoe.ts';
import { mulberry32 } from '../src/core/rng.ts';
import type { Ruleset } from '../src/core/rules.ts';
import type { PlayerView } from '../src/core/strategy/view.ts';
import { blackjackRuleset } from '../src/core/rules.ts';
import { handTotal, isSplitPair } from '../src/core/hand.ts';
import { cardValue } from '../src/core/card.ts';

/** Places an exact upcoming deal at the shoe's front — position 0..3 map to p1, up, p2, hole; later entries are the subsequent draws, found and swapped without consumption. */
export function frontLoad(shoe: Shoe, cards: number[]): void {
  const base = shoe.dealtCount();
  for (let i = 0; i < cards.length; i++) {
    const target = base + i;
    const want = cards[i]!;
    let found = -1;
    for (let j = target; j < shoe.total; j++) {
      if (shoe.cards[j] === want) {
        found = j;
        break;
      }
    }
    if (found < 0) throw new Error(`card byte ${want} not found for frontLoad`);
    const tmp = shoe.cards[target] as number;
    shoe.cards[target] = want;
    shoe.cards[found] = tmp;
  }
}

/** a seeded shoe for one ruleset. */
export function makeShoe(ruleset: Ruleset, seed = 1): Shoe {
  return new Shoe(ruleset, mulberry32(seed));
}

/** a PlayerView from cards + upcard, with every default filled in. */
export function makeView(over: Partial<PlayerView> & { cards: number[]; up: number }): PlayerView {
  const ht = handTotal(over.cards);
  const ruleset = over.ruleset ?? blackjackRuleset();
  const pair =
    over.cards.length === 2 && cardValue(over.cards[0]!) === cardValue(over.cards[1]!) ? cardValue(over.cards[0]!) : 0;
  return {
    ruleset,
    cards: over.cards,
    total: ht.total,
    soft: ht.soft,
    cardCount: over.cards.length,
    doubled: over.doubled ?? false,
    doubles: over.doubles ?? 0,
    canRedouble: over.canRedouble ?? false,
    fromSplit: over.fromSplit ?? false,
    splitOf: over.splitOf ?? 0,
    upcard: over.upcard ?? over.up,
    up: over.up,
    canDouble: over.canDouble ?? over.cards.length === 2, // the engine's law: doubles live on the first two cards only
    canSplit: over.canSplit ?? (pair > 0 && isSplitPair(over.cards)),
    canSurrender: over.canSurrender ?? false,
    canRescue: over.canRescue ?? false, canMulligan: over.canMulligan ?? false, mulliganOffer: over.mulliganOffer ?? false,
    tc: over.tc ?? null,
    rawTc: over.rawTc ?? over.tc ?? null,
    runningCount: over.runningCount ?? null,
    decksRemaining: over.decksRemaining ?? null,
  };
}
