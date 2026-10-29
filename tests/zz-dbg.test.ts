import { describe, it } from 'vitest';
import { blackjackRuleset } from '../src/core/rules.ts';
import { playRound } from '../src/core/resolver.ts';
import { CountEngine } from '../src/core/count.ts';
import { makeCard, FIVE, NINE, SIX, SEVEN, SPADES, HEARTS, DIAMONDS, CLUBS } from '../src/core/card.ts';
import type { Strategy } from '../src/core/strategy/view.ts';
const c = (r: number, s: number): number => makeCard(r, s);
const CHASE: Strategy = { insurance: () => false, play: (v) => (v.soft ? (v.total < 18 ? 'H' : 'S') : v.total < 17 ? 'H' : 'S') };
class TinyShoe {
  readonly count = new CountEngine('hilo', 52, false);
  readonly cards = Array.from({ length: 52 }, (_, i) => i);
  queue: number[] = [];
  remaining(): number { return this.queue.length; }
  deal(): number { return this.queue.shift() as number; }
  discard(x: number): void { void x; }
  reconstruct(live: readonly number[], seen: readonly number[], at: number): void {
    const full = Array.from({ length: 52 }, (_, i) => i);
    const used = new Map<number, number>();
    for (const x of live) used.set(x, (used.get(x) ?? 0) + 1);
    this.queue = full.filter((x) => { const n = used.get(x) ?? 0; if (n > 0) { used.set(x, n - 1); return false; } return true; });
    if (at > 0) this.queue.push(...this.queue.splice(0, at));
    this.count.reset();
    this.count.expose(...seen);
    console.log('RECON live', JSON.stringify(live), 'seen', JSON.stringify(seen));
  }
}
describe('dbg', () => {
  it('traces', async () => {
    const rules = blackjackRuleset({ decks: 1 });
    const shoe = new TinyShoe();
    shoe.queue = [c(FIVE, SPADES), c(NINE, HEARTS), c(SIX, DIAMONDS), c(SEVEN, CLUBS)];
    const events: import('../src/core/resolver.ts').RoundEvent[] = [];
    await playRound({ ruleset: rules, shoe: shoe as unknown as Parameters<typeof playRound>[0]['shoe'], strategy: CHASE, betUnits: 1, unitDollars: 25, events: (e) => events.push(e), onExhaustion: async () => 0 });
    console.log('EVENTS', JSON.stringify(events.map((e) => ('card' in e ? e.card : e.kind))));
    console.log('FINAL RC', shoe.count.runningCount());
  });
});
