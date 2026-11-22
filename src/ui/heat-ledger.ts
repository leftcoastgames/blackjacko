/**
 * The effects ledger (E22, ruled 2026-11-21): the rule print grows downward
 * through the discard tray — house rules first, then each fired placard;
 * over budget the top erases and the rest ratchet up — erased rules stay in effect.
 */

/** One ledger plan: the lines as printed, top to bottom, and how many erased off the top. */
export interface LedgerPlan {
  /** the printed lines, top to bottom — house rules first, then the placards */
  lines: string[];
  /** lines erased off the top by the ratchet — erased rules remain in effect */
  erased: number;
}

/** Plan the ledger: the FIFO over the line budget — the top erases, the rest ratchet up (ruled 2026-11-21). */
export function ledgerLines(tableRules: readonly string[], effects: readonly string[], maxLines: number): LedgerPlan {
  const all = [...tableRules, ...effects];
  const kept = Math.max(0, Math.min(all.length, maxLines));
  return { lines: all.slice(all.length - kept), erased: all.length - kept };
}