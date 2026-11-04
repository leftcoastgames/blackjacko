/**
 * The credits law's contract: the registry maps ids to the four lines, the
 * manifest's DeckCredit becomes a creditable, and the director holds one
 * slot — a fire into a held slot drops unlogged and stays eligible, the
 * winner logs at fire-time, a seen id never re-fires, and the slot frees
 * only after the out-fade.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { LOWER_THIRD } from "../src/config.ts";
import { creditableFromDeck, CreditRegistry, type Creditable } from "../src/ui/credits/registry.ts";
import { CreditsDirector, type CreditPresenter } from "../src/ui/credits/director.ts";
import { deckFromManifest } from "../src/ui/decks/deck.ts";
import type { CreditsStore } from "../src/ui/credits/store.ts";

const DECK_MANIFEST = {
  id: "english",
  name: "English Pattern (PLUS)",
  credit: { name: "English Pattern playing Cards", author: "Loren Osborn", license: "CC0", source: "via Wikimedia Commons" },
  page: { width: 361.5, height: 541.5 },
  aspect: 1.5,
  faces: { "0": "as.svg" },
  backs: ["blue_back.svg"],
};

const A: Creditable = { id: "deck:english", kind: "deck", name: "A", author: "a", license: "CC0", source: "s" };
const B: Creditable = { id: "song:one", kind: "song", name: "B", author: "b", license: "CC-BY 4.0", source: "s" };

/** An injected store over a set — the seam the felt backs with localStorage. */
function mapStore(): CreditsStore {
  const seen = new Set<string>();
  return {
    read: () => [...seen],
    write: (ids) => {
      seen.clear();
      for (const id of ids) seen.add(id);
    },
  };
}

/** A director over a recording presenter and a fresh store. */
function harness() {
  const registry = new CreditRegistry();
  const shown: Creditable[] = [];
  const presenter: CreditPresenter = { show: (c) => shown.push(c), hide: vi.fn() };
  const director = new CreditsDirector(registry, mapStore(), presenter);
  return { registry, director, shown, presenter };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("the registry", () => {
  it("maps ids to creditables", () => {
    const r = new CreditRegistry();
    r.register(A);
    expect(r.get("deck:english")).toEqual(A);
    expect(r.get("song:one")).toBeUndefined();
    expect(r.all()).toEqual([A]);
  });

  it("the deck manifest's credit becomes deck:<deck id>", () => {
    const deck = deckFromManifest("assets/decks/english", DECK_MANIFEST);
    const c = creditableFromDeck(deck);
    expect(c.id).toBe("deck:english");
    expect(c.kind).toBe("deck");
    expect(c.name).toBe("English Pattern playing Cards");
    expect(c.author).toBe("Loren Osborn");
    expect(c.license).toBe("CC0");
    expect(c.source).toBe("via Wikimedia Commons");
  });
});

describe("the director's collision law", () => {
  it("a free slot and an unseen id fires, shows, and logs at fire-time", () => {
    const h = harness();
    h.registry.register(A);
    expect(h.director.fire("deck:english")).toBe(true);
    expect(h.shown).toEqual([A]);
    expect(h.director.seen("deck:english")).toBe(true);
  });

  it("a fire into a held slot drops unlogged and stays eligible for its next trigger", () => {
    const h = harness();
    h.registry.register(A);
    h.registry.register(B);
    expect(h.director.fire("deck:english")).toBe(true);
    expect(h.director.fire("song:one")).toBe(false);
    expect(h.director.seen("song:one")).toBe(false);
    // the hold runs in+hold, then the fade-out — still held through it
    vi.advanceTimersByTime(LOWER_THIRD.inMs + LOWER_THIRD.holdMs);
    expect(h.presenter.hide).toHaveBeenCalledTimes(1);
    expect(h.director.fire("song:one")).toBe(false);
    vi.advanceTimersByTime(LOWER_THIRD.outMs);
    // the slot is free; the dropped credit fires on its next natural trigger
    expect(h.director.fire("song:one")).toBe(true);
    expect(h.director.seen("song:one")).toBe(true);
  });

  it("a seen id never fires again", () => {
    const h = harness();
    h.registry.register(A);
    h.director.fire("deck:english");
    vi.advanceTimersByTime(LOWER_THIRD.inMs + LOWER_THIRD.holdMs + LOWER_THIRD.outMs);
    expect(h.director.fire("deck:english")).toBe(false);
    expect(h.shown).toHaveLength(1);
  });

  it("an unknown id is a quiet no-op", () => {
    const h = harness();
    expect(h.director.fire("song:missing")).toBe(false);
    expect(h.shown).toEqual([]);
  });

  it("destroy releases the slot and clears the timers", () => {
    const h = harness();
    h.registry.register(A);
    h.registry.register(B);
    h.director.fire("deck:english");
    h.director.destroy();
    expect(h.director.fire("song:one")).toBe(true);
  });
});
