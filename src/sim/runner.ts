/**
 * Headless simulation runner: N rounds of one scenario, streamed stats.
 * Cut card at floor(total × pen); a new round past it reshuffles (rounds always complete).
 * freshShoe rulesets reshuffle every round — off-the-top EV with no cut-card effect.
 */
import { mulberry32 } from '../core/rng.ts';
import { Shoe } from '../core/shoe.ts';
import { playRound } from '../core/resolver.ts';
import type { PromoChip, PromoId } from '../core/promos.ts';
import { hotHandLows } from '../core/promos.ts';
import { SimPlayer, type SimPlayerConfig } from '../core/player.ts';
import type { Ruleset } from '../core/rules.ts';
import type { Strategy } from '../core/strategy/view.ts';
import { Stats } from './stats.ts';
import { SideBetTally, type SideBetWager } from '../core/sidebets.ts';
import { MulliganPlayer, PeekPlayer, PredictionPlayer, PsychicPlayer, ScamPlayer, type SightRef } from './promo-strategies.ts';

/** The promo scenario's strategy wrapper: the play-changers read the live sight feed. */
function promoStrategy(scenario: Scenario, base: SimPlayer, sight: SightRef): Strategy {
  switch (scenario.promo?.id) {
    case 'mulligan-1':
    case 'mulligan-2':
      return new MulliganPlayer(base);
    case 'perfect-prediction':
      return new PredictionPlayer(base);
    case 'insurance-scam-1':
    case 'insurance-scam-2':
    case 'insurance-scam-3':
      return new ScamPlayer(base);
    case 'peek':
      return new PeekPlayer(base, sight);
    case 'psychic':
      return new PsychicPlayer(base, sight);
    default:
      return base;
  }
}

export interface ExpectedTarget {
  /** target EV as fraction of initial bet (e.g. -0.00573) */
  evPct?: number;
  variance?: number;
  /** target average final bet in base units (e.g. 1.35) */
  avgBet?: number;
  /** separate tolerance for the average-bet check */
  avgBetTolerance?: number;
  /** for delta scenarios: expected change vs the sweep baseline */
  deltaPct?: number;
  tolerance: number;
  source: string;
  kind: 'absolute' | 'delta' | 'reference';
  /** reference checks: positive EV, or monotonic within an ordered group */
  soft?: 'positive' | 'monotonic';
}

export interface Scenario {
  id: string;
  name: string;
  group: 'anchors' | 'fresh' | 'sweep' | 'pen' | 'spread' | 'count' | 'wong' | 'sidebets' | 'promos';
  ruleset: Ruleset;
  player: Partial<SimPlayerConfig>;
  unitDollars: number;
  expected?: ExpectedTarget;
  note?: string;
  /** the staked side bets (erratum E21) — the sidebets group runs one bet per scenario, its EV the verdict */
  sideBets?: SideBetWager[];
  /** the staked promo (S4): one chip on the main line, every hand — the group's delta vs the promo baseline is the verdict */
  promo?: { id: PromoId; denom: number };
}

export interface ScenarioResult {
  scenario: Scenario;
  stats: Stats;
  /** the per-bet accumulator, present when the scenario stakes side bets */
  sideBets?: SideBetTally;
  hands: number;
  seed: number;
  elapsedMs: number;
}

/** Safety: a single round can consume up to ~20 cards (deep splits). */
const MIN_CARDS_FOR_ROUND = 21;

/** Run one scenario for `hands` rounds at `seed`; elapsed time and Kelly rebuys ride along. */
export async function runScenario(scenario: Scenario, hands: number, seed: number): Promise<ScenarioResult> {
  const t0 = performance.now();
  const rng = mulberry32(seed);
  const shoe = new Shoe(scenario.ruleset, rng);
  const player = new SimPlayer(scenario.player);
  const stats = new Stats();
  let rebuys = 0;
  let sideBets: SideBetTally | undefined;
  let prevLost = false;

  for (let i = 0; i < hands; i++) {
    if (scenario.ruleset.freshShoe) {
      shoe.shuffle();
      player.resetWong();
      stats.shoes++;
    } else if (shoe.needsShuffle() || shoe.remaining() < MIN_CARDS_FOR_ROUND) {
      shoe.shuffle();
      player.resetWong();
      stats.shoes++;
    }
    const tc = shoe.count.trueCount();
    const bet = player.betUnits(tc);
    // the felt's Deal-press burn (ruled 2026-11-10): the sim replicates it right before the round so the chip measures
    if (scenario.promo && scenario.promo.id.startsWith('hot-hand')) {
      const lows = hotHandLows([{ id: scenario.promo.id, denom: scenario.promo.denom }]);
      const burned = shoe.removeKnown(lows, 'low', 20);
      for (const card of burned) shoe.discard(card); // seen and counted, then to the tray (E6b)
    }
    const sideBets = scenario.sideBets?.length ? new SideBetTally() : undefined;
    // the promo scenario: the chip rides the main line every hand, the sights feed the wrapper live,
    // and Ghost's trigger carries the previous round's outcome (S5)
    let strategy: Strategy = player;
    let promos: { lines: readonly PromoChip[][]; field: readonly PromoChip[]; lostLastHand: boolean } | undefined;
    let sight: SightRef | undefined;
    if (scenario.promo) {
      const chip: PromoChip = { id: scenario.promo.id, denom: scenario.promo.denom };
      promos = { lines: [[chip]], field: [chip], lostLastHand: prevLost };
      sight = { hole: undefined, top: undefined };
      strategy = promoStrategy(scenario, player, sight);
    }
    const res = await playRound({
      ruleset: scenario.ruleset,
      shoe,
      strategy,
      betUnits: bet,
      unitDollars: scenario.unitDollars,
      sideBets: scenario.sideBets,
      sideLedger: sideBets,
      promos,
      events: sight
        ? (e) => {
            if (e.kind === 'sight') {
              if (e.what === 'hole') sight.hole = e.card;
              else sight.top = e.card;
            }
          }
        : undefined,
    });
    stats.addRound(res.net, res.initialWager, res.totalAtRisk);
    player.bankroll += res.net;
    player.noteOutcome(res.net);
    prevLost = res.net < 0;
    if (scenario.player.bet === 'kelly' && player.bankroll < 1) {
      player.bankroll = scenario.player.kellyBankroll ?? 1000; // rebuy: keep the sim alive
      rebuys++;
    }
  }

  const res: ScenarioResult = {
    scenario,
    stats,
    sideBets,
    hands,
    seed,
    elapsedMs: performance.now() - t0,
  };
  (res as ScenarioResult & { rebuys: number }).rebuys = rebuys;
  return res;
}
