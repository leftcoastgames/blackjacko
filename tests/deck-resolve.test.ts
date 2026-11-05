/**
 * The deck resolution law's contract: the roster's integrity, the Easy to
 * Read override rewriting fixed picks from every path, the random draw's
 * narrowed candidates, and the config defaults the felt boots with.
 */
import { describe, it, expect } from "vitest";
import { COREYS_DEFAULT } from "../src/ui/table/table.ts";
import { deckOf, etrEntries, randomCandidates, resolveFixedDeck, rosterDecks } from "../src/ui/decks/roster.ts";

describe("the roster", () => {
  it("holds the nine-deck roster, english first", () => {
    const decks = rosterDecks();
    expect(decks).toHaveLength(9);
    expect(decks[0]!.id).toBe("english");
    expect(new Set(decks.map((d) => d.id)).size).toBe(9);
  });

  it("the Easy to Read sublist is the kenney-small pilot", () => {
    expect(etrEntries().map((d) => d.id)).toEqual(["kenney-small"]);
  });

  it("deckOf builds decks with the roster's flags", () => {
    const small = deckOf(etrEntries()[0]!);
    expect(small.pixel).toBe(true);
    expect(small.easyToRead).toBe(true);
    expect(small.aspect).toBe(1);
  });
});

describe("resolveFixedDeck", () => {
  it("resolves a known id untouched while Easy to Read is off", () => {
    const r = resolveFixedDeck("kenney-medium", false);
    expect(r.entry.id).toBe("kenney-medium");
    expect(r.overridden).toBe(false);
  });

  it("rewrites a non-sublist pick to the sublist's head while Easy to Read is on", () => {
    const r = resolveFixedDeck("kenney-medium", true);
    expect(r.entry.id).toBe("kenney-small");
    expect(r.overridden).toBe(true);
  });

  it("keeps a sublist pick while Easy to Read is on", () => {
    const r = resolveFixedDeck("kenney-small", true);
    expect(r.entry.id).toBe("kenney-small");
    expect(r.overridden).toBe(false);
  });

  it("coerces unknown ids (stale saves) through the same law", () => {
    const off = resolveFixedDeck("deleted-deck", false);
    expect(off.entry.id).toBe("english");
    expect(off.overridden).toBe(true);
    const on = resolveFixedDeck("deleted-deck", true);
    expect(on.entry.id).toBe("kenney-small");
    expect(on.overridden).toBe(true);
  });
});

describe("randomCandidates", () => {
  it("offers the whole roster while Easy to Read is off", () => {
    expect(randomCandidates(false).map((d) => d.id)).toEqual(rosterDecks().map((d) => d.id));
  });

  it("narrows to the sublist while Easy to Read is on", () => {
    expect(randomCandidates(true).map((d) => d.id)).toEqual(["kenney-small"]);
  });
});

describe("the table defaults", () => {
  it("boot english, fixed, with Easy to Read off", () => {
    expect(COREYS_DEFAULT.deckId).toBe("english");
    expect(COREYS_DEFAULT.deckMode).toBe("fixed");
    expect(COREYS_DEFAULT.easyToRead).toBe(false);
  });
});
