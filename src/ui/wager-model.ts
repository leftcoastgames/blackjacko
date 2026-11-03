/**
 * The wager builder's pure model — staging arithmetic over the chip ladder:
 * staged chips leave the spendable pool, unstaged chips return, and nothing
 * can stage what the pool cannot cover. No DOM, no engine.
 */
import { formatMoney, snap, sumChips } from "./chips/defs.ts";

/** The staged state: the staged multiset plus the pool that remains. */
export interface WagerModelState {
  /** staged denomination values, highest first for display */
  staged: number[];
  /** the spendable pool after staging, denomination → count */
  pool: Map<number, number>;
}

/** Build the opening state from a spendable pool (the rack plus the saved slots). */
export function initialWagerState(pool: readonly number[]): WagerModelState {
  const counts = new Map<number, number>();
  for (const v of pool) counts.set(snap(v), (counts.get(snap(v)) ?? 0) + 1);
  return { staged: [], pool: counts };
}

/** Stage one chip of a denomination — a no-op when the pool has none left. */
export function stageChip(m: WagerModelState, denom: number): WagerModelState {
  const d = snap(denom);
  const have = m.pool.get(d) ?? 0;
  if (have <= 0) return m;
  const pool = new Map(m.pool);
  pool.set(d, have - 1);
  return { staged: [...m.staged, d].sort((a, b) => b - a), pool };
}

/** Unstage one chip of a denomination — a no-op when none is staged. */
export function unstageChip(m: WagerModelState, denom: number): WagerModelState {
  const d = snap(denom);
  const idx = m.staged.findIndex((v) => v === d);
  if (idx < 0) return m;
  const staged = [...m.staged];
  staged.splice(idx, 1);
  const pool = new Map(m.pool);
  pool.set(d, (pool.get(d) ?? 0) + 1);
  return { staged, pool };
}

/** Empty the stage — every staged chip returns to the pool. */
export function clearStaged(m: WagerModelState): WagerModelState {
  return initialWagerState([...m.staged, ...poolValues(m)]);
}

/** The staged wager's total. */
export function stagedTotal(m: WagerModelState): number {
  return sumChips(m.staged);
}

/** The pool that remains — what can still be staged. */
export function availableTotal(m: WagerModelState): number {
  return sumChips(poolValues(m));
}

/** The pool's values, high to low. */
function poolValues(m: WagerModelState): number[] {
  const out: number[] = [];
  for (const [denom, count] of m.pool) {
    for (let i = 0; i < count; i++) out.push(denom);
  }
  return out.sort((a, b) => b - a);
}

/** One catalogue row: a denomination and how many stand in the pool, high denominations first. */
export interface WagerCatalogueEntry {
  denom: number;
  count: number;
}

/** The staging catalogue: every denomination present in the pool, highest first — the piece rides along when one stands. */
export function catalogue(m: WagerModelState): WagerCatalogueEntry[] {
  const out: WagerCatalogueEntry[] = [];
  for (const [denom, count] of m.pool) {
    if (count > 0) out.push({ denom, count });
  }
  return out.sort((a, b) => b.denom - a.denom);
}

/** The place-bet guard: the staged wager must clear the table minimum and stay under the maximum. */
export function placeGuard(
  m: WagerModelState,
  min: number,
  max: number,
): { ok: boolean; reason?: string } {
  const total = stagedTotal(m);
  if (total <= 0) return { ok: false, reason: "Nothing staged yet." };
  if (total < min) return { ok: false, reason: `Table minimum is ${formatMoney(min)}.` };
  if (total > max) return { ok: false, reason: `Table maximum is ${formatMoney(max)}.` };
  return { ok: true };
}
