/**
 * The deck builders — one dispatch per deck: `english` validates and moves the separated card files
 * (consumed on success, its own ruled ritual), while the kenney pixel decks slice their tilemaps into
 * per-card PNGs — sources copied, never consumed — and every mode emits the manifest plus a calibration sheet.
 */
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { CUT_CARD } from "../src/config.ts";

/** the loud exit — prints and kills the build. */
function fail(msg: string): never {
  console.error(`build-deck: ${msg}`);
  process.exit(1);
}

/** Run one ImageMagick convert; capture stdout, fail loudly on trouble. */
function magick(args: string[]): string {
  const r = spawnSync("convert", args, { encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  if (r.error || r.status !== 0) fail(`convert ${args.join(" ")} failed: ${r.stderr?.slice(0, 200) ?? r.error?.message ?? "?"}`);
  return r.stdout ?? "";
}

/** Crop one region of a sheet to a file; stripped and 8-bit so runs stay byte-deterministic; a blank crop fails loudly. */
function magickCrop(src: string, rect: { x: number; y: number; w: number; h: number }, out: string): void {
  magick([src, "-crop", `${rect.w}x${rect.h}+${rect.x}+${rect.y}`, "+repage", "-strip", "-depth", "8", out]);
  const colors = Number(magick([out, "-format", "%k", "info:"]));
  if (!Number.isFinite(colors) || colors < 2) fail(`${out}: the crop is blank (${colors} unique colors) — the grid is wrong`);
}

/** One kenney pack: the sheet, its cell grid, and the suit-row law (hearts, diamonds, clubs, spades). */
interface KenneyPack {
  src: string;
  w: number;
  h: number;
  cell: number;
  cols: number;
  rows: number;
  /** game suit index (s, h, d, c) -> the sheet row holding that suit's A-K */
  suitRow: [number, number, number, number];
  /** the sheet's own back cell [row, col], when it ships one */
  back?: [number, number];
  /** the operator's tuned stack offsets — encoded as the manifest's law (ruled 2026-11-04) */
  stack: { dx: number; dy: number };
  /** the short name the menus show (ruled 2026-11-04) */
  menuName: string;
  out: string;
  name: string;
  etr: boolean;
}

const KENNEY: Record<string, KenneyPack> = {
  "kenney-small": {
    src: join("card-images", "kenney", "cards_small_tilemap_packed.png"),
    w: 224, h: 96, cell: 16, cols: 14, rows: 6,
    suitRow: [3, 0, 1, 2],
    stack: { dx: 1.0, dy: -2.5 },
    out: "kenney-small",
    name: "Kenney Pixel — Small playing cards",
    menuName: "K Pixel Small",
    etr: true,
  },
  "kenney-medium": {
    src: join("card-images", "kenney", "cards_medium_tilemap_packed.png"),
    w: 480, h: 320, cell: 32, cols: 15, rows: 10,
    suitRow: [3, 0, 1, 2],
    back: [1, 14],
    stack: { dx: 2, dy: 1.25 },
    out: "kenney-medium",
    name: "Kenney Pixel — Medium playing cards",
    menuName: "K Pixel Medium",
    etr: false,
  },
  "kenney-large": {
    src: join("card-images", "kenney", "cards_large_tilemap_packed.png"),
    w: 896, h: 256, cell: 64, cols: 14, rows: 4,
    suitRow: [3, 0, 1, 2],
    back: [1, 13],
    stack: { dx: 1.35, dy: 1.6 },
    out: "kenney-large",
    name: "Kenney Pixel — Large playing cards",
    menuName: "K Pixel Large",
    etr: false,
  },
};

/** Parse the sheet into RGBA pixels via ImageMagick's txt dump. */
function sheetPixels(src: string, w: number, h: number): (number[] | null)[] {
  const dump = magick([src, "-depth", "8", "txt:-"]);
  const px: (number[] | null)[] = new Array(w * h).fill(null);
  for (const line of dump.split("\n").slice(1)) {
    const m = /^(\d+),(\d+): \((\d+),(\d+),(\d+)(?:,(\d+))?/.exec(line);
    if (!m) continue;
    const x = +m[1], y = +m[2];
    if (x < w && y < h) px[y * w + x] = [+m[3], +m[4], +m[5], m[6] === undefined ? 255 : +m[6]];
  }
  return px;
}

/** The kenney tilemap slice: probe the grid, crop 52 faces plus the back, emit manifest + calibration. */
function kenneyMain(packId: string): void {
  const pack = KENNEY[packId];
  if (!pack) fail(`unknown kenney pack: ${packId}`);
  if (!existsSync(pack.src)) fail(`sheet missing: ${pack.src}`);
  const px = sheetPixels(pack.src, pack.w, pack.h);
  const bgKey = (p: number[] | null) => (p === null ? "T" : p.join(","));
  const border = new Map<string, number>();
  for (let x = 0; x < pack.w; x++) for (const y of [0, pack.h - 1]) {
    const k = bgKey(px[y * pack.w + x]);
    border.set(k, (border.get(k) ?? 0) + 1);
  }
  const bg = [...border.entries()].sort((a, b) => b[1] - a[1])[0][0];
  const isBg = (p: number[] | null) => bgKey(p) === bg;

  /** One cell's art bounding box, relative to the cell; null when the cell is empty. */
  const cellBox = (row: number, col: number): { x: number; y: number; w: number; h: number } | null => {
    let minX = pack.cell, minY = pack.cell, maxX = -1, maxY = -1;
    for (let y = 0; y < pack.cell; y++) for (let x = 0; x < pack.cell; x++) {
      const p = px[(row * pack.cell + y) * pack.w + col * pack.cell + x];
      if (isBg(p)) continue;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
    return maxX < 0 ? null : { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
  };

  const RANKS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
  const SUITS = ["spades", "hearts", "diamonds", "clubs"];
  const faces: Record<string, string> = {};
  let rx0 = pack.cell, ry0 = pack.cell, rx1 = 0, ry1 = 0;
  for (let rank = 0; rank < 13; rank++) {
    for (let si = 0; si < 4; si++) {
      const b = cellBox(pack.suitRow[si], rank);
      if (!b) fail(`${packId}: face cell (row ${pack.suitRow[si]}, col ${rank}) is empty — the grid or the suit-row law is wrong`);
      rx0 = Math.min(rx0, b.x);
      ry0 = Math.min(ry0, b.y);
      rx1 = Math.max(rx1, b.x + b.w);
      ry1 = Math.max(ry1, b.y + b.h);
      faces[String(rank * 4 + si)] = `${rank * 4 + si}.png`;
    }
  }
  const cw = rx1 - rx0, ch = ry1 - ry0;
  if (cw > pack.cell || ch > pack.cell) fail(`${packId}: the face art rect ${cw}x${ch} overflows the ${pack.cell}px cell — the grid is wrong`);
  console.log(`build-deck: face art rect x=${rx0} y=${ry0} ${cw}x${ch} (rows are suits, cols are ranks)`);

  const out = join("public", "assets", "decks", pack.out);
  mkdirSync(out, { recursive: true });
  for (let rank = 0; rank < 13; rank++) {
    for (let si = 0; si < 4; si++) {
      const byte = rank * 4 + si;
      // rows are suits, cols are ranks — the calibration pass caught the transposed crop of 2026-11-04
      magickCrop(pack.src, { x: rank * pack.cell + rx0, y: pack.suitRow[si] * pack.cell + ry0, w: cw, h: ch }, join(out, `${byte}.png`));
    }
  }
  let backNote: string;
  // the back quartet (ruled 2026-11-04): white -> red -> blue -> purple; a provided back fills the
  // slot it's closest to (kenney's blueish-grey reads grey — white), and the rest modulate from it
  const cut = `#${CUT_CARD.red.toString(16).padStart(6, "0")}`;
  const QUARTET: (readonly [string, string | null])[] = [
    ["white", null],
    ["green", "#2e7d4f"],
    ["blue", "#2b62c9"],
    ["purple", "#7b3fa0"],
  ];
  const backs: string[] = [];
  if (pack.back) {
    const [br, bc] = pack.back;
    magickCrop(pack.src, { x: bc * pack.cell + rx0, y: br * pack.cell + ry0, w: cw, h: ch }, join(out, "back-white.png"));
    backs.push("back-white.png");
    backNote = `the sheet's own back fills the white slot — red, blue, purple modulate from it`;
    for (const [name, tint] of QUARTET) {
      if (!tint) continue;
      magick([join(out, "back-white.png"), "-colorspace", "Gray", "-fill", tint, "-tint", "55", join(out, `back-${name}.png`)]);
      backs.push(`back-${name}.png`);
    }
  } else {
    // no sheet back: the quartet is solid color tiles — completely solid, a 1px darker edge for definition (ruled 2026-11-04)
    const SOLIDS: (readonly [string, string, string])[] = [
      ["white", "#f5f2ea", "#c9c4b8"],
      ["green", "#2e7d4f", "#1d5434"],
      ["blue", "#2b62c9", "#1a3d85"],
      ["purple", "#7b3fa0", "#54276e"],
    ];
    for (const [name, fill, edge] of SOLIDS) {
      magick([
        "-size", `${cw}x${ch}`, "xc:none",
        "-fill", edge, "-draw", `roundrectangle 0,0 ${cw - 1},${ch - 1} 2,2`,
        "-fill", fill, "-draw", `roundrectangle 1,1 ${cw - 2},${ch - 2} 2,2`,
        "-strip", "-depth", "8",
        join(out, `back-${name}.png`),
      ]);
      backs.push(`back-${name}.png`);
    }
    backNote = `solid quartet tiles — the deck ships no sheet back`;
  }

  // the pixel cut card (ruled 2026-11-04): one flat color — no shadow, no glyph, no variation —
  // at the exact dims of the deck's other cards
  magick(["-size", `${cw}x${ch}`, "xc:none", "-fill", cut, "-draw", `roundrectangle 0,0 ${cw - 1},${ch - 1} 2,2`, "-strip", "-depth", "8", join(out, "cutcard.png")]);
  // prune stale variants — the outputs always mirror the current manifest exactly
  for (const f of readdirSync(out)) {
    if (/^back-.*\.png$/.test(f) && !backs.includes(f)) rmSync(join(out, f));
  }

  const manifest = {
    id: packId,
    name: pack.name,
    credit: { name: `${pack.name} playing cards`, author: "Kenney", license: "CC0 1.0", source: "https://kenney.nl" },
    page: { width: cw, height: ch },
    aspect: ch / cw,
    pixel: true,
    easyToRead: pack.etr,
    menuName: pack.menuName,
    cutCard: "cutcard.png",
    stack: pack.stack,
    faces,
    backs,
  };
  writeFileSync(join("src", "ui", "decks", `${packId}-manifest.json`), JSON.stringify(manifest, null, 2) + "\n");

  const backFigs = backs
    .map((f) => `<figure><img src="${f}" alt="${f}" /><figcaption>${f}</figcaption></figure>`)
    .join("\n");
  const figures = Object.entries(faces)
    .map(([byte, file]) => {
      const rank = RANKS[Math.floor(Number(byte) / 4)];
      const suit = SUITS[Number(byte) % 4];
      return `<figure><img src="${file}" alt="${file}" /><figcaption>${rank} of ${suit} — ${file}</figcaption></figure>`;
    })
    .join("\n");
  /** writes the pixel calibration sheet — the operator's per-crop identity sign-off page. */
  writeFileSync(
    join(out, "calibration.html"),
    `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>${packId} deck calibration</title>\n<style>body{background:#123322;color:#eee;font-family:monospace}figure{display:inline-block;margin:4px;text-align:center}img{height:120px;display:block;border:1px solid #333;border-radius:8px;image-rendering:pixelated}figcaption{font-size:11px}</style>\n</head><body>\n<h1>${packId} — confirm each crop's identity (art ${cw}x${ch} from ${pack.cell}px cells)</h1>\n<h2>the back quartet — ${backNote}</h2>\n${backFigs}\n<figure><img src="cutcard.png" alt="cutcard.png" /><figcaption>the pixel cut card — cutcard.png</figcaption></figure>\n<h2>the faces</h2>\n${figures}\n</body></html>\n`,
  );
  console.log(`build-deck: sliced 52 faces + back (${cw}x${ch}) -> ${out}`);
  console.log(`build-deck: manifest -> src/ui/decks/${packId}-manifest.json`);
  console.log(`build-deck: sliced 52 faces + ${backs.length} back -> ${out}`);
  console.log(`build-deck: manifest -> src/ui/decks/${packId}-manifest.json`);
  console.log(`build-deck: calibration sheet -> ${out}/calibration.html (open it and confirm the identities)`);
}

// --- the manual imports (ruled 2026-11-05): files arrive pre-split with explicit names — the name is the law, sources copied never consumed ---

const SPLIT = process.env.SPLIT_DIR ?? join(homedir(), "Downloads/split_playing_cards");

/** One manually-split deck pack: explicit face names, natural backs, and the credit block. */
interface ManualPack {
  src: string;
  backSrc: string;
  /** natural back files in preference order (with backAll, every svg in backSrc sorted) */
  backFiles?: string[];
  backAll?: boolean;
  out: string;
  id: string;
  name: string;
  menuName: string;
  /** the deck's stack-offset law — the five vector decks ride the english-tuned pair (ruled 2026-11-05) */
  stack: { dx: number; dy: number };
  credit: { name: string; author: string; license: string; source: string };
  suitMap: Record<string, number>;
  /** a credit line still awaiting the operator's word — printed loudly on the calibration sheet */
  confirm?: string;
}

const RANK_WORDS: Record<string, number> = { ace: 0, "2": 1, "3": 2, "4": 3, "5": 4, "6": 5, "7": 6, "8": 7, "9": 8, "10": 9, jack: 10, queen: 11, king: 12 };
const STANDARD_SUITS: Record<string, number> = { spades: 0, hearts: 1, diamonds: 2, clubs: 3 };
const SWISS_SUITS: Record<string, number> = { shields: 0, roses: 1, bells: 2, acorns: 3 };
const RANK_LABELS = ["A", "2", "3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K"];
const SUIT_LABELS = ["spades", "hearts", "diamonds", "clubs"];

/** The back quartet (ruled 2026-11-04): white, green, blue, purple — hue 0 carries the desaturated white variant. */
const QUARTET: { key: string; hue: number }[] = [
  { key: "white", hue: 0 },
  { key: "green", hue: 120 },
  { key: "blue", hue: 210 },
  { key: "purple", hue: 285 },
];

/** The english-tuned stack offsets — the transposition law for every untuned deck (ruled 2026-11-05). */
const ENGLISH_STACK = { dx: 0.7, dy: 1.15 };

const MANUAL: Record<string, ManualPack> = {
  "oca-ace": {
    src: join(SPLIT, "openclipart-vectors-ace-159856"),
    backSrc: join(SPLIT, "openclipart-vectors-ace-159856"),
    backFiles: ["card_back.svg"],
    out: "oca-ace",
    id: "oca-ace",
    name: "OpenClipart Vectors — Ace",
    menuName: "OCA Ace",
    stack: { dx: 0.7, dy: -1.15 }, // the ruled reversal (2026-11-05): the fan descends, the hand-lift law covers it
    credit: { name: "Ace of playing cards deck", author: "OpenClipart-Vectors", license: "Pixabay Content License", source: "https://pixabay.com" },
    suitMap: STANDARD_SUITS,
  },
  "oca-english": {
    src: join(SPLIT, "openclipart-vectors-card-deck-161536"),
    backSrc: join(SPLIT, "openclipart-vectors-card-deck-161536"),
    backFiles: ["card_back.svg"],
    out: "oca-english",
    id: "oca-english",
    name: "OpenClipart Vectors — Card Deck",
    menuName: "OCA English",
    stack: ENGLISH_STACK,
    credit: { name: "Card deck", author: "OpenClipart-Vectors", license: "Pixabay Content License", source: "https://pixabay.com" },
    suitMap: STANDARD_SUITS,
  },
  "oca-swiss": {
    src: join(SPLIT, "openclipart-vectors-card-game-161865"),
    backSrc: join(SPLIT, "openclipart-vectors-card-game-161865"),
    backFiles: ["card_back.svg"],
    out: "oca-swiss",
    id: "oca-swiss",
    name: "OpenClipart Vectors — Card Game (Swiss)",
    menuName: "OCA Swiss",
    stack: ENGLISH_STACK,
    credit: { name: "Card game deck", author: "OpenClipart-Vectors", license: "Pixabay Content License", source: "https://pixabay.com" },
    suitMap: SWISS_SUITS,
  },
  "kenney-vector": {
    src: join(SPLIT, "playingCards"),
    backSrc: join(SPLIT, "playingCards_back"),
    backAll: true,
    out: "kenney-vector",
    id: "kenney-vector",
    name: "Kenney Playing Cards",
    menuName: "K Vector",
    stack: ENGLISH_STACK,
    credit: { name: "Playing cards and card backs", author: "Kenney", license: "CC0 1.0", source: "https://kenney.nl" },
    suitMap: STANDARD_SUITS,
  },
  atlasnye: {
    src: join(SPLIT, "wikimediaimages-atlasnye-884206"),
    backSrc: join(SPLIT, "tjfree-card-7031432"),
    backFiles: ["card_back_red_rosette.svg"],
    out: "atlasnye",
    id: "atlasnye",
    name: "Atlasnye Playing Cards",
    menuName: "WMI Atlasnye",
    stack: ENGLISH_STACK,
    credit: { name: "Atlasnye playing cards deck", author: "Дмитрий Фомин (Dmitry Fomin)", license: "CC0 1.0", source: "https://commons.wikimedia.org/wiki/File:Atlasnye_playing_cards_deck.svg" },
    suitMap: STANDARD_SUITS,
    confirm: "the atlasnye credit block is Commons-API-verified (2026-11-05); the tjfree back's author may still deserve a line — mixed-source deck",
  },
};

const mode = process.argv[2] ?? "";
if (mode === "" || (mode !== "english" && !(mode in KENNEY) && !(mode in MANUAL))) fail("usage: node scripts/build-deck.ts english|kenney-small|kenney-medium|kenney-large|oca-ace|oca-english|oca-swiss|kenney-vector|atlasnye");
if (mode in KENNEY) {
  kenneyMain(mode);
  process.exit(0);
}
if (mode in MANUAL) {
  manualMain(mode);
  process.exit(0);
}

// --- the english flow: validate, move, normalize backs, emit manifest + calibration ---

const SRC = join("card-images", "wikimediaimages", "english pattern individuals");
const OUT = join("public", "assets", "decks", "english");
const MANIFEST = join("src", "ui", "decks", "english-manifest.json");

const RANK_FILES = ["a", "2", "3", "4", "5", "6", "7", "8", "9", "10", "j", "q", "k"];
const SUIT_FILES = ["s", "h", "d", "c"];
const BACKS = ["blue_back.svg", "red_back.svg", "violet_back.svg", "yellow_back.svg"];

// every expected file name, in deck order
const EXPECTED: string[] = [];
for (const r of RANK_FILES) for (const s of SUIT_FILES) EXPECTED.push(`${r}${s}.svg`);
for (const b of BACKS) EXPECTED.push(b);

// back normalization (deck-specific, ruled): the English backs outline in
// navy/colored strokes while every face outlines in black — rewrite all back
// strokes to black so the deck reads uniformly. Idempotent; revisit if a
// future deck's back art carries multi-color stroke work.
/** repaints every back SVG's strokes to black so the deck reads uniformly; idempotent. */
function normalizeBack(file: string): void {
  const p = join(OUT, file);
  const src = readFileSync(p, "utf8");
  const fixed = src.replace(/stroke:#[0-9a-fA-F]{3,6}/g, "stroke:#000000");
  if (fixed !== src) writeFileSync(p, fixed);
}

if (!existsSync(SRC)) {
  const populated = existsSync(OUT) && readdirSync(OUT).filter((f) => f.endsWith(".svg")).length >= EXPECTED.length;
  if (!populated) fail(`source folder missing and ${OUT} is not populated — nothing to build from`);
  console.log("build-deck: source already consumed; rebuilding manifest + calibration from the moved files");
  for (const b of BACKS) normalizeBack(b);
}

if (existsSync(SRC)) {
  const found = new Set(readdirSync(SRC));
  for (const f of EXPECTED) if (!found.has(f)) fail(`missing card file: ${f}`);
  const extra = [...found].filter((f) => !EXPECTED.includes(f));
  if (extra.length > 0) fail(`unexpected files in source: ${extra.join(", ")}`);

  // per-file page check: every card carries its own near-identical page
  // (Inkscape selection bounds vary by ~0.2% per card — recorded, not policed)
  for (const f of EXPECTED) {
    const head = readFileSync(join(SRC, f), "utf8").slice(0, 600);
    if (!/width="[\d.]+"/.exec(head) || !/height="[\d.]+"/.exec(head)) fail(`${f}: no width/height on the root svg`);
  }

  mkdirSync(OUT, { recursive: true });
  for (const f of EXPECTED) cpSync(join(SRC, f), join(OUT, f));
  for (const b of BACKS) normalizeBack(b);
  rmSync(SRC, { recursive: true });
}

// the page comes from the first face of the moved deck
let pw = 0;
let ph = 0;
{
  const head = readFileSync(join(OUT, EXPECTED[0]!), "utf8").slice(0, 600);
  const w = /width="([\d.]+)"/.exec(head);
  const h = /height="([\d.]+)"/.exec(head);
  if (!w || !h) fail(`${EXPECTED[0]}: no width/height on the root svg`);
  pw = Number(w[1]);
  ph = Number(h[1]);
}

// manifest: card byte -> file (byte = rankIdx * 4 + suit; suits in s,h,d,c order)
const faces: Record<string, string> = {};
RANK_FILES.forEach((r, ri) => {
  SUIT_FILES.forEach((s, si) => {
    faces[String(ri * 4 + si)] = `${r}${s}.svg`;
  });
});

const manifest = {
  id: "english",
  name: "English Pattern (PLUS)",
  credit: {
    name: "English pattern playing cards deck PLUS CC0",
    author: "Linux_dr",
    license: "CC0 1.0",
    source: "https://commons.wikimedia.org/wiki/File:English_pattern_playing_cards_deck_PLUS_CC0.svg",
  },
  page: { width: pw, height: ph },
  aspect: ph / pw,
  stack: { dx: 0.7, dy: 1.15 },
  menuName: "WMC English",
  faces,
  backs: BACKS,
};

mkdirSync(join("src", "ui", "decks"), { recursive: true });
writeFileSync(MANIFEST, JSON.stringify(manifest, null, 2) + "\n");

// calibration contact sheet
const cards = EXPECTED.map((f) => `<figure><img src="${f}" alt="${f}" /><figcaption>${f}</figcaption></figure>`).join("\n");
writeFileSync(
  join(OUT, "calibration.html"),
  `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>english deck calibration</title>\n<style>body{background:#123322;color:#eee;font-family:monospace}figure{display:inline-block;margin:4px;text-align:center}img{height:180px;display:block;border:1px solid #333;border-radius:8px}figcaption{font-size:11px}</style>\n</head><body>\n<h1>english deck calibration — confirm each file's art matches its name</h1>\n${cards}\n</body></html>\n`,
);

console.log(`build-deck: moved ${EXPECTED.length} files -> ${OUT}`);
console.log(`build-deck: manifest -> ${MANIFEST}`);
console.log(`build-deck: calibration sheet -> ${OUT}/calibration.html (open it and confirm the identities)`);

/** Convert one hex color (3 or 6 digits) to h,s,l in 0..1 — or null when it isn't hex. */
function hexToHsl(hex: string): { h: number; s: number; l: number } | null {
  const m = hex.match(/^#([0-9a-f]{6}|[0-9a-f]{3})$/i);
  if (!m) return null;
  const d = m[1].length === 3 ? 1 : 0;
  const at = (i: number, base: number) => parseInt(d ? m[1][i] + m[1][i] : m[1].slice(i, i + 2), 16) / base;
  const r = at(0, d ? 15 : 255);
  const g = at(d ? 1 : 2, d ? 15 : 255);
  const b = at(d ? 2 : 4, d ? 15 : 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const delta = max - min;
  if (delta === 0) return { h: 0, s: 0, l };
  const s = delta / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (max === r) h = ((g - b) / delta) % 6;
  else if (max === g) h = (b - r) / delta + 2;
  else h = (r - g) / delta + 4;
  return { h: ((h * 60) + 360) % 360, s, l };
}

/** Convert h,s,l (0..1) back to a 6-digit hex color. */
function hslToHex(h: number, s: number, l: number): string {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  const rgb = [[c, x, 0], [x, c, 0], [0, c, x], [0, x, c], [x, 0, c], [c, 0, x]][Math.floor(h / 60) % 6] as number[];
  const to = (v: number) => Math.round((v + m) * 255).toString(16).padStart(2, "0");
  return `#${to(rgb[0])}${to(rgb[1])}${to(rgb[2])}`;
}

/** Rewrite every saturated hex color's hue in an svg text — grays and shading structure stay, the family recolors. */
function recolorSvg(text: string, hue: number, desat: boolean): string {
  return text.replace(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/g, (hex) => {
    const hsl = hexToHsl(hex);
    if (!hsl) return hex;
    if (desat) return hslToHex(0, Math.min(hsl.s, 0.05), Math.max(hsl.l, 0.88));
    if (hsl.s < 0.15) return hex;
    return hslToHex(hue, Math.max(hsl.s, 0.3), hsl.l);
  });
}

/** The natural back's quartet slot: the hue of its most saturated bright color, nearest to white/green/blue/purple. */
function naturalSlot(text: string): string {
  let best = -1;
  let bestHue = 0;
  for (const m of text.matchAll(/#[0-9a-fA-F]{6}\b|#[0-9a-fA-F]{3}\b/g)) {
    const hsl = hexToHsl(m[0]);
    if (!hsl || hsl.s < 0.2) continue;
    const weight = hsl.s * (1 - Math.abs(hsl.l - 0.5));
    if (weight > best) {
      best = weight;
      bestHue = hsl.h;
    }
  }
  if (best < 0) return "white";
  return QUARTET.reduce((a, b) => (Math.abs(b.hue - bestHue) < Math.abs(a.hue - bestHue) ? b : a)).key;
}

/** Bump an svg's root width/height toward a 360px target width (viewBox untouched) — vectors stay crisp at any felt size without bloating texture memory. */
function bumpSvgSize(file: string): void {
  const text = readFileSync(file, "utf8");
  const m = text.match(/width="([\d.]+)"([\s\S]*?)height="([\d.]+)"/);
  if (!m) return;
  const factor = Math.min(4, 360 / Number(m[1]));
  if (factor <= 1) return; // native is already big enough — the vector rasterizes as authored
  const bumped = text.replace(/width="([\d.]+)"([\s\S]*?)height="([\d.]+)"/, (_mm, w, mid, h) => `width="${(Number(w) * factor).toFixed(2)}"${mid}height="${(Number(h) * factor).toFixed(2)}"`);
  writeFileSync(file, bumped);
}

/** The manual import: file the named faces and backs, synthesize the missing quartet colors, emit manifest + calibration sheet. */
function manualMain(packId: string): void {
  const pack = MANUAL[packId];
  if (!pack) fail(`unknown manual pack: ${packId} (available: ${Object.keys(MANUAL).join(", ")})`);
  if (!existsSync(pack.src)) fail(`split folder missing: ${pack.src}`);
  const out = join("public", "assets", "decks", pack.out);
  mkdirSync(out, { recursive: true });

  // the faces: name -> byte (rank x 4 + suit per the game's byte law); every deck must land exactly 52
  const faces: Record<string, string> = {};
  let cardW = 0;
  let cardH = 0;
  for (const [word, si] of Object.entries(pack.suitMap)) {
    for (const [rw, ri] of Object.entries(RANK_WORDS)) {
      const file = `${rw}_of_${word}.svg`;
      const src = join(pack.src, file);
      if (!existsSync(src)) fail(`${packId}: expected face missing — ${file} (the name law needs every card)`);
      const byte = ri * 4 + si;
      cpSync(src, join(out, `${byte}.svg`));
      bumpSvgSize(join(out, `${byte}.svg`)); // capped toward a 360px page — crisp at any felt size, lean in texture memory
      faces[String(byte)] = `${byte}.svg`;
      if (cardW === 0) {
        const dims = readFileSync(src, "utf8").slice(0, 600).match(/width="([\d.]+)"[\s\S]*?height="([\d.]+)"/);
        if (!dims) fail(`${packId}: no width/height on ${file} — the aspect law needs the page dims`);
        cardW = Number(dims[1]);
        cardH = Number(dims[2]);
      }
    }
  }
  if (Object.keys(faces).length !== 52) fail(`${packId}: landed ${Object.keys(faces).length} faces, expected 52`);

  // the backs: naturals first; under four, the quartet recolors fill the missing colors (the natural skips its closest slot)
  const backs: string[] = [];
  const labels: string[] = [];
  let backIndex = 0;
  for (const f of pack.backAll ? readdirSync(pack.backSrc).filter((n) => n.endsWith(".svg")).sort() : (pack.backFiles as string[])) {
    const src = join(pack.backSrc, f);
    if (!existsSync(src)) fail(`${packId}: back missing — ${f}`);
    cpSync(src, join(out, `back${backIndex}.svg`));
    bumpSvgSize(join(out, `back${backIndex}.svg`));
    backs.push(`back${backIndex}.svg`);
    labels.push(`back${backIndex} — the pack's natural art (${f})`);
    backIndex++;
  }
  if (backs.length < 4) {
    const naturalText = readFileSync(join(out, "back0.svg"), "utf8");
    const taken = naturalSlot(naturalText);
    for (const q of QUARTET) {
      if (q.key === taken) continue;
      writeFileSync(join(out, `back${backIndex}.svg`), recolorSvg(naturalText, q.hue, q.key === "white"));
      backs.push(`back${backIndex}.svg`);
      labels.push(`back${backIndex} — ${q.key} recolor (the natural fills the ${taken} slot)`);
      backIndex++;
    }
  }

  const manifest = {
    id: pack.id,
    name: pack.name,
    credit: pack.credit,
    page: { width: Math.round(cardW), height: Math.round(cardH) },
    aspect: cardH / cardW,
    menuName: pack.menuName,
    stack: pack.stack,
    faces,
    backs,
  };
  writeFileSync(join("src", "ui", "decks", `${pack.id}-manifest.json`), JSON.stringify(manifest, null, 2) + "\n");

  const backFigs = backs.map((f, i) => `<figure><img src="${f}" alt="${f}" /><figcaption>${labels[i] ?? f}</figcaption></figure>`).join("\n");
  const figures = Object.entries(faces)
    .map(([byte, file]) => {
      const rank = RANK_LABELS[Math.floor(Number(byte) / 4)];
      const suit = SUIT_LABELS[Number(byte) % 4];
      return `<figure><img src="${file}" alt="${file}" /><figcaption>${rank} of ${suit} (byte ${byte})</figcaption></figure>`;
    })
    .join("\n");
  const confirm = pack.confirm ? `<p style="color:#ffd866;font-weight:bold">CONFIRM WITH THE OPERATOR: ${pack.confirm}</p>` : "";
  /** writes the english calibration sheet — the rank x 4 + suit mapping sign-off page. */
  writeFileSync(
    join(out, "calibration.html"),
    `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>${pack.id} deck calibration</title>\n<style>body{background:#123322;color:#eee;font-family:monospace}figure{display:inline-block;margin:4px;text-align:center}img{height:120px;display:block;border:1px solid #333;border-radius:8px}figcaption{font-size:11px;max-width:130px}</style>\n</head><body>\n<h1>${pack.id} — confirm each card's identity (the files carry the names; the mapping is rank x 4 + suit)</h1>\n${confirm}\n<h2>the backs</h2>\n${backFigs}\n<h2>the faces</h2>\n${figures}\n</body></html>\n`,
  );
  console.log(`build-deck: filed 52 faces + ${backs.length} backs -> ${out}`);
  console.log(`build-deck: manifest -> src/ui/decks/${pack.id}-manifest.json`);
  console.log(`build-deck: calibration sheet -> ${out}/calibration.html (open it and confirm the identities${pack.confirm ? " — and the flagged credit" : ""})`);
}