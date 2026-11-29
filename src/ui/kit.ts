/**
 * The render kit — the only sanctioned way to create Phaser game objects or
 * wire interactivity (spec E8's hard law). Every creator requires an SR
 * description and registers with the registry; undescribed objects cannot compile.
 */
import Phaser from "phaser";
import type { Rect } from "../layout/table.ts";
import { CUT_CARD } from "../config.ts";
import { registerObject, unregisterObject } from "./domshell.ts";

/** Options for a kit-created rectangle. */
export interface KitRectOptions {
  id: string;
  sr: string;
  color: number;
  alpha?: number;
  outlined?: boolean;
  debug?: boolean;
}

/** Options for a kit-created text object. */
export interface KitTextOptions {
  /** The browsed-map id — omit for felt text that is pure sighted flavor (the credit lower-third). */
  id?: string;
  /** The browsed-map description — omit together with id when the SR layer owns the information elsewhere. */
  sr?: string;
  color?: string;
  size?: number;
  /** multi-line alignment (Phaser defaults to left) */
  align?: "left" | "center" | "right";
  /** the word-wrap width in px — long display text wraps instead of leaving the window (E24) */
  wrap?: number;
  /** outline color — the universal table-text style is white fill with a black stroke (ruled 2c.4) */
  stroke?: string;
  /** outline thickness in px (default 0 — no stroke) */
  strokeWidth?: number;
  debug?: boolean;
}

/** Create a described rectangle: the felt, zones, spots — everything boxy. */
export function rect(scene: Phaser.Scene, r: Rect, opts: KitRectOptions): Phaser.GameObjects.Rectangle {
  const g = scene.add.rectangle(r.x, r.y, r.w, r.h, opts.color, opts.alpha ?? 1).setOrigin(0, 0);
  if (opts.outlined) g.setStrokeStyle(1, 0xffffff, 0.6);
  registerObject(opts.id, opts.debug ? "debug" : "region", opts.sr);
  return g;
}

/** Create a described container — grouped children move and rotate as one (the shuffler's rising shoe). */
export function container(
  scene: Phaser.Scene,
  x: number,
  y: number,
  opts: { id: string; sr: string; debug?: boolean },
): Phaser.GameObjects.Container {
  const c = scene.add.container(x, y);
  registerObject(opts.id, opts.debug ? "debug" : "region", opts.sr);
  return c;
}

/** Create a described text object: readouts, labels, zone tags. */
export function text(
  scene: Phaser.Scene,
  x: number,
  y: number,
  content: string,
  opts: KitTextOptions,
): Phaser.GameObjects.Text {
  const t = scene.add.text(x, y, content, {
    fontFamily: "monospace",
    fontSize: `${opts.size ?? 14}px`,
    color: opts.color ?? "#e8f5ee",
    align: opts.align ?? "left",
    stroke: opts.stroke,
    strokeThickness: opts.strokeWidth ?? 0,
    wordWrap: opts.wrap ? { width: opts.wrap } : undefined,
  });
  if (opts.id && opts.sr) registerObject(opts.id, opts.debug ? "debug" : "text", opts.sr);
  return t;
}

/** Options for a kit-created image. */
export interface KitImageOptions {
  /** the browsed-map id — registration happens only when both id and sr are given (rebuilds re-skin silently) */
  id?: string;
  sr?: string;
  debug?: boolean;
}

/** Create a described image (a card, a chip — anything textured). */
export function image(
  scene: Phaser.Scene,
  key: string,
  x: number,
  y: number,
  opts: KitImageOptions,
): Phaser.GameObjects.Image {
  const img = scene.add.image(x, y, key);
  if (opts.id && opts.sr) registerObject(opts.id, opts.debug ? "debug" : "image", opts.sr);
  return img;
}

/** Options for a kit-created rounded rectangle. */
export interface KitRoundRectOptions {
  id: string;
  sr: string;
  /** fill color — omitted when fill is false */
  color?: number;
  alpha?: number;
  /** outline-only when false (default true) */
  fill?: boolean;
  /** outline color — drawn when present */
  stroke?: number;
  /** outline width in px (default 2) */
  strokeWidth?: number;
  /** corner radius in px */
  radius: number;
  debug?: boolean;
}

/** Create a described rounded rectangle (the cut card, drawn chips). */
export function roundRect(
  scene: Phaser.Scene,
  r: Rect,
  opts: KitRoundRectOptions,
): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics();
  if (opts.fill !== false && opts.color !== undefined) {
    g.fillStyle(opts.color, opts.alpha ?? 1);
    g.fillRoundedRect(r.x, r.y, r.w, r.h, opts.radius);
  }
  if (opts.stroke !== undefined) {
    g.lineStyle(opts.strokeWidth ?? 2, opts.stroke, opts.alpha ?? 1);
    g.strokeRoundedRect(r.x, r.y, r.w, r.h, opts.radius);
  }
  registerObject(opts.id, opts.debug ? "debug" : "region", opts.sr);
  return g;
}

/** The ceremony's click curtain: an invisible full-area zone that swallows every object-level pointer while it stands — topOnly makes it the only receiver (ruled 2026-11-23). */
export function curtain(scene: Phaser.Scene, r: Rect, id: string): Phaser.GameObjects.Zone {
  const z = scene.add.zone(r.x, r.y, r.w, r.h).setOrigin(0, 0);
  z.setInteractive(new Phaser.Geom.Rectangle(0, 0, r.w, r.h), Phaser.Geom.Rectangle.Contains);
  registerObject(id, "debug", "The table is busy — the shoe ceremony owns the table.");
  return z;
}
/** The bet circle as a real card: a baked stroked-circle texture in an Image — center-origin (the cut-card law). */
export function circle(
  scene: Phaser.Scene,
  x: number,
  y: number,
  r: number,
  opts: { id: string; sr: string; stroke: number; strokeWidth?: number; debug?: boolean },
): Phaser.GameObjects.Image {
  const key = `bet-circle-${r}`;
  if (!scene.textures.exists(key)) {
    const width = opts.strokeWidth ?? 2;
    const d = Math.ceil(r * 2 + width * 2);
    const canvas = document.createElement("canvas");
    canvas.width = d;
    canvas.height = d;
    const ctx = canvas.getContext("2d")!;
    ctx.strokeStyle = `#${opts.stroke.toString(16).padStart(6, "0")}`;
    ctx.lineWidth = width;
    ctx.beginPath();
    ctx.arc(d / 2, d / 2, r, 0, Math.PI * 2);
    ctx.stroke();
    scene.textures.addCanvas(key, canvas);
  }
  const img = scene.add.image(x, y, key);
  registerObject(opts.id, opts.debug ? "debug" : "image", opts.sr);
  return img;
}
/** The cut card as a real card: a baked texture in an Image — center-origin, moved by the same place() as every sprite. */
export function cutCard(
  scene: Phaser.Scene,
  x: number,
  y: number,
  w: number,
  h: number,
  opts: { id: string; sr: string; debug?: boolean; pixelKey?: string },
): Phaser.GameObjects.Image {
  const key = opts.pixelKey && scene.textures.exists(opts.pixelKey) ? opts.pixelKey : "cut-card";
  if (!scene.textures.exists(key)) {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 358;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = `#${CUT_CARD.red.toString(16).padStart(6, "0")}`;
    ctx.beginPath();
    ctx.roundRect(0, 0, 256, 358, 358 * CUT_CARD.radius);
    ctx.fill();
    scene.textures.addCanvas(key, canvas);
  }
  const img = scene.add.image(x, y, key);
  img.setDisplaySize(w, h);
  registerObject(opts.id, opts.debug ? "debug" : "image", opts.sr);
  return img;
}

/** Create a described graphics canvas — the sanctioned escape hatch for bespoke vector art (the wood rail). */

/** Create a described graphics canvas — the sanctioned escape hatch for bespoke vector art (the wood rail). */
export function graphics(
  scene: Phaser.Scene,
  opts: { id: string; sr: string; debug?: boolean },
): Phaser.GameObjects.Graphics {
  const g = scene.add.graphics();
  registerObject(opts.id, opts.debug ? "debug" : "region", opts.sr);
  return g;
}

/** Options for mounting a pre-rendered canvas as a described image. */
export interface KitCanvasOptions {
  id: string;
  sr: string;
  debug?: boolean;
}

/** Mount a pre-rendered canvas (a procedural texture) as a described image. */
export function canvasImage(
  scene: Phaser.Scene,
  r: Rect,
  canvas: HTMLCanvasElement,
  key: string,
  opts: KitCanvasOptions,
): Phaser.GameObjects.Image {
  if (!scene.textures.exists(key)) scene.textures.addCanvas(key, canvas);
  const img = scene.add.image(r.x, r.y, key).setOrigin(0, 0);
  img.setDisplaySize(r.w, r.h);
  registerObject(opts.id, opts.debug ? "debug" : "image", opts.sr);
  return img;
}

/** Create a described particle emitter — the kit's one door to the particle system (effects branch). */
export function particles(
  scene: Phaser.Scene,
  x: number,
  y: number,
  key: string,
  config: Phaser.Types.GameObjects.Particles.ParticleEmitterConfig,
  opts: { id: string; sr: string; debug?: boolean },
): Phaser.GameObjects.Particles.ParticleEmitter {
  const em = scene.add.particles(x, y, key, config);
  registerObject(opts.id, opts.debug ? "debug" : "region", opts.sr);
  return em;
}

/** Make a kit-created object tappable — the one interactivity door. */
export function interactive(obj: Phaser.GameObjects.Text | Phaser.GameObjects.Image | Phaser.GameObjects.Rectangle, useHandCursor = true): void {
  obj.setInteractive(useHandCursor ? { useHandCursor: true } : undefined);
}

/** Destroy a kit-created object and drop its registry entries. */
export function destroy(
  scene: Phaser.Scene,
  obj:
    | Phaser.GameObjects.Rectangle
    | Phaser.GameObjects.Text
    | Phaser.GameObjects.Image
    | Phaser.GameObjects.Graphics
    | Phaser.GameObjects.TileSprite
    | Phaser.GameObjects.Particles.ParticleEmitter,
  id: string,
): void {
  unregisterObject(id);
  unregisterObject(`debug:${id}`);
  obj.destroy();
  void scene;
}