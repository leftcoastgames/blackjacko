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

const HANDS = 40;
const SEEDS = [7, 42, 2026];
const ruleset = blackjackRuleset({ decks: 1, pen: 0.5, surrender: true });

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
    decision: () => {},
    insuranceTaken: () => {},
    endRound: () => Promise.resolve(),
    burnCard: () => Promise.resolve(),
    updateCounts: () => {},
    setBankroll: () => {},
    cutFlow: (cards: number) => Promise.resolve(Math.floor(cards / 2)),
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
      const driverShoe = new RecordingShoe(ruleset, deriveStream(seed, 0x5bcd0e5));
      // the driver registers its own bus handler in the constructor — the emit loop below drives it
      new RoundDriver({
        bus,
        strategy: new SimPlayer({ bet: "flat" }),
        port,
        controls: { setMode: (m: string) => modes.push(m) },
        announce: () => {},
        ruleset,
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
      // the boundary is actually exercised: at least one ceremony and one cut landed
      expect(headless.ops.some((o) => o.op === "cut")).toBe(true);
      expect(headless.shuffles).toBeGreaterThan(1);
      const deals = headless.ops.filter((o) => o.op === "deal").length;
      const cuts = headless.ops.filter((o) => o.op === "cut").length;
      writeFileSync(
        "results/replay-verdicts.txt",
        `seed ${seed}: ${headless.ops.length} mutations (${deals} deals, ${headless.shuffles} shuffles, ${cuts} cuts) over ${headless.rounds} hands — PASS\n`,
        { flag: "a" },
      );
    });
  }
});
