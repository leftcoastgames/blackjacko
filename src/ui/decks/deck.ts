/**
 * The Deck contract — swappable card art (spec E8/E9). A deck is pure data:
 * files, credit line, and the card byte to art mapping. Per-property decks
 * and the large-number option slot in without touching the felt.
 */

/** The structured deck credit — the four lower-third lines (spec E8/E9). */
export interface DeckCredit {
  name: string;
  author: string;
  license: string;
  source: string;
}

/** A deck's generated manifest (emitted by scripts/build-deck.ts). */
export interface DeckManifest {
  id: string;
  name: string;
  credit: DeckCredit;
  page: { width: number; height: number };
  aspect: number;
  /** pixel decks: textures load nearest-neighbor and never smooth (ruled 2026-11-04) */
  pixel?: boolean;
  /** the Easy to Read sublist — large numbers relative to card size (ruled 2026-11-04) */
  easyToRead?: boolean;
  /** the short name the menus show — the credit keeps the creator's full name (ruled 2026-11-04) */
  menuName?: string;
  /** pixel decks: the baked cut-card png in the deck dir (undefined = the vector canvas) */
  cutCard?: string;
  /** the stacked-card offsets as multipliers over the house law — tuned per deck (ruled 2026-11-04) */
  stack?: { dx?: number; dy?: number };
  /** card byte (as a string key) -> art file name */
  faces: Record<string, string>;
  backs: string[];
}

/** One piece of deck art, addressed for the loader and the registry. */
export interface DeckFrame {
  key: string;
  file: string;
}

/** The deck as the felt sees it: byte-addressed art plus its credit lines. */
export interface Deck {
  id: string;
  name: string;
  credit: DeckCredit;
  /** native height over width — cards render at this aspect, fit in their box */
  aspect: number;
  /** pixel decks render nearest-neighbor, never smoothed */
  pixel: boolean;
  /** the Easy to Read sublist — the accessibility override draws from here */
  easyToRead: boolean;
  /** the short name the menus show */
  menuName: string;
  /** pixel decks: the baked cut-card texture's file (undefined = the vector canvas) */
  cutCard?: string;
  /** the stacked-card offset multipliers over the house law (1 = the spec E14 fractions) */
  stackDX: number;
  stackDY: number;
  backCount: number;
  faceFor(card: number): DeckFrame;
  backFor(index: number): DeckFrame;
  /** The credit as printed lines: name, author, license, source. */
  creditLines(): string[];
}

/** Build a Deck from its manifest; art paths resolve against the deck dir. */
export function deckFromManifest(dir: string, m: DeckManifest): Deck {
  return {
    id: m.id,
    name: m.name,
    credit: m.credit,
    aspect: m.aspect,
    pixel: m.pixel === true,
    easyToRead: m.easyToRead === true,
    menuName: m.menuName ?? m.name,
    cutCard: m.cutCard,
    stackDX: m.stack?.dx ?? 1,
    stackDY: m.stack?.dy ?? 1,
    backCount: m.backs.length,
    faceFor: (card: number) => ({ key: `${m.id}:${card}`, file: `${dir}/${m.faces[String(card)]}` }),
    backFor: (index: number) => ({
      key: `${m.id}:back${index % m.backs.length}`,
      file: `${dir}/${m.backs[index % m.backs.length]}`,
    }),
    creditLines: () => [m.credit.name, m.credit.author, m.credit.license, m.credit.source],
  };
}