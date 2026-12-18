/**
 * The canonical Spanish 21 basic strategy — the Wizard of Odds transcription
 * (docs/spanish21-basic-strategy.md, 2026-10-30): S17, H17, H17+redouble,
 * and the post-double decision; cells carry the charts' own count codes.
 */
import type { Action, PlayerView } from './view.ts';
import { upCol } from './basic.ts';
import { cardFaceValue, cardValue } from '../card.ts';
import { sp21BonusChase } from '../hand.ts';

/** One canonical chart cell: base code, optional card-count digit, optional chase modifier. */
export type Sp21WooCell = string;

export interface Sp21WooChart {
  /** hard total (4..21) -> 10 cells, dealer upcard 2..9,10,A */
  hard: Record<number, Sp21WooCell[]>;
  /** soft TOTAL (12..21, A,x = 11+x) -> 10 cells */
  soft: Record<number, Sp21WooCell[]>;
  /** pair face value (11 = aces) -> 10 cells */
  pairs: Record<number, Sp21WooCell[]>;
}

const H10 = ['H', 'H', 'H', 'H', 'H', 'H', 'H', 'H', 'H', 'H'];
const S10 = ['S', 'S', 'S', 'S', 'S', 'S', 'S', 'S', 'S', 'S'];
const D10 = ['D', 'D', 'D', 'D', 'D', 'D', 'D', 'D', 'D', 'D'];
const P10 = ['P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P'];

/** Chart 1 — dealer stands on soft 17 (the S17 table; no redouble-specific variant is published). */
export const SP21_S17: Sp21WooChart = {
  hard: {
    4: [...H10],
    5: [...H10],
    6: [...H10],
    7: [...H10],
    8: [...H10],
    9: ['H', 'H', 'H', 'H', 'D4', 'H', 'H', 'H', 'H', 'H'],
    10: ['D5', 'D5', 'D', 'D', 'D', 'D4', 'D3', 'H', 'H', 'H'],
    11: ['D4', 'D5', 'D5', 'D5', 'D5', 'D4', 'D4', 'D4', 'D3', 'D3'],
    12: [...H10],
    13: [...H10],
    14: ['H', 'H', 'S4*', 'S5*', 'S4*', 'H', 'H', 'H', 'H', 'H'],
    15: ['S4*', 'S5*', 'S5"', 'S6', 'S6"', 'H', 'H', 'H', 'H', 'H'],
    16: ['S5', 'S6', 'S6', 'S', 'S', 'H', 'H', 'H', 'H', 'H'],
    17: ['S', 'S', 'S', 'S', 'S', 'S', 'S6', 'S6', 'S6', 'RH'],
    18: [...S10],
    19: [...S10],
    20: [...S10],
    21: [...S10],
  },
  soft: {
    12: [...H10],
    13: [...H10],
    14: [...H10],
    15: [...H10],
    16: ['H', 'H', 'H', 'H', 'D4', 'H', 'H', 'H', 'H', 'H'],
    17: ['H', 'H', 'D3', 'D4', 'D5', 'H', 'H', 'H', 'H', 'H'],
    18: ['S4', 'S4', 'D4', 'D5', 'D5', 'S6', 'S4', 'H', 'H', 'H'],
    19: ['S', 'S', 'S', 'S', 'S', 'S', 'S', 'S', 'S6', 'S'],
    20: ['S', 'S', 'S', 'S', 'S', 'S', 'S', 'S', 'S6', 'S'],
    21: [...S10],
  },
  pairs: {
    2: ['P', 'P', 'P', 'P', 'P', 'P', 'P', 'H', 'H', 'H'],
    3: ['P', 'P', 'P', 'P', 'P', 'P', 'P', 'H', 'H', 'H'],
    6: ['H', 'H', 'P', 'P', 'P', 'H', 'H', 'H', 'H', 'H'],
    7: ['P', 'P', 'P', 'P', 'P', 'Ps', 'H', 'H', 'H', 'H'],
    8: [...P10],
    9: ['S', 'P', 'P', 'P', 'P', 'S', 'P', 'P', 'S', 'S'],
    11: [...P10],
  },
};

/** Chart 2 — dealer hits soft 17, redoubling not allowed. */
export const SP21_H17: Sp21WooChart = {
  hard: {
    4: [...H10],
    5: [...H10],
    6: [...H10],
    7: [...H10],
    8: [...H10],
    9: ['H', 'H', 'H', 'H', 'D', 'H', 'H', 'H', 'H', 'H'],
    10: ['D5', 'D5', 'D', 'D', 'D', 'D4', 'D3', 'H', 'H', 'H'],
    11: ['D4', 'D5', 'D5', 'D5', 'D5', 'D4', 'D4', 'D4', 'D3', 'D3'],
    12: [...H10],
    13: ['H', 'H', 'H', 'H', 'S4*', 'H', 'H', 'H', 'H', 'H'],
    14: ['H', 'H', 'S4*', "S5'", 'S6"', 'H', 'H', 'H', 'H', 'H'],
    15: ['S4*', "S5'", 'S6', 'S6', 'S', 'H', 'H', 'H', 'H', 'H'],
    16: ['S6', 'S6', 'S6', 'S', 'S', 'H', 'H', 'H', 'H', 'RH'],
    17: ['S', 'S', 'S', 'S', 'S', 'S', 'S6', 'S6', 'S6', 'RH'],
    18: [...S10],
    19: [...S10],
    20: [...S10],
    21: [...S10],
  },
  soft: {
    12: [...H10],
    13: [...H10],
    14: [...H10],
    15: ['H', 'H', 'H', 'H', 'D4', 'H', 'H', 'H', 'H', 'H'],
    16: ['H', 'H', 'H', 'D3', 'D4', 'H', 'H', 'H', 'H', 'H'],
    17: ['H', 'H', 'D3', 'D4', 'D5', 'H', 'H', 'H', 'H', 'H'],
    18: ['S4', 'S4', 'D4', 'D5', 'D6', 'S6', 'S4', 'H', 'H', 'H'],
    19: ['S', 'S', 'S', 'S', 'S', 'S', 'S', 'S', 'S6', 'S6'],
    20: ['S', 'S', 'S', 'S', 'S', 'S', 'S', 'S', 'S6', 'S6'],
    21: [...S10],
  },
  pairs: {
    2: ['P', 'P', 'P', 'P', 'P', 'P', 'P', 'H', 'H', 'H'],
    3: ['P', 'P', 'P', 'P', 'P', 'P', 'P', 'H', 'H', 'H'],
    6: ['H', 'H', 'P', 'P', 'P', 'H', 'H', 'H', 'H', 'H'],
    7: ['P', 'P', 'P', 'P', 'P', 'Ps', 'H', 'H', 'H', 'H'],
    8: ['P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'R'],
    9: ['S', 'P', 'P', 'P', 'P', 'S', 'P', 'P', 'S', 'S'],
    11: [...P10],
  },
};

/** Chart 3 — dealer hits soft 17, redoubling allowed: the pre-double play. */
export const SP21_H17_REDOUBLE: Sp21WooChart = {
  hard: {
    5: ['H', 'H', 'H', 'H', 'D', 'H', 'H', 'H', 'H', 'H'],
    6: ['H', 'H', 'H', 'H', 'D', 'H', 'H', 'H', 'H', 'H'],
    7: ['H', 'H', 'H', 'H', 'D', 'H', 'H', 'H', 'H', 'H'],
    8: ['H', 'H', 'H', 'H', 'D', 'D', 'H', 'H', 'H', 'H'],
    9: ['H', 'D4', 'D', 'D', 'D', 'H', 'H', 'H', 'H', 'H'],
    10: ['D5', 'D5', 'D', 'D', 'D', 'D', 'D5', 'H', 'H', 'H'],
    11: ['D4', 'D5', 'D5', 'D5', 'D5', 'D5', 'D5', 'D4', 'D3', 'D3'],
    12: [...H10],
    13: ['H', 'H', 'H', 'H', 'S4*', 'H', 'H', 'H', 'H', 'H'],
    14: ['H', 'H', 'S4*', "S5'", 'S6"', 'H', 'H', 'H', 'H', 'H'],
    15: ['S4*', "S5'", 'S6', 'S6', 'S', 'H', 'H', 'H', 'H', 'H'],
    16: ['S6', 'S6', 'S6', 'S', 'S', 'H', 'H', 'H', 'H', 'RH'],
    17: ['S', 'S', 'S', 'S', 'S', 'S6', 'S6', 'S6', 'S6', 'RH'],
    18: [...S10],
    19: [...S10],
    20: [...S10],
    21: [...S10],
  },
  soft: {
    12: [...H10],
    13: ['H', 'D3', 'D', 'D', 'D', 'H', 'H', 'H', 'H', 'H'],
    14: ['H', 'D3', 'D4', 'D', 'D', 'H', 'H', 'H', 'H', 'H'],
    15: ['H', 'H', 'D4', 'D4', 'D5', 'H', 'H', 'H', 'H', 'H'],
    16: ['H', 'H', 'D3', 'D4', 'D5', 'H', 'H', 'H', 'H', 'H'],
    17: ['H', 'H', 'D3', 'D4', 'D5', 'H', 'H', 'H', 'H', 'H'],
    18: ['S4', 'S4', 'D4', 'D5', 'D6', 'S6', 'S4', 'H', 'H', 'H'],
    19: ['S', 'S', 'S', 'S', 'S', 'S', 'S', 'S', 'S6', 'S6'],
    20: [...S10],
    21: [...S10],
  },
  pairs: {
    2: ['P', 'P', 'P', 'P', 'P', 'P', 'P', 'H', 'H', 'H'],
    3: ['P', 'P', 'P', 'P', 'P', 'P', 'P', 'H', 'H', 'H'],
    6: ['H', 'H', 'P', 'P', 'P', 'H', 'H', 'H', 'H', 'H'],
    7: ['P', 'P', 'P', 'P', 'P', 'P$', 'H', 'H', 'H', 'H'],
    8: ['P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'P', 'R'],
    9: ['S', 'P', 'P', 'P', 'P', 'S', 'P', 'P', 'S', 'S'],
    11: [...P10],
  },
};

/** Chart 4 — the post-double decision (dealer hits soft 17): S stand, D redouble, R rescue (surrender). */
export const SP21_REDOUBLE: Sp21WooChart = {
  hard: {
    6: ['S', 'D', 'D', 'D', 'D', 'D', 'R', 'R', 'R', 'R'],
    7: ['D', 'D', 'D', 'D', 'D', 'D', 'R', 'R', 'R', 'R'],
    8: ['D', 'D', 'D', 'D', 'D', 'D', 'D', 'D', 'R', 'R'],
    9: [...D10],
    10: [...D10],
    11: [...D10],
    12: ['S', 'S', 'S', 'S', 'S', 'D', 'D', 'R', 'R', 'R'],
    13: ['S', 'S', 'S', 'S', 'S', 'S', 'R', 'R', 'R', 'R'],
    14: ['S', 'S', 'S', 'S', 'S', 'S', 'R', 'R', 'R', 'R'],
    15: ['S', 'S', 'S', 'S', 'S', 'S', 'R', 'R', 'R', 'R'],
    16: ['S', 'S', 'S', 'S', 'S', 'S', 'R', 'R', 'R', 'R'],
    17: ['S', 'S', 'S', 'S', 'S', 'S', 'S', 'S', 'S', 'R'],
    18: [...S10],
    19: [...S10],
    20: [...S10],
    21: [...S10],
  },
  soft: {
    13: [...D10],
    14: [...D10],
    15: [...D10],
    16: [...D10],
    17: [...D10],
    18: ['S', 'S', 'D', 'D', 'D', 'S', 'S', 'S', 'S', 'S'],
    19: [...S10],
    20: [...S10],
    21: [...S10],
  },
  pairs: {},
};

/** The canonical pre-double chart for the dealer rule and the redouble flag. S17+RD plays plain S17 pre-double — the composed chart was sim-rejected (oracle FAIL 2026-10-30, docs/evidence/sp21-s17rd-verdicts.txt). */
export function sp21WooChart(s17: boolean, redouble: boolean): Sp21WooChart {
  void redouble;
  if (s17) return SP21_S17;
  return redouble ? SP21_H17_REDOUBLE : SP21_H17;
}

/** Human-readable list of the cells the composer actually transplants onto S17 (verdict files, footnotes). */
export function redoubleDiffCells(): string[] {
  const names: Record<number, string> = { 11: 'A', 10: '10', 9: '9', 8: '8', 7: '7', 6: '6', 5: '5', 4: '4', 3: '3', 2: '2' };
  const composed = composeS17Redouble();
  const out: string[] = [];
  for (const [table, base, rd] of [['hard', SP21_S17.hard, composed.hard], ['soft', SP21_S17.soft, composed.soft], ['pairs', SP21_S17.pairs, composed.pairs]] as const) {
    for (const total of Object.keys(base).map(Number)) {
      const row = base[total] as Sp21WooCell[];
      for (let i = 0; i < row.length; i++) {
        const from = row[i] as Sp21WooCell;
        const to = rd[total]?.[i] as Sp21WooCell | undefined;
        if (to !== undefined && to !== from) out.push(`${table} ${names[total] ?? total} v ${i + 2}: ${from}→${to}`);
      }
    }
  }
  return out;
}

/** Compose the S17+RD chart: the H17 diff between ±redouble isolates the RD-driven cells — double-class deltas only (the sim-rejected composition, kept for the oracle's reproducibility). */
export function composeS17Redouble(): Sp21WooChart {
  const delta = diffPositions(SP21_H17_REDOUBLE, SP21_H17);
  const doublesOnly = new Set([...delta].filter((k) => {
    const [table, total, col] = k.split(":");
    const cell = table === "hard" ? SP21_H17_REDOUBLE.hard[Number(total)]?.[Number(col)] : table === "soft" ? SP21_H17_REDOUBLE.soft[Number(total)]?.[Number(col)] : SP21_H17_REDOUBLE.pairs[Number(total)]?.[Number(col)];
    return cell !== undefined && /^D/.test(cell);
  }));
  return {
    hard: stamped(SP21_S17.hard, doublesOnly, "hard"),
    soft: stamped(SP21_S17.soft, doublesOnly, "soft"),
    pairs: stamped(SP21_S17.pairs, doublesOnly, "pairs"),
  };
}

/** The positions where the two charts disagree — the RD delta (table:total:col keys). */
function diffPositions(a: Sp21WooChart, b: Sp21WooChart): Set<string> {
  const keys = new Set<string>();
  for (const [table, ta, tb] of [["hard", a.hard, b.hard], ["soft", a.soft, b.soft], ["pairs", a.pairs, b.pairs]] as const) {
    for (const total of new Set([...Object.keys(ta).map(Number), ...Object.keys(tb).map(Number)])) {
      const width = Math.max((ta[total] ?? []).length, (tb[total] ?? []).length);
      for (let i = 0; i < width; i++) {
        if ((ta[total]?.[i] ?? "") !== (tb[total]?.[i] ?? "")) keys.add(`${table}:${total}:${i}`);
      }
    }
  }
  return keys;
}

/** The base chart with the delta positions re-stamped from the RD chart. */
function stamped(base: Record<number, Sp21WooCell[]>, delta: Set<string>, table: string): Record<number, Sp21WooCell[]> {
  const src = table === "hard" ? SP21_H17_REDOUBLE.hard : table === "soft" ? SP21_H17_REDOUBLE.soft : SP21_H17_REDOUBLE.pairs;
  const out: Record<number, Sp21WooCell[]> = {};
  for (const total of Object.keys(base).map(Number)) {
    const width = (base[total] as Sp21WooCell[]).length;
    const row: Sp21WooCell[] = [];
    for (let i = 0; i < width; i++) {
      const key = `${table}:${total}:${i}`;
      row.push(delta.has(key) ? (src[total]?.[i] as Sp21WooCell) : (base[total] as Sp21WooCell[])[i] as Sp21WooCell);
    }
    out[total] = row;
  }
  return out;
}

/** The upcard column for a face value (A = 11 -> column 9). */
function col(up: number): number {
  return upCol(up);
}

/** The row for the live total — the canonical tables cover every playable total; a miss falls to hit. */
function rowFor(chart: Sp21WooChart, view: PlayerView): Sp21WooCell[] | undefined {
  return view.soft ? chart.soft[view.total] : chart.hard[view.total];
}

/** The pair row's cell for the upcard — undefined when the pair isn't tabled (4s, 5s, 10s never split). */
function pairCell(chart: Sp21WooChart, view: PlayerView): Sp21WooCell | undefined {
  const face = cardFaceValue(view.cards[0] as number);
  const r = chart.pairs[face];
  return r ? r[col(view.up)] : undefined;
}

/** True when the hand's two cards could still complete the modifier's bonus chase. */
function chaseOn(mod: string, view: PlayerView): boolean {
  if (mod === '*') return sp21BonusChase(view.cards, 1);
  if (mod === "'") return sp21BonusChase(view.cards, 2);
  if (mod === '"') return sp21BonusChase(view.cards, 3);
  if (mod === '$') {
    // the super bonus: suited 7-7 against a dealer 7
    const SEVEN = 6;
    const cards = view.cards;
    return view.up === 7 && cards.length === 2 && cards.every((c) => c >> 2 === SEVEN) && (cards[0] & 3) === (cards[1] & 3);
  }
  return false;
}

/** Expand one canonical cell for the live view: count cutoffs, chase modifiers, surrender gates. */
export function interpretWoo(cell: Sp21WooCell, view: PlayerView): Action {
  if (cell === 'Ps') return sp21BonusChase(view.cards, 1) ? 'H' : view.canSplit ? 'P' : 'H';
  if (cell === 'P$') return chaseOn('$', view) ? 'H' : view.canSplit ? 'P' : 'H';
  const m = /^(RH|R|[HSDP])(\d)?([*'"$])?$/.exec(cell);
  if (!m) return 'H';
  const max = m[2] ? Number(m[2]) - 1 : undefined; // S4/D4 act only with fewer than 4 cards
  const chase = m[3] ? chaseOn(m[3], view) : false;
  if (chase) return 'H'; // the modifier overrides the cell with a hit while the bonus lives
  switch (m[1]) {
    case 'H':
      return 'H';
    case 'S':
      return max === undefined || view.cardCount <= max ? 'S' : 'H';
    case 'D':
      return view.canDouble && (max === undefined || view.cardCount <= max) ? 'D' : 'H';
    case 'P':
      return view.canSplit ? 'P' : 'H';
    case 'R':
    case 'RH':
      return view.cardCount < 3 && view.canSurrender ? 'R' : 'H';
    default:
      return 'H';
  }
}

/** The canonical Spanish 21 play for a not-yet-doubled hand (21s auto-win upstream). */
export function sp21WooDecision(view: PlayerView): Action {
  return playWoo(sp21WooChart(view.ruleset.s17, (view.ruleset.redoubleMax ?? 0) > 0), view);
}

/** The woo decision on an explicit chart — the injectable form the oracle scripts pin. */
export function playWoo(chart: Sp21WooChart, view: PlayerView): Action {
  if (view.canSplit && view.cards.length === 2 && cardValue(view.cards[0] as number) === cardValue(view.cards[1] as number)) {
    const cell = pairCell(chart, view);
    if (cell === 'P' || cell === 'Ps' || cell === 'P$') return interpretWoo(cell, view); // the split cells govern outright
    if (cell === 'R' || cell === 'RH') return interpretWoo(cell, view); // 8,8 vs A surrenders under H17
    if (cell === 'H') return 'H';
    // S/D pair cells would fall through to the total rows — none exist in the canonical pairs
  }
  const r = rowFor(chart, view);
  const c = r ? r[col(view.up)] : undefined;
  return c ? interpretWoo(c, view) : 'H';
}