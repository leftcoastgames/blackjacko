/**
 * The CSM's core laws (ruled 2026-11-07): the machine holds its own decks, never
 * shuffles at a boundary, refills on the hand counter or when dry, and the count
 * returns to unknown at every refill — Hot Hand's tray included.
 */
import { describe, expect, it } from "vitest";
import { blackjackRuleset } from "../src/core/rules.ts";
import { Shoe } from "../src/core/shoe.ts";
import { mulberry32 } from "../src/core/rng.ts";

const csmRules = blackjackRuleset({ decks: 6, csm: { decks: 4, refillEvery: 3 } });

describe("the CSM machine", () => {
  it("builds to the machine's four decks and never asks for a shuffle", () => {
    const shoe = new Shoe(csmRules, mulberry32(1));
    expect(shoe.cards.length).toBe(208);
    expect(shoe.needsShuffle()).toBe(false);
  });

  it("the refill resets the count to zero and reshuffles the whole machine — the dealt prefix rejoins", () => {
    const shoe = new Shoe(csmRules, mulberry32(2));
    for (let i = 0; i < 6; i++) {
      const c = shoe.deal();
      shoe.count.expose(c);
      shoe.discard(c);
    }
    shoe.count.expose(shoe.deal()); // an exposed card whose staging slipped — the refill forgives everything
    expect(shoe.count.trueCount()).not.toBe(0);
    shoe.recycleDiscards();
    expect(shoe.count.trueCount()).toBe(0);
    expect(shoe.remaining()).toBe(208); // the machine is whole — the dealt prefix rejoined
    expect(shoe.discards.length).toBe(0);
  });

  it("Hot Hand's removals sit in the tray and rejoin at the refill", () => {
    const shoe = new Shoe(csmRules, mulberry32(3));
    const removed = shoe.removeKnown(3, "low");
    expect(removed.length).toBe(3);
    expect(shoe.discards).toEqual(removed);
    shoe.recycleDiscards();
    expect(shoe.remaining()).toBe(208);
    expect(shoe.count.trueCount()).toBe(0);
  });

  it("the machine runs dry under a long Deep Pen window and the refill fires anyway", () => {
    const shoe = new Shoe(csmRules, mulberry32(4));
    let dealt = 0;
    while (shoe.remaining() > 0 && dealt < 600) {
      shoe.deal();
      dealt += 1;
    }
    expect(shoe.remaining()).toBe(0); // the machine is dry — the natural cap (ruled 2026-11-07)
    shoe.recycleDiscards();
    expect(shoe.remaining()).toBe(208);
    expect(shoe.count.trueCount()).toBe(0);
  });

  it("deterministic under a seed — the same seed deals the same first hand", () => {
    const a = new Shoe(csmRules, mulberry32(7));
    const b = new Shoe(csmRules, mulberry32(7));
    expect([a.deal(), a.deal(), a.deal()]).toEqual([b.deal(), b.deal(), b.deal()]);
  });
});
