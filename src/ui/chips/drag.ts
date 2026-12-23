/**
 * The chip drag controller — the felt's pointer law: a stack's body hefts
 * the whole pile, the top chip's face plucks just that chip; while a pile
 * is held, the mouse wheel riffles it. One listener set, manual hit-tests.
 */
import type Phaser from "phaser";
import type { ChipStack } from "./stack.ts";
import { suppressFeltTaps } from "../domshell.ts";

/** What the host (the board) must provide to the dragger. */
export interface DragHost {
  /** True while chip interaction is off (round in flight, or operator mute). */
  locked(): boolean;
  /** The pointer crossed the felt: the host shows or clears its hover affordance. */
  hover(px: number, py: number): void;
  /** Resolve a grab at a world point into a held stack, or null. */
  tryGrab(px: number, py: number): DragHandle | null;
  /** A quick tap (press and release without drag travel) — the host dispatches the context action (ruled 2026-11-03). */
  tapAt(px: number, py: number): void;
  /** Resolve a drop: the host owns zone rules and merge animations. */
  dropDrag(handle: DragHandle, px: number, py: number): void;
  /** Return a held pile home — the nowhere-drop and lock-release path. */
  cancelDrag(handle: DragHandle): void;
  /** True while the wheel-riffle fidget is enabled. */
  riffleOnWheel(): boolean;
  /** Fire one riffle on the held stack (the host owns sound and queueing). */
  riffle(stack: ChipStack): void;
  /** Right-click: break the stack's top chip into its best change. */
  breakAt(px: number, py: number): void;
}

/** The pointer travel that separates a tap from a drag (CSS px — the touch-tuned click slop). */
const TAP_TRAVEL = 10;

/** A press pending its verdict: armed until pointer travel separates the drag from the tap. */
interface PendingPress {
  worldX: number;
  worldY: number;
}

/** One live grab: the held stack, the grab offset, and the click law's memory. */
export interface DragHandle {
  stack: ChipStack;
  offX: number;
  offY: number;
  /** the pointer's press point — pointer travel from here separates a click from a drag */
  downX: number;
  downY: number;
  /** the stack's pre-grab base — a click restores it, so a flipped piece never hops to the cursor */
  originX: number;
  originY: number;
}

/** Pointer gesture state: the live grab, the armed press, hover, and the riffle queue. */
export class ChipDragger {
  private handle: DragHandle | null = null;
  private pending: PendingPress | null = null;
  private riffling = false;
  private riffleQueue = 0;
  private movers: (() => void)[] = [];

  /** Wire the scene-level listeners; the board mounts one dragger per scene. */
  constructor(private readonly scene: Phaser.Scene, private readonly host: DragHost) {
    this.scene.input.mouse?.disableContextMenu();
    const down = (p: Phaser.Input.Pointer): void => this.onDown(p);
    const move = (p: Phaser.Input.Pointer): void => this.onMove(p);
    const up = (p: Phaser.Input.Pointer): void => this.onUp(p);
    const wheel = (p: Phaser.Input.Pointer, _over: unknown, _dx: number, dy: number): void => this.onWheel(p, dy);
    scene.input.on("pointerdown", down);
    scene.input.on("pointermove", move);
    scene.input.on("pointerup", up);
    scene.input.on("wheel", wheel);
    this.movers = [
      () => scene.input.off("pointerdown", down),
      () => scene.input.off("pointermove", move),
      () => scene.input.off("pointerup", up),
      () => scene.input.off("wheel", wheel),
    ];
  }

  /** A press: the left button arms the pending gesture, the right breaks the top chip into change; a stale handle from a missed release re-homes its stack first (the stranded-drag heal, nit 7's class, 2026-12-22). */
  private onDown(p: Phaser.Input.Pointer): void {
    if (this.host.locked()) return;
    if (p.rightButtonDown()) {
      this.host.breakAt(p.worldX, p.worldY);
      return;
    }
    if (this.handle) {
      this.host.cancelDrag(this.handle); // the release was missed (an alt-tab, a lost pointerup) — the money goes home before the new gesture arms
      this.handle = null;
    }
    if (this.pending) return;
    this.pending = { worldX: p.worldX, worldY: p.worldY };
  }

  /** A move: the hovered chip wears the ring; past the tap threshold the grab materializes and the pile chases. */
  private onMove(p: Phaser.Input.Pointer): void {
    if (this.host.locked()) {
      this.pending = null; // the ceremony (or a lock) owns the table — an armed press dies, the hover ring stands down (ruled 2026-11-23)
      return;
    }
    this.host.hover(p.worldX, p.worldY);
    if (this.handle) {
      this.handle.stack.setBase(p.worldX - this.handle.offX, p.worldY - this.handle.offY);
      return;
    }
    if (this.pending && Math.hypot(p.worldX - this.pending.worldX, p.worldY - this.pending.worldY) > TAP_TRAVEL) {
      const at = this.pending;
      this.pending = null;
      const handle = this.host.tryGrab(at.worldX, at.worldY); // the drag begins where the finger landed
      if (!handle) return;
      this.handle = handle;
      this.scene.input.setDefaultCursor("grabbing");
      this.handle.stack.setBase(p.worldX - this.handle.offX, p.worldY - this.handle.offY);
    }
  }

  /** A release: a still-armed press is a tap (the host acts); a live grab resolves its drop. */
  private onUp(p: Phaser.Input.Pointer): void {
    if (this.pending && this.host.locked()) {
      this.pending = null; // an armed press never taps through a lock — the ceremony's own release owns this (ruled 2026-11-23)
      return;
    }
    if (this.pending) {
      this.pending = null;
      this.host.tapAt(p.worldX, p.worldY);
      return;
    }
    if (!this.handle) return;
    const handle = this.handle;
    this.handle = null;
    this.riffleQueue = 0;
    this.scene.input.setDefaultCursor("grab");
    this.host.dropDrag(handle, p.worldX, p.worldY);
    suppressFeltTaps(400); // the release's own pointer events die here — a finished drag never clicks what's beneath it (nit 15, 2026-12-22)
  }

  /** The wheel while holding a multi-chip pile: one riffle per notch. */
  private onWheel(_p: Phaser.Input.Pointer, dy: number): void {
    if (!this.handle || Math.abs(dy) < 1) return;
    if (!this.host.riffleOnWheel() || this.handle.stack.count < 2) return;
    if (this.riffling) {
      this.riffleQueue = Math.min(2, this.riffleQueue + 1);
      return;
    }
    this.playRiffle();
  }

  /** Run one riffle now, draining the queue when it lands. */
  private playRiffle(): void {
    const stack = this.handle?.stack;
    if (!stack) return;
    this.riffling = true;
    this.host.riffle(stack);
    this.scene.time.delayedCall(900, () => {
      this.riffling = false;
      if (this.riffleQueue > 0 && this.handle) {
        this.riffleQueue -= 1;
        this.playRiffle();
      }
    });
  }

  /** Force-release the live grab, if any (locks and deal demand the felt). */
  cancelActive(): void {
    if (!this.handle) return;
    const handle = this.handle;
    this.handle = null;
    this.riffleQueue = 0;
    this.scene.input.setDefaultCursor("grab");
    this.host.cancelDrag(handle);
  }

  /** Unwire every listener (scene shutdown). */
  dispose(): void {
    for (const off of this.movers) off();
    this.movers = [];
  }
}
