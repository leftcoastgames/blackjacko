/**
 * The card-for-card battery (roadmap §4 exit test): a fixed-seed UI-driver
 * session must match a headless replay mutation-for-mutation — deals,
 * shuffles, and the player's cut included — across several seeds and
 * shoe breaks. Evidence lands in results/replay-verdicts.txt.
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { RoundDriver } from "../src/ui/round/driver.ts";
import { CommandBus } from "../src/ui/input/bus.ts";
import { RecordingShoe, runHeadlessSession } from "../src/sim/replay.ts";
import { blackjackRuleset } from "../src/core/rules.ts";
import { SimPlayer } from "../src/core/player.ts";
import { deriveStream } from "../src/core/rng.ts";
import { SHOE_SALT } from "../src/config.ts";

const HANDS = 40;
const SEEDS = [7, 42, 2026];
const ruleset = blackjackRuleset({ decks: 1, pen: 1.0, surrender: true });

mkdirSync("results", { recursive: true });
writeFileSync("results/replay-verdicts.txt", `# card-for-card battery — ${HANDS} hands/seed, standard 50% cut\n`);

/** A silent port: every beat resolves instantly; the cut is always the standard 50%. */
function silentPort() {
  return {
    beginRound: () => {},
    dealCard: () => Promise.resolve(),
    revealHole: () => Promise.resolve(),
    createLine: () => Promise.resolve(),
    settleLine: () => Promise.resolve(),
    insuranceSettled: () => {},
    dealerBusted: () => {},
    playerTwentyOne: () => {},
    dealerBlackjack: () => {},
    peek: () => {},
    peekClean: () => {},
    insuranceOffered: () => {},
    insuranceDeclined: () => {},
    decision: () => {},
    insuranceTaken: () => {},
    endRound: () => Promise.resolve(),
    burnCard: () => Promise.resolve(),
    updateCounts: () => {},
    setBankroll: () => {},
    cutFlow: (cards: number) => Promise.resolve(Math.floor(cards / 2)),
    reconstructFlow: (cards: number) => Promise.resolve(Math.floor(cards / 2)),
    relayout: () => {},
  };
}

/** Wait until the predicate holds (the pump and the resolver settle async). */
async function until(pred: () => boolean): Promise<void> {
  await vi.waitFor(() => {
    if (!pred()) throw new Error("not yet");
  });
}

describe("the card-for-card battery (a fixed-seed UI session matches the headless replay)", () => {
  for (const seed of SEEDS) {
    it(`seed ${seed}: ${HANDS} driver hands equal the headless replay, mutations in order`, async () => {
      // the UI leg: the real driver over a real salted shoe, a basic-strategy player, fixed unit
      const bus = new CommandBus();
      const port = silentPort();
      const modes: string[] = [];
      const driverShoe = new RecordingShoe(ruleset, deriveStream(seed, SHOE_SALT + 0x1000193));
      // the driver registers its own bus handler in the constructor — the emit loop below drives it
      new RoundDriver({
        bus,
        strategy: new SimPlayer({ bet: "flat" }),
        port,
        controls: { setMode: (m: string) => modes.push(m) },
        announce: () => {},
        ruleset,
        rulesetOf: () => ruleset,
        makeShoe: () => driverShoe,
        bankrollProvider: () => 100000,
        betUnits: 1,
      });
      // the headless leg: the same lifecycle, mirrored by the battery engine
      const headless = await runHeadlessSession({
        seed,
        hands: HANDS,
        ruleset,
        strategy: new SimPlayer({ bet: "flat" }),
        betUnits: 1,
      });
      for (let i = 0; i < HANDS; i++) {
        bus.emit({ kind: "deal" });
        await until(() => modes.at(-1) === "idle");
      }
      expect(driverShoe.ops).toEqual(headless.ops);
      // the pen-1.0 law: the shoe lives through reconstructions — mid-hand exhaustion fires the rebuild, the player's cut rotates it, and no round-boundary ceremony ever fires (the shoe is never "done")
      const reconstructions = headless.ops.filter((o) => o.op === "reconstruct");
      expect(reconstructions.length).toBeGreaterThanOrEqual(2);
      for (const r of reconstructions) {
        expect(r.at).toBeGreaterThanOrEqual(Math.ceil(52 * 0.1)); // the cut clamp: 10–90% of the shoe
        expect(r.at).toBeLessThanOrEqual(Math.floor(52 * 0.9));
      }
      const deals = headless.ops.filter((o) => o.op === "deal").length;
      writeFileSync(
        "results/replay-verdicts.txt",
        `seed ${seed}: ${headless.ops.length} mutations (${deals} deals, ${reconstructions.length} reconstructions) over ${headless.rounds} hands — PASS\n`,
        { flag: "a" },
      );
    });
  }
});

describe("the table switch (a mid-flight rules change replays card-for-card — the Corey's exit test)", () => {
  const SWITCH_AT = 20;
  const rs2 = blackjackRuleset({ decks: 6, pen: 1.0, surrender: true });

  it("a 1D→6D switch at hand 20: the driver and the mirror land the same cards on the same ops", async () => {
    const seed = SEEDS[1];
    // the UI leg: makeShoe derives the next shoe-index stream per swap, exactly as the felt does
    const bus = new CommandBus();
    const port = silentPort();
    const modes: string[] = [];
    const shoes: InstanceType<typeof RecordingShoe>[] = [];
    let shoeIndex = 0;
    let current = ruleset;
    const driver = new RoundDriver({
      bus,
      strategy: new SimPlayer({ bet: "flat" }),
      port,
      controls: { setMode: (m: string) => modes.push(m) },
      announce: () => {},
      ruleset,
      rulesetOf: () => current,
      makeShoe: () => {
        const k = ++shoeIndex; // makeShoe call #k builds shoe k — the felt's exact law
        const s = new RecordingShoe(current, deriveStream(seed, SHOE_SALT + k * 0x1000193));
        shoes.push(s);
        return s;
      },
      bankrollProvider: () => 100000,
      betUnits: 1,
    });
    void driver;
    const headless = await runHeadlessSession({
      seed,
      hands: HANDS,
      ruleset,
      strategy: new SimPlayer({ bet: "flat" }),
      betUnits: 1,
      switchAt: { hand: SWITCH_AT, ruleset: rs2 },
    });
    for (let i = 0; i < HANDS; i++) {
      bus.emit({ kind: "deal" });
      await until(() => modes.at(-1) === "idle");
      if (i === SWITCH_AT) {
        current = rs2;
        driver.requestTableChange(); // idle: the ceremony stages the new shoe now
        await until(() => modes.includes("cut"));
        await until(() => modes.at(-1) === "idle");
      }
    }
    const driverOps = shoes.flatMap((s) => s.ops);
    expect(driverOps).toEqual(headless.ops);
    // the swap is visible: exactly one new shoe was built, and its ceremony shuffle + cut are in the transcript
    expect(shoes.length).toBe(2);
    expect(headless.ops.filter((o) => o.op === "shuffle").length).toBeGreaterThanOrEqual(1);
    expect(headless.ops.filter((o) => o.op === "cut").length).toBeGreaterThanOrEqual(1);
    const reconstructions = headless.ops.filter((o) => o.op === "reconstruct");
    writeFileSync(
      "results/replay-verdicts.txt",
      `switch 1D→6D @hand ${SWITCH_AT} (seed ${seed}): ${headless.ops.length} mutations across ${shoes.length} shoes (${reconstructions.length} reconstructions) — PASS\n`,
      { flag: "a" },
    );
  });
});
