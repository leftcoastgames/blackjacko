/**
 * The pixel chip baker — one 32x36 png per piece in the pixel style: the body
 * circle filled, the side band below, the dotted face ring, and the
 * denomination in the Kenney Pixel font. Generated art — the credits ride the
 * font's asset entry. One run per chip refresh; the runtime preloads these
 * under the house keys while the active deck is pixel.
 */

import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { DENOMS, formatMoney } from "../src/ui/chips/defs.ts";

const FONT = join("card images", "kenney", "fonts", "Kenney Pixel.ttf");
const OUT = join("public", "assets", "chips", "pixel");
const W = 32;
const H = 36;
const CX = 16;
const CY = 16;
const R = 15;
const RING = 12;
const BAND = 3;

/** Run one convert; fail loudly on trouble. */
function magick(args: string[]): void {
  const r = spawnSync("convert", args, { stdio: "inherit" });
  if (r.error || r.status !== 0) {
    console.error("build-pixel-chips: convert failed — is ImageMagick installed?");
    process.exit(1);
  }
}

/** The dotted face ring: twelve one-pixel-plus dots around the radius. */
function ringDots(cx: number, cy: number, r: number, ink: string): string[] {
  const args: string[] = [];
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    const x = Math.round(cx + Math.cos(a) * r);
    const y = Math.round(cy + Math.sin(a) * r);
    args.push("-fill", ink, "-draw", `circle ${x},${y} ${x + 1},${y + 1}`);
  }
  return args;
}

/** Bake one chip png: body face, side band, dotted ring, and the denomination. */
function bakeChip(value: string, body: string, rim: string, ink: string, label: string): void {
  const out = join(OUT, `${value}.png`);
  magick([
    "-size", `${W}x${H}`, "xc:none",
    "-fill", rim, "-draw", `circle ${CX},${CY + BAND} ${CX},${CY + BAND + R}`,
    "-fill", body, "-draw", `rectangle ${CX - R},${CY} ${CX + R - 1},${CY + BAND}`,
    "-fill", body, "-draw", `circle ${CX},${CY} ${CX},${CY - R}`,
    ...ringDots(CX, CY, RING, ink),
    "-font", FONT, "-pointsize", "11", "-fill", ink, "-gravity", "center", "-draw", `text 0,-3 ${JSON.stringify(label)}`,
    "-strip", "-depth", "8",
    out,
  ]);
  console.log(`build-pixel-chips: ${value} -> ${out}`);
}

if (!existsSync(FONT)) fail(`the Kenney Pixel font is missing: ${FONT} — vendor it from the kenney fonts pack`);
if (!existsSync("card images")) fail("run from the repo root — card images/ is missing");
mkdirSync(OUT, { recursive: true });

function fail(msg: string): never {
  console.error(`build-pixel-chips: ${msg}`);
  process.exit(1);
}

for (const d of DENOMS) {
  const label = d.value >= 1000 ? `${d.value / 1000}K` : `${d.value}`;
  bakeChip(String(d.value), d.body, d.rim, d.ink, label);
}
bakeChip("0.5-heads", "#c6ccd4", "#8f97a1", "#2f343b", "0.5");
bakeChip("0.5-tails", "#c6ccd4", "#8f97a1", "#2f343b", "");

// the chip calibration sheet — the operator's identity pass over the set
const figs = [
  ...DENOMS.map((d) => `<figure><img src="${d.value}.png" alt="${d.value}" /><figcaption>${formatMoney(d.value)} — ${d.name}</figcaption></figure>`),
  `<figure><img src="0.5-heads.png" alt="half heads" /><figcaption>the half — heads</figcaption></figure>`,
  `<figure><img src="0.5-tails.png" alt="half tails" /><figcaption>the half — tails</figcaption></figure>`,
].join("\n");
writeFileSync(
  join(OUT, "calibration.html"),
  `<!doctype html>\n<html lang="en"><head><meta charset="utf-8"><title>pixel chip calibration</title>\n<style>body{background:#123322;color:#eee;font-family:monospace}figure{display:inline-block;margin:6px;text-align:center}img{height:108px;display:block;border:1px solid #333;border-radius:8px;image-rendering:pixelated}figcaption{font-size:11px}</style>\n</head><body>\n<h1>pixel chip calibration — confirm every denomination reads clean</h1>\n${figs}\n</body></html>\n`,
);
console.log(`build-pixel-chips: calibration sheet -> ${join(OUT, "calibration.html")}`);
