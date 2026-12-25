/**
 * Shoe (S12 MODULE Shoe): queue + cut card + known-removal + CSM recycle.
 * Dealing does NOT update the count — exposure events do; the caller (HandResolver)
 * owns when cards become "seen" (the hole card stays uncounted until revealed).
 */
import { buildDeck, cardRankIdx, isTenValue } from './card.ts';
import type { RngFn } from './rng.ts';
import { CountEngine, tagTable, type CountSystem } from './count.ts';
import type { Ruleset } from './rules.ts';

/** The dealt shoe: Fisher-Yates queue, cut card, count engine, CSM recycle; testing helpers included. */
export class Shoe {
  cards: number[];
  /** the live card count — forceTc shrinks it (the forced-count option) */
  total: number;
  protected pos = 0;
  private readonly rng: RngFn;
  readonly count: CountEngine;
  protected readonly ruleset: Ruleset;
  /** the pen mark in cards — recomputed by forceTc when the shoe shrinks */
  cutIndex: number;
  /** cards removed from play by known-removal (Hot Hand / Cold Deck, later stages) */
  protected deadCards = 0;
  /** the session's stacked Deep Pen (ruled 2026-11-12): pct riding every shuffle until a session boundary */
  private sessionPen = 0;
  /** the cards forceTc removed from play — known removals that survive every shuffle and rebuild */
  private forcedRemovals: number[] = [];
  readonly discards: number[] = [];

  constructor(ruleset: Ruleset, rng: RngFn) {
    this.ruleset = ruleset;
    this.rng = rng;
    const deck = buildDeck(ruleset.csm?.decks ?? ruleset.decks, ruleset.spanish);
    this.cards = deck.slice();
    this.total = deck.length;
    const system: CountSystem =
      ruleset.countSystem === 'monkey' ? 'monkey' : ruleset.countSystem === 'hilo' ? 'hilo' : 'none';
    this.count = new CountEngine(system, this.total, ruleset.spanish);
    this.cutIndex = ruleset.csm ? this.total : Math.floor(this.total * ruleset.pen); // the machine never cuts
    this.shuffle();
  }

  /** Fisher-Yates over the full shoe; resets count to fresh-shoe state, then re-sees any forced removals — a forced opening survives its own shuffle. */
  shuffle(): void {
    const a = this.cards;
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      const tmp = a[i] as number;
      a[i] = a[j] as number;
      a[j] = tmp;
    }
    this.pos = 0;
    this.deadCards = 0;
    this.discards.length = 0;
    // a shuffle keeps the session's Deep Pen (ruled 2026-11-12): the ramp rides across shoes until a session boundary
    this.cutIndex = this.ruleset.csm ? this.total : Math.min(this.total, Math.floor(this.cards.length * this.ruleset.pen) + Math.floor(this.cards.length * this.sessionPen));
    this.count.reset();
    if (this.forcedRemovals.length > 0) this.count.expose(...this.forcedRemovals);
  }

  /** The player's cut (spec E15): cards in front of `at` move to the back, in order — the card at `at` deals first. Pen (cutIndex) is the house's: unchanged. Fresh shoe only; clamped to 10-90%. */
  cut(at: number): void {
    if (this.pos !== 0) throw new Error('cut is a fresh-shoe act');
    const lo = Math.floor(this.cards.length * 0.1);
    const hi = Math.ceil(this.cards.length * 0.9);
    const a = Math.min(hi, Math.max(lo, Math.round(at)));
    const front = this.cards.splice(0, a);
    this.cards.push(...front);
  }

  /** Force the shoe's opening floored TC: removes tagged cards from the shuffled queue, counted as seen and remembered — the removals survive every shuffle and rebuild (S12). Deterministic — the queue order is the rng. Monkey aces carry −2 (ruled 2026-10-30). */
  forceTc(tc: number): void {
    if (tc === 0 || this.pos !== 0) return;
    const system = this.ruleset.countSystem === 'monkey' ? 'monkey' : 'hilo';
    const tags = tagTable(system);
    const want = tc > 0 ? 1 : -1;
    for (let guard = this.cards.length * 2; guard > 0; guard--) {
      if (this.count.trueCount() === tc) return;
      if ((tc > 0 && this.count.trueCount() > tc) || (tc < 0 && this.count.trueCount() < tc)) return;
      const idx = this.cards.findIndex((c) => Math.sign(tags[cardRankIdx(c)]) === want);
      if (idx < 0) return; // availability cap — the shoe cannot reach deeper
      const removed = this.cards.splice(idx, 1)[0] as number;
      this.total -= 1;
      this.cutIndex = Math.floor(this.cards.length * this.ruleset.pen);
      this.count.knownRemoval(removed);
      this.forcedRemovals.push(removed);
    }
  }

  /** Pop the next card (reshuffles first if a deep-split round exhausts the shoe — ~1e-8/round). */
  deal(): number {
    if (this.pos >= this.cards.length - this.deadCards) {
      // freak deep-split round exhausted the shoe: reshuffle and continue.
      // Expected ~1e-8/round; counted so sims can report it.
      this.exhaustionEvents++;
      this.shuffle();
    }
    const c = this.cards[this.pos] as number;
    this.pos++;
    return c;
  }

  exhaustionEvents = 0;

  /** Vegas mid-hand exhaustion: rebuild the queue from the full deck minus the live cards and the forced removals (discards return, table cards stay out), seeded shuffle, then the player's cut rotation; the count re-derives to exactly the seen set, forced removals included. */
  reconstruct(live: readonly number[], seen: readonly number[], at: number): void {
    this.exhaustionEvents++;
    const liveCount = new Map<number, number>();
    for (const c of live) liveCount.set(c, (liveCount.get(c) ?? 0) + 1);
    for (const c of this.forcedRemovals) liveCount.set(c, (liveCount.get(c) ?? 0) + 1);
    const rebuilt: number[] = [];
    for (const c of buildDeck(this.ruleset.decks, this.ruleset.spanish)) {
      const n = liveCount.get(c) ?? 0;
      if (n > 0) liveCount.set(c, n - 1);
      else rebuilt.push(c);
    }
    this.cards = rebuilt;
    this.shuffle(); // the promised seeded shuffle — an exhausted shoe resumes in a fresh order, never the canonical one (the operator's report, 2026-11-07)
    this.pos = 0;
    this.deadCards = 0;
    this.discards.length = 0;
    this.count.reset();
    if (this.forcedRemovals.length > 0) this.count.expose(...this.forcedRemovals);
    if (seen.length > 0) this.count.expose(...seen);
    this.cut(at); // the player's rotation — clamped to 10–90% per E15
  }

  /** Deal a specific card (testing): swaps the wanted card to the front. */
  dealSpecific(card: number): number {
    for (let i = this.pos; i < this.cards.length - this.deadCards; i++) {
      if (this.cards[i] === card) {
        const tmp = this.cards[this.pos] as number;
        this.cards[this.pos] = card;
        this.cards[i] = tmp;
        return this.deal();
      }
    }
    throw new Error(`card ${card} not available in shoe`);
  }

  /** Deal the next card of a given rank (testing only). */
  dealRank(rankIdx: number): number {
    for (let i = this.pos; i < this.cards.length - this.deadCards; i++) {
      if (cardRankIdx(this.cards[i] as number) === rankIdx) {
        const tmp = this.cards[this.pos] as number;
        this.cards[this.pos] = this.cards[i] as number;
        this.cards[i] = tmp;
        return this.deal();
      }
    }
    throw new Error(`rank ${rankIdx} not available in shoe`);
  }

  /** Deal the next ten-value card (testing only). */
  dealTenValue(): number {
    for (let i = this.pos; i < this.cards.length - this.deadCards; i++) {
      if (isTenValue(this.cards[i] as number)) {
        const tmp = this.cards[this.pos] as number;
        this.cards[this.pos] = this.cards[i] as number;
        this.cards[i] = tmp;
        return this.deal();
      }
    }
    throw new Error('no ten-value card available in shoe');
  }

  /** Cards left in the live queue (total minus dead minus dealt). */
  remaining(): number {
    return this.cards.length - this.deadCards - this.pos;
  }

  /** Cards dealt so far (penetration diagnostics). */
  dealtCount(): number {
    return this.pos;
  }

  /** True when a new round must trigger a shuffle first (cut card is out). The CSM never shuffles at a boundary — its refills ride the hand counter (ruled 2026-11-07). */
  needsShuffle(): boolean {
    if (this.ruleset.csm) return false;
    return this.pos >= this.cutIndex;
  }

  /** Deep Pen's ramp — session-based (ruled 2026-11-12): the cut slides now and the ramp rides every shuffle of this sitting; only a session boundary resets it. */
  deepen(pct: number): void {
    if (this.ruleset.csm) return; // the machine never cuts — its ramp lives in the return window
    this.sessionPen = Math.min(1 - this.ruleset.pen, this.sessionPen + pct); // the cut never passes the shoe's end
    this.cutIndex = Math.min(this.total, this.cutIndex + Math.floor(this.total * pct));
  }

  /** A session boundary (boot, table change, level change, the bust re-buy — ruled 2026-11-12): the ramp dies with the sitting. */
  resetSessionPen(): void {
    this.sessionPen = 0;
    if (!this.ruleset.csm) this.cutIndex = Math.floor(this.cards.length * this.ruleset.pen);
  }

  /** Stage a finished round's card for the CSM (already counted at exposure) — the card leaves the dealt prefix, so the machine's array never double-counts the tray (ruled 2026-11-07). */
  discard(card: number): void {
    if (this.ruleset.csm) {
      // removeKnown's exact mechanism: shift the whole live region left over the card — the prefix (unstaged dealt)
      // shrinks by one, the array's dead tail grows by one, and the tray becomes the card's only home (ruled 2026-11-07)
      const hi = this.cards.length - this.deadCards;
      for (let i = 0; i < this.pos; i++) {
        if (this.cards[i] === card) {
          for (let j = i; j < hi - 1; j++) this.cards[j] = this.cards[j + 1] as number;
          this.pos -= 1;
          this.deadCards += 1;
          this.discards.push(card);
          return;
        }
      }
      return; // not in the dealt prefix — already staged; never duplicate into the tray
    }
    this.discards.push(card);
  }

  /** Re-live discarded cards — the post-finish resume's tray inversion (the standing-window rework): the anchor's cards leave the tray and rejoin the dealt prefix; the tray keeps only the window's discards. The prefix's internal order is not load-bearing — the count is the seen-set (pinned 2026-12-23). */
  reclaim(cards: readonly number[]): void {
    for (const card of cards) {
      const at = this.discards.indexOf(card);
      if (at >= 0) this.discards.splice(at, 1);
      if (this.ruleset.csm) {
        // the staging's inverse: the card rejoins the dealt prefix at its end — pos grows back, the dead tail shrinks
        this.cards.splice(this.pos, 0, card);
        this.pos += 1;
        this.deadCards -= 1;
      }
    }
  }

  /** Known removal (S12): pull `n` low/high cards, each at random within the next `windowSize` deals — the forced-removal law (ruled 2026-11-10); earliest-first retired with the harness that produced it. */
  removeKnown(n: number, klass: 'low' | 'high', windowSize = 20): number[] {
    const removed: number[] = [];
    const isKind = (c: number): boolean => {
      const r = cardRankIdx(c);
      return klass === 'low' ? r >= 1 && r <= 5 : isTenValue(c) || r === 0;
    };
    for (let k = 0; k < n; k++) {
      const picks: number[] = [];
      const end = Math.min(this.pos + windowSize, this.cards.length - this.deadCards);
      for (let i = this.pos; i < end; i++) {
        if (isKind(this.cards[i] as number)) picks.push(i);
      }
      if (picks.length === 0) break; // the window ran dry — the law takes what exists
      const at = picks[Math.floor(this.rng() * picks.length)] as number;
      removed.push(this.cards[at] as number);
      // shift the live queue left over the removed card — the window refills from behind
      const hi = this.cards.length - this.deadCards;
      for (let j = at; j < hi - 1; j++) {
        this.cards[j] = this.cards[j + 1] as number;
      }
      this.deadCards++;
    }
    for (const c of removed) this.count.knownRemoval(c);
    if (this.ruleset.csm) this.discards.push(...removed); // the burn lands in the tray at a CSM — out of the machine, counted, back at the refill (ruled 2026-11-07)
    return removed;
  }

  /** Perfect Prediction (E6, ruled 2026-11-10): the forced-draw law — a random ten from the top 20, else the next ten at 21+, else the tray recycles and the search runs again; the hole swaps for it, composition conserved. */
  swapForPrediction(hole: number): number {
    let idx = this.pickForced(isTenValue, 20);
    if (idx === undefined && this.discards.length > 0) {
      // the tray shuffles into the deck — the recycled cards re-enter at the mouth, already counted from their first exposure
      const recycled = [...this.discards];
      this.discards.length = 0;
      for (let i = recycled.length - 1; i > 0; i--) {
        const j = Math.floor(this.rng() * (i + 1));
        const tmp = recycled[i] as number;
        recycled[i] = recycled[j] as number;
        recycled[j] = tmp;
      }
      this.cards.splice(this.pos, 0, ...recycled);
      idx = this.pickForced(isTenValue, 20);
    }
    if (idx === undefined) return hole; // no ten-value anywhere — the law degrades to a no-op
    const replacement = this.cards[idx] as number;
    this.cards[idx] = hole;
    return replacement;
  }

  /** The forced-draw law's picker (ruled 2026-11-10): one match at random within the next `window` deals; past the window, the next match; undefined when none exist. */
  private pickForced(match: (c: number) => boolean, window: number): number | undefined {
    const picks: number[] = [];
    const end = Math.min(this.pos + window, this.cards.length - this.deadCards);
    for (let i = this.pos; i < end; i++) {
      if (match(this.cards[i] as number)) picks.push(i);
    }
    if (picks.length > 0) return picks[Math.floor(this.rng() * picks.length)];
    for (let i = end; i < this.cards.length - this.deadCards; i++) {
      if (match(this.cards[i] as number)) return i;
    }
    return undefined;
  }

  /** The queue's next card without dealing it (Psychic's sight); undefined past the live region. */
  nextCard(): number | undefined {
    if (this.remaining() <= 0) return undefined;
    return this.cards[this.pos];
  }

  /** CSM recycle (S12, the refill law of 2026-11-07): the machine reshuffles EVERYTHING — the dealt prefix, the undealt, known removals, and the staged discards all rejoin unknown; the count resets to zero. */
  recycleDiscards(): void {
    if (this.pos === 0 && this.deadCards === 0 && this.discards.length === 0) return;
    const queue: number[] = [];
    const live = this.cards.length - this.deadCards;
    for (let i = 0; i < live; i++) queue.push(this.cards[i] as number);
    for (const c of this.discards) queue.push(c);
    for (let i = queue.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      const tmp = queue[i] as number;
      queue[i] = queue[j] as number;
      queue[j] = tmp;
    }
    this.cards = queue;
    this.pos = 0;
    this.deadCards = 0;
    this.discards.length = 0;
    this.count.reset();
    if (this.forcedRemovals.length > 0) this.count.expose(...this.forcedRemovals);
  }
}
