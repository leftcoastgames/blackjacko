/**
 * The wager builder's pure model — staging arithmetic over the chip ladder:
 * every denomination stages virtually against the spendable budget (the cage
 * breaks larger chips at commit), and nothing stages past the budget. No DOM.
 */
import { DENOMS, formatMoney, snap, sumChips } from "./chips/defs.ts";

/** The staged state: the staged multiset plus the spendable budget it draws against. */
export interface WagerModelState {
  /** staged denomination values, highest first for display */
  staged: number[];
  /** the spendable value when the builder opened — the staging budget's ceiling */
  spendable: number;
}

/** Build the opening state from a spendable pool (the rack plus the saved slots). */
export function initialWagerState(pool: readonly number[]): WagerModelState {
  return { staged: [], spendable: sumChips(pool) };
}

/** Stage one chip of a denomination — any chip on the ladder, virtually; a no-op past the budget. */
export function stageChip(m: WagerModelState, denom: number): WagerModelState {
  const d = snap(denom);
  if (stagedTotal(m) + d > m.spendable + 1e-9) return m;
  return { staged: [...m.staged, d].sort((a, b) => b - a), spendable: m.spendable };
}

/** Unstage one chip of a denomination — a no-op when none is staged. */
export function unstageChip(m: WagerModelState, denom: number): WagerModelState {
  const d = snap(denom);
  const idx = m.staged.findIndex((v) => v === d);
  if (idx < 0) return m;
  const staged = [...m.staged];
  staged.splice(idx, 1);
  return { staged, spendable: m.spendable };
}

/** Empty the stage — the whole budget is spendable again. */
export function clearStaged(m: WagerModelState): WagerModelState {
  return { staged: [], spendable: m.spendable };
}

/** The staged wager's total. */
export function stagedTotal(m: WagerModelState): number {
  return sumChips(m.staged);
}

/** The pool that remains — the budget less what's staged. */
export function availableTotal(m: WagerModelState): number {
  return m.spendable - stagedTotal(m);
}

/** The add-chips row's ladder: every casino denomination high first, the half-dollar piece last. */
export interface WagerCatalogueEntry {
  denom: number;
  count: number;
}


/** The add-chips row's ladder: every casino denomination high first, the half-dollar piece last. */
export function catalogue(_m: WagerModelState): WagerCatalogueEntry[] {
  const ladder = [...DENOMS.map((d) => d.value), 0.5].sort((a, b) => b - a);
  return ladder.map((denom) => ({ denom, count: 1 }));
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
