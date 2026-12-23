/**
 * The physical chip stack — one vertical pile of baked cylinder sprites,
 * bottom-up, with the grab hit-tests (top face vs body), the riffle's
 * transient per-chip offsets, and the sync that glues sprites to the base.
 */
import type Phaser from "phaser";
import { CHIPS } from "../../config.ts";
import { destroy } from "../kit.ts";
import type { ChipGeom } from "./art.ts";
import { isPiece, sumChips } from "./defs.ts";

/** One physical chip: its sprite, its denomination, its transient riffle offset. */
export interface Chip {
  img: Phaser.GameObjects.Image;
  denom: number;
  /** the kit registration id — destroy must unregister through the same door */
  id: string;
  /** the inventory's ledger id — every sprite pairs with exactly one owned chip */
  invId: number;
  ox: number;
  oy: number;
}

/** Where a stack lives — the drop rules branch on this. */
export type StackZone = "tray" | "slot" | "bet" | "winnings" | "insurance" | "sidebet" | "collection" | "free" | "drag" | "shelf";

/** The stack's birth dependencies: the scene, the live geometry, the chip factory. */
export interface StackDeps {
  scene: Phaser.Scene;
  geom: () => ChipGeom;
  /** the half-dollar piece's own geometry — thinner, smaller, its own sync sizing */
  pieceGeom: () => ChipGeom;
  /** create one registered chip sprite (the board owns ids and the kit door) */
  factory: (denom: number) => Chip;
}

/** The face-center y of chip i, relative to the base — the stacking law. */
export function slotRel(i: number, geom: ChipGeom): number {
  return -(geom.r + geom.band * (i + 1));
}

/** A vertical stack of chips: model, sprites, and hit-tests in one object. */
export class ChipStack {
  /** bottom-up: chips[0] carries the bulge, the last chip shows its face */
  chips: Chip[] = [];
  baseX = 0;
  baseY = 0;
  zone: StackZone = "free";
  /** the owning player line for bet/winnings stacks */
  line = 0;
  /** the tray slot index — restacking and relayout key on it */
  slot = -1;
  /** the tray placeholder's remembered denomination — an emptied rack stack keeps its cell for its own kind (ruled 2026-11-03) */
  homeDenom?: number;
  /** the depth baseline — dragged stacks ride above every resting pile */
  depthBase: number = CHIPS.depth;

  /** Build an empty stack around its dependencies. */
  constructor(private readonly deps: StackDeps) {}

  /** The stack's money — every chip's denomination summed. */
  get value(): number {
    return sumChips(this.chips.map((c) => c.denom));
  }

  /** How many chips stand in the pile. */
  get count(): number {
    return this.chips.length;
  }

  /** True when the pile stands empty. */
  get empty(): boolean {
    return this.chips.length === 0;
  }

  /** The live geometry the stack places its chips by. */
  get geom(): ChipGeom {
    return this.deps.geom();
  }

  /** The top chip's face center in world space — the single-chip grab target. */
  topFace(): { x: number; y: number } {
    const top = this.chips[this.chips.length - 1];
    const g = this.geom;
    return { x: this.baseX + (top?.ox ?? 0), y: this.baseY + slotRel(Math.max(0, this.chips.length - 1), g) + (top?.oy ?? 0) };
  }

  /** The stack's bounding box: the full silhouette, measured over the chips' actual offsets. */
  bounds(): { x: number; y: number; w: number; h: number } {
    const g = this.geom;
    const h = g.r * 2 + g.band * this.chips.length;
    let minX = -g.r;
    let maxX = g.r;
    let minY = -g.band;
    let maxY = 0;
    for (const chip of this.chips) {
      minX = Math.min(minX, chip.ox - g.r);
      maxX = Math.max(maxX, chip.ox + g.r);
      minY = Math.min(minY, chip.oy - g.band);
      maxY = Math.max(maxY, chip.oy);
    }
    return { x: this.baseX + minX, y: this.baseY - h + minY, w: maxX - minX, h: h + maxY - minY };
  }

  /** True when the point sits inside the stack's bounding box (slack included). */
  hitBody(px: number, py: number): boolean {
    const g = this.geom;
    const b = this.bounds();
    const slack = g.r * 0.12;
    return px >= b.x - slack && px <= b.x + b.w + slack && py >= b.y - slack && py <= b.y + b.h + slack;
  }

  /** True when the point sits on the top chip's face disc — the top-chip grab. */
  hitTopFace(px: number, py: number): boolean {
    if (this.chips.length === 0) return false;
    const g = this.geom;
    const f = this.topFace();
    const dx = px - f.x;
    const dy = py - f.y;
    return dx * dx + dy * dy <= g.r * g.r * 1.1;
  }

  /** Add one chip on top — the stacking law seats it, smallest chips crown the pile. */
  addTop(denom: number): Chip {
    const chip = this.deps.factory(denom);
    this.chips.push(chip);
    this.sortLaw();
    this.sync();
    return chip;
  }

  /** Insert pre-made chips on top — the stacking law re-seats the whole pile, smallest on top. */
  addChips(chips: Chip[]): void {
    this.chips.push(...chips);
    this.sortLaw();
    this.sync();
  }

  /** The stacking law: big chips below, small on top — the half-dollar piece (the smallest) always crowns the pile. */
  private sortLaw(): void {
    this.chips.sort((a, b) => b.denom - a.denom);
  }

  /** The auto-fix law: on any composition change, re-seat the pile big-below-small — pieces crown. */
  reseat(): void {
    this.sortLaw();
    this.sync();
  }

  /** Insert one pre-made chip at an arbitrary index (the riffle's interleave). */
  insertAt(index: number, chip: Chip): void {
    this.chips.splice(index, 0, chip);
    this.sync();
  }

  /** Pop the top chip off (not destroyed — the caller owns it now). */
  takeTop(): Chip | undefined {
    const chip = this.chips.pop();
    this.sync();
    return chip;
  }

  /** Take the top n chips off, top-first order preserved for the flight out. */
  takeTopN(n: number): Chip[] {
    const out: Chip[] = [];
    for (let i = 0; i < n; i++) {
      const chip = this.chips.pop();
      if (!chip) break;
      out.unshift(chip);
    }
    this.sync();
    return out;
  }

  /** Take every chip, emptying the stack without destroying anything. */
  takeAll(): Chip[] {
    const out = this.chips;
    this.chips = [];
    return out;
  }

  /** Place every sprite at its slot: base plus stacking law plus riffle offsets — pieces size themselves. */
  sync(): void {
    const g = this.geom;
    const pg = this.deps.pieceGeom();
    for (const [i, chip] of this.chips.entries()) {
      const piece = isPiece(chip.denom);
      chip.img.x = this.baseX + chip.ox;
      chip.img.y = this.baseY + slotRel(i, g) + chip.oy;
      chip.img.setDisplaySize(piece ? pg.w : g.w, piece ? pg.h : g.h);
      chip.img.setOrigin(0.5, piece ? pg.originY : g.originY);
      chip.img.setDepth(this.depthBase + i);
    }
  }

  /** Move to a zone: the zone picks the depth band, then the pile re-syncs. */
  setZone(zone: StackZone): void {
    this.zone = zone;
    this.depthBase = ChipStack.depthFor(zone, 0);
    this.sync();
  }

  /** Move the base point and re-place every chip — the drag follow's one call. */
  setBase(x: number, y: number): void {
    this.baseX = x;
    this.baseY = y;
    this.sync();
  }

  /** Zero every chip's transient offset — the riffle's clean slate. */
  clearOffsets(): void {
    for (const chip of this.chips) {
      chip.ox = 0;
      chip.oy = 0;
    }
    this.sync();
  }

  /** The whole pile's height in pixels — the tray's clipping allowance. */
  height(): number {
    const g = this.geom;
    return g.r * 2 + g.band * this.chips.length;
  }

  /** Destroy every sprite through the kit door and empty the model. */
  destroyAll(): void {
    for (const chip of this.chips) destroy(this.deps.scene, chip.img, chip.id);
    this.chips = [];
  }

  /** The resting depth for this stack's zone — dragged stacks ride higher; chips step 0.1 per chip so a full 20-stack stays inside its band. */
  static depthFor(zone: StackZone, i: number): number {
    return (zone === "drag" ? CHIPS.dragDepth : CHIPS.depth) + i * 0.1;
  }
}
