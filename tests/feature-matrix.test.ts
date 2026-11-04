/**
 * The matrix walker (Layer 3) — the enforcement. Walks FEATURE_MATRIX on every
 * `npm test` and fails the build when the regime promise breaks:
 *
 *   1. every row's every regime cell names real, existing tests (exact title
 *      grep over the spec sources — "e2e:" titles must live in e2e/, the rest
 *      in tests/);
 *   2. an empty cell needs an `na` justification long enough to be honest;
 *   3. ids are unique, claims and criteria are present;
 *   4. no orphan journeys — every e2e test title must back at least one
 *      matrix cell, so the journey suite and the matrix cannot drift apart.
 *
 * Adding a feature? Add the row and write the four cells' tests. Renaming a
 * test? The walker names the matrix rows you must update. Deleting a test?
 * Same. That is the whole idea.
 */
import { describe, it, expect } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { FEATURE_MATRIX, REGIMES, type FeatureRow } from "../src/a11y/feature-matrix.ts";

const HERE = dirname(fileURLToPath(import.meta.url));
const TESTS_DIR = HERE;
const E2E_DIR = join(HERE, "..", "e2e");

/** The line's quoted string literals — skipping full-line comments and ${} templates. */
function literalsFromFile(path: string): Set<string> {
  const out = new Set<string>();
  const source = readFileSync(path, "utf8");
  for (const raw of source.split("\n")) {
    const line = raw.trimEnd();
    if (/^\s*(\/\/|\*|\/\*)/.test(line)) continue; // full-line comments can't vouch for a test
    for (const m of line.matchAll(/"((?:[^"\\]|\\.)*)"/g)) out.add(m[1]);
    for (const m of line.matchAll(/'((?:[^'\\]|\\.)*)'/g)) out.add(m[1]);
    for (const m of line.matchAll(/`([^`]*)`/g)) if (!m[1].includes("${")) out.add(m[1]);
  }
  return out;
}

function harvest(dir: string, suffix: ".test.ts" | ".spec.ts"): Set<string> {
  const out = new Set<string>();
  for (const name of readdirSync(dir)) if (name.endsWith(suffix)) {
    for (const lit of literalsFromFile(join(dir, name))) out.add(lit);
  }
  return out;
}

const unitLiterals = harvest(TESTS_DIR, ".test.ts");
const e2eLiterals = harvest(E2E_DIR, ".spec.ts");

/** A missing-test failure that names the rows to fix. */
function dangling(rows: FeatureRow[], regime: string, title: string): string {
  const ids = rows.map((r) => r.id).join(", ");
  return `dangling test "${title}" (${regime}) — named by row(s) [${ids}] but no spec file contains that exact title. Rename the test everywhere, or update the matrix.`;
}

describe("the regime matrix (Layer 3 enforcement)", () => {
  it("the matrix itself is sound — rows, ids, claims, criteria", () => {
    expect(FEATURE_MATRIX.length, "an empty matrix enforces nothing").toBeGreaterThan(0);
    const ids = FEATURE_MATRIX.map((r) => r.id);
    expect(new Set(ids).size, "duplicate row ids").toBe(ids.length);
    for (const row of FEATURE_MATRIX) {
      expect(row.feature, `row ${row.id}: feature`).toBeTruthy();
      expect(row.claim, `row ${row.id}: claim`).toBeTruthy();
      expect(row.wcag.length, `row ${row.id}: wcag`).toBeGreaterThan(0);
      for (const tag of row.wcag) {
        expect(tag, `row ${row.id}: wcag tag "${tag}"`).toMatch(/^\d+\.\d+\.\d+(\.\d+)?$/);
      }
    }
  });

  it("every regime cell names real tests — or carries an honest na", () => {
    const failures: string[] = [];
    for (const row of FEATURE_MATRIX) {
      for (const regime of REGIMES) {
        const cell = row.cells[regime];
        if (!cell) {
          failures.push(`row ${row.id} / ${regime}: no cell`);
          continue;
        }
        if ("na" in cell) {
          if (cell.na.trim().length < 40) {
            failures.push(
              `row ${row.id} / ${regime}: na justification too short to be honest — say why the regime genuinely cannot apply`,
            );
          }
          continue;
        }
        if (cell.tests.length === 0) {
          failures.push(`row ${row.id} / ${regime}: empty tests — write the test or justify the na`);
          continue;
        }
        const rows = [row];
        for (const title of cell.tests) {
          const pool = title.startsWith("e2e:") ? e2eLiterals : unitLiterals;
          if (!pool.has(title)) failures.push(dangling(rows, regime, title));
        }
      }
    }
    expect(failures, "\n" + failures.join("\n")).toEqual([]);
  });

  it("no orphan journeys — every e2e test backs at least one cell", () => {
    const named = new Set<string>();
    for (const row of FEATURE_MATRIX) {
      for (const regime of REGIMES) {
        const cell = row.cells[regime];
        if ("tests" in cell) for (const t of cell.tests) named.add(t);
      }
    }
    const orphans = [...e2eLiterals]
      .filter((lit) => lit.startsWith("e2e: "))
      .filter((lit) => !named.has(lit));
    expect(
      orphans,
      "journey tests must map to a matrix row — add the feature row, or fold the test into one:\n" +
        orphans.join("\n"),
    ).toEqual([]);
  });

  it("the four-regime promise holds — core features have no na cells at all", () => {
    // Today there are zero justified exceptions. The moment someone adds one,
    // this count turns red and demands either a real test or a debate here.
    const naCells: string[] = [];
    for (const row of FEATURE_MATRIX) {
      for (const regime of REGIMES) {
        const cell = row.cells[regime];
        if ("na" in cell) naCells.push(`${row.id} / ${regime}: ${cell.na}`);
      }
    }
    expect(
      naCells,
      "the four-regime promise has exceptions — each must be argued here, not slipped in:\n" +
        naCells.join("\n"),
    ).toEqual([]);
  });
});
