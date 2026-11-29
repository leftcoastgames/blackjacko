/**
 * Console UI for the verification battery (user-locked: console-only output).
 * Suites: verify | anchors | sweep | pen | count | sidebets | heat | list; scales quick/standard/print (1M/20M/100M).
 * e.g. `node src/sim/cli.ts --suite verify --scale quick` or `--suite heat --hands 2e6`.
 */
import { runScenario, type ScenarioResult, type Scenario } from './runner.ts';
import { ALL_SCENARIOS, scenarioById, scenariosByGroup } from './scenarios.ts';
import { runHeatScenario, type HeatScenarioResult } from './heat-runner.ts';
import { HEAT_SCENARIOS, heatScenarioById } from './heat-scenarios.ts';
import { heatEffect } from '../core/heat.ts';
import { describeRuleset } from '../core/rules.ts';

const SCALES: Record<string, number> = {
  quick: 1_000_000,
  standard: 20_000_000,
  print: 100_000_000,
};

interface CliOptions {
  suite: string;
  scenario?: string;
  hands?: number;
  scale: string;
  seed: number;
}

/** Parse --suite/--scenario/--hands/--scale/--seed/--list from argv; throws on unknown args. */
function parseArgs(argv: string[]): CliOptions {
  const opts: CliOptions = { suite: 'verify', scale: 'quick', seed: 42 };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === '--suite') opts.suite = argv[++i]!;
    else if (a === '--scenario') opts.scenario = argv[++i]!;
    else if (a === '--hands') opts.hands = parseHands(argv[++i]!);
    else if (a === '--scale') opts.scale = argv[++i]!;
    else if (a === '--seed') opts.seed = Number(argv[++i]!);
    else if (a === '--list' || a === 'list') opts.suite = 'list';
    else throw new Error(`unknown arg: ${a}`);
  }
  return opts;
}

/** Accept plain integers or scientific notation ("20e6"). */
function parseHands(s: string): number {
  const m = /^(\d+(?:\.\d+)?)e(\d+)$/i.exec(s);
  if (m) return Math.round(Number(m[1]) * 10 ** Number(m[2]));
  return Math.round(Number(s));
}

/** Left-justify, truncating with an ellipsis when over the width. */
function pad(s: string, n: number): string {
  const t = s.length > n ? s.slice(0, n - 1) + '…' : s;
  return t.padEnd(n);
}

/** Right-justify, hard-clipping when over the width. */
function padL(s: string, n: number): string {
  const t = s.length > n ? s.slice(0, n) : s;
  return t.padStart(n);
}

interface Verdict {
  text: string;
  detail: string;
}

/** PASS/NEAR/FAIL against the scenario's expectation (absolute, delta vs baseline, or soft reference). */
function verdictFor(res: ScenarioResult, baseline?: ScenarioResult): Verdict {
  const sc = res.scenario;
  const side = sideEv(res);
  const ev = side ? side.ev : res.stats.evPctInitial();
  const se = side ? side.se : res.stats.seEvPctInitial();
  const ex = sc.expected;
  if (!ex) return { text: '—', detail: '' };

  if (ex.kind === 'absolute' && ex.evPct !== undefined) {
    const diff = ev - ex.evPct;
    const tol = Math.max(ex.tolerance, 2.5 * se);
    if (Math.abs(diff) <= tol) return { text: 'PASS', detail: `Δ${fmtPct(diff)}` };
    if (Math.abs(diff) <= Math.max(2 * ex.tolerance, 4 * se)) return { text: 'NEAR', detail: `Δ${fmtPct(diff)}` };
    return { text: 'FAIL', detail: `Δ${fmtPct(diff)}` };
  }

  if (ex.kind === 'delta' && ex.deltaPct !== undefined && baseline) {
    const bEv = baseline.stats.evPctInitial();
    const bSe = baseline.stats.seEvPctInitial();
    const delta = ev - bEv;
    const noise = Math.sqrt(se * se + bSe * bSe);
    const tol = Math.max(ex.tolerance, 2.5 * noise);
    if (Math.abs(delta - ex.deltaPct) <= tol) return { text: 'PASS', detail: `Δ${fmtPct(delta - ex.deltaPct)}` };
    return { text: 'FAIL', detail: `got ${fmtPct(delta)} vs exp ${fmtPct(ex.deltaPct)}` };
  }

  if (ex.kind === 'reference' && ex.soft === 'positive') {
    const margin = 2 * se;
    return ev > margin
      ? { text: 'PASS', detail: `EV ${fmtPct(ev)} > 0` }
      : { text: 'FAIL', detail: `EV ${fmtPct(ev)} not positive` };
  }
  if (ex.kind === 'reference' && ex.soft === 'monotonic') {
    return { text: '(group)', detail: '' };
  }
  return { text: '—', detail: '' };
}

/** ' var✓' when simulated variance matches the target within 0.06, else a ' var✗(...)' flag. */
function varianceOk(res: ScenarioResult): string {
  const ex = res.scenario.expected;
  if (!ex || ex.variance === undefined) return '';
  const v = res.stats.variance();
  return Math.abs(v - ex.variance) <= 0.06 ? ' var✓' : ` var✗(${v.toFixed(3)} vs ${ex.variance})`;
}

/** ' bet✓' when the average final bet matches the target within its tolerance, else a ' bet✗(...)' flag. */
function avgBetOk(res: ScenarioResult): string {
  const ex = res.scenario.expected;
  if (!ex || ex.avgBet === undefined) return '';
  const d = Math.abs(res.stats.avgInitialBet() - ex.avgBet);
  const tol = ex.avgBetTolerance ?? 0.15;
  return d <= tol ? ' bet✓' : ` bet✗(${res.stats.avgInitialBet().toFixed(2)} vs ${ex.avgBet})`;
}

/** Signed percent with three decimals ('+0.890%'). */
function fmtPct(x: number): string {
  return `${x >= 0 ? '+' : ''}${(x * 100).toFixed(3)}%`;
}

/** One table row for a finished scenario (verdict + variance check, delta scenarios vs the baseline). */
/** The side-bet readout when the scenario stakes one: its EV, SE, and payout variance. */
function sideEv(res: ScenarioResult): { bet: string; ev: number; se: number; variance: number } | undefined {
  const w = res.scenario.sideBets?.[0];
  if (!w || !res.sideBets) return undefined;
  return {
    bet: w.bet,
    ev: res.sideBets.ev(w.bet),
    se: res.sideBets.seEv(w.bet),
    variance: res.sideBets.variance(w.bet),
  };
}

/** Print one scenario's result row — the columns matching printHeader, the side-EV columns preferring the staked bet. */
function printResultRow(res: ScenarioResult, baseline?: ScenarioResult): void {
  const st = res.stats;
  const sc = res.scenario;
  const side = sideEv(res);
  const v = verdictFor(res, baseline);
  const line = [
    pad(sc.id, 26),
    pad(describeRuleset(sc.ruleset), 30),
    padL(String(res.hands), 9),
    padL(st.avgInitialBet().toFixed(2), 6),
    padL(`${fmtPct(side ? side.ev : st.evPctInitial())}`, 9),
    padL(`±${((side ? side.se : st.seEvPctInitial()) * 100).toFixed(3)}`, 8),
    padL(st.unitsPer100().toFixed(2), 7),
    padL(Number.isNaN(side?.variance ?? NaN) ? st.variance().toFixed(3) : (side as { variance: number }).variance.toFixed(3), 7),
    padL(st.handsPerShoe() > 0 ? st.handsPerShoe().toFixed(1) : '–', 7),
    padL(v.text, 7),
    v.detail + varianceOk(res) + (side ? ` [${side.bet}]` : '') + avgBetOk(res),
  ].join(' ');
  console.log(line);
}

/** The column header line matching printResultRow. */
function printHeader(): void {
  console.log([
    pad('SCENARIO', 26),
    pad('RULES', 30),
    padL('HANDS', 9),
    padL('AVGBET', 6),
    padL('EV%', 9),
    padL('±SE', 8),
    padL('U/100', 7),
    padL('VAR', 7),
    padL('H/SHOE', 7),
    padL('VERDICT', 7),
    'detail',
  ].join(' '));
  console.log('-'.repeat(150));
}

/** Run a scenario list in order, then the monotonic check when the group declares one. */
async function runGroup(name: string, scenarios: Scenario[], hands: number, seed: number): Promise<void> {
  if (scenarios.length === 0) return;
  console.log(`\n=== ${name} ===`);
  printHeader();
  const results: ScenarioResult[] = [];
  let baseline: ScenarioResult | undefined;
  const withMonotonic = scenarios.some((s) => s.expected?.soft === 'monotonic');
  for (const sc of scenarios) {
    const res = await runScenario(sc, hands, seed);
    results.push(res);
    if (sc.id === 'sweep-baseline') baseline = res;
    printResultRow(res, baseline);
  }
  if (scenarios[0]!.expected?.soft === 'monotonic') {
    // ordered monotonic check (spread ladder / pen sweep)
    let prev = -Infinity;
    let mono = true;
    for (const r of results) {
      const u100 = r.stats.unitsPer100();
      if (u100 < prev - r.stats.seUnitsPer100() * 2) mono = false;
      prev = Math.max(prev, u100);
    }
    console.log(`    -> monotonic check: ${mono ? 'PASS (EV rises with the knob)' : 'FAIL (non-monotonic within noise)'}`);
  }
  const ms = results.reduce((a, r) => a + r.elapsedMs, 0);
  console.log(`    (${(ms / 1000).toFixed(1)}s total)`);
  void withMonotonic;
}

/** The forced-isolate table's header. */
function printHeatHeader(): void {
  console.log([
    pad('SCENARIO', 24),
    pad('PLACARD', 30),
    padL('HANDS', 9),
    padL('AVGBET', 6),
    padL('EV%', 9),
    padL('±SE', 8),
    padL('U/100', 7),
    padL('ΔEV', 9),
  ].join(' '));
  console.log('-'.repeat(108));
}

/** One forced-isolate row — ΔEV against the baseline (the Renaissance against its side-bet base). */
function printHeatRow(res: HeatScenarioResult, baseEv?: number): void {
  const st = res.stats;
  const forced = res.scenario.heat?.forced?.[0];
  const name = forced ? heatEffect(forced).name : res.scenario.id === 'heat-sidebets' ? 'side bets, no placard' : '(none — the baseline)';
  const delta = baseEv === undefined ? NaN : st.evPctInitial() - baseEv;
  console.log([
    pad(res.scenario.id, 24),
    pad(name, 30),
    padL(String(res.hands), 9),
    padL(st.avgInitialBet().toFixed(2), 6),
    padL(fmtPct(st.evPctInitial()), 9),
    padL(`±${(st.seEvPctInitial() * 100).toFixed(3)}`, 8),
    padL(st.unitsPer100().toFixed(2), 7),
    padL(Number.isNaN(delta) ? '—' : fmtPct(delta), 9),
  ].join(' '));
}

/** One live-dynamics row: EV plus the dial readouts — watch pressure, gauge shape, the placard histogram, the sitting split (E23). */
function printHeatLiveRow(res: HeatScenarioResult): void {
  const st = res.stats;
  const d = res.diag;
  const watch = ((d.watchedRounds / res.hands) * 100).toFixed(1);
  const gauge = (d.gaugeSum / res.hands).toFixed(1);
  const fires = Object.values(d.effectFires).reduce((a, b) => a + (b ?? 0), 0);
  const perSitting = d.sittings > 0 ? (fires / d.sittings).toFixed(2) : '—';
  const perUp = d.upSittings > 0 ? (d.upSittingFires / d.upSittings).toFixed(2) : '—';
  const cov = d.upSittings > 0 ? `${((d.upSittingsWithFire / d.upSittings) * 100).toFixed(0)}%` : '—';
  const top = Object.entries(d.effectFires)
    .sort((a, b) => (b[1] ?? 0) - (a[1] ?? 0))
    .slice(0, 3)
    .map(([id, n]) => `${id.slice(0, 8)}×${n}`)
    .join(' ');
  console.log([
    pad(res.scenario.id, 26),
    padL(st.avgInitialBet().toFixed(2), 6),
    padL(fmtPct(st.evPctInitial()), 9),
    padL(`±${(st.seEvPctInitial() * 100).toFixed(3)}`, 8),
    padL(st.unitsPer100().toFixed(2), 7),
    padL(`${watch}%`, 7),
    padL(gauge, 6),
    padL(String(fires), 5),
    padL(perSitting, 5),
    padL(perUp, 5),
    padL(cov, 4),
    `w${d.watchCount} z${d.returnsToNormal} idx${((d.i18Plays / res.hands) * 100).toFixed(1)}% ${top}`,
  ].join(' '));
}

/** The ordering-law verdicts (E23): the balance gate restated over the live rows just printed. */
function printOrdering(results: Map<string, HeatScenarioResult>): void {
  const metric = (id: string): { fpu: number; cov: number } | undefined => {
    const r = results.get(id);
    if (!r || r.diag.upSittings === 0) return undefined;
    return { fpu: r.diag.upSittingFires / r.diag.upSittings, cov: r.diag.upSittingsWithFire / r.diag.upSittings };
  };
  const c = metric('heat-live-counter');
  const l = metric('heat-live-leaker');
  const t = metric('heat-live-tourist');
  if (!c || !l || !t) return;
  const verdict = (ok: boolean): string => (ok ? 'PASS' : 'FAIL');
  console.log(`    ${verdict(c.cov >= 0.9 && c.fpu >= 1.2)} counter nailed while up — cover ${(c.cov * 100).toFixed(0)}%, fires/up ${c.fpu.toFixed(2)}`);
  console.log(`    ${verdict(l.fpu < c.fpu * 0.8)} camouflage reduces the nails — leaker ${l.fpu.toFixed(2)} vs counter ${c.fpu.toFixed(2)}`);
  console.log(`    ${verdict(t.fpu < l.fpu && t.fpu < c.fpu)} tourist below both counters — fires/up ${t.fpu.toFixed(2)}`);
  console.log(`    ${verdict(t.fpu >= 0.4)} tourist capable on the streaks — fires/up ${t.fpu.toFixed(2)}, cover ${(t.cov * 100).toFixed(0)}%`);
  console.log(`    ${verdict(t.fpu < l.fpu && l.fpu < c.fpu)} ordering chain — counter ${c.fpu.toFixed(2)} > leaker ${l.fpu.toFixed(2)} > tourist ${t.fpu.toFixed(2)} (random measured, ungated)`);
}

/** Run the heat suite: the forced isolates (Δ table), then the live two-dial set; `only` scopes to one scenario id. */
async function runHeatSuite(hands: number, seed: number, only?: string): Promise<void> {
  const single = only !== undefined;
  const want = (id: string): boolean => (single ? id === only || (only.startsWith('heat-f-') && id === 'heat-baseline') || (only === 'heat-f-renaissance' && id === 'heat-sidebets') : true);
  console.log(`\n=== HEAT (E22) — FORCED ISOLATES: the placard EV-damage table ===`);
  printHeatHeader();
  let ms = 0;
  const baseline = await runHeatScenario(heatScenarioById('heat-baseline')!, hands, seed);
  ms += baseline.elapsedMs;
  const sidebase = await runHeatScenario(heatScenarioById('heat-sidebets')!, hands, seed);
  ms += sidebase.elapsedMs;
  if (want('heat-baseline')) printHeatRow(baseline);
  for (const sc of HEAT_SCENARIOS) {
    if (!sc.id.startsWith('heat-f-') || !want(sc.id)) continue;
    const res = await runHeatScenario(sc, hands, seed);
    ms += res.elapsedMs;
    printHeatRow(res, sc.id === 'heat-f-renaissance' ? sidebase.stats.evPctInitial() : baseline.stats.evPctInitial());
  }
  if (want('heat-sidebets')) printHeatRow(sidebase, baseline.stats.evPctInitial());
  console.log(`    (${(ms / 1000).toFixed(1)}s total)`);

  if (single && !only!.startsWith('heat-live-')) return;
  console.log(`\n=== HEAT (E22/E23) — LIVE: the two-dial arms race (WATCH% GAUGE EFF = dial readouts; F/S F/U COV = the sitting split) ===`);
  console.log([pad('SCENARIO', 26), padL('AVGBET', 6), padL('EV%', 9), padL('±SE', 8), padL('U/100', 7), padL('WATCH%', 7), padL('GAUGE', 6), padL('EFF', 5), padL('F/S', 5), padL('F/U', 5), padL('COV', 4), 'w=watch-fires z=zero-returns idx=tell-rate top-firings'].join(' '));
  console.log('-'.repeat(140));
  ms = 0;
  const live = new Map<string, HeatScenarioResult>();
  for (const sc of HEAT_SCENARIOS) {
    if (!sc.id.startsWith('heat-live-') || (single && only !== sc.id)) continue;
    const res = await runHeatScenario(sc, hands, seed);
    ms += res.elapsedMs;
    live.set(sc.id, res);
    printHeatLiveRow(res);
  }
  console.log(`    (${(ms / 1000).toFixed(1)}s total)`);
  if (!single) {
    console.log(`\n=== HEAT (E23) — ORDERING: the balance law over the live set ===`);
    printOrdering(live);
  }
}

/** CLI entry: parse args, dispatch to --list / --scenario / a named suite. */
async function main(): Promise<void> {
  const opts = parseArgs(process.argv.slice(2));
  const hands = opts.hands ?? SCALES[opts.scale] ?? SCALES.quick!;

  console.log('BLACKJACK BALATRO — CORE VERIFICATION HARNESS v0.1.0');
  console.log(`scale=${opts.scale} hands/scenario=${hands.toLocaleString()} seed=${opts.seed}`);
  console.log('count convention: floored TC · deck-keyed total-dependent charts · US hole-card');

  if (opts.suite === 'list') {
    for (const s of ALL_SCENARIOS) {
      console.log(`${pad(s.id, 28)} [${s.group}] ${s.name}`);
    }
    for (const s of HEAT_SCENARIOS) {
      console.log(`${pad(s.id, 28)} [heat] ${s.name}`);
    }
    return;
  }

  if (opts.scenario) {
    const sc = scenarioById(opts.scenario);
    if (sc) {
      runGroup('single', [sc], hands, opts.seed);
      return;
    }
    const hs = heatScenarioById(opts.scenario);
    if (!hs) throw new Error(`unknown scenario: ${opts.scenario} (try --list)`);
    await runHeatSuite(hands, opts.seed, hs.id);
    return;
  }

  switch (opts.suite) {
    case 'verify':
    case 'all':
      await runGroup('ANCHORS — exact-ruleset EV/variance vs Wizard of Odds', scenariosByGroup('anchors'), hands, opts.seed);
      await runGroup('FRESH SHOE — off-the-top variants', scenariosByGroup('fresh'), hands, opts.seed);
      await runGroup('RULE SWEEP — one toggle at a time (delta vs sweep-baseline)', scenariosByGroup('sweep'), hands, opts.seed);
      await runGroup('PEN SWEEP — counting EV vs penetration', scenariosByGroup('pen'), hands, opts.seed);
      await runGroup('SPREAD LADDER — counting EV vs bet spread', scenariosByGroup('spread'), hands, opts.seed);
      await runGroup('COUNTING — flat vs ramps vs Kelly, BJ + Sp21 (Monkey)', scenariosByGroup('count'), hands, opts.seed);
      break;
    case 'anchors':
      await runGroup('ANCHORS', scenariosByGroup('anchors'), hands, opts.seed);
      await runGroup('FRESH SHOE', scenariosByGroup('fresh'), hands, opts.seed);
      break;
    case 'sweep':
      await runGroup('RULE SWEEP', scenariosByGroup('sweep'), hands, opts.seed);
      break;
    case 'pen':
      await runGroup('PEN SWEEP', scenariosByGroup('pen'), hands, opts.seed);
      break;
    case 'count':
      await runGroup('COUNTING', scenariosByGroup('count'), hands, opts.seed);
      break;
    case 'wong':
      await runGroup('WONG — High-Low vs the CVCX table (I18+F4, red-flag protocol)', scenariosByGroup('wong'), hands, opts.seed);
      break;
    case 'sidebets':
      await runGroup('SIDE BETS — the final roster, one bet per level ruleset (E21)', scenariosByGroup('sidebets'), hands, opts.seed);
      break;
    case 'heat':
      await runHeatSuite(hands, opts.seed);
      break;
    default:
      throw new Error(`unknown suite: ${opts.suite}`);
  }
}

await main();
