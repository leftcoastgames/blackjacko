/**
 * The heat balance gate (E23): the ruled ordering law over the live personas —
 * the ignoring counter is nailed whenever up, the tactical leaker reduces the
 * nails, the basic tourist draws less than either counter, all at the fixed seed.
 */
import { describe, expect, it } from "vitest";
import { runHeatScenario } from "../src/sim/heat-runner.ts";
import { heatScenarioById } from "../src/sim/heat-scenarios.ts";

/** The gate's hands per persona — ~1500 sittings, deterministic at the fixed seed. */
const HANDS = 150_000;
/** The gate's seed — the balance law is frozen to this draw. */
const SEED = 7;

/** Run one live persona and return the ordering metrics the law reads. */
async function persona(id: string) {
  const res = await runHeatScenario(heatScenarioById(id)!, HANDS, SEED);
  const d = res.diag;
  return {
    sittings: d.sittings,
    firesPerUpSitting: d.upSittingFires / d.upSittings,
    coverage: d.upSittingsWithFire / d.upSittings,
    fires: Object.values(d.effectFires).reduce((a, b) => a + (b ?? 0), 0),
  };
}

describe("the heat balance gate (E23) — the ruled ordering at the fixed seed", () => {
  it("the ignoring counter is nailed in at least nine of ten up-sittings", async () => {
    const c = await persona("heat-live-counter");
    expect(c.sittings).toBeGreaterThan(1000); // the run is real
    expect(c.coverage).toBeGreaterThanOrEqual(0.9); // measured 94% — nailed while up, essentially always
    expect(c.firesPerUpSitting).toBeGreaterThanOrEqual(1.2); // measured 1.44 — and repeatedly, the ladder escalates
  }, 60_000);

  it("camouflage reduces the nails — the leaker fires well under the ignoring counter", async () => {
    const c = await persona("heat-live-counter");
    const l = await persona("heat-live-leaker");
    expect(l.firesPerUpSitting).toBeLessThan(c.firesPerUpSitting * 0.8); // measured 0.87 vs 1.44 — mitigation works
  }, 60_000);

  it("the basic tourist draws less than either counter — and still draws on the streaks", async () => {
    const c = await persona("heat-live-counter");
    const l = await persona("heat-live-leaker");
    const t = await persona("heat-live-tourist");
    expect(t.firesPerUpSitting).toBeLessThan(l.firesPerUpSitting); // measured 0.72 vs 0.87 — the strict chain
    expect(l.firesPerUpSitting).toBeGreaterThanOrEqual(t.firesPerUpSitting * 1.1); // the margin is a law, not a hair
    expect(t.firesPerUpSitting).toBeLessThan(c.firesPerUpSitting); // the chain's head
    expect(t.firesPerUpSitting).toBeGreaterThanOrEqual(0.4); // measured 0.72 — capable on a winning streak
    expect(t.coverage).toBeGreaterThanOrEqual(0.5); // measured 69%
  }, 60_000);

  it("the random persona is measured, never ruled — it runs and reports", async () => {
    const rnd = await persona("heat-live-random");
    expect(rnd.sittings).toBeGreaterThan(1000); // the run completed; the law asserts nothing about its place
  }, 60_000);
});