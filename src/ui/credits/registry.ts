/**
 * The credits registry — one home for every non-generated asset's credit:
 * id, kind, and the four lines (name, author, license, source). Pure data;
 * the director fires it, the presenter shows it, the store remembers it.
 */

import type { Deck } from "../decks/deck.ts";

/** One credited asset. Generated assets (the procedural wood, the synth sfx) are excluded by definition. */
export interface Creditable {
  /** The stable id — kind-prefixed, e.g. `deck:english`, `song:music_smooth_lovin`. */
  id: string;
  /** The asset family — the browsed-map entry and the future credits browser group by it. */
  kind: "deck" | "song" | "sound" | "asset";
  /** The work's name — the credit block's first line. */
  name: string;
  /** The author line. */
  author: string;
  /** The license line — CC0, CC-BY 4.0, Pixabay, Mixkit... */
  license: string;
  /** The source line — where the asset came from. */
  source: string;
}

/** The registry: register at boot (decks now, songs and sounds with their landings), lookup by id. */
export class CreditRegistry {
  private byId = new Map<string, Creditable>();

  /** Register one creditable; re-registering an id overwrites (the roster is data). */
  register(c: Creditable): void {
    this.byId.set(c.id, c);
  }

  /** The creditable for an id, or undefined when unregistered. */
  get(id: string): Creditable | undefined {
    return this.byId.get(id);
  }

  /** Every registered creditable in registration order (the future browser's read). */
  all(): Creditable[] {
    return [...this.byId.values()];
  }
}

/** The four display lines for a credit — the source line shows the site's hostname when it is a URL. */
export function creditLines(c: Creditable): string[] {
  const m = c.source.match(/^https?:\/\/([^/?#]+)/);
  return [c.name, c.author, c.license, m ? m[1] : c.source];
}

/** The creditable for a deck, straight from its manifest credit (id `deck:<deck id>`). */
export function creditableFromDeck(d: Deck): Creditable {
  return { id: `deck:${d.id}`, kind: "deck", name: d.credit.name, author: d.credit.author, license: d.credit.license, source: d.credit.source };
}
