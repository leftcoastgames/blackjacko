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

/** Word-wrap one rule line at the character budget — words keep their spaces, a long word hard-breaks (Addendum 163). */
export function wrapRuleLine(line: string, maxChars: number): string[] {
  const rows: string[] = [];
  let row = "";
  for (const word of line.split(" ")) {
    if (word.length > maxChars) {
      if (row) {
        rows.push(row);
        row = "";
      }
      for (const chunk of word.match(new RegExp(`.{1,${maxChars}}`, "g")) ?? [word]) rows.push(chunk);
      continue;
    }
    const next = row ? `${row} ${word}` : word;
    if (next.length > maxChars) {
      rows.push(row);
      row = word;
    } else {
      row = next;
    }
  }
  if (row) rows.push(row);
  return rows.length > 0 ? rows : [""];
}

/** Wrap every rule line — the box's own width is the law, the rows grow downward (Addendum 163). */
export function wrapRuleLines(lines: readonly string[], maxChars: number): string[] {
  return lines.flatMap((line) => wrapRuleLine(line, maxChars));
}