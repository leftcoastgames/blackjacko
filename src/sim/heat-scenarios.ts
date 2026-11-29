/**
 * The heat suite's roster (E22/E23): the no-heat baseline, twelve forced-placard
 * isolates (the EV-damage table — placards pinned from round 0, dials inert), and the
 * live set: the ignoring counter, the tactical leaker, the tourist, the random persona.
 */
import { blackjackRuleset } from '../core/rules.ts';
import { HEAT_EFFECTS, type HeatEffectId } from '../core/heat.ts';
import type { SimPlayerConfig } from '../core/player.ts';
import type { SideBetWager } from '../core/sidebets.ts';
import type { HeatScenario } from './heat-runner.ts';

/** The heat table: the standard counting benchmark — 6D S17 DAS LS, 75% pen. */
const BASE_TABLE = blackjackRuleset({ decks: 6, s17: true, das: true, surrender: true, pen: 0.75 });

/** The benchmark ramp (the count suite's 1-12 spread) with full I18+Fab4 accuracy. */
const COUNTER: Partial<SimPlayerConfig> = {
  play: 'i18+fab4',
  insurance: 'index',
  bet: 'ramp',
  baseUnits: 1,
  ramp: [
    { tc: 2, units: 2 },
    { tc: 3, units: 4 },
    { tc: 4, units: 8 },
    { tc: 5, units: 12 },
  ],
};

/** The flat-bet basic-strategy tourist — dial 1's jurisdiction only. */
const TOURIST: Partial<SimPlayerConfig> = { play: 'basic', insurance: 'never', bet: 'flat', baseUnits: 1 };

/** The deliberate leak: one Lucky Lucky unit every round (E21's kept cooler, the Renaissance's victim). */
const LEAK: SideBetWager[] = [{ bet: 'lucky-lucky', stake: 1 }];

/** One forced isolate per roster entry. */
function forcedIsolate(id: HeatEffectId, sideBets?: SideBetWager[]): HeatScenario {
  const def = HEAT_EFFECTS.find((e) => e.id === id)!;
  return {
    id: `heat-f-${id}`,
    name: `forced: ${def.name}`,
    ruleset: BASE_TABLE,
    player: COUNTER,
    unitDollars: 25,
    heat: { forced: [id] },
    sideBets,
    note: def.attacks,
  };
}

/** The heat suite: baseline, isolates, and the live arms race. */
export const HEAT_SCENARIOS: HeatScenario[] = [
  {
    id: 'heat-baseline',
    name: 'the counter, no heat — the reference EV',
    ruleset: BASE_TABLE,
    player: COUNTER,
    unitDollars: 25,
  },
  ...HEAT_EFFECTS.map((e) => forcedIsolate(e.id, e.id === 'renaissance' ? LEAK : undefined)),
  {
    id: 'heat-sidebets',
    name: 'the counter leaking one Lucky Lucky — the Renaissance delta base',
    ruleset: BASE_TABLE,
    player: COUNTER,
    unitDollars: 25,
    sideBets: LEAK,
  },
  {
    id: 'heat-live-counter',
    name: 'the full system, the pure counter',
    ruleset: BASE_TABLE,
    player: COUNTER,
    unitDollars: 25,
    heat: {},
  },
  {
    id: 'heat-live-cooler',
    name: 'the full system, the counter who leaks on purpose',
    ruleset: BASE_TABLE,
    player: COUNTER,
    unitDollars: 25,
    sideBets: LEAK,
    heat: {},
  },
  {
    id: 'heat-live-leaker',
    name: 'the full system, the counter who leaks only while watched and hot (E23)',
    ruleset: BASE_TABLE,
    player: COUNTER,
    unitDollars: 25,
    heat: {},
    leak: { watchAboveGauge: 95, wagers: LEAK },
  },
  {
    id: 'heat-live-tourist',
    name: 'the full system, the flat-bet tourist — dial 1 only',
    ruleset: BASE_TABLE,
    player: TOURIST,
    unitDollars: 25,
    heat: {},
  },
  {
    id: 'heat-live-random',
    name: 'the full system, the random persona — uniform play, uniform 1-12 wagers (E23, measured only)',
    ruleset: BASE_TABLE,
    player: {},
    unitDollars: 25,
    heat: {},
    randomPlay: true,
  },
  {
    id: 'heat-live-camouflage-chip',
    name: 'the full system, a staked Camouflage riding every round',
    ruleset: BASE_TABLE,
    player: COUNTER,
    unitDollars: 25,
    heat: {},
    promo: { id: 'camouflage', denom: 25 },
  },
];

/** The heat scenario by id. */
export function heatScenarioById(id: string): HeatScenario | undefined {
  return HEAT_SCENARIOS.find((s) => s.id === id);
}
