/**
 * The studio's shoe: every deal consults the director's script first — a
 * pinned card swaps to the front of the live queue so composition and count
 * stay honest; wildcards and a spent script fall through to natural deals.
 */

import { cardName, cardRankIdx, cardValue, deckSize } from "../core/card.ts";
import { tagTable } from "../core/count.ts";
import type { RngFn } from "../core/rng.ts";
import type { Ruleset } from "../core/rules.ts";
import { Shoe } from "../core/shoe.ts";
import { WILDCARD } from "./take.ts";

/** A count stage served by the script: restage the live shoe so the upcoming hand's first decision prompt reads exactly `tc` floored. `exposed` are the hand's p1/up/p2 bytes (visible at the prompt); `reserved` are every still-pinned card the script is owed. */
export interface StageRequest {
  tc: number;
  exposed: readonly number[];
  reserved: readonly number[];
}

/** The director surface the shoe needs: the next scripted slot, if any. */
export interface ScriptSource {
  /** the next slot: a pinned card byte, "natural" (a don't-care slot), or undefined (script exhausted or absent) */
  takeCard(): number | "natural" | undefined;
  /** the count stage for the slot about to be served, if this hand stages one — consulted before every deal */
  takeStage?(): StageRequest | undefined;
}

/** The scripted shoe: a Shoe that obeys the take, deal by deal. */
export class ScriptedShoe extends Shoe {
  constructor(
    ruleset: Ruleset,
    rng: RngFn,
    private readonly script?: ScriptSource,
  ) {
    super(ruleset, rng);
  }

  /** One deal: the script's count stage first (between hands), then the script's next pinned card when armed, else the natural shuffle. */
  override deal(): number {
    const stage = this.script?.takeStage?.();
    if (stage) this.restageTcForDecision(stage.tc, stage.exposed, stage.reserved);
    const want = this.script?.takeCard();
    if (want === undefined || want === "natural") return super.deal();
    return this.dealPrefer(want);
  }

  /** The studio's forced opening TC — Shoe.forceTc's law, but reserved (script-pinned) cards are never removal candidates. */
  forceTcExcluding(tc: number, reserved: readonly number[]): void {
    // the take's cards must still be in the shoe when their slots come up
    if (tc === 0 || this.pos !== 0) return;
    const hold = new Set(reserved);
    const system = this.ruleset.countSystem === "monkey" ? "monkey" : "hilo";
    const tags = tagTable(system);
    const want = tc > 0 ? 1 : -1;
    for (let guard = this.cards.length * 2; guard > 0; guard--) {
      if (this.count.trueCount() === tc) return;
      if ((tc > 0 && this.count.trueCount() > tc) || (tc < 0 && this.count.trueCount() < tc)) return;
      const idx = this.cards.findIndex((c) => Math.sign(tags[cardRankIdx(c)]) === want && !hold.has(c));
      if (idx < 0) return; // availability cap — the shoe cannot reach deeper
      const removed = this.cards.splice(idx, 1)[0] as number;
      this.total -= 1;
      this.cutIndex = Math.floor(this.cards.length * this.ruleset.pen);
      this.count.knownRemoval(removed);
    }
  }

  /** The per-hand count stage: unseen cards leave play until this hand's first decision prompt reads exactly `tc` floored. */
  restageTcForDecision(tc: number, exposed: readonly number[], reserved: readonly number[]): void {
    // the prompt sees p1, the upcard, and p2 (never the hole), so the target
    // measures those three cards' tags over three cards' worth of deck;
    // removals follow the mid-shoe law, skip reserved cards, and stop at the
    // target or the first overshoot — the availability cap is loud only in
    // the dry-run's assertion
    const system = this.ruleset.countSystem === "monkey" ? "monkey" : "hilo";
    const tags = tagTable(system);
    const perDeck = deckSize(this.ruleset.spanish);
    const delta = exposed.reduce((a, c) => a + tags[cardRankIdx(c)], 0);
    // the count at the prompt: the three opening cards exposed, the hole still hidden
    const decisionTc = (): number => {
      const remCards = this.count.decksRemaining() * perDeck - exposed.length;
      return Math.floor((this.count.runningCount() + delta) / Math.max(remCards / perDeck, 0.5));
    };
    const raising = decisionTc() < tc;
    const hold = new Set(reserved);
    for (let guard = this.cards.length * 2; guard > 0; guard--) {
      const cur = decisionTc();
      if (cur === tc) return;
      if (raising && cur > tc) return; // floored overshoot lands past the target — good enough
      if (!raising && cur < tc) return;
      const idx = this.findRemovable(raising ? 1 : -1, hold);
      if (idx < 0) return; // availability cap — the shoe cannot reach deeper
      this.count.knownRemoval(this.excise(idx));
    }
  }

  /** The first live-region card whose tag sign moves the count the wanted way, skipping reserved cards. */
  private findRemovable(want: number, hold: Set<number>): number {
    const tags = tagTable(this.ruleset.countSystem === "monkey" ? "monkey" : "hilo");
    for (let i = this.pos; i < this.cards.length - this.deadCards; i++) {
      const c = this.cards[i] as number;
      if (!hold.has(c) && Math.sign(tags[cardRankIdx(c)]) === want) return i;
    }
    return -1;
  }

  /** The mid-shoe removal law (removeKnown's): shift the live queue left over the card, deadCards grows. */
  private excise(idx: number): number {
    const removed = this.cards[idx] as number;
    for (let j = idx; j < this.cards.length - this.deadCards - 1; j++) {
      this.cards[j] = this.cards[j + 1] as number;
    }
    this.deadCards += 1;
    return removed;
  }

  /** Deal the wanted card, degrading exact → rank → value → natural, warning on every miss. */
  private dealPrefer(want: number): number {
    let idx = this.findRemaining((c) => c === want);
    if (idx >= 0) {
      this.swapToFront(idx);
      return super.deal();
    }
    idx = this.findRemaining((c) => cardRankIdx(c) === cardRankIdx(want));
    if (idx >= 0) {
      const sub = this.cards[idx] as number;
      this.warnSubstitution(want, sub);
      this.swapToFront(idx);
      return super.deal();
    }
    idx = this.findRemaining((c) => cardValue(c) === cardValue(want));
    if (idx >= 0) {
      const sub = this.cards[idx] as number;
      this.warnSubstitution(want, sub);
      this.swapToFront(idx);
      return super.deal();
    }
    this.warnSubstitution(want, undefined);
    return super.deal();
  }

  /** The first live-queue index whose card matches, or -1. */
  private findRemaining(pred: (c: number) => boolean): number {
    for (let i = this.pos; i < this.cards.length - this.deadCards; i++) {
      if (pred(this.cards[i] as number)) return i;
    }
    return -1;
  }

  /** The dealSpecific law: bring the found card to the front of the live queue. */
  private swapToFront(idx: number): void {
    const tmp = this.cards[this.pos] as number;
    this.cards[this.pos] = this.cards[idx] as number;
    this.cards[idx] = tmp;
  }

  /** The console line a degraded slot leaves behind. */
  private warnSubstitution(want: number, sub: number | undefined): void {
    const got = sub === undefined ? "the natural next card" : cardName(sub);
    console.warn(`[studio] scripted card ${cardName(want)} is out of the shoe — dealing ${got} instead.`);
  }
}

/** Re-export for the felt's instanceof check — keeps the studio imports one-deep. */
export { WILDCARD };
