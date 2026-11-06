/**
 * The studio's dry-run CLI — proves a take (or every take) through the real
 * resolver and prints the transcript to voice against before recording.
 * Run: node --experimental-strip-types scripts/dry-run-take.ts [--take=always-double]
 */

import { runTake, type TakeReport } from "../src/studio/dry-run.ts";
import { ALL_TAKES, takeById } from "../src/studio/takes.ts";
import { describeRuleset } from "../src/core/rules.ts";

const arg = process.argv.find((a) => a.startsWith("--take="));
const ids = arg ? [arg.slice("--take=".length)] : ALL_TAKES.map((t) => t.id);

let failures = 0;

for (const id of ids) {
  const take = takeById(id);
  if (!take) {
    console.error(`[studio] unknown take "${id}" — known takes: ${ALL_TAKES.map((t) => t.id).join(", ")}`);
    failures++;
    continue;
  }
  const report = await runTake(take);
  print(report);
  if (!report.ok) failures++;
}

if (failures > 0) process.exitCode = 1;

/** Pretty-print one take's dry-run: the plan, the transcript, the count trajectory, the verdict. */
function print(report: TakeReport): void {
  const { take, compiled } = report;
  const table = { ...{ min: 1 }, ...take.table };
  console.log("=".repeat(72));
  console.log(`TAKE ${take.id} — ${take.title}`);
  console.log(`  ${take.blurb}`);
  console.log(`  seed ${take.seed} · ${describeRuleset(compiled.ruleset)} · bet ${take.betUnits ?? table.min} · script ${compiled.queue.length} slots`);
  console.log(`  opening TC after prepare: ${report.openingTc}`);
  console.log("-".repeat(72));
  for (const hand of report.hands) {
    console.log(`hand ${hand.index + 1}: ${hand.label}`);
    for (const line of hand.transcript) console.log(`   | ${line}`);
    const fmt = (n: number): string => (n >= 0 ? "+" : "") + n;
    if (hand.decisionTc.length > 0) {
      console.log(`   · TC at the prompts: ${hand.decisionTc.map(fmt).join(" → ")}`);
    }
    console.log(`   · end of hand: RC ${fmt(hand.rc)}, TC ${fmt(hand.tc)} · net ${fmt(hand.net)} (${hand.outcome})`);
    for (const problem of hand.problems) console.log(`   ✗ ${problem}`);
  }
  console.log("-".repeat(72));
  console.log(`  ${report.ok ? "✓ PASS" : "✗ FAIL"} · session net ${report.totalNet >= 0 ? "+" : ""}${report.totalNet}`);
  console.log("");
}
