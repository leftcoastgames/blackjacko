/**
 * The heat harness (E22): the two-dial system over the sim loop — the auditor
 * judges plays against the basic chart and the I18/F4 oracle, the placards patch
 * the ruleset and wager policy; forced scenarios pin one placard, live run the arms race.
 */
import { deriveStream, mulberry32 } from '../core/rng.ts';
import { HEAT_SALT } from '../config.ts';
import { Shoe } from '../core/shoe.ts';
import { playRound, clampAction } from '../core/resolver.ts';
import { HeatSystem, HEAT_TABLE, type HeatEffectId } from '../core/heat.ts';
import { SimPlayer, type SimPlayerConfig } from '../core/player.ts';
import { insuranceByI18 } from '../core/strategy/i18.ts';
import { cardValue } from '../core/card.ts';
import type { Ruleset } from '../core/rules.ts';
import type { Action, InsuranceView, PlayerView, Strategy } from '../core/strategy/view.ts';
import { Stats } from './stats.ts';
import { SideBetTally, type SideBetWager } from '../core/sidebets.ts';
import { SESSION_HANDS } from './runner.ts';

/** One heat scenario: a table, a player, and either forced placards (isolated) or the live system. */
export interface HeatScenario {
  id: string;
  name: string;
  /** the base table — the placards patch a copy each round, never this object */
  ruleset: Ruleset;
  /** the player (spread, play tier, insurance discipline) */
  player: Partial<SimPlayerConfig>;
  unitDollars: number;
  /** the heat configuration; absent = the no-heat baseline through the same loop */
  heat?: {
    /** placards active from round 0 for the whole run — the isolated EV measurement (the dials stay inert) */
    forced?: readonly HeatEffectId[];
    /** the table minimum in units — the Promotion's floor is this ×5 (default: the player's base bet) */
    tableMinUnits?: number;
  };
  /** the staked side wagers — the cooling lever, and the Renaissance's victim */
  sideBets?: SideBetWager[];
  /** the staked heat-pair promo, on the felt every round: Camouflage halves gains, a lost Tourist resets the gauge */
  promo?: { id: 'camouflage' | 'tourist'; denom: number };
  /** the tactical leaker (E23): while watched at/above this gauge the round stakes the leak wagers — sparing camouflage */
  leak?: { watchAboveGauge: number; wagers: SideBetWager[] };
  /** the random persona (E23, measured-only): uniform-random legal play and 1-12 wagers — the pit's control */
  randomPlay?: boolean;
  note?: string;
}

/** The dial dynamics a heat run reports alongside the EV: watch pressure, placard histogram, gauge shape. */
export interface HeatDiagnostics {
  /** times the Streak Watch fired ("The Pit Boss is Watching") */
  watchCount: number;
  /** rounds spent watched (the meter on the table) */
  watchedRounds: number;
  /** placard firings by effect (the Decision's draw histogram) */
  effectFires: Partial<Record<HeatEffectId, number>>;
  /** Σ post-round gauge — divide by hands for the mean */
  gaugeSum: number;
  /** the gauge's high-water mark */
  gaugeMax: number;
  /** completed zero-holds — the pit looked away */
  returnsToNormal: number;
  /** correct I18/F4 plays made (the accuracy tell, for the dynamics report) */
  i18Plays: number;
  /** visible blunders made (the cooler, for the dynamics report) */
  blunders: number;
  /** completed sittings (the 100-hand session boundary) */
  sittings: number;
  /** sittings that ended net-positive */
  upSittings: number;
  /** placard fires inside up-sittings — the "nailed while up" mass (E23) */
  upSittingFires: number;
  /** up-sittings that fired at least once — the ordering gate's coverage rate (E23) */
  upSittingsWithFire: number;
  /** rounds the gauge sat at cap while the settle law's lock held — the blocked fires' mass (E24) */
  cooldownBlocks: number;
}

/** A heat run's output: the standard stats block plus the diagnostics. */
export interface HeatScenarioResult {
  scenario: HeatScenario;
  stats: Stats;
  sideBets?: SideBetTally;
  hands: number;
  seed: number;
  elapsedMs: number;
  diag: HeatDiagnostics;
}

/** The Pamphlet's count-blind wrapper (E22): the HUD is covered — views and sizing lose the count. */
class CountBlind implements Strategy {
  private readonly inner: Strategy;
  constructor(inner: Strategy) {
    this.inner = inner;
  }
  /** Strip the count fields before the inner strategy sees the view. */
  async play(v: PlayerView): Promise<Action> {
    return this.inner.play({ ...v, tc: null, rawTc: null, runningCount: null, decksRemaining: null });
  }
  /** The insurance view loses its count too — a blind player never takes the index hedge. */
  async insurance(v: InsuranceView): Promise<boolean> {
    return this.inner.insurance({ ...v, tc: null, rawTc: null });
  }
}

/** The random persona (E23): uniform-random legal actions and a coin-flip hedge — measured, never ruled. */
class RandomStrategy implements Strategy {
  private readonly rng: () => number;
  constructor(rng: () => number) {
    this.rng = rng;
  }
  /** Pick uniformly among the actions the view declares legal. */
  play(v: PlayerView): Action {
    const legal: Action[] = ['H', 'S'];
    if (v.canDouble) legal.push('D');
    if (v.canSplit) legal.push('P');
    if (v.canSurrender) legal.push('R');
    return legal[Math.floor(this.rng() * legal.length)] as Action;
  }
  /** The hedge on a coin flip. */
  insurance(): boolean {
    return this.rng() < 0.5;
  }
}

/** The pit's read of one round's play: the clamped act vs the basic chart and the I18/F4 oracle. */
class HeatAuditor implements Strategy {
  private readonly bs = new SimPlayer({ play: 'basic', insurance: 'never' });
  private readonly i18 = new SimPlayer({ play: 'i18+fab4', insurance: 'index' });
  private readonly inner: Strategy;
  /** correct deviations from the plain subset (the +4 tell) */
  i18Plays = 0;
  /** the loud subset — the at-index 10-10 split (the +8 tell) */
  loudTells = 0;
  /** visible blunders — neither basic nor index (the −5 cooler) */
  blunders = 0;
  /** index insurance takes (the +8 tell, the loudest read in any pit) */
  insuranceTells = 0;
  /** off-index insurance takes (the fish hedge — a blunder by any chart) */
  insuranceBlunders = 0;
  constructor(inner: Strategy) {
    this.inner = inner;
  }
  /** Forward the play, then judge it: index play / loud tell / blunder / nothing (basic-safe). */
  async play(v: PlayerView): Promise<Action> {
    const played = clampAction(await this.inner.play(v), v);
    const bs = this.bs.play(v);
    const i18 = this.i18.play(v);
    if (played !== bs) {
      if (played === i18 && i18 !== bs) {
        const tenPair = v.cardCount === 2 && cardValue(v.cards[0]!) === 10 && cardValue(v.cards[1]!) === 10;
        if (played === 'P' && tenPair) this.loudTells++;
        else this.i18Plays++;
      } else {
        this.blunders++;
      }
    }
    return played;
  }
  /** Forward the hedge, then judge it: at-index takes are loud tells, off-index takes are blunders. */
  async insurance(v: InsuranceView): Promise<boolean> {
    const took = await this.inner.insurance(v);
    if (took) {
      if (insuranceByI18(v.tc, v.ruleset.decks)) this.insuranceTells++;
      else this.insuranceBlunders++;
    }
    return took;
  }
  /** Zero the round's tallies. */
  reset(): void {
    this.i18Plays = 0;
    this.loudTells = 0;
    this.blunders = 0;
    this.insuranceTells = 0;
    this.insuranceBlunders = 0;
  }
}

/** Safety: a single round can consume up to ~20 cards (deep splits) — the shill's burns ride on top. */
const MIN_CARDS_FOR_ROUND = 21;

/** The effective ruleset the resolver sees: the base table plus the active placards' rule patches. */
function effectiveRuleset(base: Ruleset, active: readonly HeatEffectId[]): Ruleset {
  const r: Ruleset = { ...base };
  if (active.includes('push-22')) r.push22 = true;
  if (active.includes('european')) {
    r.noHoleCard = true;
    r.peek = false;
  }
  if (active.includes('california')) r.collectionPerHand = 1;
  if (active.includes('shill')) r.shillBurn = true;
  if (active.includes('eight-deck')) r.decks = base.decks + 2;
  if (active.includes('machine')) r.csm = { decks: r.decks, refillEvery: 1 };
  else if (!base.csm) delete r.csm;
  return r;
}

/** True when the shoe must be rebuilt: the placards changed its construction (decks or the machine). */
function shoeRebuildNeeded(built: Ruleset, want: Ruleset): boolean {
  return built.decks !== want.decks || !!built.csm !== !!want.csm || built.spanish !== want.spanish;
}

/** Run one heat scenario for `hands` rounds at `seed` — the no-heat baseline rides the same loop. */
export async function runHeatScenario(sc: HeatScenario, hands: number, seed: number): Promise<HeatScenarioResult> {
  const t0 = performance.now();
  const rng = mulberry32(seed);
  const player = new SimPlayer(sc.player);
  const stats = new Stats();
  const live = sc.heat !== undefined && sc.heat.forced === undefined; // no heat block = the no-heat baseline
  const heat = live ? new HeatSystem(deriveStream(seed, HEAT_SALT)) : undefined; // the placard draw rides the scenario seed (the random-draw law)
  const base = sc.ruleset;
  const tableMin = sc.heat?.tableMinUnits ?? sc.player.baseUnits ?? 1;
  const sideLedger = sc.sideBets?.length ? new SideBetTally() : undefined;
  const diag: HeatDiagnostics = {
    watchCount: 0, watchedRounds: 0, effectFires: {}, gaugeSum: 0, gaugeMax: 0,
    returnsToNormal: 0, i18Plays: 0, blunders: 0,
    sittings: 0, upSittings: 0, upSittingFires: 0, upSittingsWithFire: 0, cooldownBlocks: 0,
  };
  let sittingNet = 0;
  let sittingFires = 0;
  let sittingRounds = 0;
  const randRng = mulberry32((seed ^ 0x9e3779b9) >>> 0); // the random persona's own stream — decisions never interleave with the shoe
  const randomStrategy = sc.randomPlay ? new RandomStrategy(randRng) : undefined;
  const closeSitting = (): void => {
    if (sittingRounds === 0) return;
    diag.sittings++;
    if (sittingNet > 0) {
      diag.upSittings++;
      diag.upSittingFires += sittingFires;
      if (sittingFires > 0) diag.upSittingsWithFire++;
    }
    sittingNet = 0;
    sittingFires = 0;
    sittingRounds = 0;
  };
  if (!live) for (const id of sc.heat?.forced ?? []) diag.effectFires[id] = 1;

  let active: readonly HeatEffectId[] = live ? [] : [...(sc.heat?.forced ?? [])];
  let built = effectiveRuleset(base, active); // the ruleset the current shoe was constructed from
  let shoe = new Shoe(built, rng);
  let prevActive: readonly HeatEffectId[] = active;
  let sinceRefill = 0;
  let shoeOpeningWager: number | null = null; // the Mandate's lock — the current shoe's first wager
  let prevWager = 0;
  let prevLost = false; // Ghost's arming memory — the previous round's line-0 loss
  const chip = sc.promo ? { id: sc.promo.id, denom: sc.promo.denom } : undefined;
  const camouflage = sc.promo?.id === 'camouflage';

  for (let i = 0; i < hands; i++) {
    // the sitting boundary (ruled 2026-11-12): placards, watch, and gauge die; the ramps too; the raise baseline restarts
    if (i > 0 && i % SESSION_HANDS === 0) {
      closeSitting();
      heat?.onSessionEnd();
      if (live) active = [];
      shoe.resetSessionPen();
      if (active.includes('half-shoe')) shoe.deepen(-base.pen / 2); // a forced placard re-cuts every sitting
      shoeOpeningWager = null;
      prevWager = 0;
    }

    // the placard transitions (live mode): newly hung placards act now — the Half-Shoe moves the cut mid-shoe
    if (live) active = heat!.effects();
    const entered = active.filter((id) => !prevActive.includes(id));
    if (entered.includes('half-shoe')) shoe.deepen(-base.pen / 2);
    prevActive = active;
    const eff = effectiveRuleset(base, active);
    if (shoeRebuildNeeded(built, eff)) {
      // Eight-Deck / the Machine (and their session-end reverts): a new construction means a new shoe, washed
      built = eff;
      shoe = new Shoe(built, rng);
      stats.shoes++;
      player.resetWong();
      sinceRefill = 0;
      shoeOpeningWager = null;
    }

    // the shuffle boundary: the Machine washes on cadence, the shoe games at the cut — Fresh Setup washes at TC ≥ +2
    const csm = built.csm;
    if (active.includes('fresh-setup') && !csm && shoe.count.trueCount() >= 2) {
      shoe.shuffle();
      player.resetWong();
      stats.shoes++;
      sinceRefill = 0;
      shoeOpeningWager = null;
    } else if (csm) {
      // the machine's wash is the recycle law (ruled 2026-11-07) — a plain shuffle() empties the tray without rejoining it
      if (sinceRefill >= csm.refillEvery || shoe.remaining() < MIN_CARDS_FOR_ROUND) {
        shoe.recycleDiscards();
        player.resetWong();
        stats.shoes++;
        sinceRefill = 0;
        shoeOpeningWager = null; // the machine washes every hand — the lock re-arms each wash
      }
    } else if (shoe.needsShuffle() || shoe.remaining() < MIN_CARDS_FOR_ROUND) {
      shoe.shuffle();
      player.resetWong();
      stats.shoes++;
      sinceRefill = 0;
      shoeOpeningWager = null;
    }

    // the wager: sized on the count (blind under the Pamphlet), then the Mandate's lock and the Promotion's floor
    const tc = shoe.count.trueCount();
    const blind = active.includes('pamphlet') ? null : tc;
    let bet = sc.randomPlay ? 1 + Math.floor(randRng() * 12) : player.betUnits(blind);
    if (active.includes('mandate') && shoeOpeningWager !== null) bet = shoeOpeningWager;
    if (active.includes('promotion')) bet = Math.max(bet, tableMin * 5);
    if (shoeOpeningWager === null) shoeOpeningWager = bet;

    // the strategy stack: the Pamphlet blinds, the live audit wraps whatever the player can see
    let strategy: Strategy = randomStrategy ?? player;
    if (active.includes('pamphlet')) strategy = new CountBlind(strategy);
    const auditor = heat ? new HeatAuditor(strategy) : undefined;
    if (auditor) strategy = auditor;

    // the side wagers die under the Renaissance (insurance is exempt); the leaker stakes only while watched and hot (E23)
    const leaking = !!heat && !!sc.leak && heat.watched && heat.gauge >= sc.leak.watchAboveGauge;
    const wagers = active.includes('renaissance') ? undefined : leaking ? sc.leak!.wagers : sc.sideBets;
    let lineLost = false;
    const res = await playRound({
      ruleset: eff,
      shoe,
      strategy,
      betUnits: bet,
      unitDollars: sc.unitDollars,
      sideBets: wagers,
      sideLedger: wagers?.length ? sideLedger : undefined,
      promos: chip ? { lines: [[chip]], field: [chip], lostLastHand: prevLost } : undefined,
      events:
        chip
          ? (e) => {
              if (e.kind === 'line-settled' && e.line === 0) lineLost = e.outcome === 'lose' || e.outcome === 'bust';
            }
          : undefined,
    });
    stats.addRound(res.net, res.initialWager, res.totalAtRisk);
    player.bankroll += res.net;
    player.noteOutcome(res.net);
    sinceRefill++;
    prevLost = lineLost;
    sittingNet += res.net;
    sittingRounds++;

    // the dials drink the round: the pit's read (the real count, the real wagers — the HUD's blindness is the player's)
    if (heat) {
      const report = heat.onRound({
        net: res.net,
        wager: bet,
        prevWager,
        tcAtBet: tc,
        i18Plays: auditor?.i18Plays ?? 0,
        loudTells: (auditor?.loudTells ?? 0) + (auditor?.insuranceTells ?? 0),
        blunders: (auditor?.blunders ?? 0) + (auditor?.insuranceBlunders ?? 0),
        sideBetPlayed: (wagers?.length ?? 0) > 0,
        camouflage,
        touristLost: sc.promo?.id === 'tourist' && lineLost,
      });
      diag.watchCount += report.watchFired ? 1 : 0;
      diag.watchedRounds += report.watched ? 1 : 0;
      diag.gaugeSum += report.gauge;
      diag.gaugeMax = Math.max(diag.gaugeMax, report.gauge);
      diag.returnsToNormal += report.returnedToNormal ? 1 : 0;
      for (const e of report.firedEffects) diag.effectFires[e.id] = (diag.effectFires[e.id] ?? 0) + 1;
      sittingFires += report.firedEffects.length;
      if (report.gauge >= HEAT_TABLE.gaugeMax && report.cooldownLeft > 0) diag.cooldownBlocks++;
      diag.i18Plays += (auditor?.i18Plays ?? 0) + (auditor?.loudTells ?? 0) + (auditor?.insuranceTells ?? 0);
      diag.blunders += auditor?.blunders ?? 0;
    }
    prevWager = bet;
  }

  closeSitting();

  return {
    scenario: sc,
    stats,
    sideBets: sideLedger,
    hands,
    seed,
    elapsedMs: performance.now() - t0,
    diag,
  };
}
