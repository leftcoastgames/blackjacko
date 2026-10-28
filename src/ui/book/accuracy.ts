/**
 * The decision-adjudicator's felt layer: the tallies (this shoe, last shoe,
 * session) and the three-line readout above the Book button, plus the
 * Correct!/Incorrect. flash. Felt depth — under the cards and the chips.
 */
import type Phaser from "phaser";
import type { TableLayout } from "../../layout/table.ts";
import { destroy, text } from "../kit.ts";

/** The flash's colors — green for the book, red for the deviation. */
const CORRECT = "#35d07f";
const WRONG = "#e05a5a";

/** One hit/total tally. */
export interface Tally {
  hit: number;
  total: number;
}

/** Pure tallies: this shoe, last shoe, and the session — the reset law lives here. */
export class AccuracyTally {
  private shoe: Tally = { hit: 0, total: 0 };
  private last: Tally | null = null;
  private session: Tally = { hit: 0, total: 0 };

  /** Fold one adjudicated decision into every tally. */
  record(correct: boolean): void {
    const bump = (t: Tally): void => {
      t.total++;
      if (correct) t.hit++;
    };
    bump(this.shoe);
    bump(this.session);
  }

  /** The shuffle beat: the running shoe freezes into "last", the new shoe starts clean. */
  endShoe(): void {
    this.last = { ...this.shoe };
    this.shoe = { hit: 0, total: 0 };
  }

  /** The three lines' text, shoe first — dash when a tally has nothing to say. */
  snapshot(): { shoe: string; last: string; session: string } {
    const pct = (t: Tally | null): string =>
      t && t.total > 0 ? `${Math.round((t.hit / t.total) * 100)}% (${t.hit}/${t.total})` : "—";
    return { shoe: pct(this.shoe), last: pct(this.last), session: pct(this.session) };
  }
}

/** The felt readout: three lines above the Book button plus the verdict flash. */
export class AccuracyView {
  private rows: { t: Phaser.GameObjects.Text; id: string }[] = [];
  private flashText?: Phaser.GameObjects.Text;
  private flashTimer?: ReturnType<typeof setTimeout>;

  constructor(private readonly scene: Phaser.Scene) {}

  /** Create the readout's four texts and the flash (idempotent — layout calls it freely). */
  private ensure(): void {
    if (this.rows.length > 0) return;
    const spec: { id: string; sr: string }[] = [
      { id: "accuracy shoe", sr: "Decision accuracy for the current shoe." },
      { id: "accuracy last", sr: "Decision accuracy for the last shoe." },
      { id: "accuracy session", sr: "Decision accuracy for the session." },
      { id: "accuracy flash", sr: "The last decision's verdict." },
    ];
    for (const s of spec) {
      const t = text(this.scene, 0, 0, "", {
        id: s.id,
        sr: s.sr,
        color: "#e8f5ee",
        size: 12,
        stroke: "#000000",
        strokeWidth: 3,
      });
      t.setOrigin(0.5, 1);
      t.setDepth(-15); // felt text — under the cards and chips, part of the table (ruled 2c.4)
      this.rows.push({ t, id: s.id });
      if (s.id === "accuracy flash") {
        this.flashText = t;
        t.setVisible(false);
      }
    }
  }

  /** Re-place and resize the readout from a fresh solve. */
  layout(l: TableLayout, snap: { shoe: string; last: string; session: string }): void {
    this.ensure();
    const x = l.controls.x + l.metrics.cardW / 2; // the Book button's column
    const size = l.metrics.textSize;
    const bottom = l.controls.y - size * 0.5;
    const lines = [`This shoe ${snap.shoe}`, `Last shoe ${snap.last}`, `Session ${snap.session}`];
    lines.forEach((s, i) => {
      const row = this.rows[i];
      if (!row) return;
      row.t.setText(s).setPosition(x, bottom - (2 - i) * size * 1.3).setFontSize(size);
    });
    this.flashText?.setPosition(x, bottom - 3 * size * 1.3).setFontSize(size * 1.1);
  }

  /** Flash Correct!/Incorrect. above the readout; it fades away on its own. */
  flash(correct: boolean): void {
    this.ensure();
    const f = this.flashText;
    if (!f) return;
    f.setText(correct ? "Correct!" : "Incorrect.").setColor(correct ? CORRECT : WRONG).setAlpha(1).setVisible(true);
    if (this.flashTimer) clearTimeout(this.flashTimer);
    this.flashTimer = setTimeout(() => f.setVisible(false), 1200);
  }

  /** Tear the readout down (scene shutdown). */
  destroy(): void {
    for (const row of this.rows) destroy(this.scene, row.t, row.id);
    this.rows = [];
    this.flashText = undefined;
    if (this.flashTimer) clearTimeout(this.flashTimer);
  }
}