/**
 * The oracle battery: `chartFor` + `surrenderTableFor` must reproduce the
 * Wizard of Odds tables (`basic-woo.json`, transcribed from the calculator by
 * `scripts/parse-basic.ts`) for all twenty-four rule combinations. Surrender
 * cells compare as the underlying code plus overlay membership; Dh/Ds compare
 * as our D/Ds; Rp is a surrender that falls back to a split.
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

const deckCount = (decks: string): number => (decks === "4-8" ? 8 : Number(decks));

/** The pair row's face value: "2,2" → 2 ... "10,10" → 10, "A,A" → 11. */
const pairValue = (label: string): number => (label === "A,A" ? 11 : Number(label.split(",")[0]));

describe("the WoO oracle — every chart cell, every rule combination", () => {
  for (const t of woo.tables) {
    const decks = deckCount(t.decks);
    const title = `decks ${t.decks} · ${t.s17 ? "S17" : "H17"} · DAS ${t.das ? "on" : "off"} · LS ${t.surrender ? "on" : "off"}`;

    it(title, () => {
      const chart = chartFor(decks, t.s17, t.das);
      const overlay = surrenderTableFor(t.s17, t.das, decks);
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