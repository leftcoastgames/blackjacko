/**
 * The resolver battery: scripted shoes drive full rounds — naturals, splits,
 * doubles, surrenders, the insurance prompts, and the Spanish variants —
 * asserting the event vocabulary and the settles.
 */
import { describe, it, expect } from 'vitest';
import { blackjackRuleset, spanish21Ruleset } from '../src/core/rules.ts';
import { playRound } from '../src/core/resolver.ts';
import { CountEngine, tagTable } from '../src/core/count.ts';
import { makeCard, cardValue, cardRankIdx, A, TWO, THREE, FOUR, FIVE, SIX, SEVEN, EIGHT, NINE, TEN, J, Q, K, SPADES, HEARTS, DIAMONDS, CLUBS } from '../src/core/card.ts';
import { frontLoad, makeShoe } from './helpers.ts';
import type { Action, InsuranceView, PlayerView, Strategy } from '../src/core/strategy/view.ts';

const c = (r: number, s: number): number => makeCard(r, s);

const isPair = (v: PlayerView): boolean =>
  v.cardCount === 2 && cardValue(v.cards[0]!) === cardValue(v.cards[1]!);

const strat = (fn: (v: PlayerView) => Action, ins = false): Strategy => ({
  insurance: () => ins,
  play: fn,
});

/** The Hi-Lo sum of a card set — the count law's arithmetic, straight from the tag table. */
const rc = (cards: readonly number[]): number =>
  cards.reduce((sum, c) => sum + tagTable('hilo')[cardRankIdx(c)], 0);
const STAND = strat(() => 'S');

const BJ = () => blackjackRuleset({ decks: 6 });
const SP21 = () => spanish21Ruleset({ decks: 6 });

describe('the burn (E15)', () => {
  it('a burning house burns before the deal — the shoe\u2019s second card is the first dealt', async () => {
    const rules = blackjackRuleset({ decks: 1, burn: true });
    const probe = makeShoe(rules, 7);
    const first = probe.deal();
    const second = probe.deal();
    const third = probe.deal();
    const shoe = makeShoe(rules, 7);
    const events: import('../src/core/resolver.ts').RoundEvent[] = [];
    await playRound({ ruleset: rules, shoe, strategy: STAND, betUnits: 1, unitDollars: 25, events: (e) => events.push(e) });
    expect(events[0].kind).toBe('round-start');
    expect(events[1].kind).toBe('burn');
    expect(events[2].kind).toBe('burn');
    const dealt = events.find((e): e is Extract<typeof e, { kind: 'card' }> => e.kind === 'card');
    expect(dealt?.card).toBe(third); // the fresh shoe burns two (ruled 2026-10-30), the third card leads the deal
    expect(dealt?.card).not.toBe(first);
    expect(dealt?.card).not.toBe(second);
  });

  it('the burned cards are never counted — two burned tens leave the count untouched', async () => {
    const rules = blackjackRuleset({ decks: 1, burn: true });
    const shoe = makeShoe(rules, 7);
    // burn two tens (shoe + hand); K+Q v A+TEN = dealer natural at the peek — all four table cards known, no draws
    frontLoad(shoe, [c(TEN, SPADES), c(TEN, HEARTS), c(K, HEARTS), c(A, SPADES), c(Q, CLUBS), c(TEN, CLUBS)]);
    const events: import('../src/core/resolver.ts').RoundEvent[] = [];
    await playRound({ ruleset: rules, shoe, strategy: STAND, betUnits: 1, unitDollars: 25, events: (e) => events.push(e) });
    expect(events.filter((e) => e.kind === 'burn')).toHaveLength(2);
    expect(shoe.dealtCount()).toBe(6); // both burns plus the four table cards
    expect(shoe.count.runningCount()).toBe(-4); // K, A, Q, and the hole ten count; the burned tens never do
  });

  it('a non-burning house emits no burn', async () => {
    const shoe = makeShoe(BJ(), 7);
    frontLoad(shoe, [c(K, SPADES), c(FIVE, DIAMONDS), c(A, SPADES), c(NINE, HEARTS)]);
    const events: import('../src/core/resolver.ts').RoundEvent[] = [];
    await playRound({ ruleset: BJ(), shoe, strategy: STAND, betUnits: 1, unitDollars: 25, events: (e) => events.push(e) });
    expect(events.filter((e) => e.kind === 'burn')).toHaveLength(0);
  });
});

/** one scripted round through the resolver — the battery's driver. */
async function run(ruleset: ReturnType<typeof BJ>, deal: number[], strategy: Strategy, betUnits = 1, unitDollars = 25) {
  const shoe = makeShoe(ruleset, 42);
  frontLoad(shoe, deal);
  const result = await playRound({ ruleset, shoe, strategy, betUnits, unitDollars });
  return { result, shoe };
}

describe('naturals & payouts', () => {
  it('natural pays 3:2 and takes no cards', async () => {
    const { result, shoe } = await run(BJ(), [c(K, SPADES), c(FIVE, DIAMONDS), c(A, SPADES), c(NINE, HEARTS)], STAND);
    expect(result.net).toBe(1.5);
    expect(result.naturals).toBe(1);
    expect(shoe.dealtCount()).toBe(4);
  });

  it('natural pays 6:5 under the trap ruleset', async () => {
    const { result } = await run(
      blackjackRuleset({ decks: 1, bjPayout: 1.2 }),
      [c(K, SPADES), c(FIVE, DIAMONDS), c(A, SPADES), c(NINE, HEARTS)],
      STAND,
    );
    expect(result.net).toBe(1.2);
  });

  it('20 vs dealer 20 pushes', async () => {
    const { result } = await run(BJ(), [c(K, SPADES), c(J, DIAMONDS), c(Q, HEARTS), c(TEN, CLUBS)], STAND);
    expect(result.net).toBe(0);
  });

  it('dealer natural beats 20 via peek; round ends immediately', async () => {
    const { result, shoe } = await run(BJ(), [c(Q, DIAMONDS), c(A, SPADES), c(NINE, CLUBS), c(K, HEARTS)], STAND);
    expect(result.net).toBe(-1);
    expect(shoe.dealtCount()).toBe(4);
  });

  it('player natural pushes dealer natural (standard)', async () => {
    const { result } = await run(BJ(), [c(A, SPADES), c(A, DIAMONDS), c(K, HEARTS), c(Q, CLUBS)], STAND);
    expect(result.net).toBe(0);
  });

  it('Sp21: player natural BEATS dealer natural and pays 3:2', async () => {
    const { result } = await run(SP21(), [c(A, SPADES), c(A, DIAMONDS), c(K, HEARTS), c(Q, CLUBS)], STAND);
    expect(result.net).toBe(1.5);
  });

  it('Sp21 deck has no tens but J/Q/K work', async () => {
    const { result } = await run(SP21(), [c(K, SPADES), c(FIVE, DIAMONDS), c(A, SPADES), c(NINE, HEARTS)], STAND);
    expect(result.net).toBe(1.5);
  });
});

describe('the resolution interrupt (ruled 2026-11-10)', () => {
  const chip = { id: 'mulligan-1' as const, denom: 25 };
  const promos = { lines: [[chip]], field: [chip], lostLastHand: false };
  const runM = async (deal: number[], strategy: Strategy, betUnits = 1) => {
    const ruleset = BJ();
    const shoe = makeShoe(ruleset, 42);
    frontLoad(shoe, deal);
    const events: import('../src/core/resolver.ts').RoundEvent[] = [];
    const result = await playRound({ ruleset, shoe, strategy, betUnits, unitDollars: 25, promos, events: (e) => events.push(e) });
    const busts = events.filter((e) => e.kind === 'line-settled' && e.outcome === 'bust').length;
    const offers = events.filter((e) => e.kind === 'mulligan-offer').length;
    const doubleCards = events.filter((e) => e.kind === 'card' && e.role === 'double').length;
    const rehits = events.filter((e) => e.kind === 'card' && e.role === 'rehit').length;
    return { result, shoe, busts, offers, doubleCards, rehits };
  };

  it('a busted hit offers the chip — M saves the hand, no bust settles', async () => {
    const s = strat((v) => {
      if (v.mulliganOffer) return v.cardCount === 2 ? 'S' : 'M'; // the pre-decision pause declines — the chip waits for the bust
      return v.cardCount === 2 ? 'H' : 'S';
    });
    // ten-five against a six: the hit lands a ten (25), the chip discards it, the four saves 19
    const { result, busts, offers } = await runM([c(TEN, SPADES), c(SIX, HEARTS), c(FIVE, DIAMONDS), c(NINE, CLUBS), c(TEN, CLUBS), c(FOUR, SPADES)], s);
    expect(offers).toBe(2); // the pause offered first, then the interrupt fired at the bust
    expect(busts).toBe(0); // the M saved the hand
    expect(result.net).not.toBe(-1); // a settled bust loses 1 — the hand lived instead
  });

  it('a busted hit offered — Deal passes and the bust settles', async () => {
    const s = strat((v) => {
      if (v.mulliganOffer) return 'S';
      return v.cardCount === 2 ? 'H' : 'S';
    });
    const { result, busts, offers } = await runM([c(TEN, SPADES), c(SIX, HEARTS), c(FIVE, DIAMONDS), c(NINE, CLUBS), c(TEN, CLUBS), c(FOUR, SPADES)], s);
    expect(offers).toBe(2); // the pause, then the bust's interrupt — both declined
    expect(busts).toBe(1);
    expect(result.net).toBe(-1);
  });

  it('a busted double offers the chip — M redraws the double card', async () => {
    const s = strat((v) => {
      if (v.mulliganOffer) return v.cardCount === 2 ? 'S' : 'M'; // the pause declines — the chip waits for the double
      return v.cardCount === 2 ? 'D' : 'S';
    });
    // ten-six against a six: the double lands a ten (26), the chip discards it, the five lands 21
    const { busts, offers, doubleCards, rehits } = await runM([c(TEN, SPADES), c(SIX, HEARTS), c(SIX, DIAMONDS), c(NINE, CLUBS), c(TEN, CLUBS), c(FIVE, SPADES)], s);
    expect(offers).toBe(2); // the pause, then the double's interrupt
    expect(busts).toBe(0);
    expect(doubleCards).toBe(1); // the double drew once
    expect(rehits).toBe(1); // the chip's replacement drew once
  });

  it('a dealer natural offers the chase — M into a player natural pushes', async () => {
    const s = strat((v) => {
      if (v.mulliganOffer) return 'M';
      return 'S';
    });
    // ace-six against an ace: the peek finds the ten, the chip swaps the six for a king — the natural pushes
    const { result } = await runM([c(A, SPADES), c(A, HEARTS), c(SIX, DIAMONDS), c(TEN, CLUBS), c(K, HEARTS)], s);
    expect(result.net).toBe(0);
  });
});

describe('the shoe reconstruction (Vegas mid-hand exhaustion)', () => {
  /** A scripted four-card shoe: when it runs dry mid-hand, the law rebuilds from the full deck minus the live cards. */
  class TinyShoe {
    readonly count = new CountEngine('hilo', 52, false);
    readonly cards = Array.from({ length: 52 }, (_, i) => i);
    queue: number[] = [];
    remaining(): number {
      return this.queue.length;
    }
    deal(): number {
      return this.queue.shift() as number;
    }
    /** CSM staging — the discarded cards can return on the next reconstruction. */
    discard(c: number): void {
      void c;
    }
    reconstruct(live: readonly number[], seen: readonly number[], at: number): void {
      const full = Array.from({ length: 52 }, (_, i) => i);
      const used = new Map<number, number>();
      for (const c of live) used.set(c, (used.get(c) ?? 0) + 1);
      this.queue = full.filter((c) => {
        const n = used.get(c) ?? 0;
        if (n > 0) {
          used.set(c, n - 1);
          return false;
        }
        return true;
      });
      if (at > 0) this.queue.push(...this.queue.splice(0, at));
      this.count.reset();
      this.count.expose(...seen);
    }
  }

  const CHASE = strat((v) => (v.soft ? (v.total < 18 ? 'H' : 'S') : v.total < 17 ? 'H' : 'S'));

  it('mid-hand exhaustion rebuilds from the deck minus the live cards — no duplicates, the count is the seen set', async () => {
    const rules = blackjackRuleset({ decks: 1 });
    const shoe = new TinyShoe();
    shoe.queue = [c(FIVE, SPADES), c(NINE, HEARTS), c(SIX, DIAMONDS), c(SEVEN, CLUBS)];
    let hookLive: readonly number[] | undefined;
    const events: import('../src/core/resolver.ts').RoundEvent[] = [];
    await playRound({
      ruleset: rules,
      shoe: shoe as unknown as Parameters<typeof playRound>[0]['shoe'],
      strategy: CHASE,
      betUnits: 1,
      unitDollars: 25,
      events: (e) => events.push(e),
      onExhaustion: async (live) => {
        hookLive = live;
        return 0; // no rotation — the rebuilt queue reads in byte order
      },
    });
    // the hook saw exactly the seen set: the table's cards minus the unrevealed hole
    expect(hookLive).toEqual([c(FIVE, SPADES), c(NINE, HEARTS), c(SIX, DIAMONDS)]);
    // every dealt card of the round is unique — the reconstruction can never duplicate a live card
    const dealt = events.filter((e): e is Extract<typeof e, { kind: 'card' }> => e.kind === 'card').map((e) => e.card as number);
    expect(new Set(dealt).size).toBe(dealt.length);
    // the first post-reconstruction card is the rebuilt queue's head: the ace of spades (byte 0)
    expect(dealt[4]).toBe(c(A, SPADES));
    // the count law: the final RC is the Hi-Lo sum of the seen set plus every post-reconstruction card
    const post = dealt.slice(4);
    expect(shoe.count.runningCount()).toBe(rc(hookLive ?? []) + rc(post));
    // the rebuilt queue holds none of the reconstructed hand's cards
    for (const cc of [c(FIVE, SPADES), c(NINE, HEARTS), c(SIX, DIAMONDS), c(SEVEN, CLUBS)]) {
      expect(shoe.queue).not.toContain(cc);
    }
  });

  it('without a hook, the standard cut applies — the rebuilt queue rotates to its midpoint', async () => {
    const rules = blackjackRuleset({ decks: 1 });
    const shoe = new TinyShoe();
    shoe.queue = [c(FIVE, SPADES), c(NINE, HEARTS), c(SIX, DIAMONDS), c(SEVEN, CLUBS)];
    const events: import('../src/core/resolver.ts').RoundEvent[] = [];
    await playRound({ ruleset: rules, shoe: shoe as unknown as Parameters<typeof playRound>[0]['shoe'], strategy: CHASE, betUnits: 1, unitDollars: 25, events: (e) => events.push(e) });
    const dealt = events.filter((e): e is Extract<typeof e, { kind: 'card' }> => e.kind === 'card').map((e) => e.card as number);
    // the rebuilt queue: bytes 0..51 minus the four live; the standard cut rotates floor(52/2) = 26 — first post card = EIGHT♥
    const rebuilt = Array.from({ length: 52 }, (_, i) => i).filter((b) => ![16, 23, 27, 33].includes(b));
    expect(dealt[4]).toBe(rebuilt[26]);
    // the count law: the seen sum plus every post-reconstruction exposure
    const seen = [c(FIVE, SPADES), c(NINE, HEARTS), c(SIX, DIAMONDS)];
    const post = dealt.slice(4);
    expect(shoe.count.runningCount()).toBe(rc(seen) + rc(post));
  });
});

describe('insurance', () => {
  it('the insurance view carries the player’s dealt cards (the even-money fact, E15)', async () => {
    let seen: InsuranceView | undefined;
    const s: Strategy = { insurance: (v) => { seen = v; return false; }, play: () => 'S' };
    await run(BJ(), [c(K, SPADES), c(A, HEARTS), c(SEVEN, CLUBS), c(FIVE, DIAMONDS)], s);
    expect(seen?.playerCards).toEqual([c(K, SPADES), c(SEVEN, CLUBS)]);
  });

  it('pays 2:1 when dealer has BJ; main bet loses', async () => {
    const s = strat(() => 'S', true);
    const { result, shoe } = await run(BJ(), [c(Q, DIAMONDS), c(A, SPADES), c(NINE, CLUBS), c(K, HEARTS)], s);
    expect(result.net).toBe(0); // -1 main + 2*0.5 insurance
    expect(result.totalAtRisk).toBe(1.5);
    expect(shoe.dealtCount()).toBe(4);
  });

  it('even money: natural + insurance + dealer BJ nets exactly 1.0', async () => {
    const s = strat(() => 'S', true);
    const { result } = await run(BJ(), [c(A, SPADES), c(A, DIAMONDS), c(K, HEARTS), c(Q, CLUBS)], s);
    expect(result.net).toBe(1);
  });

  it('insurance is lost when dealer has no BJ', async () => {
    const s = strat(() => 'S', true);
    const { result } = await run(BJ(), [c(Q, DIAMONDS), c(A, SPADES), c(NINE, CLUBS), c(SIX, HEARTS)], s);
    expect(result.net).toBe(0.5);
  });

  it('peek with no dealer BJ reveals nothing until round end (count invariant)', async () => {
    const { result, shoe } = await run(
      BJ(),
      [c(Q, SPADES), c(K, DIAMONDS), c(NINE, HEARTS), c(FIVE, CLUBS), c(TEN, SPADES)],
      STAND,
    );
    expect(result.net).toBe(1);
    expect(shoe.count.cardsSeen()).toBe(5);
    expect(shoe.count.cardsSeen()).toBe(shoe.dealtCount());
  });
});

describe('splits & doubles', () => {
  it('split + DAS doubles: one hand busts, one doubles to 21, dealer busts', async () => {
    const s = strat((v) => {
      if (isPair(v) && v.canSplit) return 'P';
      return 'D';
    });
    const deal = [
      c(EIGHT, SPADES), c(SIX, DIAMONDS), c(EIGHT, HEARTS), c(NINE, CLUBS),
      c(FIVE, DIAMONDS), c(TEN, SPADES), // parent: 8+5=13, double -> 23 bust (-2)
      c(SIX, CLUBS), c(SEVEN, DIAMONDS), // child: 8+6=14, double -> 21 (+2)
      c(TEN, HEARTS), // dealer 6+9=15 -> draw -> bust
    ];
    const { result, shoe } = await run(BJ(), deal, s);
    expect(result.net).toBe(0);
    expect(result.hands).toBe(2);
    expect(result.totalAtRisk).toBe(4);
    expect(shoe.count.cardsSeen()).toBe(shoe.dealtCount());
    expect(shoe.dealtCount()).toBe(9);
  });

  it('a split stamps both lines with the pair value — splitOf feeds the spoken pair phrase (ruled 2026-11-02)', async () => {
    const views: PlayerView[] = [];
    const s = strat((v) => {
      views.push(v);
      if (isPair(v) && v.canSplit) return 'P';
      return 'D';
    });
    const deal = [
      c(EIGHT, SPADES), c(SIX, DIAMONDS), c(EIGHT, HEARTS), c(NINE, CLUBS),
      c(FIVE, DIAMONDS), c(TEN, SPADES), // parent: 8+5=13, double -> 23 bust (-2)
      c(SIX, CLUBS), c(SEVEN, DIAMONDS), // child: 8+6=14, double -> 21 (+2)
      c(TEN, HEARTS), // dealer 6+9=15 -> draw -> bust
    ];
    const { result } = await run(BJ(), deal, s);
    expect(result.hands).toBe(2);
    const fresh = views.filter((v) => v.fromSplit && v.cardCount === 2);
    expect(fresh.length).toBe(2); // parent and child, each freshly split
    for (const v of fresh) expect(v.splitOf).toBe(8); // the pair's value, never 0 — "a pair of eights", not "undefineds"
  });

  it('split aces take one card each (no hit)', async () => {
    const s = strat((v) => {
      if (isPair(v) && v.canSplit) return 'P';
      return 'S';
    });
    const deal = [
      c(A, SPADES), c(SIX, DIAMONDS), c(A, HEARTS), c(NINE, CLUBS),
      c(TEN, SPADES), c(J, HEARTS), // one card each -> 21, 21 (not naturals)
      c(K, CLUBS), // dealer 15 draws, busts
    ];
    const { result } = await run(BJ(), deal, s);
    expect(result.net).toBe(2);
    expect(result.hands).toBe(2);
  });

  it('RSA: split aces can resplit', async () => {
    const rules = blackjackRuleset({ decks: 6, rsa: true });
    const s = strat((v) => {
      if (isPair(v) && v.canSplit) return 'P';
      return 'S';
    });
    const deal = [
      c(A, SPADES), c(SIX, DIAMONDS), c(A, HEARTS), c(NINE, CLUBS),
      c(A, DIAMONDS), // parent draws an ace -> resplit
      c(TEN, SPADES), c(J, HEARTS), c(K, CLUBS), // one card each: 21, 21, 21
      c(Q, DIAMONDS), // dealer 15 draws, busts
    ];
    const { result } = await run(rules, deal, s);
    expect(result.hands).toBe(3);
    expect(result.net).toBe(3);
  });

  it('no RSA: aces cannot resplit (soft 12 stands)', async () => {
    const rules = blackjackRuleset({ decks: 6, rsa: false });
    const s = strat((v) => {
      if (isPair(v) && v.canSplit) return 'P';
      return 'S';
    });
    const deal = [
      c(A, SPADES), c(SIX, DIAMONDS), c(A, HEARTS), c(NINE, CLUBS),
      c(A, DIAMONDS), // parent draws an ace -> cannot resplit -> soft 12 stands
      c(TEN, SPADES), // child: 21
      c(K, CLUBS), // dealer 15 draws, busts
    ];
    const { result, shoe } = await run(rules, deal, s);
    expect(result.hands).toBe(2);
    expect(result.net).toBe(2); // soft 12 and 21 both beat the busted dealer
    expect(shoe.dealtCount()).toBe(7);
  });

  it('resplit to exactly 4 hands (cap), blind-split strategy clamped', async () => {
    const s = strat(() => 'P');
    const deal = [
      c(EIGHT, SPADES), c(SIX, DIAMONDS), c(EIGHT, HEARTS), c(NINE, CLUBS),
      c(EIGHT, DIAMONDS), c(EIGHT, CLUBS), // resplits to 4 hands
      c(TEN, SPADES), c(TEN, HEARTS), c(TEN, DIAMONDS), c(K, CLUBS), // 18 each
      c(Q, DIAMONDS), // dealer 15 draws, busts
    ];
    const { result } = await run(BJ(), deal, s);
    expect(result.hands).toBe(4);
    expect(result.net).toBe(4);
  });

  it('D clamped to H on 3-card hands in standard blackjack', async () => {
    const s = strat((v) => (v.cardCount === 2 ? 'H' : 'D'));
    const deal = [
      c(TWO, SPADES), c(SIX, DIAMONDS), c(THREE, HEARTS), c(NINE, CLUBS),
      c(FOUR, DIAMONDS), // 9
      c(FIVE, CLUBS), // 14 (D clamped to H)
      c(K, SPADES), // bust
    ];
    const { result, shoe } = await run(BJ(), deal, s);
    expect(result.net).toBe(-1);
    expect(shoe.dealtCount()).toBe(7);
  });
});

describe('surrender & H17', () => {
  it('late surrender loses half', async () => {
    const rules = blackjackRuleset({ decks: 6, surrender: true });
    const s = strat(() => 'R');
    const { result } = await run(rules, [c(EIGHT, SPADES), c(TEN, DIAMONDS), c(EIGHT, HEARTS), c(NINE, CLUBS)], s);
    expect(result.net).toBe(-0.5);
  });

  it('17 vs dealer soft 17: S17 pushes, H17 dealer busts and player wins', async () => {
    const deal = [
      c(TEN, SPADES), c(A, DIAMONDS), c(SEVEN, HEARTS), c(SIX, CLUBS),
      c(NINE, DIAMONDS), c(TEN, HEARTS), // H17: soft 17 -> hit -> 16 -> hit -> bust
    ];
    const s17 = await run(blackjackRuleset({ decks: 6, s17: true }), deal, STAND);
    expect(s17.result.net).toBe(0);
    expect(s17.shoe.dealtCount()).toBe(4);
    const h17 = await run(blackjackRuleset({ decks: 6, s17: false }), deal, STAND);
    expect(h17.result.net).toBe(1);
    expect(h17.shoe.dealtCount()).toBe(6);
  });
});

describe('spanish 21 rules', () => {
  it('player 21 always wins immediately (dealer never draws)', async () => {
    const s = strat((v) => (v.cardCount === 2 ? 'H' : 'S'));
    const deal = [c(FIVE, SPADES), c(SEVEN, DIAMONDS), c(SIX, HEARTS), c(NINE, CLUBS), c(J, SPADES)];
    const { result, shoe } = await run(SP21(), deal, s);
    expect(result.net).toBe(1);
    expect(shoe.dealtCount()).toBe(5);
  });

  it('5-card 21 pays 3:2', async () => {
    const s = strat((v) => (v.total < 21 ? 'H' : 'S'));
    const deal = [
      c(TWO, SPADES), c(SEVEN, DIAMONDS), c(THREE, HEARTS), c(NINE, CLUBS),
      c(FOUR, DIAMONDS), c(FIVE, CLUBS), c(SEVEN, SPADES),
    ];
    const { result, shoe } = await run(SP21(), deal, s);
    expect(result.net).toBe(1.5);
    expect(shoe.dealtCount()).toBe(7);
  });

  it('6-7-8 of spades pays 3:1', async () => {
    const s = strat((v) => (v.total < 21 ? 'H' : 'S'));
    const deal = [c(SIX, SPADES), c(TWO, DIAMONDS), c(SEVEN, SPADES), c(NINE, CLUBS), c(EIGHT, SPADES)];
    const { result } = await run(SP21(), deal, s);
    expect(result.net).toBe(3);
  });

  it('doubling voids the bonus: doubled 5-card 21 pays even money on 2x', async () => {
    const s = strat((v) => (v.total === 14 ? 'D' : v.total < 21 ? 'H' : 'S'));
    const deal = [
      c(TWO, SPADES), c(TWO, DIAMONDS), c(THREE, HEARTS), c(NINE, CLUBS),
      c(FOUR, DIAMONDS), c(FIVE, CLUBS), // 14 -> double
      c(SEVEN, SPADES), // 5-card 21, doubled -> even money on 2x
    ];
    const { result } = await run(SP21(), deal, s);
    expect(result.net).toBe(2);
  });

  it('bonuses void after split (design D): split-hand 7-7-7 pays even money only', async () => {
    const s = strat((v) => {
      if (isPair(v) && !v.fromSplit && v.canSplit) return 'P';
      return v.total < 21 ? 'H' : 'S';
    });
    const deal = [
      c(SEVEN, SPADES), c(TWO, DIAMONDS), c(SEVEN, HEARTS), c(NINE, CLUBS),
      c(SEVEN, DIAMONDS), // parent: 7♠+7♦ = 14
      c(SEVEN, CLUBS), // hit -> 21: mixed 7-7-7, fromSplit -> void -> even money
      c(FIVE, HEARTS), c(FOUR, DIAMONDS), c(FIVE, SPADES), // child: 7♥+5+4+5 = 21 (5-card, void)
    ];
    const { result } = await run(SP21(), deal, s);
    expect(result.net).toBe(2); // mixed 7-7-7 would have paid 1.5; 5-card 21 would have paid 1.5
  });

  it('super bonus: suited 7-7-7 vs dealer 7 pays $5000 at $25 units (200u)', async () => {
    const s = strat((v) => (v.total < 21 ? 'H' : 'S'));
    const deal = [c(SEVEN, SPADES), c(SEVEN, DIAMONDS), c(SEVEN, SPADES), c(NINE, CLUBS), c(SEVEN, SPADES)];
    const { result, shoe } = await run(SP21(), deal, s);
    expect(result.net).toBe(200);
    expect(shoe.dealtCount()).toBe(5);
  });

  it('super bonus tier: $1000 at $10 units (100u)', async () => {
    const s = strat((v) => (v.total < 21 ? 'H' : 'S'));
    const deal = [c(SEVEN, HEARTS), c(SEVEN, DIAMONDS), c(SEVEN, HEARTS), c(NINE, CLUBS), c(SEVEN, HEARTS)];
    const { result } = await run(SP21(), deal, s, 1, 10);
    expect(result.net).toBe(100);
  });

  it('double-down rescue: forfeit exactly the original bet', async () => {
    const s = strat((v) => (v.cardCount === 2 && v.total === 11 ? 'D' : v.canRescue ? 'RESCUE' : 'S'));
    const deal = [c(FIVE, SPADES), c(K, DIAMONDS), c(SIX, HEARTS), c(SIX, CLUBS), c(FOUR, SPADES)];
    const { result, shoe } = await run(SP21(), deal, s);
    expect(result.net).toBe(-1); // doubled 15 vs 10: rescued for -1 (not -2)
    expect(shoe.dealtCount()).toBe(5);
  });

  it('rescue not taken on strong doubled hands', async () => {
    const s = strat((v) => (v.cardCount === 2 && v.total === 11 ? 'D' : 'S'));
    const deal = [
      c(FIVE, SPADES), c(K, DIAMONDS), c(SIX, HEARTS), c(SIX, CLUBS),
      c(EIGHT, SPADES), // doubled to 19 vs K -> stand
      c(K, HEARTS), // dealer 6+6=12 -> draw -> bust
    ];
    const { result } = await run(SP21(), deal, s);
    expect(result.net).toBe(2);
  });

  it('Sp21 split aces draw one card, play like normal split hands', async () => {
    const s = strat((v) => {
      if (isPair(v) && !v.fromSplit && v.canSplit) return 'P';
      return 'S';
    });
    const deal = [
      c(A, SPADES), c(SEVEN, DIAMONDS), c(A, HEARTS), c(NINE, CLUBS),
      c(FIVE, DIAMONDS), // parent A♠+5 = soft 16, stands
      c(K, CLUBS), // child A♥+K = 21 -> auto-win even money (not a natural)
      c(J, SPADES), // dealer 7+9=16 -> draw -> bust
    ];
    const { result, shoe } = await run(SP21(), deal, s);
    expect(result.hands).toBe(2);
    expect(result.net).toBe(2);
    expect(shoe.dealtCount()).toBe(7);
  });
});

describe('Spanish 21 immediacy (ruled 2026-10-30)', () => {
  const S21 = () => spanish21Ruleset({ decks: 6 });
  const spy = () => {
    let asked = 0;
    return {
      asked: (): number => asked,
      strategy: {
        insurance: (): boolean => {
          asked++;
          return false;
        },
        play: (): Action => 'S',
      } as Strategy,
    };
  };

  it('a natural pays before the insurance question and the peek — the settled hand skips the ask', async () => {
    const rules = S21();
    const shoe = makeShoe(rules, 7);
    frontLoad(shoe, [c(A, SPADES), c(A, HEARTS), c(K, HEARTS), c(NINE, CLUBS)]); // player A-K natural, dealer ace up
    const s = spy();
    const events: import('../src/core/resolver.ts').RoundEvent[] = [];
    const result = await playRound({ ruleset: rules, shoe, strategy: s.strategy, betUnits: 1, unitDollars: 25, events: (e) => events.push(e) });
    expect(s.asked()).toBe(0); // no spot, no question
    const kinds = events.map((e) => e.kind);
    expect(kinds.indexOf('line-settled')).toBeLessThan(kinds.indexOf('peek')); // paid, then the peek
    expect(result.net).toBe(1.5);
  });

  it('a dealer natural against the pre-paid natural adds nothing more', async () => {
    const rules = S21();
    const shoe = makeShoe(rules, 7);
    frontLoad(shoe, [c(A, SPADES), c(A, HEARTS), c(K, HEARTS), c(K, CLUBS)]); // both naturals
    const events: import('../src/core/resolver.ts').RoundEvent[] = [];
    const result = await playRound({ ruleset: rules, shoe, strategy: STAND, betUnits: 1, unitDollars: 25, events: (e) => events.push(e) });
    expect(result.net).toBe(1.5); // player BJ beats dealer BJ — paid up front
    expect(events.filter((e) => e.kind === 'line-settled')).toHaveLength(1);
  });

  it('a Spanish non-natural vs an ace asks for insurance like any table (ruled 2026-10-30)', async () => {
    const rules = S21();
    const shoe = makeShoe(rules, 7);
    frontLoad(shoe, [c(FIVE, SPADES), c(A, HEARTS), c(SIX, HEARTS), c(NINE, CLUBS)]); // player 5+6 v dealer ace, no natural
    const s = spy();
    const result = await playRound({ ruleset: rules, shoe, strategy: s.strategy, betUnits: 1, unitDollars: 25 });
    expect(s.asked()).toBe(1); // the ask is the table's; the decline is the book's (E4)
    void result;
  });
});

describe('redouble settlements (X1: the standing wager, not the stake)', () => {
  const S21 = () => spanish21Ruleset({ decks: 6 });
  const doubler = strat((v) => (v.doubled ? 'REDOUBLE' : 'D'));

  it('a reredoubled 21 pays even money on the full doubled wager (+8 on stake 1), atRisk 8', async () => {
    const deal = [
      c(FIVE, SPADES), c(NINE, HEARTS), c(FOUR, DIAMONDS), c(K, CLUBS),
      c(TWO, SPADES), c(THREE, DIAMONDS), c(SEVEN, CLUBS), // 5+4=9 -> 11 -> 14 -> 21 at doubles 3
    ];
    const { result } = await run(S21(), deal, doubler);
    expect(result.net).toBe(8);
    expect(result.totalAtRisk).toBe(8);
  });

  it('a redoubled 21 pays +4 (doubles 2), atRisk 4', async () => {
    const deal = [
      c(FIVE, SPADES), c(NINE, HEARTS), c(FOUR, DIAMONDS), c(K, CLUBS),
      c(TWO, SPADES), c(K, HEARTS), // 9 -> 11 -> 21 at doubles 2
    ];
    const { result } = await run(S21(), deal, doubler);
    expect(result.net).toBe(4);
    expect(result.totalAtRisk).toBe(4);
  });

  it('a plain doubled 21 still pays +2 (the pre-X1 law, unchanged)', async () => {
    const deal = [
      c(FIVE, SPADES), c(NINE, HEARTS), c(SIX, DIAMONDS), c(K, CLUBS),
      c(Q, HEARTS), // 5+6=11 -> 21 at doubles 1
    ];
    const { result } = await run(S21(), deal, doubler);
    expect(result.net).toBe(2);
    expect(result.totalAtRisk).toBe(2);
  });

  it('a reredoubled bust still loses the full doubled wager (-8)', async () => {
    const deal = [
      c(FIVE, SPADES), c(NINE, HEARTS), c(FOUR, DIAMONDS), c(K, CLUBS),
      c(TWO, SPADES), c(THREE, DIAMONDS), c(Q, DIAMONDS), // 9 -> 11 -> 14 -> 24 bust
    ];
    const { result } = await run(S21(), deal, doubler);
    expect(result.net).toBe(-8);
    expect(result.totalAtRisk).toBe(8);
  });

  it('an undoubled five-card 21 keeps its 3:2 bonus (1.5 on stake 1)', async () => {
    const deal = [
      c(FIVE, SPADES), c(NINE, HEARTS), c(FOUR, DIAMONDS), c(K, CLUBS),
      c(TWO, SPADES), c(THREE, DIAMONDS), c(SEVEN, CLUBS), // five cards, 21, no double
    ];
    const { result } = await run(S21(), deal, strat(() => 'H'));
    expect(result.net).toBe(1.5);
  });

  it('the line-settled event names the bonus that paid (Y1)', async () => {
    const rules = S21();
    const shoe = makeShoe(rules, 7);
    frontLoad(shoe, [
      c(FIVE, SPADES), c(NINE, HEARTS), c(FOUR, DIAMONDS), c(K, CLUBS),
      c(TWO, SPADES), c(THREE, DIAMONDS), c(SEVEN, CLUBS), // five-card 21
    ]);
    const events: import('../src/core/resolver.ts').RoundEvent[] = [];
    await playRound({ ruleset: rules, shoe, strategy: strat(() => 'H'), betUnits: 1, unitDollars: 25, events: (e) => events.push(e) });
    const bonuses = events
      .filter((e) => e.kind === 'line-settled')
      .map((e) => (e.kind === 'line-settled' ? e.bonus : undefined));
    expect(bonuses).toEqual([{ id: 'cards5', suits: 'mixed', tier: 1.5 }]);
  });
});

describe('burn cards — shoe start and hand start (ruled 2026-10-30)', () => {
  const BJ_BURN = blackjackRuleset({ burn: true });
  async function burnRound(ruleset: ReturnType<typeof blackjackRuleset>, shoe: ReturnType<typeof makeShoe>, deal: number[]): Promise<string[]> {
    frontLoad(shoe, deal);
    const kinds: string[] = [];
    await playRound({ ruleset, shoe, strategy: STAND, betUnits: 1, unitDollars: 25, events: (e) => kinds.push(e.kind) });
    return kinds;
  }
  const SAFE = [c(K, SPADES), c(FIVE, DIAMONDS), c(A, SPADES), c(NINE, HEARTS)];

  it('a fresh shoe burns two — the shoe start and the hand start — before the first card', async () => {
    const shoe = makeShoe(BJ_BURN, 42);
    const kinds = await burnRound(BJ_BURN, shoe, SAFE);
    expect(kinds[0]).toBe('round-start');
    expect(kinds[1]).toBe('burn');
    expect(kinds[2]).toBe('burn');
    expect(kinds[3]).toBe('card');
    expect(kinds.filter((k) => k === 'burn')).toHaveLength(2);
  });

  it('a mid-shoe hand burns one', async () => {
    const shoe = makeShoe(BJ_BURN, 42);
    await burnRound(BJ_BURN, shoe, SAFE);
    const kinds = await burnRound(BJ_BURN, shoe, [c(TWO, CLUBS), c(SIX, HEARTS), c(SEVEN, SPADES), c(EIGHT, DIAMONDS)]);
    expect(kinds[1]).toBe('burn');
    expect(kinds[2]).toBe('card');
    expect(kinds.filter((k) => k === 'burn')).toHaveLength(1);
  });

  it('burn off burns nothing', async () => {
    const shoe = makeShoe(blackjackRuleset(), 42);
    const kinds = await burnRound(blackjackRuleset(), shoe, SAFE);
    expect(kinds.filter((k) => k === 'burn')).toHaveLength(0);
    expect(kinds[1]).toBe('card');
  });

  it('a forced shoe (startTc) still burns at the shoe start — forceTc leaves dealtCount at zero', async () => {
    const shoe = makeShoe(BJ_BURN, 42);
    shoe.forceTc(2);
    const kinds = await burnRound(BJ_BURN, shoe, SAFE);
    expect(kinds.filter((k) => k === 'burn')).toHaveLength(2);
  });
});


describe('the doubled draw-to-21 stars (ruled 2026-10-30)', () => {
  async function doubleTo21(ruleset: ReturnType<typeof blackjackRuleset>, up: number): Promise<{ kinds: string[]; net: number; outcome: string }> {
    const shoe = makeShoe(ruleset, 42);
    frontLoad(shoe, [c(FIVE, SPADES), c(SIX, HEARTS), c(FIVE, DIAMONDS), c(NINE, CLUBS), c(A, HEARTS)]);
    const events: import('../src/core/resolver.ts').RoundEvent[] = [];
    const result = await playRound({ ruleset, shoe, strategy: strat(() => 'D'), betUnits: 1, unitDollars: 25, events: (e) => events.push(e) });
    void up;
    const settles = events.filter((e): e is Extract<typeof e, { kind: 'line-settled' }> => e.kind === 'line-settled');
    return { kinds: events.map((e) => e.kind), net: result.net, outcome: settles[settles.length - 1]?.outcome ?? '' };
  }

  it('spanish 21: the double path emits the draw moment before the immediate settle', async () => {
    const { kinds, net, outcome } = await doubleTo21(SP21(), 6);
    const drawn = kinds.indexOf('player-twenty-one');
    expect(drawn).toBeGreaterThanOrEqual(0);
    expect(kinds.indexOf('line-settled')).toBeGreaterThan(drawn);
    expect(net).toBe(2); // even money on the doubled wager (stake 1, doubles 1)
    expect(outcome).toBe('twenty-one');
  });

  it('spanish 21: the HIT to 21 announces the draw moment before its immediate settle', async () => {
    const shoe = makeShoe(SP21(), 42);
    frontLoad(shoe, [c(J, SPADES), c(SIX, HEARTS), c(NINE, DIAMONDS), c(EIGHT, CLUBS), c(TWO, HEARTS)]);
    const kinds: string[] = [];
    const result = await playRound({ ruleset: SP21(), shoe, strategy: strat(() => 'H'), betUnits: 1, unitDollars: 25, events: (e) => kinds.push(e.kind) });
    expect(kinds).toContain('player-twenty-one'); // the hit path owes the draw moment too (ruled 2026-10-30)
    expect(kinds.indexOf('player-twenty-one')).toBeLessThan(kinds.indexOf('line-settled'));
    expect(result.net).toBe(1); // J+9 hits 2: twenty-one, even money on the single-unit stake
  });

  it('blackjack: the doubled 21 throws the stars at the draw and stands to a win', async () => {
    const { kinds, outcome } = await doubleTo21(BJ(), 6);
    expect(kinds).toContain('player-twenty-one'); // the draw moment fires where it never did
    expect(outcome).toBe('win'); // a doubled 21 is not an automatic win — it stands and wins at compare
  });
});

describe("the universal hole reveal (ruled 2026-10-30)", () => {
  it("SP21 natural vs an ace with a clean peek: the hole reveals and counts anyway", async () => {
    const shoe = makeShoe(SP21(), 42);
    frontLoad(shoe, [c(K, SPADES), c(SIX, HEARTS), c(A, HEARTS), c(EIGHT, CLUBS)]); // player natural; hole 8
    const kinds: string[] = [];
    await playRound({ ruleset: SP21(), shoe, strategy: strat(() => 'S'), betUnits: 1, unitDollars: 25, events: (e) => kinds.push(e.kind) });
    expect(kinds).toContain('hole-revealed');
    expect(kinds.indexOf('hole-revealed')).toBeLessThan(kinds.indexOf('round-end'));
    expect(shoe.count.runningCount()).toBe(-2); // Monkey tags: K -1, 6 +1, A -2, hole 8 0 — the hole counts now too (no unseen card leaves play)
  });

  it("an all-bust round reveals the hole before round-end", async () => {
    const shoe = makeShoe(BJ(), 42);
    frontLoad(shoe, [c(K, SPADES), c(SIX, HEARTS), c(NINE, DIAMONDS), c(EIGHT, CLUBS), c(FIVE, HEARTS)]); // K+9 hits 5: 24
    const kinds: string[] = [];
    await playRound({ ruleset: BJ(), shoe, strategy: strat(() => 'H'), betUnits: 1, unitDollars: 25, events: (e) => kinds.push(e.kind) });
    expect(kinds.filter((k) => k === 'hole-revealed')).toHaveLength(1);
    expect(kinds.indexOf('hole-revealed')).toBeLessThan(kinds.indexOf('round-end'));
  });
});

describe('the made-hand series (ruled 2026-11-10)', () => {
  const events: import('../src/core/resolver.ts').RoundEvent[] = [];
  const runM = async (deal: number[], action: Action): Promise<void> => {
    let plays = 0;
    const shoe = makeShoe(BJ(), 42);
    frontLoad(shoe, deal);
    await playRound({
      ruleset: BJ(),
      shoe,
      strategy: strat(() => (plays++ === 0 ? action : 'S')),
      betUnits: 1,
      unitDollars: 25,
      events: (e) => events.push(e),
    });
  };
  const made = (total: number) =>
    events.find((e): e is Extract<typeof e, { kind: 'made-hand' }> => e.kind === 'made-hand' && e.total === total);

  it('a hit into hard 18 sings the series', async () => {
    events.length = 0;
    // p1 seven, up five, p2 eight — fifteen on the felt; the hole takes the king, the hit draws the three: hard 18
    await runM([c(6, SPADES), c(4, HEARTS), c(7, DIAMONDS), c(12, CLUBS), c(2, SPADES)], 'H');
    const note = made(18);
    expect(note?.line).toBe(0);
  });

  it('a double into hard 18 sings the series too', async () => {
    events.length = 0;
    // fifteen on the felt; the double's card is the three: hard 18
    await runM([c(6, SPADES), c(4, HEARTS), c(7, DIAMONDS), c(12, CLUBS), c(2, SPADES)], 'D');
    const note = made(18);
    expect(note?.line).toBe(0);
  });

  it('a soft total never sings', async () => {
    events.length = 0;
    // A + seven = soft 18 — the hit draws the deuce: soft 20, never a hard made hand
    await runM([c(0, SPADES), c(4, HEARTS), c(6, DIAMONDS), c(1, CLUBS), c(1, SPADES)], 'H');
    expect(made(18)).toBeUndefined();
  });
});

describe('the mulligan natural (ruled 2026-11-10)', () => {
  it('a mulligan-made two-card 21 settles as a blackjack at its own rate', async () => {
    const events: import('../src/core/resolver.ts').RoundEvent[] = [];
    const shoe = makeShoe(BJ(), 42);
    frontLoad(shoe, [c(K, SPADES), c(4, HEARTS), c(5, DIAMONDS), c(2, CLUBS), c(0, SPADES)]);
    await playRound({
      ruleset: BJ(),
      shoe,
      strategy: strat(() => 'M'),
      betUnits: 1,
      unitDollars: 25,
      promos: { lines: [[{ id: 'mulligan-1' as const, denom: 25 }]], field: [], lostLastHand: false },
      events: (e) => events.push(e),
    });
    const settle = events.find((e): e is Extract<typeof e, { kind: 'line-settled' }> => e.kind === 'line-settled');
    expect(settle?.outcome).toBe('blackjack'); // the mulligan-made natural IS a blackjack
    expect(settle?.net).toBe(1.5); // its own rate — never the draw-to-21 flat
    const twentyOne = events.find((e): e is Extract<typeof e, { kind: 'player-twenty-one' }> => e.kind === 'player-twenty-one');
    expect(twentyOne).toBeUndefined(); // the draw-to-21 moment never fires for a two-card natural
  });
});

describe("the double's mulligan interrupt (ruled 2026-11-10)", () => {
  const deal = [c(6, SPADES), c(4, HEARTS), c(6, DIAMONDS), c(12, CLUBS), c(2, SPADES)]; // seven-seven vs five — the double's card is the deuce: hard 17
  const runDouble = async (answer: Action): Promise<{ offers: number; mulligans: number }> => {
    let plays = 0;
    const events: import('../src/core/resolver.ts').RoundEvent[] = [];
    const shoe = makeShoe(BJ(), 42);
    frontLoad(shoe, deal);
    await playRound({
      ruleset: BJ(),
      shoe,
      strategy: strat(() => (plays++ === 0 ? 'D' : answer)),
      betUnits: 1,
      unitDollars: 25,
      promos: { lines: [[{ id: 'mulligan-1' as const, denom: 25 }]], field: [], lostLastHand: false },
      events: (e) => events.push(e),
    });
    return {
      offers: events.filter((e) => e.kind === 'mulligan-offer').length,
      mulligans: events.filter((e) => e.kind === 'mulligan').length,
    };
  };

  it('a double-card landing offers the mulligan — not just busts', async () => {
    const { offers } = await runDouble('S'); // decline — the hand stands on the card
    expect(offers).toBe(1);
  });

  it('the decline stands the doubled hand with no redraw', async () => {
    const { mulligans } = await runDouble('S');
    expect(mulligans).toBe(0);
  });

  it('the acceptance discards the double card and redraws', async () => {
    const { mulligans } = await runDouble('M');
    expect(mulligans).toBe(1);
  });
});

describe('the scam rider\u2019s live odds (ruled 2026-11-10)', () => {
  it('the scam rider joins mid-round — the odds read the live field, not the round\u2019s snapshot (ruled 2026-11-10)', async () => {
    const events: import('../src/core/resolver.ts').RoundEvent[] = [];
    const shoe = makeShoe(BJ(), 7);
    frontLoad(shoe, [c(9, 0), c(0, 1), c(9, 2), c(9, 3)]); // player nine, dealer ACE up — the offer fires; the dealer turns a natural, the hedge pays at the live odds
    await playRound({
      ruleset: BJ(),
      shoe,
      strategy: { insurance: async () => true, play: async () => 'S' } as Strategy,
      betUnits: 2,
      unitDollars: 25,
      promos: { lines: [[]], field: [], lostLastHand: false },
      freshPromos: () => ({ lines: [[]], field: [{ denom: 25, id: 'insurance-scam-2' as const }], lostLastHand: false }),
      events: (e) => events.push(e),
    });
    const ins = events.find((e): e is Extract<typeof e, { kind: 'insurance-settled' }> => e.kind === 'insurance-settled');
    expect(ins?.odds).toBe(4); // 2 + the riding Scam II's bonus — the live field, not the dead snapshot
  });
});

describe('the insurance umbrella (ruled 2026-11-10)', () => {
  const NATURAL_VS_BJ = [c(K, SPADES), c(A, SPADES), c(A, DIAMONDS), c(K, CLUBS)]; // player K+A vs dealer A+K
  const TWENTY_VS_BJ = [c(Q, DIAMONDS), c(A, SPADES), c(NINE, CLUBS), c(K, HEARTS)]; // player 20 vs dealer natural
  const settled = (events: import('../src/core/resolver.ts').RoundEvent[]) =>
    events.find((e): e is Extract<typeof e, { kind: 'line-settled' }> => e.kind === 'line-settled');

  it('insurance overrides Airbag — the shield never fires under the umbrella, the full bet loses into the net-out', async () => {
    const shoe = makeShoe(BJ(), 42);
    frontLoad(shoe, TWENTY_VS_BJ);
    const events: import('../src/core/resolver.ts').RoundEvent[] = [];
    const result = await playRound({ ruleset: BJ(), shoe, strategy: strat(() => 'S', true), betUnits: 1, unitDollars: 25, promos: { lines: [[{ id: 'airbag', denom: 5 }]], field: [], lostLastHand: false }, events: (e) => events.push(e) });
    const s = settled(events);
    expect(s?.outcome).toBe('lose');
    expect(s?.net).toBe(-1); // the FULL bet — the $5 bag was umbrella-negated, not spent
    expect(s?.promo).toBeUndefined(); // nothing taken — no ledger rides the settle
    expect(result.net).toBe(0); // the hedge's +1 covers the main's -1 — the net-out's truth
  });

  it('declined insurance lets Airbag guard — the inverse pair holds', async () => {
    const shoe = makeShoe(BJ(), 42);
    frontLoad(shoe, TWENTY_VS_BJ);
    const events: import('../src/core/resolver.ts').RoundEvent[] = [];
    const result = await playRound({ ruleset: BJ(), shoe, strategy: strat(() => 'S', false), betUnits: 1, unitDollars: 25, promos: { lines: [[{ id: 'airbag', denom: 5 }]], field: [], lostLastHand: false }, events: (e) => events.push(e) });
    const s = settled(events);
    expect(s?.net).toBe(-0.2); // the house takes only the $5 bag
    expect(s?.promo?.airbagTaken).toEqual([5]);
    expect(result.net).toBe(-0.2);
  });

  it('even money overrides Push Power — the insured natural pushes flat', async () => {
    const shoe = makeShoe(BJ(), 42);
    frontLoad(shoe, NATURAL_VS_BJ);
    const events: import('../src/core/resolver.ts').RoundEvent[] = [];
    const result = await playRound({ ruleset: BJ(), shoe, strategy: strat(() => 'S', true), betUnits: 1, unitDollars: 25, promos: { lines: [[]], field: [{ id: 'push-power', denom: 25 }], lostLastHand: false }, events: (e) => events.push(e) });
    const s = settled(events);
    expect(s?.outcome).toBe('push');
    expect(s?.net).toBe(0);
    expect(result.net).toBe(1); // the hedge's 2:1 — even money's flat truth
    const taken = events.find((e): e is Extract<typeof e, { kind: 'insurance-taken' }> => e.kind === 'insurance-taken');
    expect(taken?.evenMoney).toBe(true); // the player's natural speaks even money
  });

  it('Push Power without insurance still converts the push', async () => {
    const shoe = makeShoe(BJ(), 42);
    frontLoad(shoe, NATURAL_VS_BJ);
    const events: import('../src/core/resolver.ts').RoundEvent[] = [];
    const result = await playRound({ ruleset: BJ(), shoe, strategy: strat(() => 'S', false), betUnits: 1, unitDollars: 25, promos: { lines: [[]], field: [{ id: 'push-power', denom: 25 }], lostLastHand: false }, events: (e) => events.push(e) });
    const s = settled(events);
    expect(s?.outcome).toBe('blackjack');
    expect(result.net).toBe(1.5);
  });

  it('insurance-taken speaks evenMoney false on a non-natural hand', async () => {
    const shoe = makeShoe(BJ(), 42);
    frontLoad(shoe, TWENTY_VS_BJ);
    const events: import('../src/core/resolver.ts').RoundEvent[] = [];
    await playRound({ ruleset: BJ(), shoe, strategy: strat(() => 'S', true), betUnits: 1, unitDollars: 25, events: (e) => events.push(e) });
    const taken = events.find((e): e is Extract<typeof e, { kind: 'insurance-taken' }> => e.kind === 'insurance-taken');
    expect(taken?.evenMoney).toBe(false);
  });
});
describe('the stranded second mulligan (ruled 2026-11-12)', () => {
  const DOUBLE_DEAL = [c(8, SPADES), c(4, HEARTS), c(7, DIAMONDS), c(12, CLUBS), c(1, SPADES), c(2, SPADES), c(3, SPADES), c(4, DIAMONDS)]; // nine-eight vs five: the double card deuces to 19, the rehits climb 20, 21
  const runScripted = async (deal: number[], script: Action[]): Promise<{ events: import('../src/core/resolver.ts').RoundEvent[]; net: number }> => {
    let plays = 0;
    const events: import('../src/core/resolver.ts').RoundEvent[] = [];
    const shoe = makeShoe(BJ(), 42);
    frontLoad(shoe, deal);
    const result = await playRound({
      ruleset: BJ(),
      shoe,
      strategy: strat(() => (plays < script.length ? (script[plays++] as Action) : 'S')),
      betUnits: 1,
      unitDollars: 25,
      promos: { lines: [[{ id: 'mulligan-2' as const, denom: 25 }]], field: [], lostLastHand: false },
      events: (e) => events.push(e),
    });
    return { events, net: result.net };
  };
  const count = (events: import('../src/core/resolver.ts').RoundEvent[], kind: string) => events.filter((e) => e.kind === kind).length;

  it('a living rehit at the double re-offers — Mulligan II gets both uses (accept, then decline)', async () => {
    const { events } = await runScripted(DOUBLE_DEAL, ['S', 'D', 'M', 'S']); // the leading S declines the pre-decision pause
    expect(count(events, 'mulligan-offer')).toBe(3); // the pause, the double's interrupt, and the 20 landing's re-offer
    expect(count(events, 'mulligan')).toBe(1); // the decline spent no chip
  });

  it('both uses burn at the double — the second mulligan lands the 21 and resolves', async () => {
    const { events } = await runScripted(DOUBLE_DEAL, ['S', 'D', 'M', 'M']); // the leading S declines the pre-decision pause
    expect(count(events, 'mulligan-offer')).toBe(3); // the pause, the double's interrupt, and the re-offer — the 21 never offers a fourth time
    expect(count(events, 'mulligan')).toBe(2);
    const twentyOne = events.find((e): e is Extract<typeof e, { kind: 'player-twenty-one' }> => e.kind === 'player-twenty-one');
    expect(twentyOne).toBeDefined(); // the three-card 21 announces its moment
  });

  it('split aces re-offer too — the no-draw interrupt is terminal (ruled 2026-11-12)', async () => {
    const deal = [c(0, SPADES), c(4, HEARTS), c(0, DIAMONDS), c(12, CLUBS), c(5, SPADES), c(6, SPADES), c(2, SPADES)]; // aces vs five: the split draws six and seven, the rehit treys to soft fourteen
    const { events } = await runScripted(deal, ['S', 'P', 'M', 'S']); // the leading S declines the pre-decision pause
    const offers = events.filter((e) => e.kind === 'mulligan-offer' && e.line === 0).length;
    expect(offers).toBe(3); // the pause plus the no-draw interrupt's pair — no strand
    expect(count(events, 'mulligan')).toBe(1);
  });

  it('the dealer-natural chase loops — Mulligan II chases into the pushing natural', async () => {
    const deal = [c(12, SPADES), c(12, DIAMONDS), c(11, HEARTS), c(0, CLUBS), c(4, DIAMONDS), c(0, HEARTS)]; // king-queen vs king: the chase mulligans twice into the ace natural
    const { events, net } = await runScripted(deal, ['M', 'M']);
    expect(count(events, 'mulligan-offer')).toBe(2); // the fifteen landing re-offered the chase
    expect(count(events, 'mulligan')).toBe(2);
    const settle = events.find((e): e is Extract<typeof e, { kind: 'line-settled' }> => e.kind === 'line-settled');
    expect(settle?.outcome).toBe('push'); // the chase achieved the natural — the saved hand pushes
    expect(net).toBe(0);
  });
});

describe('the initial side-bet window (ruled 2026-11-12)', () => {
  const runs = async (deal: number[], script: Action[], staked = false, promoId: 'mulligan-1' | 'mulligan-2' = 'mulligan-1') => {
    let plays = 0;
    const events: import('../src/core/resolver.ts').RoundEvent[] = [];
    const shoe = makeShoe(BJ(), 42);
    frontLoad(shoe, deal);
    const result = await playRound({
      ruleset: BJ(),
      shoe,
      strategy: strat(() => (plays < script.length ? (script[plays++] as Action) : 'S')),
      betUnits: 1,
      unitDollars: 25,
      sideBets: [{ bet: 'over13', stake: 1 }],
      promos: staked ? { lines: [[{ id: promoId, denom: 25 }]], field: [], lostLastHand: false } : undefined,
      events: (e) => events.push(e),
    });
    return { events, net: result.net };
  };
  const side = (events: import('../src/core/resolver.ts').RoundEvent[]) =>
    events.find((e): e is Extract<typeof e, { kind: 'sidebet-settled' }> => e.kind === 'sidebet-settled');

  // the deal order is [p1, up, p2, hole, ...draws] — the felt's interleaving
  it('a first-pause mulligan re-makes the pair before the side bets settle — the over 13 is saved', async () => {
    const deal = [c(7, SPADES), c(5, DIAMONDS), c(3, HEARTS), c(12, CLUBS), c(9, SPADES), c(2, SPADES), c(2, HEARTS)]; // 8-4 (12) vs six: the mulligan pulls the ten — 18
    const { events } = await runs(deal, ['M', 'S'], true);
    const s = side(events);
    expect(s?.won).toBe(true); // the re-made pair settles the wager, not the dealt one
    expect(s?.net).toBe(1);
    const mulliganAt = events.findIndex((e) => e.kind === 'mulligan');
    const settleAt = events.findIndex((e) => e.kind === 'sidebet-settled');
    const decisionAt = events.findIndex((e) => e.kind === 'decision');
    expect(mulliganAt).toBeGreaterThanOrEqual(0);
    expect(settleAt).toBeGreaterThan(mulliganAt); // the group waited for the pause to close
    expect(settleAt).toBeLessThan(decisionAt); // the momentum law: the sides beat the first decision
  });

  it('no mulligan staked — the sides resolve on the dealt pair before the first decision', async () => {
    const deal = [c(7, SPADES), c(5, DIAMONDS), c(3, HEARTS), c(12, CLUBS), c(9, SPADES), c(2, SPADES), c(2, HEARTS)]; // 8-4 (12) vs six: the hit draws the ten instead
    const { events } = await runs(deal, ['H']);
    const s = side(events);
    expect(s?.won).toBe(false); // the dealt 12 was final — the hit can no longer save the wager
    const settleAt = events.findIndex((e) => e.kind === 'sidebet-settled');
    const decisionAt = events.findIndex((e) => e.kind === 'decision');
    const hitAt = events.findIndex((e) => e.kind === 'card' && (e as { role?: string }).role === 'hit');
    expect(settleAt).toBeLessThan(decisionAt); // the beat lands before the bar ever arms
    expect(settleAt).toBeLessThan(hitAt); // and no settle sits between the press and its card
  });

  it('a natural settles its sides at the beat — before the blackjack pay', async () => {
    const deal = [c(0, SPADES), c(5, DIAMONDS), c(9, HEARTS), c(12, CLUBS)]; // ace-ten vs six: the natural pays, the side settles on the dealt pair
    const { events, net } = await runs(deal, []);
    const s = side(events);
    expect(s?.won).toBe(false); // aces count one — A+ten is 11, under the line; the settle itself is the law
    expect(net).toBe(0.5); // the natural's +1.5 minus the lost side stake
    const settleAt = events.findIndex((e) => e.kind === 'sidebet-settled');
    const bjAt = events.findIndex((e) => e.kind === 'line-settled');
    expect(settleAt).toBeLessThan(bjAt); // the beat precedes the natural's settlement
  });

  it('the chase window holds on the dealer natural — the mulligan re-makes the pair before the settle', async () => {
    const deal = [c(7, SPADES), c(0, DIAMONDS), c(3, HEARTS), c(9, CLUBS), c(9, SPADES), c(2, SPADES), c(2, HEARTS)]; // 8-4 vs ace: the chase pulls the ten into 18, the hole tens the dealer
    const { events } = await runs(deal, ['M'], true);
    const s = side(events);
    expect(s?.won).toBe(true); // the chase's re-made pair settles the wager
    expect(events.filter((e) => e.kind === 'sidebet-settled').length).toBe(1); // one initial settle, after the chase
  });

  it('the pause re-makes a natural — the mulligan-made 21 pays as a blackjack', async () => {
    const deal = [c(12, SPADES), c(5, DIAMONDS), c(4, HEARTS), c(12, CLUBS), c(0, HEARTS)]; // king-four (14) vs six: the pause mulligan pulls the ace — a re-rated natural
    const { events, net } = await runs(deal, ['M'], true);
    const settle = events.find((e): e is Extract<typeof e, { kind: 'line-settled' }> => e.kind === 'line-settled');
    expect(settle?.outcome).toBe('blackjack'); // the re-made pair re-rated into the natural branch
    expect(net).toBe(0.5); // +1.5 natural, -1 over 13 (king-ace is 11, under the line)
    expect(events.filter((e) => e.kind === 'mulligan-offer').length).toBe(1); // a 21 resolves — nothing to improve
  });

  it('Mulligan II re-offers at the pause — every landing loops while uses remain', async () => {
    const deal = [c(7, SPADES), c(5, DIAMONDS), c(3, HEARTS), c(12, CLUBS), c(9, SPADES)]; // 8-4 (12) vs six: the mulligan pulls the ten into 18
    const { events } = await runs(deal, ['M', 'S'], true, 'mulligan-2');
    const settleAt = events.findIndex((e) => e.kind === 'sidebet-settled');
    const offers = events.filter((e, i) => e.kind === 'mulligan-offer' && i < settleAt).length;
    expect(offers).toBe(2); // the living 18 rehit re-offered the second use at the same pause
    const s = side(events);
    expect(s?.won).toBe(true); // the sides settle on the re-made 18 — the saved wager
    expect(s?.net).toBe(1);
  });
});
