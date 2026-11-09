/**
 * The decision-adjudicator's felt layer: the tallies (this shoe, last shoe,
 * session), the last mistake's line, the four-line readout above the Book
 * button, and the Correct!/Incorrect. flash. Felt depth — under cards/chips.
 */
import type Phaser from "phaser";
import type { TableLayout } from "../../layout/table.ts";
import type { Action, InsuranceView, PlayerView } from "../../core/strategy/view.ts";
import { cardValue } from "../../core/card.ts";
import { destroy, text } from "../kit.ts";

/** The flash's colors — green for the book, red for the deviation. */
const CORRECT = "#35d07f";
const WRONG = "#e05a5a";

/** One hit/total tally. */
export interface Tally {
  hit: number;
  total: number;
}

/** The accuracy snapshot: the mistake line first, then the three tallies. */
export interface AccuracySnapshot {
  mistake: string;
  shoe: string;
  last: string;
  session: string;
}

/** Pure tallies: this shoe, last shoe, and the session — the reset law lives here. */
export class AccuracyTally {
  private shoe: Tally = { hit: 0, total: 0 };
  private last: Tally | null = null;
  private session: Tally = { hit: 0, total: 0 };
  private lastMistake: string | null = null;

  /** Fold one adjudicated decision into every tally; mistakes carry their phrase. */
  record(correct: boolean, mistake?: string): void {
    if (!correct && mistake) this.lastMistake = mistake;
    const bump = (t: Tally): void => {
      t.total++;
      if (correct) t.hit++;
    };
    bump(this.shoe);
    bump(this.session);
  }

  /** The shuffle beat: the running shoe freezes into "last", the new shoe starts clean. The mistake line survives. */
  endShoe(): void {
    this.last = { ...this.shoe };
    this.shoe = { hit: 0, total: 0 };
  }

  /** The retry's reset: every tally clears — the new buy-in starts a fresh accounting (the saved slots survive elsewhere). */
  reset(): void {
    this.shoe = { hit: 0, total: 0 };
    this.last = null;
    this.session = { hit: 0, total: 0 };
    this.lastMistake = null;
  }

  /** The four lines' text, mistake first — dash when a scope has nothing to say. */
  snapshot(): AccuracySnapshot {
    const pct = (t: Tally | null): string =>
      t && t.total > 0 ? `${Math.round((t.hit / t.total) * 100)}% (${t.hit}/${t.total})` : "—";
    return {
      mistake: this.lastMistake ?? "—",
      shoe: pct(this.shoe),
      last: pct(this.last),
      session: pct(this.session),
    };
  }
}

/** The felt readout: four lines above the Book button plus the verdict stamp. */
export class AccuracyView {
  private rows: { t: Phaser.GameObjects.Text; id: string }[] = [];
  private stamps: { t: Phaser.GameObjects.Text; id: string }[] = [];
  private lastLayout?: TableLayout;

  constructor(private readonly scene: Phaser.Scene) {}

  /** Create the readout's four lines (idempotent — layout calls it freely). */
  private ensure(): void {
    if (this.rows.length > 0) return;
    const spec: { id: string; sr: string; color: string }[] = [
      { id: "accuracy mistake", sr: "Your most recent mistake against the book.", color: "#e8d9a8" },
      { id: "accuracy shoe", sr: "Decision accuracy for the current shoe.", color: "#e8f5ee" },
      { id: "accuracy last", sr: "Decision accuracy for the last shoe.", color: "#e8f5ee" },
      { id: "accuracy session", sr: "Decision accuracy for the session.", color: "#e8f5ee" },
    ];
    for (const s of spec) {
      const t = text(this.scene, 0, 0, "", {
        id: s.id,
        sr: s.sr,
        color: s.color,
        size: 12,
        stroke: "#000000",
        strokeWidth: 3,
      });
      t.setOrigin(0, 1);
      t.setDepth(-15); // felt text — under the cards and chips, part of the table (ruled 2c.4)
      this.rows.push({ t, id: s.id });
    }
  }

  /** Re-place and resize the readout from a fresh solve — flush with the Book button's left edge. */
  layout(l: TableLayout, snap: AccuracySnapshot): void {
    this.ensure();
    this.lastLayout = l;
    const x = l.controls.x; // the Book button's left edge — the felt's inner margin
    const size = l.metrics.textSize;
    const bottom = l.readoutLineY; // the shared readout line — the session line and the bankroll text align on it (ruled 2026-11-07)
    const lines = [
      `Last Mistake: ${snap.mistake}`,
      `This shoe ${snap.shoe}`,
      `Last shoe ${snap.last}`,
      `Session ${snap.session}`,
    ];
    lines.forEach((s, i) => {
      const row = this.rows[i];
      if (!row) return;
      row.t.setText(s).setPosition(x, bottom - (3 - i) * size * 1.3).setFontSize(size);
    });
  }

  /** Stamp Correct!/Incorrect. over the stats block — the settle family's rubber stamp, then fade. */
  flash(correct: boolean): void {
    const l = this.lastLayout;
    if (!l) return;
    this.ensure();
    const size = l.metrics.textSize;
    const home = l.controls.y - size * 1.8; // dead over the middle of the block
    const word = correct ? "Correct!" : "Incorrect.";
    const id = `accuracy stamp ${this.stamps.length}`;
    const t = text(this.scene, 0, 0, word, {
      id,
      sr: `The last decision: ${word}`,
      color: correct ? CORRECT : WRONG,
      size: Math.max(20, Math.floor(size * 1.9)),
      align: "center",
      stroke: "#000000",
      strokeWidth: 6,
    });
    t.setOrigin(0, 0.5);
    t.setDepth(-14); // over the readout lines, still under the cards and chips
    t.setScale(2.4);
    t.setAlpha(0.95);
    t.setAngle(Math.floor(Math.random() * 13) - 6);
    // the stamp's left edge pins to the felt's left edge; only the vertical axis clamps
    const halfH = (t.height / 2) * 2.4 + 8;
    const s = l.safe;
    const y = Math.max(s.y + halfH, Math.min(s.y + s.h - halfH, home));
    t.setPosition(s.x, y);
    this.stamps.push({ t, id });
    this.scene.tweens.add({
      targets: t,
      scale: 1,
      duration: 170,
      ease: "Back.easeOut",
      onComplete: () => {
        this.scene.tweens.add({
          targets: t,
          alpha: 0,
          y: y - 12,
          delay: 620,
          duration: 220,
          ease: "Sine.easeIn",
          onComplete: () => {
            destroy(this.scene, t, id);
            this.stamps = this.stamps.filter((s) => s.t !== t);
          },
        });
      },
    });
  }

  /** Tear the readout down (scene shutdown). */
  destroy(): void {
    for (const row of this.rows) destroy(this.scene, row.t, row.id);
    this.rows = [];
    for (const s of this.stamps) destroy(this.scene, s.t, s.id);
    this.stamps = [];
  }
}

/** One card's face for a mistake phrase — aces read as "A", the rest as digits. */
function faceOf(card: number): string {
  const v = cardValue(card);
  return v === 11 ? "A" : String(v);
}

/** The mistake line's phrase: the verb, the hand, the upcard, and the count when it isn't neutral. */
export function mistakePhrase(view: PlayerView, action: Action): string {
  const verb: Partial<Record<Action, string>> = {
    H: "Hitting", S: "Standing", D: "Doubling", P: "Splitting", R: "Surrendering", RESCUE: "Rescuing", REDOUBLE: "Redoubling",
  };
  const isPair = view.cardCount === 2 && view.cards[1] !== undefined && cardValue(view.cards[0]) === cardValue(view.cards[1]);
  const first = view.cards[0] === undefined ? "?" : faceOf(view.cards[0]);
  const hand = isPair ? `${first},${first}` : view.soft ? `S${view.total}` : String(view.total);
  const up = view.up === 11 ? "A" : String(view.up);
  const tc = view.tc === null || view.tc === 0 ? "" : ` (TC ${view.tc > 0 ? "+" : ""}${view.tc})`;
  return `${verb[action] ?? action} ${hand} v ${up}${tc}`;
}

/** The insurance mistake's phrase — taken or declined, with the count when it isn't neutral. */
export function insuranceMistakePhrase(view: InsuranceView, took: boolean): string {
  const tc = view.tc === null || view.tc === 0 ? "" : ` (TC ${view.tc > 0 ? "+" : ""}${view.tc})`;
  return `${took ? "Insurance taken" : "Insurance declined"}${tc}`;
}