/**
 * The felt's heat auditor (E22): the pit's round-scoped read of the player's
 * play — the index deviations, the loud tells, and the visible blunders the
 * gauge drinks — collected and zeroed at every round's settle.
 */
import { SimPlayer } from "../core/player.ts";
import { insuranceByI18 } from "../core/strategy/i18.ts";
import { cardValue } from "../core/card.ts";
import type { Action, InsuranceView, PlayerView } from "../core/strategy/view.ts";

/** The pit's per-round read: the accuracy tells and blunders the gauge drinks. */
export interface HeatJudgement {
  /** correct I18/F4 deviations made (the plain subset) */
  i18Plays: number;
  /** the loud subset — index insurance takes and at-index 10-10 splits */
  loudTells: number;
  /** visible blunders — neither basic nor index */
  blunders: number;
}

/** The sync judge face the tally reads — the real SimPlayer pair satisfies it. */
interface Judge {
  play(v: PlayerView): Action;
  insurance(v: InsuranceView): boolean;
}

/** The felt's heat auditor: the basic chart and the I18/F4 oracle judge every play (E22). */
export class HeatTally {
  private readonly basic: Judge;
  private readonly oracle: Judge;
  private tally: HeatJudgement = { i18Plays: 0, loudTells: 0, blunders: 0 };

  /** The judges inject for the tests — absent, the real basic + I18/Fab4 pair mounts. */
  constructor(basic?: Judge, oracle?: Judge) {
    this.basic = basic ?? new SimPlayer({ play: "basic", insurance: "never" });
    this.oracle = oracle ?? new SimPlayer({ play: "i18+fab4", insurance: "index" });
  }

  /** Judge one play: index play / loud tell / blunder / nothing (basic-safe). */
  record(v: PlayerView, played: Action): void {
    const bs = this.basic.play(v);
    const i18 = this.oracle.play(v);
    if (played === bs) return;
    if (played === i18 && i18 !== bs) {
      const tenPair = v.cardCount === 2 && cardValue(v.cards[0]!) === 10 && cardValue(v.cards[1]!) === 10;
      if (played === "P" && tenPair) this.tally.loudTells++;
      else this.tally.i18Plays++;
    } else {
      this.tally.blunders++;
    }
  }

  /** Judge one hedge: at-index takes are loud tells, off-index takes are blunders. */
  recordInsurance(v: InsuranceView, took: boolean): void {
    if (!took) return;
    if (insuranceByI18(v.tc, v.ruleset.decks)) this.tally.loudTells++;
    else this.tally.blunders++;
  }

  /** The round's read — collected at the settle, zeroed for the next. */
  readAndReset(): HeatJudgement {
    const out = this.tally;
    this.tally = { i18Plays: 0, loudTells: 0, blunders: 0 };
    return out;
  }

  /** The judge's book at a moment — the window's open captures it (the standing-window rework). */
  snapshot(): HeatJudgement {
    return { ...this.tally };
  }

  /** Restore a snapshot — the rewind's stat book rewinds with the table (the standing-window rework). */
  restore(s: HeatJudgement): void {
    this.tally = { ...s };
  }
}