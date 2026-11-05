/**
 * The deck roster — every generated manifest the game can deal, plus the
 * resolution law: the Easy to Read override rewrites fixed decks to the
 * sublist's head and narrows the random draw, from every path that asks.
 */

/** Every file+key the felt must load to make this deck resident — faces, backs, and the pixel cut card. */
export function deckAssets(entry: RosterEntry): { key: string; file: string; svg: boolean }[] {
  const deck = deckOf(entry);
  const out: { key: string; file: string; svg: boolean }[] = [];
  for (let b = 0; b < deck.backCount; b++) {
    const f = deck.backFor(b);
    out.push({ key: f.key, file: f.file, svg: f.file.endsWith(".svg") });
  }
  for (let c = 0; c < 52; c++) {
    const f = deck.faceFor(c);
    out.push({ key: f.key, file: f.file, svg: f.file.endsWith(".svg") });
  }
  if (deck.cutCard) out.push({ key: `${entry.id}:cut`, file: `${entry.dir}/${deck.cutCard}`, svg: false });
  return out;
}

import { deckFromManifest, type Deck, type DeckManifest } from "./deck.ts";
import atlasnyeManifest from "./atlasnye-manifest.json" with { type: "json" };
import englishManifest from "./english-manifest.json" with { type: "json" };
import kenneyLarge from "./kenney-large-manifest.json" with { type: "json" };
import kenneyMedium from "./kenney-medium-manifest.json" with { type: "json" };
import kenneySmall from "./kenney-small-manifest.json" with { type: "json" };
import kenneyVector from "./kenney-vector-manifest.json" with { type: "json" };
import ocaAce from "./oca-ace-manifest.json" with { type: "json" };
import ocaEnglish from "./oca-english-manifest.json" with { type: "json" };
import ocaSwiss from "./oca-swiss-manifest.json" with { type: "json" };

/** One roster entry: the manifest's law plus the dir its art resolves against. */
export interface RosterEntry {
  id: string;
  name: string;
  menuName: string;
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
  entry("assets/decks/kenney-vector", kenneyVector as unknown as DeckManifest),
  entry("assets/decks/oca-ace", ocaAce as unknown as DeckManifest),
  entry("assets/decks/oca-english", ocaEnglish as unknown as DeckManifest),
  entry("assets/decks/oca-swiss", ocaSwiss as unknown as DeckManifest),
  entry("assets/decks/atlasnye", atlasnyeManifest as unknown as DeckManifest),
];

/** Fold one manifest into a roster entry. */
function entry(dir: string, m: DeckManifest): RosterEntry {
  return { id: m.id, name: m.name, menuName: m.menuName ?? m.name, pixel: m.pixel === true, easyToRead: m.easyToRead === true, dir, manifest: m };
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

/** Build the Deck for a roster entry — the manifest is the whole law. */
export function deckOf(e: RosterEntry): Deck {
  return deckFromManifest(e.dir, e.manifest);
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
