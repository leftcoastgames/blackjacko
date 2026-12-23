/**
 * The credit lower-third as felt-native text — the same monospace, size, and
 * color as the accuracy readout it joins, tweening in from the left as it
 * becomes opaque and reversing on the way out (ruled 2026-11-05: 1s/3s/1s).
 */

import Phaser from "phaser";
import { CREDITS } from "../../config.ts";
import { text } from "../kit.ts";
import type { TableLayout } from "../../layout/table.ts";

/** One credit lower-third: felt text one line-slot above the Last Mistake line, sliding and fading per the ruled timings. */
export class CreditLowerThird {
  private t: Phaser.GameObjects.Text | null = null;
  private hiding = false;
  private tweens: Phaser.Tweens.Tween[] = [];
  private home = 0;
  private slide = 0;

  constructor(private readonly scene: Phaser.Scene) {}

  /** Place and tween the credit in — a fire during a live credit cancels and restarts cleanly. */
  show(content: string, l: TableLayout): void {
    this.clear();
    const size = l.metrics.textSize;
    this.home = l.controls.x;
    this.slide = size * 2;
    // one line-slot above the Last Mistake line — the readout's own 1.3 line-height law
    const y = l.controls.y - size * 0.5 - 4 * size * 1.3;
    this.t = text(this.scene, this.home - this.slide, y, content, {
      color: "#e8d9a8",
      size,
      stroke: "#000000",
      strokeWidth: 3,
    });
    this.t.setOrigin(0, 1);
    this.t.setDepth(CREDITS.depth); // the credits read above the ritual — the old -15 buried them under the chips (2c.4 superseded, re-ruled 2026-12-22)
    this.t.setAlpha(0);
    this.tweens.push(
      this.scene.tweens.add({
        targets: this.t,
        x: this.home,
        alpha: 1,
        duration: 1000, // LOWER_THIRD.inMs
        ease: "Sine.easeOut",
      }),
    );
  }

  /** Tween the credit out in reverse — the reference holds until the tween's own completion destroys the text, so a removed out-tween never orphans it. */
  hide(): void {
    if (!this.t || this.hiding) return;
    this.hiding = true;
    const t = this.t;
    for (const tw of this.tweens) tw.remove(); // any in-flight in-tween dies; only the out runs from here
    this.tweens = [];
    this.tweens.push(
      this.scene.tweens.add({
        targets: t,
        x: this.home - this.slide,
        alpha: 0,
        duration: 1000, // LOWER_THIRD.outMs
        ease: "Sine.easeIn",
        onComplete: () => {
          t.destroy();
          if (this.t === t) this.t = null;
        },
      }),
    );
  }

  /** Kill every tween and the live text — the reset a re-fire runs first; the out-tween's target dies here too. */
  private clear(): void {
    for (const tw of this.tweens) tw.remove();
    this.tweens = [];
    if (this.t) {
      this.t.destroy();
      this.t = null;
    }
    this.hiding = false;
  }
}