/**
 * Spanish 21 play decisions — the canonical Wizard of Odds charts
 * (spanish21-woo.ts) plus the Walker I18/Fab 4 Monkey rows (sp21-i18.ts);
 * the exact-EV engine's remaining job is verifying those indices (E4).
 */
import type { Action, PlayerView } from './view.ts';
import { sp21WooDecision, sp21WooChart, SP21_REDOUBLE } from './spanish21-woo.ts';
import { SP21_I18, SP21_FAB4 } from './sp21-i18.ts';

/** The counted Spanish play: the I18 rows at or above their Monkey index, else the canonical chart. */
export function sp21Play(view: PlayerView): Action {
  if (view.tc !== null && !view.soft) {
    for (const e of SP21_I18) {
      if (e.total === view.total && e.up === view.up && view.tc + 1e-9 >= e.idx) {
        if (e.kind === 'stand') return 'S';
        if (e.kind === 'double') return view.canDouble ? 'D' : 'H';
      }
    }
  }
  return sp21WooDecision(view);
}

/** The counted Spanish post-double decision: the Fab 4 rescue/surrender rows, else the canonical chart-4 line. */
export function sp21PostDouble(view: PlayerView): Action {
  if (view.tc !== null && !view.soft) {
    for (const e of SP21_FAB4) {
      if (e.total === view.total && e.up === view.up && view.tc + 1e-9 >= e.idx) {
        if (e.kind === 'rescue') return view.canRescue ? 'RESCUE' : 'S';
        if (e.kind === 'surrender') return view.canSurrender ? 'R' : 'S';
      }
    }
  }
  return sp21PostDoubleChart(view);
}

/** Chart 4's line for a doubled hand: R rescues, D doubles again (redoubling off reads D as stand). */
export function sp21PostDoubleChart(view: PlayerView): Action {
  const r = (view.soft ? SP21_REDOUBLE.soft[view.total] : SP21_REDOUBLE.hard[view.total]) as string[] | undefined;
  const cell = r ? r[view.up >= 11 ? 9 : view.up - 2] : undefined;
  if (cell === 'R') return view.canRescue ? 'RESCUE' : 'S';
  if (cell === 'D') return view.canRedouble ? 'REDOUBLE' : 'S';
  return 'S';
}

/** Back-compat alias: the post-double decision the resolver and referee consume. */
export function sp21RescueDecision(view: PlayerView): Action {
  return sp21PostDouble(view);
}

/** The Spanish decision for a not-yet-doubled hand — the canonical chart alone (the anchors' basic tier). */
export function sp21Decision(view: PlayerView): Action {
  return sp21WooDecision(view);
}

/** The canonical chart for display — the Book renders these rows verbatim. */
export function sp21ChartFor(s17: boolean, redouble = false) {
  return sp21WooChart(s17, redouble);
}
