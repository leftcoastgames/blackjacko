/**
 * The drop economy's gate tests: the rates, the cap, the toggle, and the
 * determinism (E21, S4) — the rolls, the buy-in rain, and the seed streams
 * that make a promo's arrival reproducible.
 */
import { describe, expect, it } from "vitest";
import { DROP_RATES, PROMOS, PROMO_BASES, resolveDrop } from "../src/core/promos.ts";
import { mulberry32 } from "../src/core/rng.ts";

describe("the drop gate (E21)", () => {
  it("the rates off means the rolls never fire", () => {
    const rng = mulberry32(5);
    for (let i = 0; i < 200; i++) {
      const gate = resolveDrop(rng, 0.05, false, 0);
      expect(gate.chip).toBeNull();
      expect(gate.declined).toBe(false);
    }
  });

  it("rate 1 drops on every mint, inside the cap", () => {
    const rng = mulberry32(9);
    const ids = new Set(PROMOS.map((d) => d.id));
    for (let i = 0; i < 50; i++) {
      const gate = resolveDrop(rng, 1, true, 0);
      expect(gate.chip).not.toBeNull();
      expect(ids.has(gate.chip!.id)).toBe(true);
      expect(gate.declined).toBe(false);
    }
  });

  it("rate 0 never drops", () => {
    const rng = mulberry32(13);
    for (let i = 0; i < 100; i++) {
      const gate = resolveDrop(rng, 0, true, 0);
      expect(gate.chip).toBeNull();
      expect(gate.declined).toBe(false);
    }
  });

  it("at six held, a hit declines — the plain chip pays and the line is set (S4's overflow)", () => {
    const rng = mulberry32(21);
    let declinedHits = 0;
    for (let i = 0; i < 200; i++) {
      const gate = resolveDrop(rng, 1, true, 6);
      if (!gate.declined) expect(gate.chip).not.toBeNull();
      else {
        expect(gate.chip).toBeNull();
        declinedHits++;
      }
    }
    expect(declinedHits).toBeGreaterThan(150); // rate 1: nearly every roll declines at the cap
  });

  it("the main rate walks ~1 in 8; the side rate ~1 in 4 (re-rated 2026-11-10)", () => {
    const rng = mulberry32(31);
    let mainHits = 0;
    let sideHits = 0;
    for (let i = 0; i < 10000; i++) {
      if (resolveDrop(rng, DROP_RATES.main, true, 0).chip) mainHits++;
      if (resolveDrop(rng, DROP_RATES.side, true, 0).chip) sideHits++;
    }
    expect(mainHits / 10000).toBeGreaterThan(0.11);
    expect(mainHits / 10000).toBeLessThan(0.15);
    expect(sideHits / 10000).toBeGreaterThan(0.22);
    expect(sideHits / 10000).toBeLessThan(0.28);
  });

  it("the family roll stays uniform over the ruled twelve (each base appears)", () => {
    const rng = mulberry32(41);
    const bases = new Set<string>();
    for (let i = 0; i < 2000; i++) {
      const gate = resolveDrop(rng, 1, true, 0);
      if (gate.chip) bases.add(gate.chip.base);
    }
    expect(bases.size).toBe(PROMO_BASES.length);
  });

  it("is deterministic for a seed — the same draws, the same drops", () => {
    const run = (seed: number): (string | null)[] => {
      const rng = mulberry32(seed);
      return Array.from({ length: 50 }, () => resolveDrop(rng, 0.05, true, 0).chip?.id ?? null);
    };
    expect(run(46)).toEqual(run(46));
    expect(run(46)).not.toEqual(run(47));
  });
});
