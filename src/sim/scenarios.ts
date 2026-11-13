/**
 * Verification scenario battery: anchors, fresh-shoe variants, rule sweep, pen sweep, counting.
 * Targets: WoO "Variance in Blackjack" (10B-hand sims — the anchors), WoO "Rule Variations"
 * (per-rule deltas — the sweep), WoO "Spanish 21" (0.76% H17 / 0.40% S17 incl. super bonus).
 */
import type { Scenario } from './runner.ts';
import { blackjackRuleset, spanish21Ruleset } from '../core/rules.ts';
import type { SideBetId } from '../core/sidebets.ts';
import type { PromoId } from '../core/promos.ts';
import type { Ruleset } from '../core/rules.ts';
import type { RampStep, SimPlayerConfig } from '../core/player.ts';

const RAMP_1_12: RampStep[] = [
  { tc: 2, units: 2 },
  { tc: 3, units: 4 },
  { tc: 4, units: 8 },
  { tc: 5, units: 12 },
];
const RAMP_1_5: RampStep[] = [
  { tc: 1, units: 2 },
  { tc: 2, units: 3 },
  { tc: 3, units: 4 },
  { tc: 4, units: 5 },
];

const BASIC_FLAT: Partial<SimPlayerConfig> = { play: 'basic', insurance: 'never', bet: 'flat', baseUnits: 1 };
const SP21_BASIC: Partial<SimPlayerConfig> = { play: 'sp21', insurance: 'never', bet: 'flat', baseUnits: 1 };
const HILO_I18_RAMP: Partial<SimPlayerConfig> = {
  play: 'i18+fab4',
  insurance: 'index',
  bet: 'ramp',
  baseUnits: 1,
  ramp: RAMP_1_12,
};
const HILO_I18_1D: Partial<SimPlayerConfig> = {
  play: 'i18+fab4',
  insurance: 'index',
  bet: 'ramp',
  baseUnits: 1,
  ramp: RAMP_1_5,
  baseHouseEdge: 0.0,
  tcValuePerUnit: 0.005,
};
const MONKEY_RAMP: Partial<SimPlayerConfig> = {
  play: 'sp21',
  insurance: 'never',
  bet: 'ramp',
  baseUnits: 1,
  ramp: RAMP_1_12,
  tcValuePerUnit: 0.004,
  baseHouseEdge: 0.0076,
};
const MONKEY_RAMP_I18: Partial<SimPlayerConfig> = {
  ...MONKEY_RAMP,
  play: 'sp21-i18',
};
const KELLY: Partial<SimPlayerConfig> = {
  play: 'i18+fab4',
  insurance: 'index',
  bet: 'kelly',
  baseUnits: 1,
  kellyBankroll: 1000,
  kellyFraction: 0.5,
  kellyMaxBet: 25,
};

// ---------------------------------------------------------------------------
// Anchors — exact-ruleset EV/variance vs Wizard of Odds (cut-card sims)
// ---------------------------------------------------------------------------

const WOO_VARIANCE = 'WoO Variance in Blackjack (10B-hand cut-card sim)';
const WOO_SP21 = 'WoO Spanish 21';
const DERIVED_1D = 'derived: WoO rule deltas (8D S17 DAS ~-0.45% + 1D +0.48%) & published SD parity';

const anchors: Scenario[] = [
  {
    id: 'anchor-6d-s17-wong',
    name: '6D S17 noDAS noLS noRSA ("Wong benchmark")',
    group: 'anchors',
    ruleset: blackjackRuleset({ decks: 6, s17: true, das: false, rsa: false, surrender: false, pen: 0.8 }),
    player: BASIC_FLAT,
    unitDollars: 25,
    expected: { evPct: -0.00573, variance: 1.295, tolerance: 0.0009, source: WOO_VARIANCE, kind: 'absolute' }, // note: WoO pen unspecified; +-0.09 band
  },
  {
    id: 'anchor-6d-s17-das-ls-rsa',
    name: '6D S17 DAS LS RSA (liberal strip)',
    group: 'anchors',
    ruleset: blackjackRuleset({ decks: 6, s17: true, das: true, rsa: true, surrender: true, pen: 0.8 }),
    player: BASIC_FLAT,
    unitDollars: 25,
    expected: { evPct: -0.00281, variance: 1.303, tolerance: 0.0009, source: WOO_VARIANCE, kind: 'absolute' },
  },
  {
    id: 'anchor-6d-h17-nodas',
    name: '6D H17 noDAS noLS noRSA',
    group: 'anchors',
    ruleset: blackjackRuleset({ decks: 6, s17: false, das: false, rsa: false, surrender: false, pen: 0.8 }),
    player: BASIC_FLAT,
    unitDollars: 25,
    expected: { evPct: -0.00787, variance: 1.308, tolerance: 0.0009, source: WOO_VARIANCE, kind: 'absolute' },
  },
  {
    id: 'anchor-6d-h17-das',
    name: '6D H17 DAS noLS noRSA',
    group: 'anchors',
    ruleset: blackjackRuleset({ decks: 6, s17: false, das: true, rsa: false, surrender: false, pen: 0.8 }),
    player: BASIC_FLAT,
    unitDollars: 25,
    expected: { evPct: -0.00628, variance: 1.346, tolerance: 0.0009, source: WOO_VARIANCE, kind: 'absolute' },
  },
  {
    id: 'anchor-8d-h17-nodas',
    name: '8D H17 noDAS noLS noRSA',
    group: 'anchors',
    ruleset: blackjackRuleset({ decks: 8, s17: false, das: false, rsa: false, surrender: false, pen: 0.8 }),
    player: BASIC_FLAT,
    unitDollars: 25,
    expected: { evPct: -0.00812, variance: 1.309, tolerance: 0.0009, source: WOO_VARIANCE, kind: 'absolute' },
  },
  {
    id: 'anchor-2d-h17-das',
    name: '2D H17 DAS noLS noRSA (shoe chart caveat)',
    group: 'anchors',
    ruleset: blackjackRuleset({ decks: 2, s17: false, das: true, rsa: false, surrender: false, pen: 0.8 }),
    player: BASIC_FLAT,
    unitDollars: 25,
    note: 'plays the 4-8 deck chart; WoO 2D chart differs in a few cells',
    expected: { evPct: -0.00398, variance: 1.341, tolerance: 0.001, source: WOO_VARIANCE, kind: 'absolute' },
  },
  {
    id: 'anchor-1d-s17-das',
    name: '1D S17 DAS noLS — off the top (fresh shoe)',
    group: 'anchors',
    ruleset: blackjackRuleset({ decks: 1, s17: true, das: true, rsa: false, surrender: false, freshShoe: true }),
    player: BASIC_FLAT,
    unitDollars: 25,
    note: 'single-deck chart adjudicator: lands at ~0.00% only if the SD chart is right',
    expected: { evPct: 0.0, tolerance: 0.0012, source: DERIVED_1D, kind: 'absolute' },
  },
  {
    id: 'anchor-sp21-6d-h17',
    name: 'Spanish 21 6D H17 no-redouble (bonuses + super bonus, $25 units)',
    group: 'anchors',
    ruleset: spanish21Ruleset({ decks: 6, s17: false, pen: 0.8, redoubleMax: 0 }),
    player: SP21_BASIC,
    unitDollars: 25,
    note: 'canonical WoO chart (docs/spanish21_basic_strategy.md); redoubling off — the 0.76% comparison; basic play only, no I18',
    expected: { evPct: -0.0076, tolerance: 0.0015, source: WOO_SP21, kind: 'absolute' },
  },
  {
    id: 'anchor-sp21-6d-h17-redouble',
    name: 'Spanish 21 6D H17 + redoubling (bonuses + super bonus, $25 units)',
    group: 'anchors',
    ruleset: spanish21Ruleset({ decks: 6, s17: false, pen: 0.8, redoubleMax: 3 }),
    player: SP21_BASIC,
    unitDollars: 25,
    note: 'canonical WoO charts 3+4; the 0.42% comparison — redoubling recovers a third of the no-redouble edge',
    expected: { evPct: -0.0042, tolerance: 0.0015, source: WOO_SP21, kind: 'absolute' },
  },
  {
    id: 'anchor-sp21-6d-s17',
    name: 'Spanish 21 6D S17 (bonuses + super bonus, $25 units)',
    group: 'anchors',
    ruleset: spanish21Ruleset({ decks: 6, s17: true, pen: 0.8, redoubleMax: 0 }),
    player: SP21_BASIC,
    unitDollars: 25,
    note: 'canonical WoO chart 1; the 0.40% comparison; basic play only, no I18',
    expected: { evPct: -0.004, tolerance: 0.0015, source: WOO_SP21, kind: 'absolute' },
  },
];

// Fresh-shoe variants of the shoe-game anchors: same targets, +tolerance for
// the (small) cut-card effect difference.
const fresh: Scenario[] = anchors.slice(0, 6).map((a) => ({
  ...a,
  id: `${a.id}-fresh`,
  group: 'fresh' as const,
  ruleset: { ...a.ruleset, freshShoe: true, pen: 1.0 },
  name: `${a.name} — fresh shoe (off the top)`,
  expected: a.expected ? { ...a.expected, tolerance: a.expected.tolerance + 0.0006 } : undefined,
}));

// ---------------------------------------------------------------------------
// Rule sweep — one toggle at a time off the 6D S17 DAS RSA baseline (fresh shoe)
// ---------------------------------------------------------------------------

const SWEEP_BASE = blackjackRuleset({ decks: 6, s17: true, das: true, rsa: true, surrender: false, freshShoe: true });
const WOO_DELTAS = 'WoO Blackjack Rule Variations (8D S17 DAS baseline deltas)';

/** Build one rule-sweep scenario: a single toggle off the fresh-shoe baseline with its WoO delta. */
function sweep(id: string, name: string, deltaPct: number, over: Parameters<typeof blackjackRuleset>[0], note?: string): Scenario {
  return {
    id: `sweep-${id}`,
    name,
    group: 'sweep',
    ruleset: blackjackRuleset({ ...SWEEP_BASE, ...over }),
    player: BASIC_FLAT,
    unitDollars: 25,
    note,
    expected: { deltaPct, tolerance: 0.0008, source: WOO_DELTAS, kind: 'delta' },
  };
}

const sweepScenarios: Scenario[] = [
  {
    id: 'sweep-baseline',
    name: 'baseline: 6D S17 DAS RSA noLS (fresh)',
    group: 'sweep',
    ruleset: SWEEP_BASE,
    player: BASIC_FLAT,
    unitDollars: 25,
    note: 'reference EV ~ -0.33% (derived)',
    expected: { evPct: -0.0033, tolerance: 0.001, source: 'derived: WoO anchors cross-checked through LS/pen adjustments', kind: 'reference' },
  },
  sweep('h17', 'H17 (dealer hits soft 17)', -0.0022, { s17: false }),
  sweep('nodas', 'no DAS', -0.0014, { das: false }),
  sweep('norsa', 'no resplit aces', -0.0008, { rsa: false }),
  sweep('ls', 'late surrender', 0.0007, { surrender: true }),
  sweep('65', 'blackjack pays 6:5', -0.0139, { bjPayout: 1.2 }),
  sweep('dbl-1011', 'double 10-11 only', -0.0018, { doubleOn: '10-11' }),
  sweep('8d', '8 decks (vs 6)', -0.0002, { decks: 8 }),
  sweep('1d', 'single deck (vs 6)', 0.0048, { decks: 1 }, 'uses the single-deck chart'),
];

// ---------------------------------------------------------------------------
// Penetration sweep — counting EV vs pen (reference curve)
// ---------------------------------------------------------------------------

const penScenarios: Scenario[] = [0.5, 0.66, 0.75, 0.85, 1.0].map((pen) => ({
  id: `pen-${Math.round(pen * 100)}`,
  name: `6D S17 DAS, pen ${(pen * 100).toFixed(0)}%, Hi-Lo 1-12 + I18/Fab4`,
  group: 'pen' as const,
  ruleset: blackjackRuleset({ decks: 6, s17: true, das: true, pen }),
  player: HILO_I18_RAMP,
  unitDollars: 25,
  expected: {
    tolerance: 0,
    source: 'reference curve: win rate should rise with penetration',
    kind: 'reference' as const,
    soft: 'monotonic' as const,
  },
}));

// ---------------------------------------------------------------------------
// Counting presets — the four user-selected scenarios (+ baselines)
// ---------------------------------------------------------------------------

const countScenarios: Scenario[] = [
  {
    id: 'count-6d-flat-basic',
    name: 'baseline: 6D S17 DAS 75%, flat basic',
    group: 'count',
    ruleset: blackjackRuleset({ decks: 6, s17: true, das: true, surrender: true, pen: 0.75 }),
    player: BASIC_FLAT,
    unitDollars: 25,
    expected: { tolerance: 0, source: 'baseline for the counting comparisons', kind: 'reference' },
  },
  {
    id: 'count-6d-hilo-1-12',
    name: 'Hi-Lo 6D S17 DAS 75%, ramp 1-12, I18+Fab4',
    group: 'count',
    ruleset: blackjackRuleset({ decks: 6, s17: true, das: true, surrender: true, pen: 0.75 }),
    player: HILO_I18_RAMP,
    unitDollars: 25,
    note: 'Schlesinger-style benchmark: BJA ballparks ~0.2-0.6 units/100 at 75% pen',
    expected: { tolerance: 0, source: 'soft check: EV% > 0 (BJA ballpark 0.1-1.2% of avg bet)', kind: 'reference', soft: "positive" },
  },
  {
    id: 'count-1d-hilo-1-5',
    name: "Hi-Lo Tony's ruleset: 1D S17 DAS 100% pen, ramp 1-5, I18 (SD caveat)",
    group: 'count',
    ruleset: blackjackRuleset({ decks: 1, s17: true, das: true, pen: 1.0 }),
    player: HILO_I18_1D,
    unitDollars: 25,
    note: 'I18 are the multi-deck indices (spec: per-ruleset index sets slot in later)',
    expected: { tolerance: 0, source: 'soft check: EV% > 0 (SD 100% pen is a strong game)', kind: 'reference', soft: "positive" },
  },
  {
    id: 'count-sp21-flat-basic',
    name: 'baseline: Sp21 6D H17 75%, flat basic',
    group: 'count',
    ruleset: spanish21Ruleset({ decks: 6, s17: false, pen: 0.75, redoubleMax: 3 }),
    player: SP21_BASIC,
    unitDollars: 25,
    expected: { tolerance: 0, source: 'baseline for the Monkey-count comparison', kind: 'reference' },
  },
  {
    id: 'count-sp21-monkey-1-12',
    name: 'Sp21 6D H17 75%, Monkey count, ramp 1-12 (swing thesis)',
    group: 'count',
    ruleset: spanish21Ruleset({ decks: 6, s17: false, pen: 0.75, redoubleMax: 3 }),
    player: MONKEY_RAMP,
    unitDollars: 25,
    note: 'swing-thesis tier 1: Monkey-count betting vs flat basic',
    expected: { tolerance: 0, source: 'soft check: EV% > 0', kind: 'reference', soft: "positive" },
  },
  {
    id: 'count-sp21-monkey-i18',
    name: 'Sp21 6D H17 75%, Monkey count + I18/Fab 4, ramp 1-12',
    group: 'count',
    ruleset: spanish21Ruleset({ decks: 6, s17: false, pen: 0.75, redoubleMax: 3 }),
    player: MONKEY_RAMP_I18,
    unitDollars: 25,
    note: 'swing-thesis tier 2: the indices must beat count-alone betting (the Casino Verite expectation)',
    expected: { tolerance: 0, source: 'soft check: EV% > tier-1', kind: 'reference', soft: "positive" },
  },
  {
    id: 'count-6d-kelly',
    name: 'Hi-Lo 6D S17 DAS 75%, half-Kelly sizing, I18+Fab4',
    group: 'count',
    ruleset: blackjackRuleset({ decks: 6, s17: true, das: true, surrender: true, pen: 0.75 }),
    player: KELLY,
    unitDollars: 25,
    expected: { tolerance: 0, source: 'soft check: EV% > 0', kind: 'reference', soft: "positive" },
  },
  // spread ladder: the "EV shift as the betting ramp changes" measurement
  ...([2, 4, 8, 12, 16] as const).map((max) => ({
    id: `spread-1-${max}`,
    name: `Hi-Lo 6D S17 DAS 75%, spread 1-${max}, I18+Fab4`,
    group: 'spread' as const,
    ruleset: blackjackRuleset({ decks: 6, s17: true, das: true, surrender: true, pen: 0.75 }),
    player: {
      play: 'i18+fab4',
      insurance: 'index',
      bet: 'ramp',
      baseUnits: 1,
      ramp: [
        { tc: 2, units: Math.max(2, Math.round(max / 6)) },
        { tc: 3, units: Math.max(3, Math.round((max / 12) * 4)) },
        { tc: 4, units: Math.max(4, Math.round((max / 12) * 8)) },
        { tc: 5, units: max },
      ],
    } satisfies Partial<SimPlayerConfig>,
    unitDollars: 25,
    note: 'EV must rise monotonically with the spread',
    expected: { tolerance: 0, source: 'reference: monotonic EV vs spread', kind: 'reference' as const, soft: 'monotonic' as const },
  })),
];

// ---------------------------------------------------------------------------
// Wong verification — Stanford Wong's High-Low table (via Wizard of Odds, CVCX):
// liberal Vegas shoe (6D S17 LS DAS RSA-4), I18+F4 play, the red-flag betting
// protocol (up after a win, down after a loss, frozen on a push, min on shuffle),
// the classic TC-minus-one ramp across spreads 1-5 / 1-10 / 1-15, pens 4 / 4.5 / 5.
// Targets: player advantage (fraction of initial bets), variance, average bet.
// ---------------------------------------------------------------------------

const WONG_SOURCE = 'Stanford Wong High-Low table via Wizard of Odds (CVCX)';

const wongRules = (penDecks: number): Ruleset =>
  blackjackRuleset({ decks: 6, s17: true, das: true, rsa: true, surrender: true, pen: penDecks / 6 });

const wongPlayer = (spread: number): Partial<SimPlayerConfig> => ({
  play: 'i18+fab4',
  insurance: 'index',
  bet: 'wong',
  baseUnits: 1,
  wongSpread: spread,
});

// evPct = player advantage; variance = std²; avgBet = average final bet in units
const WONG_ROWS: Record<string, Record<number, { evPct: number; variance: number; avgBet: number }>> = {
  4: {
    5: { evPct: 0.00157, variance: 2.25, avgBet: 1.35 },
    10: { evPct: 0.00368, variance: 4.1616, avgBet: 1.57 },
    15: { evPct: 0.00578, variance: 7.1289, avgBet: 1.73 },
  },
  4.5: {
    5: { evPct: 0.003, variance: 2.56, avgBet: 1.41 },
    10: { evPct: 0.00587, variance: 5.1529, avgBet: 1.68 },
    15: { evPct: 0.00834, variance: 9.3636, avgBet: 1.9 },
  },
  5: {
    5: { evPct: 0.00469, variance: 2.89, avgBet: 1.47 },
    10: { evPct: 0.00837, variance: 6.3504, avgBet: 1.8 },
    15: { evPct: 0.01147, variance: 12.1801, avgBet: 2.1 },
  },
};

const wongScenarios: Scenario[] = [];
for (const pen of [4, 4.5, 5] as const) {
  for (const spread of [5, 10, 15] as const) {
    const row = WONG_ROWS[String(pen)]![spread]!;
    wongScenarios.push({
      id: `wong-6d-i18f4-pen${String(pen).replace('.', '5')}-spread${spread}`,
      name: `Wong: 6D S17 LS DAS RSA pen ${pen} spread 1-${spread} (I18+F4)`,
      group: 'wong',
      ruleset: wongRules(pen),
      player: wongPlayer(spread),
      unitDollars: 25,
      expected: {
        evPct: row.evPct,
        variance: row.variance,
        avgBet: row.avgBet,
        avgBetTolerance: 0.35,
        tolerance: 0.003,
        source: WONG_SOURCE,
        kind: 'absolute',
      },
      note: 'tolerance calibrated for the 2M-hand scale; the deliberate long run can tighten',
    });
  }
}

// ---------------------------------------------------------------------------
// Side bets (E21, the final roster) — one bet per scenario at its level's
// ruleset, fresh shoe (the closed-form composition), the per-bet EV the
// verdict. Targets: WoO pages for the eight public bets (hand-verified
// fractions in docs/sidebets.md); Buster Spanish measured then tuned by
// this battery.
// ---------------------------------------------------------------------------

const WOO_PAIRS = 'WoO Pair Square (25-10 table, 2 decks)';
const WOO_ROYAL = 'WoO Royal Match (version 3, 2 decks)';
const WOO_LADIES = 'WoO Lucky Ladies (pay table A, 6 decks)';
const WOO_BUSTER = 'WoO Buster Blackjack (pay table 1, 6D H17)';
const WOO_LUCKY = 'WoO Lucky Lucky (pay table 1, 6 decks)';
const WOO_213 = 'WoO 21+3 (version 1 flat 9, 6 decks)';
const WOO_MTD = 'WoO Match the Dealer (3/12 table, 8 Spanish decks)';
const DERIVED_OU = 'derived: 1-deck combinatorics (Snyder) — over 618/1326, under 596/1326, exactly 13 loses';
const DERIVED_BUSTER_SP = 'derived by this battery: Buster Spanish tiers tuned on the 8D Spanish shoe (docs/sidebets.md)';

// ---------------------------------------------------------------------------
// Promos (S4/S5/E6) — one chip staked on the main line every hand, 1-unit flat,
// the delta vs the promo baseline (the identical scenario, no chip) the verdict.
// The play-changers (Mulligan, PP, Peek, Psychic) run bespoke strategies; the
// rest measure on basic. Deep Pen's sim delta is ~0 by design — the sim's fixed
// pen cannot express the ramp (its value lives on the felt).
// ---------------------------------------------------------------------------

/** One promo scenario: the chip, the standard 6D S17 DAS game, the delta target filled by the checker. */
function promo(id: PromoId, name: string, denom: number, note?: string): Scenario {
  return {
    id: `promo-${id}`,
    name,
    group: 'promos',
    ruleset: blackjackRuleset({ decks: 6, s17: true, das: true, freshShoe: true }),
    player: BASIC_FLAT,
    unitDollars: 5,
    promo: { id, denom },
    note,
  };
}

const promoBaseline: Scenario = {
  id: 'promo-baseline',
  name: 'Promo baseline — the same game, no chip',
  group: 'promos',
  ruleset: blackjackRuleset({ decks: 6, s17: true, das: true, freshShoe: true }),
  player: BASIC_FLAT,
  unitDollars: 5,
  note: 'the reference every promo delta divides by',
};

const promoScenarios: Scenario[] = [
  promoBaseline,
  promo('hot-hand-1', 'Hot Hand I — 3 lows burned per hand', 5),
  promo('hot-hand-2', 'Hot Hand II — 5 lows burned per hand', 5),
  promo('hot-hand-3', 'Hot Hand III — 8 lows burned per hand', 5),
  promo('airbag', 'Airbag — the chip eats the loss', 5),
  promo('mulligan-1', 'Mulligan I — one rehit per hand (stiffening-hit heuristic)', 25, 'bespoke: M on a hard 12–16 after 3+ cards'),
  promo('mulligan-2', 'Mulligan II — two rehits per hand (stiffening-hit heuristic)', 25, 'bespoke: M on a hard 12–16 after 3+ cards'),
  promo('insurance-scam-1', 'Insurance Scam I — insurance 3:1 while it rides', 5),
  promo('insurance-scam-2', 'Insurance Scam II — insurance 4:1 while it rides', 5),
  promo('insurance-scam-3', 'Insurance Scam III — insurance 5:1 while it rides', 5),
  promo('perfect-prediction', 'Perfect Prediction — the hole forced to a 10-value', 25, 'bespoke: insurance always taken (the sure 2:1); conservative lower bound'),
  promo('martingales-ghost', "Martingale's Ghost — the post-loss win doubles", 25, 'the trigger rides the previous round of this same sim'),
  promo('push-power', 'Push Power — pushes pay as wins', 5),
  promo('deep-pen', 'Deep Pen — the session cut deepens across shuffles', 25, 'the ramp rides every shuffle of the sitting (ruled 2026-11-12)'),
  promo('peek', 'Peek — the hole is known (informed-play heuristic)', 25, 'bespoke: conservative lower bound — the known-hole chart is heavier than this heuristic'),
  promo('psychic', 'Psychic — the top card is known (bust-veto heuristic)', 25, 'bespoke: conservative lower bound'),
  // the harness-closing scenarios (ruled 2026-11-12): the CSM in the sim, the session-deep cut, the held-scam rider.
  // deltas vs promo-baseline absorb the ruleset shift — the spread gate (seed agreement) is each row's verdict.
  {
    id: 'promo-csm-baseline',
    name: 'CSM baseline — the machine at its cadence, no chip',
    group: 'promos',
    ruleset: blackjackRuleset({ decks: 6, s17: false, das: true, csm: { decks: 4, refillEvery: 3 } }),
    player: BASIC_FLAT,
    unitDollars: 5,
    note: 'the count resets at every wash; the machine runs dry forces the same recycle',
  },
  {
    id: 'promo-csm-deep-pen',
    name: 'Deep Pen on the CSM — hands stack between returns',
    group: 'promos',
    ruleset: blackjackRuleset({ decks: 6, s17: false, das: true, csm: { decks: 4, refillEvery: 3 } }),
    player: BASIC_FLAT,
    unitDollars: 5,
    promo: { id: 'deep-pen', denom: 25 },
    note: 'the window grows within the sitting and resets at SESSION_HANDS (ruled 2026-11-12)',
  },
  {
    id: 'promo-deep-pen-cut',
    name: 'Deep Pen at a real cut card — the session ramp accumulates',
    group: 'promos',
    ruleset: blackjackRuleset({ decks: 6, s17: true, das: true, pen: 0.75 }),
    player: BASIC_FLAT,
    unitDollars: 5,
    promo: { id: 'deep-pen', denom: 25 },
    note: 'shoe-grown penetration: the deepened cut rides every shuffle until the sitting ends',
  },
  {
    id: 'promo-scam-rider',
    name: 'Insurance Scam I held, not staked — it rides a fitting hedge',
    group: 'promos',
    ruleset: blackjackRuleset({ decks: 6, s17: true, das: true, freshShoe: true }),
    player: { play: 'i18+fab4', insurance: 'always', bet: 'flat', baseUnits: 1 },
    unitDollars: 25,
    promo: { id: 'insurance-scam-1', denom: 5, rider: true },
    note: 'the $5 chip fits every hedge ($12.50) — the odds go live through freshPromos at the take',
  },
  {
    id: 'promo-scam-rider-oversized',
    name: 'Insurance Scam held, never fits — the rider value is zero',
    group: 'promos',
    ruleset: blackjackRuleset({ decks: 6, s17: true, das: true, freshShoe: true }),
    player: { play: 'i18+fab4', insurance: 'always', bet: 'flat', baseUnits: 1 },
    unitDollars: 25,
    promo: { id: 'insurance-scam-1', denom: 500, rider: true },
    note: 'the $500 chip never fits a $12.50 hedge — no ride, no bonus (the fusion-machinery pin, ruled 2026-11-12)',
  },
];

/** Build one side-bet scenario: the bet, its level's ruleset, and the published EV target. */
function sidebet(
  id: string,
  name: string,
  ruleset: Scenario['ruleset'],
  bet: SideBetId,
  evPct: number,
  tolerance: number,
  source: string,
  player: Partial<SimPlayerConfig> = BASIC_FLAT,
  note?: string,
): Scenario {
  return {
    id: `sb-${id}`,
    name,
    group: 'sidebets',
    ruleset,
    player,
    unitDollars: 25,
    sideBets: [{ bet, stake: 1 }],
    note,
    expected: { evPct, tolerance, source, kind: 'absolute' },
  };
}

const sidebetScenarios: Scenario[] = [
  // Tutorial (E16): 1 deck, dealt to completion — Over/Under 13, aces count one
  sidebet('over13-1d', 'Over 13 — tutorial 1D, even money, aces count one',
    blackjackRuleset({ decks: 1, s17: true, das: true, freshShoe: true }), 'over13',
    -0.067873, 0.004, DERIVED_OU),
  sidebet('under13-1d', 'Under 13 — tutorial 1D, even money, aces count one',
    blackjackRuleset({ decks: 1, s17: true, das: true, freshShoe: true }), 'under13',
    -0.101059, 0.004, DERIVED_OU),
  // Level 1 (E16): 2 decks — Perfect Pairs 25/10 and Royal Match v3
  sidebet('pairs-2d', 'Perfect Pairs 25/10 — level 1, 2D (suited 25, any other pair 10)',
    blackjackRuleset({ decks: 2, s17: true, das: true, freshShoe: true }), 'perfect-pairs',
    -0.106796, 0.004, WOO_PAIRS, BASIC_FLAT, 'exact: -11/103 at 2 decks'),
  sidebet('royal-2d', 'Royal Match v3 — level 1, 2D (royal 25, suited BJ 5, easy 5:2)',
    blackjackRuleset({ decks: 2, s17: true, das: true, freshShoe: true }), 'royal-match',
    -0.053398, 0.005, WOO_ROYAL, BASIC_FLAT, 'exact: -286/5356 at 2 decks'),
  // Level 2 (E16): 6 decks H17 — Lucky Ladies table A and Buster Blackjack
  sidebet('ladies-6d', 'Lucky Ladies table A — level 2, 6D (1000/125/19/9/4; aces-high 20)',
    blackjackRuleset({ decks: 6, s17: true, das: true, freshShoe: true }), 'lucky-ladies',
    -0.247, 0.012, WOO_LADIES, BASIC_FLAT, 'the dealer-blackjack Q-of-hearts upgrade included'),
  sidebet('buster-6d-h17', 'Buster Blackjack v1 — level 2, 6D H17 (2/4/12/50/250)',
    blackjackRuleset({ decks: 6, s17: false, das: true, freshShoe: true }), 'buster',
    -0.062143, 0.008, WOO_BUSTER, BASIC_FLAT, 'the dealer completes the hand when Buster rides (docs/sidebets.md)'),
  // Level 3 (E16): the CSM shoe — Lucky Lucky and 21+3 flat 9 (fresh shoe = the machine's truth)
  sidebet('lucky-6d', 'Lucky Lucky table 1 — level 3, 6D CSM (200/100/50/30/15/3/2/2)',
    blackjackRuleset({ decks: 6, s17: true, das: true, freshShoe: true }), 'lucky-lucky',
    -0.0266, 0.004, WOO_LUCKY, BASIC_FLAT, 'aces count 1 or 11 (the best total)'),
  sidebet('213-6d', '21+3 flat 9 — level 3, 6D CSM (every winning poker hand pays 9)',
    blackjackRuleset({ decks: 6, s17: true, das: true, freshShoe: true }), 'twenty-one-plus-three',
    -0.032386, 0.004, WOO_213, BASIC_FLAT, 'exact: -162360/5013320; the suited pair counts as a flush'),
  // Bonus (E16): 8 Spanish decks — Match the Dealer and Buster Spanish
  sidebet('mtd-8d-sp21', 'Match the Dealer — bonus, 8D Spanish (24/15/12/6/3)',
    spanish21Ruleset({ decks: 8, s17: true, freshShoe: true }), 'match-the-dealer',
    -0.029855, 0.004, WOO_MTD, SP21_BASIC, 'exact: -2184/73153 on the 384-card shoe'),
  sidebet('buster-spanish-8d', 'Buster Spanish — bonus, 8D Spanish H17 (derived tiers)',
    spanish21Ruleset({ decks: 8, s17: false, freshShoe: true }), 'buster-spanish',
    -0.067, 0.008, DERIVED_BUSTER_SP, SP21_BASIC, 'the Buster spine (2/4/12/50/250) measured at -6.72% on the Spanish shoe'),
];

export const ALL_SCENARIOS: Scenario[] = [...anchors, ...fresh, ...sweepScenarios, ...penScenarios, ...countScenarios, ...wongScenarios, ...sidebetScenarios, ...promoScenarios];

/** All scenarios in a group, in declaration order. */
export function scenariosByGroup(group: Scenario['group']): Scenario[] {
  return ALL_SCENARIOS.filter((s) => s.group === group);
}

/** Look a scenario up by id (undefined when unknown). */
export function scenarioById(id: string): Scenario | undefined {
  return ALL_SCENARIOS.find((s) => s.id === id);
}
