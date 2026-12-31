/**
 * The table model — the pure bookkeeping of what the felt shows: the player lines, the dealer's
 * row, the band, and the sweep state. Three witnesses keep it honest: the driver folds the resolver's
 * events into it (truth), the renderer mutates its own copy at every sprite site (ledger), and the census compares both.
 */
import type { RewindCheckpoint, RoundEvent } from "../../core/resolver.ts";

/** The felt's table state: each player line's dealt cards (oldest first), the dealer's row, the band, and whether the table sits between hands. */
export interface TableModel {
  /** each player line's dealt cards, oldest first — one lane per split hand */
  lines: number[][];
  /** the dealer's up card byte (-1 before it lands) */
  up: number;
  /** a hole card sits on the table (false under ENHC and before the deal) */
  holeDealt: boolean;
  /** the hole's byte once exposed — -1 while it lies face down (the count may know it; the table does not show it) */
  hole: number;
  /** the hole's face is up */
  holeExposed: boolean;
  /** the dealer's post-reveal hit cards */
  hits: number[];
  /** the live hand count — the band's re-solve input */
  handCount: number;
  /** the table sits between hands — every card belongs to the tray */
  swept: boolean;
}

/** The boot table: swept, one empty lane, no cards anywhere. */
export function emptyTable(): TableModel {
  return { lines: [[]], up: -1, holeDealt: false, hole: -1, holeExposed: false, hits: [], handCount: 1, swept: true };
}

/** The table as the engine holds it at a mulligan checkpoint — the rewind's restore point and the fold's own fidelity check. */
export function tableOfCheckpoint(cp: RewindCheckpoint): TableModel {
  return {
    lines: cp.lines.map((l) => [...l.cards]),
    up: cp.up,
    holeDealt: cp.hole >= 0,
    hole: cp.holeExposed ? cp.hole : -1,
    holeExposed: cp.holeExposed,
    hits: cp.dealerCards.slice(2),
    handCount: cp.lines.length,
    swept: false,
  };
}

/** Fold one round event into the model — the driver's truth walks the resolver's stream through this shape. The rewind event is the driver's to answer: it resets from the anchor, which the event does not carry. */
export function foldEvent(m: TableModel, e: RoundEvent): TableModel {
  switch (e.kind) {
    case "round-start":
      return { lines: [[]], up: -1, holeDealt: false, hole: -1, holeExposed: false, hits: [], handCount: 1, swept: false };
    case "round-end":
      return { ...emptyTable(), swept: true }; // the sweep is the round boundary: every card belongs to the tray, the table shows nothing
    case "card":
      return dealInto(m, e.to, e.line, e.role, e.card ?? -1);
    case "hole-revealed":
      return { ...m, hole: e.card, holeExposed: true };
    case "line-created": {
      const from = [...(m.lines[e.from] ?? [])];
      const moved = from.pop();
      const lines = [...m.lines];
      lines[e.from] = from;
      lines[e.line] = moved === undefined ? [] : [moved];
      return { ...m, lines, handCount: Math.max(m.handCount, e.line + 1) };
    }
    default:
      return m;
  }
}

/** The card event's seat: the player's lane, the dealer's up, the face-down hole, or a post-reveal hit. */
function dealInto(m: TableModel, to: "player" | "dealer", line: number, role: "initial" | "hit" | "rehit" | "double" | "up" | "hole", card: number): TableModel {
  if (to === "player") {
    const lines = m.lines.map((l, i) => (i === line ? [...l, card] : l));
    while (lines.length < line + 1) lines.push([]);
    return { ...m, lines };
  }
  if (role === "up") return { ...m, up: card };
  if (role === "hole") return { ...m, holeDealt: true };
  return { ...m, hits: [...m.hits, card] };
}

/** The renderer's deal call, mirrored — same seat law as the event fold, driven by the port's arguments instead of an event. */
export function modelDeal(m: TableModel, to: "player" | "dealer", line: number, role: "initial" | "hit" | "rehit" | "double" | "up" | "hole", card: number): TableModel {
  return dealInto(m, to, line, role, card);
}

/** The reveal, mirrored — the hole's byte becomes the table's knowledge and its face turns up. */
export function modelReveal(m: TableModel, card: number): TableModel {
  return { ...m, hole: card, holeExposed: true };
}

/** The un-reveal, mirrored — the face turns back down; the byte's knowledge already rode the count. */
export function modelUnreveal(m: TableModel): TableModel {
  return { ...m, holeExposed: false };
}

/** The split, mirrored — the moved card walks from the end of the source lane to the head of the new one, and the band grows. */
export function modelSplit(m: TableModel, line: number, from: number): TableModel {
  const src = [...(m.lines[from] ?? [])];
  const moved = src.pop();
  const lines = [...m.lines];
  lines[from] = src;
  lines[line] = moved === undefined ? [] : [moved];
  return { ...m, lines, handCount: Math.max(m.handCount, line + 1) };
}

/** The sweep, mirrored — the round's cards belong to the tray now. */
export function modelSweep(_m: TableModel): TableModel {
  return emptyTable();
}

/** The deal press, mirrored — the table un-sweeps: one fresh empty lane for the new hand. */
export function modelBeginRound(_m: TableModel): TableModel {
  return { lines: [[]], up: -1, holeDealt: false, hole: -1, holeExposed: false, hits: [], handCount: 1, swept: false };
}

/** The rewind's manifest applied to the model — the window's dealt cards leave their seats, newest first, exactly as the felt flies them home. */
export function rewindDiscardModel(m: TableModel, manifest: readonly RoundEvent[]): TableModel {
  let out = m;
  const cards = manifest.filter((e): e is Extract<RoundEvent, { kind: "card" }> => e.kind === "card");
  for (const e of [...cards].reverse()) {
    if (e.to === "player") {
      const lines = out.lines.map((l, i) => (i === e.line ? l.slice(0, -1) : l));
      out = { ...out, lines };
    } else if (e.role !== "hole" && e.role !== "up") {
      out = { ...out, hits: out.hits.slice(0, -1) };
    }
  }
  return out;
}

/** The restore, mirrored — the ledger takes the anchor's table wholesale. */
export function restoreModel(_m: TableModel, table: TableModel): TableModel {
  return { ...table };
}

/** True when two models show the same table — the census's whole question. */
export function sameTable(a: TableModel, b: TableModel): boolean {
  return diffTable(a, b).length === 0;
}

/** The human-readable list of ways two models disagree — empty when they match. */
export function diffTable(a: TableModel, b: TableModel): string[] {
  const out: string[] = [];
  if (a.swept !== b.swept) out.push(`swept ${a.swept} ≠ ${b.swept}`);
  if (a.handCount !== b.handCount) out.push(`handCount ${a.handCount} ≠ ${b.handCount}`);
  const lanes = Math.max(a.lines.length, b.lines.length);
  for (let i = 0; i < lanes; i++) {
    const x = (a.lines[i] ?? []).join(",");
    const y = (b.lines[i] ?? []).join(",");
    if (x !== y) out.push(`line ${i}: [${x}] ≠ [${y}]`);
  }
  if (a.up !== b.up) out.push(`up ${a.up} ≠ ${b.up}`);
  if (a.holeDealt !== b.holeDealt) out.push(`holeDealt ${a.holeDealt} ≠ ${b.holeDealt}`);
  if (a.holeExposed !== b.holeExposed) out.push(`holeExposed ${a.holeExposed} ≠ ${b.holeExposed}`);
  if (a.holeExposed && a.hole !== b.hole) out.push(`hole ${a.hole} ≠ ${b.hole}`);
  const hits = Math.max(a.hits.length, b.hits.length);
  for (let i = 0; i < hits; i++) {
    if ((a.hits[i] ?? -1) !== (b.hits[i] ?? -1)) out.push(`hit ${i}: ${a.hits[i] ?? -1} ≠ ${b.hits[i] ?? -1}`);
  }
  return out;
}
