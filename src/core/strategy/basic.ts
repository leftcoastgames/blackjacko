/**
 * Basic strategy charts — transcribed from the Wizard of Odds calculator by
 * `scripts/parse-basic.ts` (the oracle: `basic-woo.json` + this typed mirror,
 * twenty-four rule combinations). Dh→D, Ds→Ds; surrender lives in the overlay.
 */
import { WOO_TABLES, type WooCode, type WooTable } from './basic-woo.ts';

export interface Chart {
  /** hard totals 5..21 -> 10 cells */
  hard: Record<number, string[]>;
  /** soft totals 13..21 (A,x where x = total-11) -> 10 cells */
  soft: Record<number, string[]>;
  /** pair face value 2..11 (11 = aces) -> 10 cells */
  pairs: Record<number, string[]>;
}

/** The decks key into the oracle tables. */
function decksKey(decks: number): WooTable['decks'] {
  if (decks === 1) return '1';
  if (decks === 2) return '2';
  return '4-8';
}

/** Our chart code for one WoO calculator code — the surrender half splits off to the overlay. */
function ourCode(code: WooCode): 'H' | 'S' | 'D' | 'Ds' | 'P' {
  if (code === 'Dh') return 'D';
  if (code === 'Ds') return 'Ds';
  if (code === 'Rh') return 'H';
  if (code === 'Rs') return 'S';
  if (code === 'Rp') return 'P';
  return code;
}

/** Build one Chart from its oracle table, normalizing every cell. */
function wooChart(t: WooTable): Chart {
  const conv = (rows: Record<string, WooCode[]>): Record<number, string[]> => {
    const out: Record<number, string[]> = {};
    for (const [k, cells] of Object.entries(rows)) out[Number(k)] = cells.map(ourCode);
    return out;
  };
  const convPairs = (rows: Record<string, WooCode[]>): Record<number, string[]> => {
    const out: Record<number, string[]> = {};
    for (const [label, cells] of Object.entries(rows)) out[pairFace(label)] = cells.map(ourCode);
    return out;
  };
  return { hard: conv(t.hard), soft: conv(t.soft), pairs: convPairs(t.pairs) };
}

const chartCache = new Map<string, Chart>();

/** Select the chart for a ruleset — the surrender:false oracle table carries the base codes. */
export function chartFor(decks: number, s17: boolean, das: boolean): Chart {
  const key = `${decksKey(decks)}|${s17}|${das}`;
  const hit = chartCache.get(key);
  if (hit) return hit;
  const t = WOO_TABLES.find(
    (x) => x.decks === decksKey(decks) && x.s17 === s17 && x.das === das && !x.surrender,
  );
  if (!t) throw new Error(`no WoO chart for ${decks} decks, ${s17 ? 'S17' : 'H17'}, DAS ${das}`);
  const chart = wooChart(t);
  chartCache.set(key, chart);
  return chart;
}

/** Chart column for an upcard face value (A = 11 → column 9). */
export function upCol(up: number): number {
  return up >= 11 ? 9 : up - 2;
}

/** Look up the base-chart action for a (possibly soft / pair) hand. */
export function lookupBasic(chart: Chart, v: { total: number; soft: boolean; cardCount: number; up: number; isPair: boolean; pairValue: number }): 'H' | 'S' | 'D' | 'Ds' | 'P' {
  const col = upCol(v.up);
  if (v.isPair) {
    const row = chart.pairs[v.pairValue];
    if (row) {
      const cell = row[col];
      if (cell === 'P') return 'P';
      // fall through to hard-total play for non-split pairs (5,5 and 10,10)
    }
  }
  if (v.soft && v.total <= 21) {
    if (v.total === 12) return 'H'; // unsplit A,A: always hit
    const row = chart.soft[v.total];
    if (row) return row[col] as 'H' | 'S' | 'D' | 'Ds';
  }
  const t = Math.min(v.total, 21);
  const row = chart.hard[t] ?? chart.hard[t < 5 ? 5 : t > 21 ? 21 : t];
  return (row![col]) as 'H' | 'S' | 'D' | 'Ds';
}

export interface SurrenderTable {
  /** hard 2-card hands: "total|up" -> true */
  hands: Set<string>;
  /** pair surrenders: "pairValue|up" -> true */
  pairs: Set<string>;
}

/** The upcard face value for a chart column (A = 11). */
function upOfCol(col: number): number {
  return col === 9 ? 11 : col + 2;
}

/** The pair row's face value: "A,A" → 11, else the leading number. */
function pairFace(label: string): number {
  return label === 'A,A' ? 11 : Number(label.split(',')[0]);
}

const overlayCache = new Map<string, SurrenderTable>();

/** The deck-aware late-surrender overlay, derived from the LS oracle table (its Rh/Rs/Rp cells). */
export function surrenderTableFor(s17: boolean, das: boolean, decks: number): SurrenderTable {
  const key = `${decksKey(decks)}|${s17}|${das}`;
  const hit = overlayCache.get(key);
  if (hit) return hit;
  const t = WOO_TABLES.find(
    (x) => x.decks === decksKey(decks) && x.s17 === s17 && x.das === das && x.surrender,
  );
  if (!t) throw new Error(`no WoO LS table for ${decks} decks, ${s17 ? 'S17' : 'H17'}, DAS ${das}`);
  const hands = new Set<string>();
  const pairs = new Set<string>();
  for (const [label, cells] of Object.entries(t.hard)) {
    cells.forEach((c, col) => {
      if (c === 'Rh' || c === 'Rs') hands.add(`${label}|${upOfCol(col)}`);
    });
  }
  for (const [label, cells] of Object.entries(t.pairs)) {
    cells.forEach((c, col) => {
      if (c === 'Rh' || c === 'Rs' || c === 'Rp') pairs.add(`${pairFace(label)}|${upOfCol(col)}`);
    });
  }
  // the single-deck 7,7 quirks live in the oracle's pair cells but not in its overlay
  // (7,7 v 10 surrenders at one deck; v A joins under H17) — re-derive them from the cells
  if (decks === 1) {
    for (const [label, cells] of Object.entries(t.pairs)) {
      if (pairFace(label) !== 7) continue;
      cells.forEach((c, col) => {
        const up = upOfCol(col);
        if (c === 'Rs') pairs.add(`7|${up}`);
        if (c === 'Rh' && !s17) pairs.add(`7|${up}`);
      });
    }
  }
  const out = { hands, pairs };
  overlayCache.set(key, out);
  return out;
}

