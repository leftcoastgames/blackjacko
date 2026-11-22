/**
 * Headless simulation runner: N rounds of one scenario, streamed stats — cut card at floor(total × pen), a
 * new round past it reshuffles (rounds complete; freshShoe reshuffles every round). A sitting is SESSION_HANDS
 * hands (ruled 2026-11-12): Deep Pen's ramps — the shoe cut and the machine's stacked window — die at the boundary.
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
  /** the staked promo (S4): one chip on the main line, every hand — the group's delta vs the promo baseline is the verdict.
   *  `rider` (ruled 2026-11-12): the chip stays HELD — it joins the field only when an insurance bet is taken and its face fits the hedge. */
  promo?: { id: PromoId; denom: number; rider?: boolean };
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

/** The sim's definition of "session" (ruled 2026-11-12): about an hour at a fast table — both Deep Pen ramps reset here. */
export const SESSION_HANDS = 100;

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
  let sinceRefill = 0;
  let csmHands = 0; // the machine's stacked Deep Pen — session-scoped (ruled 2026-11-12)

  for (let i = 0; i < hands; i++) {
    const csm = scenario.ruleset.csm;
    if (scenario.ruleset.freshShoe) {
      shoe.shuffle();
      player.resetWong();
      stats.shoes++;
    } else if (csm) {
      // the machine washes on cadence (refillEvery + the stacked window) or when it runs dry — the count resets either way
      if (sinceRefill >= csm.refillEvery + csmHands || shoe.remaining() < MIN_CARDS_FOR_ROUND) {
        // the machine's wash is the recycle law (ruled 2026-11-07) — a plain shuffle() empties the staged tray without rejoining it, collapsing the machine card by card (the ruminations' predicted harness gap)
        shoe.recycleDiscards();
        player.resetWong();
        stats.shoes++;
        sinceRefill = 0;
      }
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
    let strategy: Strategy = player;
    let promos: { lines: readonly PromoChip[][]; field: readonly PromoChip[]; lostLastHand: boolean } | undefined;
    let sight: SightRef | undefined;
    let riderField: PromoChip[] | undefined; // the held scam joins the field only when its hedge is taken and it fits
    let lineLost = false; // Ghost arms on line 0's outcome, not the net (ruled 2026-11-12 — the felt's law)
    const chip: PromoChip | undefined = scenario.promo ? { id: scenario.promo.id, denom: scenario.promo.denom } : undefined;
    if (scenario.promo && chip) {
      promos = scenario.promo.rider
        ? { lines: [[]], field: [], lostLastHand: prevLost } // the chip stays held — nothing staked
        : { lines: [[chip]], field: [chip], lostLastHand: prevLost };
      if (!scenario.promo.rider) {
        sight = { hole: undefined, top: undefined };
        strategy = promoStrategy(scenario, player, sight);
      }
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
      freshPromos:
        scenario.promo?.rider && chip
          ? () => ({ lines: [] as readonly PromoChip[][], field: riderField ?? [], lostLastHand: prevLost })
          : undefined,
      events:
        scenario.promo && chip
          ? (e) => {
              if (e.kind === 'sight' && sight) {
                if (e.what === 'hole') sight.hole = e.card;
                else sight.top = e.card;
              } else if (e.kind === 'insurance-taken' && scenario.promo?.rider && chip) {
                // the fit law: the chip rides only when its face covers the hedge's stake
                if (scenario.promo.denom <= e.amount * scenario.unitDollars) riderField = [chip];
              } else if (e.kind === 'line-settled' && e.line === 0) {
                lineLost = e.outcome === 'lose' || e.outcome === 'bust';
              }
            }
          : undefined,
    });
    stats.addRound(res.net, res.initialWager, res.totalAtRisk);
    player.bankroll += res.net;
    player.noteOutcome(res.net);
    prevLost = scenario.promo ? lineLost : res.net < 0;
    // Deep Pen's sim half (ruled 2026-11-12): shoe tables deepen the session's cut; the machine stacks its window
    const penWins = res.deepPenWins ?? 0;
    if (scenario.promo?.id === 'deep-pen' && penWins > 0) {
      if (csm) csmHands += penWins;
      else shoe.deepen(penWins / 100);
    }
    sinceRefill += 1;
    // the sitting boundary: both ramps die with it, exactly like the felt's table change or re-buy
    if ((i + 1) % SESSION_HANDS === 0) {
      shoe.resetSessionPen();
      csmHands = 0;
    }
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
