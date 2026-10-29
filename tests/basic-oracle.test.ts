/**
 * The oracle battery: `chartFor` + `surrenderTableFor` serve the Wizard of Odds
 * SHOE table (transcribed by `scripts/parse-basic.ts`) for EVERY deck count —
 * one chart for all decks is the law (ruled 2026-10-29). The per-deck oracle
 * tables remain as data; the law never selects them. Surrender cells compare
 * as the underlying code plus overlay membership; Dh/Ds as D/Ds; Rp splits.
 */
import { readFileSync } from "node:fs";
import { describe, it, expect } from "vitest";
import { chartFor, surrenderTableFor } from "../src/core/strategy/basic.ts";

interface WooCellTable {
  decks: "1" | "2" | "4-8";
  s17: boolean;
  das: boolean;
  surrender: boolean;
  hard: Record<string, string[]>;
  soft: Record<string, string[]>;
  pairs: Record<string, string[]>;
}

interface WooOracle {
  tables: WooCellTable[];
}

const woo = JSON.parse(
  readFileSync(new URL("../src/core/strategy/basic-woo.json", import.meta.url), "utf8"),
) as WooOracle;

const pairValue = (label: string): number => (label === "A,A" ? 11 : Number(label.split(",")[0]));

describe("the WoO oracle — the shoe chart, every rule combination (one chart for all decks)", () => {
  for (const t of woo.tables.filter((x) => x.decks === "4-8")) {
    const title = `shoe · ${t.s17 ? "S17" : "H17"} · DAS ${t.das ? "on" : "off"} · LS ${t.surrender ? "on" : "off"}`;

    it(title, () => {
      const chart = chartFor(t.s17, t.das);
      const overlay = surrenderTableFor(t.s17, t.das);
      const bad: string[] = [];
      const sections: [Record<string, string[]>, Record<string, string[]>, "hard" | "soft" | "pairs"][] = [
        [t.hard, chart.hard, "hard"],
        [t.soft, chart.soft, "soft"],
        [t.pairs, chart.pairs, "pairs"],
      ];
      for (const [wooRows, ourRows, kind] of sections) {
        for (const [label, cells] of Object.entries(wooRows)) {
          const pv = kind === "pairs" ? pairValue(label) : 0;
          cells.forEach((code, col) => {
            const up = col === 9 ? 11 : col + 2;
            const key = kind === "hard" ? `${label}|${up}` : `${pv}|${up}`;
            // our chart code for the oracle code — Dh and D are the same double-else-hit law
            const mapped = code === "Dh" ? "D" : code;
            const our = (kind === "pairs" ? ourRows[pv] : ourRows[Number(label)])?.[col] ?? "??";
            const overlaySet = kind === "pairs" ? overlay.pairs : overlay.hands;
            switch (code) {
              case "H":
              case "S":
              case "P":
                if (our !== mapped) bad.push(`${kind} ${label} v ${up}: ${our} ≠ ${mapped}`);
                break;
              case "Dh":
                if (our !== "D") bad.push(`${kind} ${label} v ${up}: ${our} ≠ D`);
                break;
              case "Ds":
                if (our !== "Ds") bad.push(`${kind} ${label} v ${up}: ${our} ≠ Ds`);
                break;
              case "Rh":
                if (t.surrender && !overlaySet.has(key)) bad.push(`${kind} ${label} v ${up}: Rh missing from the overlay`);
                if (!t.surrender && our !== "H") bad.push(`${kind} ${label} v ${up}: ${our} ≠ H`);
                break;
              case "Rs":
                if (t.surrender && !overlaySet.has(key)) bad.push(`${kind} ${label} v ${up}: Rs missing from the overlay`);
                if (!t.surrender && our !== "S") bad.push(`${kind} ${label} v ${up}: ${our} ≠ S`);
                break;
              case "Rp":
                if (t.surrender && !overlaySet.has(key)) bad.push(`pair ${label} v ${up}: Rp missing from the overlay`);
                if (!t.surrender && our !== "P") bad.push(`pair ${label} v ${up}: ${our} ≠ P`);
                break;
            }
          });
        }
      }
      expect(bad).toEqual([]);
    });
  }
});