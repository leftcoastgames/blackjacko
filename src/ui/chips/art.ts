/**
 * The chip art bakery — one baked texture per denomination, drawn as the
 * classic vector cylinder: circle face, striped band, half-circle bulge;
 * stacked chips tile perfectly because the bulge is the face's lower half.
 */
import type Phaser from "phaser";
import { CHIPS } from "../../config.ts";
import { DENOMS, denomOf, formatMoney } from "./defs.ts";

/** The bakery's fixed art resolution: the face radius in baked pixels. */
const BAKE_R = 46;

/** The pad around the art — stroke bleed room, kept uniform for the origin math. */
const PAD = 3;

/** The chip's display geometry for one table: radius, band, and the sprite box. */
export interface ChipGeom {
  r: number;
  band: number;
  w: number;
  h: number;
  /** the face center's fraction of the texture height — the sprite origin y */
  originY: number;
}

/** Solve the chip geometry from the shared card width and the operator's scale dial. */
export function chipGeom(cardW: number, scale = 1): ChipGeom {
  return chipGeomOfR(Math.max(9, cardW * CHIPS.rFrac * scale));
}

/** The chip geometry from a solved radius — the board reads the solver's chipR directly. */
export function chipGeomOfR(r: number): ChipGeom {
  const band = r * CHIPS.bandFrac;
  return { r, band, w: r * 2, h: r * 2 + band, originY: (PAD + BAKE_R) / (PAD * 2 + BAKE_R * 2 + bandOf(BAKE_R)) };
}

/** The band's baked height at the bakery's fixed resolution. */
function bandOf(r: number): number {
  return r * CHIPS.bandFrac;
}

/** The texture key for one denomination — stable across the whole session. */
export function chipKey(value: number): string {
  return `bjchip-${value}`;
}

/** Draw the side wall: the band rect closed by the bottom half-circle bulge. */
function wallPath(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, band: number): void {
  g.beginPath();
  g.moveTo(cx - r, cy);
  g.lineTo(cx - r, cy + band);
  g.arc(cx, cy + band, r, Math.PI, 0, true);
  g.closePath();
}

/** Draw one denomination's face: rings, dash print, money, and metal gleams. */
function paintFace(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, value: number): void {
  const d = denomOf(value);
  const metal = d.name === "silver" || d.name === "gold";
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  if (metal) {
    const grad = g.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
    grad.addColorStop(0, "#ffffff");
    grad.addColorStop(0.45, d.body);
    grad.addColorStop(1, d.rim);
    g.fillStyle = grad;
  } else {
    g.fillStyle = d.body;
  }
  g.fill();
  g.lineWidth = Math.max(1.5, r * 0.055);
  g.strokeStyle = d.rim;
  g.stroke();
  // the top-left gleam and bottom-right shade — cheap cylinder light
  g.save();
  g.beginPath();
  g.arc(cx, cy, r * 0.94, 0, Math.PI * 2);
  g.clip();
  g.globalAlpha = 0.16;
  g.fillStyle = "#ffffff";
  g.beginPath();
  g.arc(cx - r * 0.28, cy - r * 0.3, r * 0.85, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = "#000000";
  g.beginPath();
  g.arc(cx + r * 0.4, cy + r * 0.45, r * 0.9, 0, Math.PI * 2);
  g.fill();
  g.restore();
  // the edge print: dashed ring, then the thin inner ring
  g.save();
  g.strokeStyle = d.ink;
  g.globalAlpha = 0.5;
  g.lineWidth = Math.max(1.5, r * 0.085);
  g.setLineDash([r * 0.22, r * 0.19]);
  g.beginPath();
  g.arc(cx, cy, r * 0.76, 0, Math.PI * 2);
  g.stroke();
  g.setLineDash([]);
  g.globalAlpha = 0.4;
  g.lineWidth = Math.max(1, r * 0.04);
  g.beginPath();
  g.arc(cx, cy, r * 0.56, 0, Math.PI * 2);
  g.stroke();
  g.restore();
  // the money: bold, centered, shrunk until the chord swallows it
  g.fillStyle = d.ink;
  g.textAlign = "center";
  g.textBaseline = "middle";
  let size = r * 0.42;
  const label = formatMoney(value);
  g.font = `bold ${size}px monospace`;
  while (size > 6 && g.measureText(label).width > r * 1.24) {
    size -= 1;
    g.font = `bold ${size}px monospace`;
  }
  g.fillText(label, cx, cy + size * 0.06);
}

/** Bake one denomination's cylinder; safe to call repeatedly — one texture per key. */
export function bakeChip(scene: Phaser.Scene, value: number): string {
  const key = chipKey(value);
  if (scene.textures.exists(key)) return key;
  const r = BAKE_R;
  const band = bandOf(r);
  const cv = document.createElement("canvas");
  cv.width = PAD * 2 + r * 2;
  cv.height = PAD * 2 + r * 2 + band;
  const g = cv.getContext("2d");
  if (!g) return key;
  const cx = PAD + r;
  const cy = PAD + r;
  const d = denomOf(value);
  // the side wall: band + bulge, striped by six edge spots, outlined clean
  wallPath(g, cx, cy, r, band);
  g.fillStyle = d.body;
  g.fill();
  g.save();
  wallPath(g, cx, cy, r, band);
  g.clip();
  const spots = 6;
  const cell = (r * 2) / spots;
  const spotW = cell * 0.52;
  g.fillStyle = d.spot;
  for (let i = 0; i < spots; i++) {
    const sx = cx - r + cell * (i + 0.5) - spotW / 2;
    g.fillRect(sx, cy - band, spotW, band * 3);
  }
  // the wall's own shading: dark at the bulge's foot, light at its crest
  g.globalAlpha = 0.25;
  g.fillStyle = "#000000";
  g.fillRect(cx - r, cy + band - Math.max(1, band * 0.16), r * 2, Math.max(1, band * 0.16));
  g.restore();
  wallPath(g, cx, cy, r, band);
  g.lineWidth = Math.max(1.5, r * 0.055);
  g.strokeStyle = d.rim;
  g.stroke();
  paintFace(g, cx, cy, r, value);
  scene.textures.addCanvas(key, cv);
  return key;
}

/** The half-dollar piece's baked radius — slimmer and smaller than any chip's. */
const HALF_BAKE_R = 36;

/** The half-dollar piece's display geometry: slightly smaller, slimmer than any chip. */
export function halfGeom(cardW: number, scale = 1): ChipGeom {
  return halfGeomOfR(Math.max(7, cardW * CHIPS.halfRFrac * scale));
}

/** The half-piece geometry from a solved radius — the piece rides the chip dial at its own fraction. */
export function halfGeomOfR(r: number): ChipGeom {
  const band = r * CHIPS.halfBandFrac;
  return { r, band, w: r * 2, h: r * 2 + band, originY: (PAD + HALF_BAKE_R) / (PAD * 2 + HALF_BAKE_R * 2 + HALF_BAKE_R * 0.3) };
}

/** The half-dollar piece's texture keys — two silver shades, heads and tails. */
export function halfKey(side: "heads" | "tails"): string {
  return `bjhalf-${side}`;
}

/** The pixel chip texture keys — the baked pngs preload under these while the active deck is pixel. */
export function pxChipKey(value: number): string {
  return `bjchip-px-${value}`;
}

/** The pixel half-dollar's texture keys. */
export function pxHalfKey(side: "heads" | "tails"): string {
  return `bjhalf-px-${side}`;
}

/** Bake one side of the half-dollar piece: silver, blank, slimmer than any chip. */
export function bakeHalf(scene: Phaser.Scene, side: "heads" | "tails"): string {
  const key = halfKey(side);
  if (scene.textures.exists(key)) return key;
  const r = HALF_BAKE_R;
  const band = Math.round(r * 0.3);
  const cv = document.createElement("canvas");
  cv.width = PAD * 2 + r * 2;
  cv.height = PAD * 2 + r * 2 + band;
  const g = cv.getContext("2d");
  if (!g) return key;
  const cx = PAD + r;
  const cy = PAD + r;
  const body = side === "heads" ? "#eef0f4" : "#c9cfd8";
  const rim = side === "heads" ? "#a9b0bb" : "#8f97a1";
  wallPath(g, cx, cy, r, band);
  g.fillStyle = body;
  g.fill();
  g.save();
  wallPath(g, cx, cy, r, band);
  g.clip();
  g.globalAlpha = 0.28;
  g.fillStyle = "#000000";
  g.fillRect(cx - r, cy + band - Math.max(1, band * 0.14), r * 2, Math.max(1, band * 0.14));
  g.restore();
  wallPath(g, cx, cy, r, band);
  g.lineWidth = Math.max(1.5, r * 0.05);
  g.strokeStyle = rim;
  g.stroke();
  const grad = g.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  grad.addColorStop(0, "#ffffff");
  grad.addColorStop(0.5, body);
  grad.addColorStop(1, rim);
  g.beginPath();
  g.arc(cx, cy, r, 0, Math.PI * 2);
  g.fillStyle = grad;
  g.fill();
  g.lineWidth = Math.max(1.5, r * 0.05);
  g.strokeStyle = rim;
  g.stroke();
  g.save();
  g.strokeStyle = "#7a828d";
  g.globalAlpha = 0.45;
  g.lineWidth = Math.max(1, r * 0.05);
  g.setLineDash([r * 0.09, r * 0.075]);
  g.beginPath();
  g.arc(cx, cy, r * 0.8, 0, Math.PI * 2);
  g.stroke();
  g.setLineDash([]);
  g.restore();
  scene.textures.addCanvas(key, cv);
  return key;
}

/** Bake every denomination once — the felt calls this before the first chip spawns. */
export function bakeAllChips(scene: Phaser.Scene): void {
  for (const d of DENOMS) bakeChip(scene, d.value);
}
