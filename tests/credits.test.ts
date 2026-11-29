/**
 * The credits law's contract: the registry maps ids to the four lines, the
 * manifest's DeckCredit becomes a creditable, and the director holds one
 * slot — a fire into a held slot drops unlogged and stays eligible, the
 * winner logs at fire-time, a seen id never re-fires, and the slot frees
 * only after the out-fade.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { LOWER_THIRD, CREDIT_COOLDOWN_MS } from "../src/config.ts";
import { creditableFromDeck, CreditRegistry, creditLines, type Creditable } from "../src/ui/credits/registry.ts";
import { CreditsDirector, type CreditPresenter } from "../src/ui/credits/director.ts";
import { deckFromManifest } from "../src/ui/decks/deck.ts";
import { rosterDecks, deckOf } from "../src/ui/decks/roster.ts";
import { soundscapeCreditables } from "../src/ui/soundscape/credits.ts";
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
    clear: () => seen.clear(),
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

  it("the priority law: songs preempt decks, sounds yield to decks and stay eligible", () => {
    const h = harness();
    h.registry.register(A);
    h.registry.register(B);
    const C: Creditable = { id: "sound:one", kind: "sound", name: "C", author: "c", license: "CC0", source: "s" };
    h.registry.register(C);
    expect(h.director.fire("deck:english")).toBe(true);
    // a sound into the held deck slot yields — dropped unlogged, still eligible
    expect(h.director.fire("sound:one")).toBe(false);
    expect(h.director.seen("sound:one")).toBe(false);
    // a song into the held deck slot preempts — the deck's window ends, the song shows and logs
    expect(h.director.fire("song:one")).toBe(true);
    expect(h.director.seen("song:one")).toBe(true);
    expect(h.presenter.hide).toHaveBeenCalled();
    expect(h.shown.at(-1)).toEqual(B);
    // the deck was logged at its own fire — preemption never un-logs a shown credit
    expect(h.director.fire("deck:english")).toBe(false);
  });

  it("the ambience throttle: sounds show at most once per cooldown", () => {
    const h = harness();
    const C1: Creditable = { id: "sound:one", kind: "sound", name: "C1", author: "c", license: "CC0", source: "s" };
    const C2: Creditable = { id: "sound:two", kind: "sound", name: "C2", author: "c", license: "CC0", source: "s" };
    h.registry.register(C1);
    h.registry.register(C2);
    expect(h.director.fire("sound:one")).toBe(true);
    expect(h.director.fire("sound:two")).toBe(false); // inside the cooldown window
    vi.advanceTimersByTime(CREDIT_COOLDOWN_MS);
    expect(h.director.fire("sound:two")).toBe(true);
    expect(h.shown.at(-1)).toEqual(C2);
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

describe("the credit laws (every creditable the game serves)", () => {
  const CANONICAL = new Set(["CC0 1.0", "CC-BY 4.0", "CC-BY 3.0", "Pixabay Content License", "Mixkit Stock Music Free License", "Public Domain"]);
  const DENIED = ["deleted_user", "deleted user", "unknown", "anonymous", "n/a"];

  /** The registry, populated exactly as the felt populates it at boot. */
  function served(): Creditable[] {
    const reg = new CreditRegistry();
    for (const entry of rosterDecks()) reg.register(creditableFromDeck(deckOf(entry)));
    for (const c of soundscapeCreditables()) reg.register(c);
    reg.register({ id: "asset:kenney-fonts", kind: "asset", name: "Kenney Fonts", author: "Kenney", license: "CC0 1.0", source: "https://kenney.nl" });
    reg.register({ id: "asset:bear-of-california", kind: "asset", name: "Bear of California", author: "State of California (derivative: Fluffy89502)", license: "Public Domain", source: "https://commons.wikimedia.org/wiki/File:Bear_of_California.svg" });
    return reg.all();
  }

  it("every creditable carries four non-empty, whitespace-clean lines", () => {
    const bad = served().filter((c) => creditLines(c).some((l) => l.length === 0 || l !== l.trim()));
    expect(bad.map((c) => c.id)).toEqual([]);
  });

  it("every license sits in the canonical set", () => {
    const off = served().filter((c) => !CANONICAL.has(c.license));
    expect(off.map((c) => `${c.id}: ${c.license}`)).toEqual([]);
  });

  it("no denied tokens appear in any author line", () => {
    const hit = served().filter((c) => DENIED.some((d) => c.author.toLowerCase().includes(d)));
    expect(hit.map((c) => c.id)).toEqual([]);
  });

  it("every source line is a url", () => {
    const bare = served().filter((c) => !/^https?:\/\//.test(c.source));
    expect(bare.map((c) => c.id)).toEqual([]);
  });

  it("creditLines shows the hostname for url sources and raw text otherwise", () => {
    expect(creditLines({ id: "t:t", kind: "asset", name: "n", author: "a", license: "l", source: "https://freesound.org/people/Kodack/sounds/1/" })[3]).toBe("freesound.org");
    expect(creditLines({ id: "t:t", kind: "asset", name: "n", author: "a", license: "l", source: "kenney.nl" })[3]).toBe("kenney.nl");
  });
});

describe("the per-kind cooldown clocks", () => {
  it("each kind throttles its own repetition; kinds never throttle each other", () => {
    const h = harness();
    const D2: Creditable = { id: "deck:kenney", kind: "deck", name: "D2", author: "d", license: "CC0", source: "s" };
    const S2: Creditable = { id: "song:two", kind: "song", name: "S2", author: "b", license: "CC-BY 4.0", source: "s" };
    const SND: Creditable = { id: "sound:one", kind: "sound", name: "SND", author: "c", license: "CC0", source: "s" };
    h.registry.register(A);
    h.registry.register(D2);
    h.registry.register(B);
    h.registry.register(S2);
    h.registry.register(SND);
    // the song wins its slot; the deck is held-out by priority, the sound by its own cooldown
    expect(h.director.fire("song:one")).toBe(true);
    expect(h.director.fire("sound:one")).toBe(false);
    // a different song inside the song clock defers — the song kind throttles its own repetition
    expect(h.director.fire("song:two")).toBe(false);
    // a deck inside the sound's window still fires: kinds never throttle each other
    vi.advanceTimersByTime(CREDIT_COOLDOWN_MS + 1);
    expect(h.director.fire("deck:kenney")).toBe(true);
    // the song's clock has also run out by now — the second song shows on its trigger
    expect(h.director.fire("song:two")).toBe(true);
    expect(h.shown.at(-1)).toEqual(S2);
  });
});
