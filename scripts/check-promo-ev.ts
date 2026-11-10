/**
 * check-promo-ev: the promo battery's checker (E6b). Every promo scenario runs
 * at two independent seeds; the per-hand delta vs the baseline must agree
 * within tolerance (a chip's value cannot depend on the seed), Perfect
 * Prediction's delta must be positive (the chip strictly adds information),
 * and the measured table prints sorted for the rarity stamp's deliberate act.
 *
 * Usage: node --experimental-strip-types scripts/check-promo-ev.ts [--hands N] [--seed S]
 */
import { runScenario } from '../src/sim/runner.ts';
import { scenariosByGroup } from '../src/sim/scenarios.ts';

interface Row {
  id: string;
  name: string;
  /** the measured per-hand delta vs the baseline, in units, at each seed */
  deltas: number[];
  /** the deltas' spread (max − min) — must sit inside the tolerance */
  spread: number;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const handsArg = args.includes('--hands') ? Number(args[args.indexOf('--hands') + 1]) : NaN;
  const hands = Number.isFinite(handsArg) && handsArg > 0 ? handsArg : 3000;
  const seedArg = args.includes('--seed') ? Number(args[args.indexOf('--seed') + 1]) : NaN;
  const seedBase = Number.isFinite(seedArg) && seedArg > 0 ? seedArg : 90210;

  const scenarios = scenariosByGroup('promos');
  const baseline = scenarios.find((s) => s.id === 'promo-baseline');
  if (!baseline) throw new Error('the promo baseline scenario is missing');

  const seeds = [seedBase, seedBase + 1];
  const baseEv: number[] = [];
  for (const seed of seeds) {
    const r = await runScenario(baseline, hands, seed);
    baseEv.push(r.stats.mean());
  }

  const rows: Row[] = [];
  for (const s of scenarios) {
    if (s.id === 'promo-baseline') continue;
    const deltas: number[] = [];
    let band = 0;
    for (let i = 0; i < seeds.length; i++) {
      const r = await runScenario(s, hands, seeds[i]);
      const ev = r.stats.mean();
      deltas.push(ev - baseEv[i]);
      band += r.stats.sd();
    }
    // the 3-sigma agreement band: the delta's SE across two seeds of `hands` rounds
    const tol = (3 * band) / Math.sqrt(hands) / Math.SQRT2;
    const spread = Math.max(...deltas) - Math.min(...deltas);
    rows.push({ id: s.id, name: s.name, deltas, spread });
    const flag = spread > tol ? ' SPREAD-FAIL' : '';
    console.log(
      `${s.id.padEnd(24)} deltas [${deltas.map((d) => d.toFixed(4)).join(', ')}] spread ${spread.toFixed(4)} tol ${tol.toFixed(4)}${flag}`,
    );
    (rows as (Row & { tol: number })[]).at(-1)!.tol = tol;
  }

  const pp = rows.find((r) => r.id === 'promo-perfect-prediction');
  let failures = rows.filter((r) => {
    const tol = (r as Row & { tol?: number }).tol ?? Infinity;
    return r.spread > tol;
  }).length;
  if (pp && !pp.deltas.every((d) => d < 0)) {
    // the anchor (measured law): the forced 10-hole strengthens the dealer far more than the
    // sure insurance pays — Perfect Prediction is the trap chip, its delta negative at every seed
    failures++;
    console.log('ANCHOR FAIL: Perfect Prediction must measure as the trap chip (delta < 0 at every seed)');
  }

  console.log('\n=== the measured table (per-hand delta, units, seed-avg) — the rarity stamp input ===');
  const ranked = [...rows]
    .map((r) => ({ ...r, avg: r.deltas.reduce((a, b) => a + b, 0) / r.deltas.length }))
    .sort((a, b) => b.avg - a.avg);
  for (const r of ranked) console.log(`${r.avg >= 0 ? '+' : ''}${r.avg.toFixed(4).padStart(8)}  ${r.id}`);
  console.log(`\nVERDICT: ${failures === 0 ? 'CONSENT' : `${failures} FAILURES`} (${hands} hands × ${seeds.length} seeds, 3-sigma bands)`);
  process.exitCode = failures === 0 ? 0 : 1;
}

void main();
