/**
 * The strategy card — the Book button's overlay: the chart for the live
 * ruleset (basic or derived Spanish 21), the Illustrious 18 and the Fab 4,
 * and the citation. DOM tables over the core charts the sims and referee read.
 */
import type { Ruleset } from "../../core/rules.ts";
import type { TableLayout } from "../../layout/table.ts";
import { chartFor, surrenderTableFor } from "../../core/strategy/basic.ts";
import { sp21ChartFor } from "../../core/strategy/spanish21.ts";
import { FAB_4, ILLUSTRIOUS_18, idxFor, insuranceIndexFor } from "../../core/strategy/i18.ts";
import { announce } from "../domshell.ts";

/** The cell code's display ink — the book reads at a glance, not by squinting. */
const CODE_INK: Record<string, string> = {
  H: "#e8f5ee",
  S: "#7ddb9f",
  D: "#f2d06b",
  Ds: "#f2a35b",
  P: "#7fb3f2",
  R: "#e05a5a",
  "D2": "#f2d06b",
  "D3": "#f2d06b",
  "D4": "#f2d06b",
  "S3": "#7ddb9f",
  "S4": "#7ddb9f",
  "S5": "#7ddb9f",
  "S*": "#7ddb9f",
  "S3*": "#7ddb9f",
  "P*": "#7fb3f2",
};

/** The Book handle: toggle from the bus, position from the solve, destroy on teardown. */
export interface BookHandle {
  toggle(): void;
  layout(l: TableLayout): void;
  /** The table switched rules: rebuild the chart and the count tables for the new ruleset. */
  setRuleset(ruleset: Ruleset): void;
  destroy(): void;
}

/** The panel's one stylesheet, injected once. */
const BOOK_CSS = `
#bj-book { position: fixed; z-index: 80; overflow: auto; box-sizing: border-box; background: rgba(10, 14, 12, 0.96); color: #e8f5ee; border: 1px solid #3a5a4a;
  border-radius: 8px; font: 12px/1.45 monospace; padding: 10px 14px 14px; display: none; }
#bj-book[data-open="true"] { display: block; }
#bj-book .cols { display: grid; grid-template-columns: min-content min-content; justify-content: space-between; gap: 0 26px; align-items: start; }
#bj-book h2 { font: 700 13px monospace; margin: 0 0 6px; color: #8fd8b0; letter-spacing: 0.05em; }
#bj-book h3 { font: 700 11px monospace; margin: 12px 0 4px; color: #8fd8b0; letter-spacing: 0.06em; }
#bj-book table { border-collapse: collapse; margin: 4px 0; }
#bj-book th, #bj-book td { border: 1px solid #2a3a32; padding: 2px 6px; text-align: center; font: 11px monospace; }
#bj-book th { color: #8fd8b0; font-weight: 700; }
#bj-book td.row-label { text-align: left; color: #cfe8d8; white-space: nowrap; }
#bj-book .legend, #bj-book .cite { color: #9fb8a8; margin: 6px 0 0; }
#bj-book .close { position: absolute; top: 8px; right: 10px; font: 700 11px monospace; background: #0b5d3b;
  color: #e8f5ee; border: 1px solid #3a5a4a; border-radius: 4px; padding: 2px 8px; cursor: pointer; }
#bj-book button:focus-visible, #bj-book:focus-visible { outline: 2px solid #ffd700; }
`;

/** Mount the strategy card: the hidden panel and its keyboard door; B toggles from the bus. */
export function mountBook(ruleset: Ruleset): BookHandle {
  if (document.getElementById("bj-book")) {
    return { toggle: () => undefined, layout: () => undefined, setRuleset: () => undefined, destroy: () => undefined };
  }
  const style = document.createElement("style");
  style.id = "bj-book-style";
  style.textContent = BOOK_CSS;
  document.head.appendChild(style);
  const panel = document.createElement("div");
  panel.id = "bj-book";
  panel.dataset.open = "false";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-modal", "true");
  panel.setAttribute("aria-label", "Strategy card — basic strategy, Illustrious 18, and Fab 4");
  const close = document.createElement("button");
  close.type = "button";
  close.className = "close";
  close.textContent = "close";
  close.setAttribute("aria-label", "Close the strategy card");
  close.addEventListener("click", () => toggle());
  panel.appendChild(close);
  buildContent(panel, ruleset);
  /** The table switched rules: clear everything but the close button and rebuild for the new ruleset. */
  const rebuild = (rs: Ruleset): void => {
    for (const child of Array.from(panel.children)) if (child !== close) child.remove();
    buildContent(panel, rs);
    panel.setAttribute(
      "aria-label",
      rs.spanish ? "Strategy card — Spanish 21 chart" : "Strategy card — basic strategy, Illustrious 18, and Fab 4",
    );
  };
  document.body.appendChild(panel);
  const onKey = (ev: KeyboardEvent): void => {
    if (ev.key === "Escape" && panel.dataset.open === "true") toggle();
  };
  window.addEventListener("keydown", onKey);
  const layout = (l: TableLayout): void => {
    const s = l.safe; // the felt — the panel's edges are the felt's edges, exactly (ruled 2026-10-28)
    panel.style.left = `${s.x}px`;
    panel.style.width = `${s.w}px`;
    panel.style.bottom = `${window.innerHeight - (s.y + s.h)}px`;
    panel.style.maxHeight = `${s.h}px`;
  };
  const toggle = (): void => {
    const open = panel.dataset.open !== "true";
    panel.dataset.open = open ? "true" : "false";
    if (open) {
      close.focus(); // the SR player learns the card opened — focus moves, nothing auto-dumps
      announce("Strategy card open — basic strategy, Illustrious 18, and Fab 4. Escape closes.", { important: true });
    }
  };
  return {
    toggle,
    layout,
    setRuleset: (rs: Ruleset) => rebuild(rs),
    destroy: () => {
      window.removeEventListener("keydown", onKey);
      panel.remove();
      style.remove();
    },
  };
}

/** The upcard column heads: 2..9, 10, A. */
const UP_HEADS = ["2", "3", "4", "5", "6", "7", "8", "9", "10", "A"];

/** Build the panel's body: charts on the left, the count tables and citation on the right. */
function buildContent(panel: HTMLDivElement, ruleset: Ruleset): void {
  const dealer = ruleset.s17 ? "S17" : "H17";
  const title = document.createElement("h2");
  title.textContent = ruleset.spanish
    ? `SPANISH 21 — DERIVED CHART · ${dealer} · DAS · RSA · LS · RESCUE`
    : `BASIC STRATEGY — SHOE CHART · ${dealer} · DAS ${ruleset.das ? "ON" : "OFF"} · LS ${ruleset.surrender ? "ON" : "OFF"}`;
  panel.appendChild(title);
  const note = document.createElement("p");
  note.className = "cite";
  note.textContent = ruleset.spanish
    ? "Charts derived from exact finite-deck EV — no public transcription exists; cells may change with redoubling (P3)."
    : "One chart at every deck count (ruled 2026-10-29) — only Insurance is deck-counted.";
  panel.appendChild(note);

  const cols = document.createElement("div");
  cols.className = "cols";
  const left = document.createElement("div");
  const right = document.createElement("div");
  cols.append(left, right);
  panel.appendChild(cols);

  const chart = ruleset.spanish ? sp21ChartFor(ruleset.s17) : chartFor(ruleset.s17, ruleset.das);
  const section = (target: HTMLElement, t: string): void => {
    const h = document.createElement("h3");
    h.textContent = t;
    target.appendChild(h);
  };
  const chartTable = (target: HTMLElement, rows: [string, string[]][]): void => {
    const table = document.createElement("table");
    const head = table.insertRow();
    head.appendChild(document.createElement("th"));
    for (const u of UP_HEADS) {
      const th = document.createElement("th");
      th.textContent = u;
      head.appendChild(th);
    }
    for (const [label, cells] of rows) {
      const row = table.insertRow();
      const rl = row.insertCell();
      rl.className = "row-label";
      rl.textContent = label;
      for (const code of cells) {
        const td = row.insertCell();
        td.textContent = code;
        td.style.color = CODE_INK[code] ?? "#e8f5ee";
      }
    }
    target.appendChild(table);
  };
  section(left, "HARD TOTALS");
  chartTable(left, Object.entries(chart.hard).map(([k, v]) => [k, v as string[]]));
  section(left, "SOFT TOTALS");
  chartTable(left, Object.entries(chart.soft).map(([k, v]) => [`A,${Number(k) - 11}`, v as string[]]));
  section(left, "PAIRS");
  chartTable(left, Object.entries(chart.pairs).map(([k, v]) => [Number(k) === 11 ? "A,A" : `${k},${k}`, v as string[]]));

  const legend = document.createElement("p");
  legend.className = "legend";
  legend.textContent = ruleset.spanish
    ? "H hit · S stand · D double · D# double at ≤# cards · S# stand at ≤# cards · S#* stand unless a bonus 21 is live · P split · P* split unsuited only · R surrender (hit at 3+ cards)"
    : "H hit · S stand · D double · Ds double (else stand) · P split";
  right.appendChild(legend);

  if (ruleset.surrender && !ruleset.spanish) {
    section(right, "LATE SURRENDER (basic)");
    const overlay = surrenderTableFor(ruleset.s17, ruleset.das);
    const upName = (up: number): string => (up === 11 ? "A" : String(up));
    const parts: string[] = [];
    for (const key of overlay.hands) {
      const [total, up] = key.split("|");
      parts.push(`${total} v ${upName(Number(up))}`);
    }
    for (const key of overlay.pairs) {
      const [face, up] = key.split("|");
      parts.push(`${face},${face} v ${upName(Number(up))}`);
    }
    const surr = document.createElement("p");
    surr.textContent = `Surrender ${parts.join(" · ")}`;
    right.appendChild(surr);
  }

  const s17 = ruleset.s17;
  if (ruleset.spanish) {
    const dev = document.createElement("p");
    dev.className = "cite";
    dev.textContent =
      "Illustrious 18 / Fab 4 are Hi-Lo blackjack sets — Spanish 21 count deviations arrive with the Spanish tables (spec E7).";
    right.appendChild(dev);
    return;
  }
  const idx = (e: { idxH17: number; idxS17: number }): string => {
    const n = idxFor(e, s17);
    return n > 0 ? `+${n}` : `${n}`;
  };
  section(right, "ILLUSTRIOUS 18 — STAND/DOUBLE/SPLIT AT OR ABOVE THE INDEX, ELSE HIT");
  const i18Table = document.createElement("table");
  const i18Head = i18Table.insertRow();
  for (const h of ["#", "PLAY", "INDEX"]) {
    const th = document.createElement("th");
    th.textContent = h;
    i18Head.appendChild(th);
  }
  ILLUSTRIOUS_18.forEach((e, i) => {
    const row = i18Table.insertRow();
    row.insertCell().textContent = String(i + 1);
    row.insertCell().textContent = e.kind === "insurance" ? "Insurance" : e.label;
    row.insertCell().textContent = e.kind === "insurance" ? `≥ +${insuranceIndexFor(ruleset.decks)}` : idx(e);
  });
  right.appendChild(i18Table);

  section(right, "FAB 4 — SURRENDER AT OR ABOVE THE INDEX");
  const f4Table = document.createElement("table");
  const f4Head = f4Table.insertRow();
  for (const h of ["#", "PLAY", "INDEX"]) {
    const th = document.createElement("th");
    th.textContent = h;
    f4Head.appendChild(th);
  }
  FAB_4.forEach((e, i) => {
    const row = f4Table.insertRow();
    row.insertCell().textContent = String(i + 1);
    row.insertCell().textContent = e.label;
    row.insertCell().textContent = idx(e);
  });
  right.appendChild(f4Table);

  const cite = document.createElement("p");
  cite.className = "cite";
  cite.textContent =
    "Illustrious 18 & Fab 4 — Don Schlesinger, Blackjack Attack (reproduced via Wizard of Odds). Charts encoded from the Wizard of Odds basic-strategy pages.";
  right.appendChild(cite);
}