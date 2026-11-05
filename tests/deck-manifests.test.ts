/**
 * The generated kenney manifests' contract: every deck carries 52 faces and a
 * back, the pixel flag rides through deckFromManifest, and the Easy to Read
 * flag marks the sublist the accessibility override draws from.
 */
import { describe, it, expect } from "vitest";
import { readdirSync } from "node:fs";
import { join } from "node:path";
import { deckFromManifest, type DeckManifest } from "../src/ui/decks/deck.ts";
import atlasnye from "../src/ui/decks/atlasnye-manifest.json";
import kenneySmall from "../src/ui/decks/kenney-small-manifest.json";
import kenneyMedium from "../src/ui/decks/kenney-medium-manifest.json";
import kenneyLarge from "../src/ui/decks/kenney-large-manifest.json";
import kenneyVector from "../src/ui/decks/kenney-vector-manifest.json";
import ocaAce from "../src/ui/decks/oca-ace-manifest.json";
import ocaEnglish from "../src/ui/decks/oca-english-manifest.json";
import ocaSwiss from "../src/ui/decks/oca-swiss-manifest.json";

describe("the kenney pixel decks", () => {
  const manifests = [
    ["kenney-small", kenneySmall],
    ["kenney-medium", kenneyMedium],
    ["kenney-large", kenneyLarge],
  ] as const;

  it("each maps 52 unique face files and the four-back quartet", () => {
    for (const [id, m] of manifests) {
      const raw = m as unknown as DeckManifest;
      expect(raw.id, id).toBe(id);
      expect(Object.keys(raw.faces)).toHaveLength(52);
      expect(new Set(Object.values(raw.faces)).size).toBe(52);
      expect(raw.backs).toEqual(["back-white.png", "back-green.png", "back-blue.png", "back-purple.png"]);
      expect(raw.cutCard).toBe("cutcard.png");
    }
  });

  it("every referenced file exists on disk", () => {
    for (const [id, m] of manifests) {
      const raw = m as unknown as DeckManifest;
      const onDisk = new Set(readdirSync(join("public", "assets", "decks", id)));
      for (let c = 0; c < 52; c++) expect(onDisk.has(raw.faces[String(c)]), `${id} byte ${c}`).toBe(true);
      for (const b of raw.backs) expect(onDisk.has(b), `${id} ${b}`).toBe(true);
    }
  });

  it("every deck is pixel-flagged and the flag rides deckFromManifest", () => {
    for (const [, m] of manifests) {
      const deck = deckFromManifest("assets/decks/x", m as unknown as DeckManifest);
      expect(deck.pixel).toBe(true);
    }
  });

  it("the english deck stays non-pixel (the flags default off)", () => {
    const deck = deckFromManifest("assets/decks/english", {
      id: "english", name: "e", credit: { name: "n", author: "a", license: "CC0", source: "s" },
      page: { width: 100, height: 140 }, aspect: 1.4, faces: { "0": "0.svg" }, backs: ["b.svg"],
    });
    expect(deck.pixel).toBe(false);
    expect(deck.easyToRead).toBe(false);
  });

  it("only the small deck is easy to read, pending the calibration pass", () => {
    const small = deckFromManifest("assets/decks/x", kenneySmall as unknown as DeckManifest);
    expect(small.easyToRead).toBe(true);
    for (const [, m] of [ ["kenney-medium", kenneyMedium], ["kenney-large", kenneyLarge] ] as const) {
      expect(deckFromManifest("assets/decks/x", m as unknown as DeckManifest).easyToRead).toBe(false);
    }
  });

  it("carries the operator's tuned stack offsets and the short menu names", () => {
    const byId = new Map(manifests.map(([id, m]) => [id, m as unknown as DeckManifest]));
    expect(byId.get("kenney-small")!.stack).toEqual({ dx: 1.0, dy: -2.5 });
    expect(byId.get("kenney-medium")!.stack).toEqual({ dx: 2, dy: 1.25 });
    expect(byId.get("kenney-large")!.stack).toEqual({ dx: 1.35, dy: 1.6 });
    expect(byId.get("kenney-small")!.menuName).toBe("K Pixel Small");
    expect(byId.get("kenney-medium")!.menuName).toBe("K Pixel Medium");
    expect(byId.get("kenney-large")!.menuName).toBe("K Pixel Large");
  });
});

describe("the manually-imported vector decks", () => {
  const manifests = [
    ["kenney-vector", kenneyVector],
    ["oca-ace", ocaAce],
    ["oca-english", ocaEnglish],
    ["oca-swiss", ocaSwiss],
    ["atlasnye", atlasnye],
  ] as const;

  it("each maps 52 unique faces and carries a back set", () => {
    for (const [id, m] of manifests) {
      const raw = m as unknown as DeckManifest;
      expect(raw.id, id).toBe(id);
      expect(Object.keys(raw.faces)).toHaveLength(52);
      expect(new Set(Object.values(raw.faces)).size).toBe(52);
      expect(raw.backs.length).toBeGreaterThanOrEqual(4);
      expect(raw.pixel ?? false).toBe(false);
    }
  });

  it("every referenced face file exists on disk", () => {
    for (const [id, m] of manifests) {
      const raw = m as unknown as DeckManifest;
      const onDisk = new Set(readdirSync(join("public", "assets", "decks", id)));
      for (let c = 0; c < 52; c++) expect(onDisk.has(raw.faces[String(c)]), `${id} byte ${c}`).toBe(true);
      for (const b of raw.backs) expect(onDisk.has(b), `${id} ${b}`).toBe(true);
    }
  });

  it("the untuned decks ride the transposed english stack pair, flagged off", () => {
    for (const [id, m] of manifests.filter(([id]) => id !== "oca-ace")) {
      const deck = deckFromManifest("assets/decks/x", m as unknown as DeckManifest);
      expect(deck.stackDX, id).toBe(0.7);
      expect(deck.stackDY, id).toBe(1.15);
      expect(deck.easyToRead).toBe(false);
    }
  });

  it("oca-ace's fan is the ruled reversal — descending, with the lift law covering it", () => {
    const deck = deckFromManifest("assets/decks/x", ocaAce as unknown as DeckManifest);
    expect(deck.stackDX).toBe(0.7);
    expect(deck.stackDY).toBe(-1.15);
    expect(deck.easyToRead).toBe(false);
  });
});
