/**
 * The deck builders — one dispatch per deck: `english` validates and moves the separated card files
 * (consumed on success, its own ruled ritual), while the kenney pixel decks slice their tilemaps into
 * per-card PNGs — sources copied, never consumed — and every mode emits the manifest plus a calibration sheet.
 */
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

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

/** Crop one region of a sheet to a file; a blank crop (one color) fails loudly — the grid is wrong. */
function magickCrop(src: string, rect: { x: number; y: number; w: number; h: number }, out: string): void {
  magick([src, "-crop", `${rect.w}x${rect.h}+${rect.x}+${rect.y}`, "+repage", out]);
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
  /** the diamond suit-only tile's row — the small deck's stand-in back */
  diamondRow?: number;
  out: string;
  name: string;
  etr: boolean;
}

const KENNEY: Record<string, KenneyPack> = {
  "kenney-small": {
    src: join("card images", "kenney", "cardsSmall_tilemap_packed.png"),
    w: 224, h: 96, cell: 16, cols: 14, rows: 6,
    suitRow: [3, 0, 1, 2],
    diamondRow: 1,
    out: "kenney-small",
    name: "Kenney Pixel — Small",
    etr: true,
  },
  "kenney-medium": {
    src: join("card images", "kenney", "cardsMedium_tilemap_packed.png"),
    w: 480, h: 320, cell: 32, cols: 15, rows: 10,
    suitRow: [3, 0, 1, 2],
    back: [1, 14],
    out: "kenney-medium",
    name: "Kenney Pixel — Medium",
    etr: false,
  },
  "kenney-large": {
    src: join("card images", "kenney", "cardsLarge_tilemap_packed.png"),
    w: 896, h: 256, cell: 64, cols: 14, rows: 4,
    suitRow: [3, 0, 1, 2],
    back: [1, 13],
    out: "kenney-large",
    name: "Kenney Pixel — Large",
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
  if (pack.back) {
    const [br, bc] = pack.back;
    magickCrop(pack.src, { x: bc * pack.cell + rx0, y: br * pack.cell + ry0, w: cw, h: ch }, join(out, "back0.png"));
    backNote = `the sheet's own back cell (row ${br}, col ${bc})`;
  } else {
    // the small sheet ships no back: the diamond-only tile stands in — the sheet asks the operator's eye
    magickCrop(pack.src, { x: 13 * pack.cell + rx0, y: (pack.diamondRow ?? 1) * pack.cell + ry0, w: cw, h: ch }, join(out, "back0.png"));
    backNote = `the diamond-only tile standing in — confirm or pick another on the calibration sheet`;
  }

  const manifest = {
    id: packId,
    name: pack.name,
    credit: { name: `${pack.name} playing cards`, author: "Kenney", license: "CC0", source: "kenney.nl" },
    page: { width: cw, height: ch },
    aspect: ch / cw,
    pixel: true,
    easyToRead: pack.etr,
    faces,
    backs: ["back0.png"],
  };
  writeFileSync(join("src", "ui", "decks", `${packId}-manifest.json`), JSON.stringify(manifest, null, 2) + "\n");

  const figures = Object.entries(faces)
    .map(([byte, file]) => {
      const rank = RANKS[Math.floor(Number(byte) / 4)];
      const suit = SUITS[Number(byte) % 4];
      return `<figure><img src="${file}" alt="${file}" /><figcaption>${rank} of ${suit} — ${file}</figcaption></figure>`;
    })
    .join("\n");
  writeFileSync(
    join(out, "calibration.html"),
    `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>${packId} deck calibration</title>\n<style>body{background:#123322;color:#eee;font-family:monospace}figure{display:inline-block;margin:4px;text-align:center}img{height:120px;display:block;border:1px solid #333;border-radius:8px;image-rendering:pixelated}figcaption{font-size:11px}</style>\n</head><body>\n<h1>${packId} — confirm each crop's identity (art ${cw}x${ch} from ${pack.cell}px cells)</h1>\n<p>backs: ${backNote}. pixel: true · easyToRead: ${pack.etr}.</p>\n<figure><img src="back0.png" alt="back0.png" /><figcaption>the back — back0.png</figcaption></figure>\n${figures}\n</body></html>\n`,
  );
  console.log(`build-deck: sliced 52 faces + back (${cw}x${ch}) -> ${out}`);
  console.log(`build-deck: manifest -> src/ui/decks/${packId}-manifest.json`);
  console.log(`build-deck: calibration sheet -> ${out}/calibration.html (open it and confirm the identities)`);
}

const mode = process.argv[2] ?? "";
if (mode === "" || (mode !== "english" && !(mode in KENNEY))) fail("usage: node scripts/build-deck.ts english|kenney-small|kenney-medium|kenney-large");
if (mode in KENNEY) {
  kenneyMain(mode);
  process.exit(0);
}

// --- the english flow: validate, move, normalize backs, emit manifest + calibration ---

const SRC = join("card images", "wikimediaimages", "english pattern individuals");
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
    name: "English Pattern playing Cards",
    author: "Loren Osborn",
    license: "CC0",
    source: "via Wikimedia Commons",
  },
  page: { width: pw, height: ph },
  aspect: ph / pw,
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