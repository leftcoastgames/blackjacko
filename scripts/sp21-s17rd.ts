/**
 * sp21-s17rd.ts — the S17+RD composite chart's three-way verification
 * (ruled 2026-10-30): the diff-composed chart must outperform BOTH the plain
 * S17 chart and the mismatched H17+RD chart when playing real S17 + redoubling
 * rules. Arms share rescue/redouble logic (chart 4) and differ only in the
 * pre-double chart; chunk-seeded shoes pair the arms for lower variance.
 *
 * Usage: node scripts/sp21-s17rd.ts [hands=1000000] [seed=42]
 * Verdict: COMPOSITE must beat both rivals on EV per dollar at risk.
 */
import { spanish21Ruleset } from '../src/core/rules.ts';
import { Shoe } from '../src/core/shoe.ts';
import { playRound } from '../src/core/resolver.ts';
import { mulberry32 } from '../src/core/rng.ts';
import { Stats } from '../src/sim/stats.ts';
import { playWoo, sp21WooChart, composeS17Redouble, redoubleDiffCells } from '../src/core/strategy/spanish21-woo.ts';
import { sp21RescueDecision } from '../src/core/strategy/spanish21.ts';
import type { Sp21WooChart } from '../src/core/strategy/spanish21-woo.ts';
import type { Strategy, PlayerView } from '../src/core/strategy/view.ts';

const hands = Number(process.argv[2] ?? '1000000');
const seed = Number(process.argv[3] ?? '42');
const CHUNK = 100_000;
const MIN_CARDS = 21;

const ruleset = spanish21Ruleset({ decks: 6, s17: true, redoubleMax: 3 });

interface Arm {
  name: string;
  stats: Stats;
  strategy: Strategy;
}

/** One instrument: chart-pinned pre-double play, shared chart-4 rescue/redouble, flat bet, never insures. */
function arm(name: string, chart: Sp21WooChart): Arm {
  return {
    name,
    stats: new Stats(),
    strategy: {
      insurance: () => false,
      play: (v: PlayerView) => (v.canRescue || v.canRedouble ? sp21RescueDecision(v) : playWoo(chart, v)),
    },
  };
}

const arms: Arm[] = [
  arm('S17 (plain chart)', sp21WooChart(true, false)),
  arm('H17+RD (mismatched chart)', sp21WooChart(false, true)),
  arm('S17+RD (composed, rejected)', composeS17Redouble()),
];

for (let s = 0; s < Math.ceil(hands / CHUNK); s++) {
  const chunk = Math.min(CHUNK, hands - s * CHUNK);
  const rngSeed = (seed * 100_003 + s) | 0;
  const shoes = arms.map(() => {
    const sh = new Shoe(ruleset, mulberry32(rngSeed));
    sh.shuffle();
    return sh;
  });
  for (let i = 0; i < chunk; i++) {
    for (let a = 0; a < arms.length; a++) {
      const shoe = shoes[a] as Shoe;
      if (shoe.needsShuffle() || shoe.remaining() < MIN_CARDS) shoe.shuffle();
      const res = await playRound({ ruleset, shoe, strategy: (arms[a] as Arm).strategy, betUnits: 1, unitDollars: 25 });
      (arms[a] as Arm).stats.addRound(res.net, res.initialWager, res.totalAtRisk);
    }
  }
}

console.log(`=== S17+RD composite verification — ${hands} hands/seed ${seed}, 6D S17 redoubleMax=3, flat 1u ===`);
console.log(`RD delta cells composed onto S17 (${redoubleDiffCells().length}): ${redoubleDiffCells().join(', ')}`);
for (const a of arms) {
  const se = a.stats.sd() / (Math.sqrt(a.stats.n) * (a.stats.sumAtRisk / a.stats.n));
  console.log(`${a.name.padEnd(28)} n=${a.stats.n}  EV=${(a.stats.evPctAtRisk() * 100).toFixed(3)}%  ±${(se * 100).toFixed(3)}%`);
}
const [plain, wrong, composite] = arms as [Arm, Arm, Arm];
const dPlain = composite.stats.evPctAtRisk() - plain.stats.evPctAtRisk();
const dWrong = composite.stats.evPctAtRisk() - wrong.stats.evPctAtRisk();
console.log(`composite vs plain S17:  ${(dPlain * 100).toFixed(3)}%  (must be > 0)`);
console.log(`composite vs H17+RD:     ${(dWrong * 100).toFixed(3)}%  (must be > 0)`);
const pass = dPlain > 0 && dWrong > 0;
console.log(`VERDICT: ${pass ? 'PASS — the composite beats both rivals' : 'FAIL — the composite does not dominate'}`);
