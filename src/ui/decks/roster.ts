/**
 * The deck roster — every generated manifest the game can deal, plus the
 * resolution law: the Easy to Read override rewrites fixed decks to the
 * sublist's head and narrows the random draw, from every path that asks.
 */

/** The Debug tab's live stack-offset overrides — session-only tuning, never persisted. */
const STACK_OVERRIDES = new Map<string, { dx: number; dy: number }>();

/** Apply a tuned stack override for one deck (the Debug tab's live dial). */
export function applyStackOverride(id: string, dx: number, dy: number): void {
  STACK_OVERRIDES.set(id, { dx, dy });
}

/** The override for an id, or undefined when the deck rides its manifest law. */
export function stackOverride(id: string): { dx: number; dy: number } | undefined {
  return STACK_OVERRIDES.get(id);
}

import { deckFromManifest, type Deck, type DeckManifest } from "./deck.ts";
import englishManifest from "./english-manifest.json";
import kenneyLarge from "./kenney-large-manifest.json";
import kenneyMedium from "./kenney-medium-manifest.json";
import kenneySmall from "./kenney-small-manifest.json";

/** One roster entry: the manifest's law plus the dir its art resolves against. */
export interface RosterEntry {
  id: string;
  name: string;
  pixel: boolean;
  easyToRead: boolean;
  dir: string;
  manifest: DeckManifest;
}

const ENTRIES: RosterEntry[] = [
  entry("assets/decks/english", englishManifest as unknown as DeckManifest),
  entry("assets/decks/kenney-small", kenneySmall as unknown as DeckManifest),
  entry("assets/decks/kenney-medium", kenneyMedium as unknown as DeckManifest),
  entry("assets/decks/kenney-large", kenneyLarge as unknown as DeckManifest),
];

/** Fold one manifest into a roster entry. */
function entry(dir: string, m: DeckManifest): RosterEntry {
  return { id: m.id, name: m.name, pixel: m.pixel === true, easyToRead: m.easyToRead === true, dir, manifest: m };
}

/** Every roster deck in roster order — english first, the boot identity. */
export function rosterDecks(): RosterEntry[] {
  return [...ENTRIES];
}

/** The roster entry for an id, or undefined. */
export function rosterEntry(id: string): RosterEntry | undefined {
  return ENTRIES.find((e) => e.id === id);
}

/** The Easy to Read sublist in roster order — the override draws from here. */
export function etrEntries(): RosterEntry[] {
  return ENTRIES.filter((e) => e.easyToRead);
}

/** Build the Deck for a roster entry — the Debug tab's live stack overrides apply over the manifest law. */
export function deckOf(e: RosterEntry): Deck {
  const deck = deckFromManifest(e.dir, e.manifest);
  const o = stackOverride(e.id);
  if (o) {
    deck.stackDX = o.dx;
    deck.stackDY = o.dy;
  }
  return deck;
}

/** The fixed-deck resolution (ruled 2026-11-04): Easy to Read on rewrites a non-sublist pick to the sublist's head; unknown ids fall back to english. */
export function resolveFixedDeck(deckId: string, easyToRead: boolean): { entry: RosterEntry; overridden: boolean } {
  const byId = ENTRIES.find((e) => e.id === deckId);
  if (easyToRead) {
    const head = etrEntries()[0] as RosterEntry; // the roster guarantees one ETR deck (kenney-small)
    if (!byId || !byId.easyToRead) return { entry: head, overridden: true };
    return { entry: byId, overridden: false };
  }
  if (!byId) return { entry: ENTRIES[0] as RosterEntry, overridden: true };
  return { entry: byId, overridden: false };
}

/** The random draw's candidates: the Easy to Read override narrows to the sublist. */
export function randomCandidates(easyToRead: boolean): RosterEntry[] {
  return easyToRead ? etrEntries() : [...ENTRIES];
}
