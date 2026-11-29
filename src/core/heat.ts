/**
 * The two-dial heat system (E22, rebalanced E23): the Streak Watch (count-blind) reveals the meter,
 * the Heat Gauge (count/bet-aware, opening at half) accrues toward the Decision —
 * the accrual table, the thresholds, and the ruled 12-effect roster as pure data + arithmetic.
 */
import type { Ruleset } from "./rules.ts";

/** The ruled heat effects (E22) — union over the 12-effect roster. */
export type HeatEffectId =
  | 'pamphlet' | 'california' | 'renaissance'
  | 'push-22' | 'european' | 'promotion'
  | 'half-shoe' | 'fresh-setup' | 'mandate' | 'eight-deck'
  | 'shill' | 'machine';

/** The escalation ladder's tiers — the draw order when the gauge maxes (E22). */
export type HeatTier = 1 | 2 | 3 | 4;

/** One roster entry: the diegetic name, the pit boss's pitch, the mechanics, the chip answer. */
export interface HeatEffectDef {
  id: HeatEffectId;
  /** the escalation ladder's tier (courtesy → rules → count war → the human game) */
  tier: HeatTier;
  /** the diegetic name — what the felt's placard reads */
  name: string;
  /** the corporate marketing line — every effect ships announced as a favor (E22's framing law) */
  line: string;
  /** what it does, mechanically — the harness and the doc quote this */
  note: string;
  /** the rulecard line (E24): the terse player-facing mechanic — casino tenor, no padding */
  plain: string;
  /** the player resource it attacks */
  attacks: string;
  /** the promo chip answer — "(open)" where the pairing awaits a ruling */
  antidote: string;
}

/** The ruled roster in draw order: tier 1 courtesy, tier 2 rules, tier 3 count war, tier 4 the human game. */
export const HEAT_EFFECTS: readonly HeatEffectDef[] = [
  {
    id: 'pamphlet', tier: 1, name: 'New Player Orientation Pamphlet',
    line: 'Welcome to the family! Please enjoy this complimentary guide to smarter play; we\'ve set it right where you like to look.',
    note: 'A clickable pamphlet parks on the felt over the RC/TC display; the count HUD is covered until the session ends. The harness models it as count-blind play and count-blind bet sizing.',
    plain: 'A helpful pamphlet teaching you how to play is located on the table!',
    attacks: 'information — the count display',
    antidote: 'Hot Hand (its burn announces count deltas — the chip becomes a makeshift count display)',
  },
  {
    id: 'california', tier: 1, name: 'California Rules',
    line: 'For your convenience, a modest one-dollar table charge keeps this felt pristine for you.',
    note: 'A $1 collection per round, folded into the round net. Pushes become net losses; the streak watch sees the fee.',
    plain: '$1 per hand, every hand.',
    attacks: 'economy — a flat per-round tax',
    antidote: 'Insurance Scam (+odds insurance prints the fee back)',
  },
  {
    id: 'renaissance', tier: 1, name: 'The Side Bet Renaissance',
    line: 'Big news: our Side Bet Suite is being upgraded to serve you better. Insurance remains available; you demanded it.',
    note: 'All side wagers are suspended (the free coolers die); insurance is exempt and remains the one stakable side action.',
    plain: 'Side bets are closed. Insurance stays.',
    attacks: 'the cooling menu — the gauge\'s decay levers',
    antidote: 'Insurance Scam (the one surviving side bet, at +odds, becomes the dedicated cooling channel)',
  },
  {
    id: 'push-22', tier: 2, name: 'Push 22',
    line: 'We just don\'t feel right taking your money on a technicality. Should the dealer make twenty-two, we\'ll call it a friendly push.',
    note: 'A dealer total of exactly 22 pushes every standing main line instead of busting; totals of 23+ still bust, and side bets read the raw total (a 22 pays Buster wagers).',
    plain: 'Dealer 22 is a push, not a bust.',
    attacks: 'payout algebra — dealer-bust equity',
    antidote: 'Push Power (the push converts right back to a win, line-bound)',
  },
  {
    id: 'european', tier: 2, name: 'European Rules',
    line: 'Experience the game the way it was meant to be played: the classic European table, where the dealer draws with quiet dignity.',
    note: 'ENHC: no hole card — the dealer\'s second card comes after player action; a dealer natural takes doubled and split wagers in full; naturals push. Peek and Perfect Prediction see nothing (there is no hole card to see). Insurance is still offered on an ace and settles at the dealer\'s second card.',
    plain: 'No hole card. A dealer blackjack takes doubled and split bets.',
    attacks: 'rules + the hole-card chips (Peek, Perfect Prediction)',
    antidote: 'Airbag (caps exactly the doubled-line losses ENHC creates)',
  },
  {
    id: 'promotion', tier: 2, name: 'The Promotion',
    line: 'Congratulations! Your play has earned you automatic enrollment in our High Limit Elite tier.',
    note: 'The table minimum quintuples, effective immediately. Against the Mandate the higher floor wins (E2\'s stricter-wins law).',
    plain: 'Table minimum is five times higher.',
    attacks: 'camouflage economics — the low end of the spread now costs',
    antidote: '(open — Martingale\'s Ghost survives the floor; flagged for the harness)',
  },
  {
    id: 'half-shoe', tier: 3, name: 'The Half-Shoe',
    line: 'A brisker, more dynamic shoe experience. Less waiting, more winning.',
    note: 'Penetration is cut to 50% immediately (the cut card moves mid-shoe — no shuffle, the count survives) and rides every shuffle until the session boundary. Under the Machine it is a no-op (there is no cut to halve).',
    plain: 'Penetration is cut to 50%.',
    attacks: 'deck depth — hands per good count',
    antidote: 'Deep Pen (the won-hand ramp claws the cut right back — the same session dial, inverted)',
  },
  {
    id: 'fresh-setup', tier: 3, name: 'Fresh Setup',
    line: 'A fresh deck is a lucky deck. We shuffle for you.',
    note: 'Preferential shuffle: before any round whose pre-deal floored TC is +2 or hotter, the shoe is washed (shoe games only).',
    plain: 'The shoe is shuffled whenever the count reaches +2.',
    attacks: 'the count itself — hot shoes never pay',
    antidote: 'Psychic (the sight re-fires on every new top card — the knowledge survives the wash)',
  },
  {
    id: 'mandate', tier: 3, name: 'The Mandate',
    line: 'Wagering, simplified: your opening bet was clearly your comfortable number, and we\'ll keep it right there for you.',
    note: 'The flat-bet lock (E2): the wager is pinned to the current shoe\'s opening bet, re-armed at every shuffle. No raises means no count-matched-raise gains — the spread is gone.',
    plain: 'Your bet is locked to the shoe\'s opening bet.',
    attacks: 'bet spread — the count-correlated raise',
    antidote: 'Martingale\'s Ghost (doubled settlements restore payout variance — the only spread left)',
  },
  {
    id: 'eight-deck', tier: 3, name: 'We\'re an Eight-Deck House',
    line: 'More cards, more fun!',
    note: 'Decks +2, applied on the spot with a fresh setup (the count resets with the wash). Count density falls; every true count means less.',
    plain: 'Two more decks join the shoe.',
    attacks: 'count density — the meaning of +1',
    antidote: 'Perfect Prediction (the forced ten is composition-agnostic)',
  },
  {
    id: 'shill', tier: 4, name: 'Company at Third Base',
    line: 'Our dealer\'s signature dealing style adds a little surprise to every hit.',
    note: 'An extra burn card fires before every player-requested draw (hits, double draws, mulligan rehits) — unseen, uncounted, never exposed. The shoe drains faster per hit and Psychic\'s sighted top card is eaten at the moment of use.',
    plain: 'One extra card is burned before each hit.',
    attacks: 'card flow — shoe depth per count, and the Psychic chip',
    antidote: '(open — Camouflage flagged; the pairing awaits a ruling)',
  },
  {
    id: 'machine', tier: 4, name: 'The Machine',
    line: 'Frictionless play, uninterrupted. Welcome to the future of the game.',
    note: 'The shoe becomes a CSM (refill every hand): every round deals from the full composition, the count is dead, and Deep Pen\'s ramp dies with the cut card. The softlock apex.',
    plain: 'Cards shuffle every hand. The count is dead.',
    attacks: 'everything count-shaped',
    antidote: 'Peek (hole-card information survives the machine)',
  },
];

/** The Def by id — total over the union. */
export function heatEffect(id: HeatEffectId): HeatEffectDef {
  const def = HEAT_EFFECTS.find((e) => e.id === id);
  if (!def) throw new Error(`no such heat effect: ${id}`);
  return def;
}

/** The rule-level placards' table surgery (E22): the base plus the active effects — six of the twelve bend the ruleset; the six policy placards are the felt's job. */
export function applyHeatRules(base: Ruleset, active: readonly HeatEffectId[]): Ruleset {
  const r: Ruleset = { ...base };
  if (active.includes("push-22")) r.push22 = true;
  if (active.includes("european")) {
    r.noHoleCard = true;
    r.peek = false;
  }
  if (active.includes("california")) r.collectionPerHand = 1;
  if (active.includes("renaissance")) r.sideBetsSuspended = true; // the side wagers die — insurance stays stakable (the roster's law)
  if (active.includes("shill")) r.shillBurn = true;
  if (active.includes("eight-deck")) r.decks = base.decks + 2;
  if (active.includes("machine")) r.csm = { decks: r.decks, refillEvery: 1 };
  return r;
}

/** The two dials' tuning table (E22) — measured by the heat harness, re-ruled by feel. */
export const HEAT_TABLE = {
  /** dial 2's opening value and ceiling — start at half: the road to the effect is one gauge-fill */
  gaugeStart: 50,
  /** the gauge's maximum — reaching it is the Decision that fires an effect */
  gaugeMax: 100,
  /** dial 1's threshold: consecutive won rounds (pushes are neutral) that turn the pit boss's eyes */
  watchStreak: 4,
  /** dial 2 accrues silently before the first watch, at this fraction of full rate (the reveal's horror) */
  unwatchedGainMult: 0.5,
  /** rounds the gauge must sit at zero, while watched, to return to normal */
  zeroHoldRounds: 12,
  /** the watch's minimum run (ruled 2026-11-21): rounds since the mount before any zero-hold return — the pit's attention never evaporates in a turn */
  watchMinimumRounds: 20,
  /** the gauge re-arms here after an effect fires (E20's stacking language — E23 raised it: the arms race accelerates within a sitting) */
  rearmPercent: 60,
  /** the settle law (E24): rounds the Decision is locked after a fire — the previous effect settles before the next stacks, the gauge holding at cap */
  placardCooldownRounds: 20,
  /** dial 2's suspicion gains — the ledger (E23), count-matched raises, and accuracy, at the S8 lineage's magnitude */
  gains: {
    /** a raise made while the floored TC is at/above this counts as count-correlated */
    countMatchTc: 1,
    /** the ledger law (E23): a won round while the meter is on the table pays this per unit staked — the big win under the boss's nose reads loudest */
    winWhileWatched: 2,
    /** the count-matched raise's gain (the bet is the tell, win or lose) */
    raise: 15,
    /** a count-matched raise of this multiple (or more) over the previous wager */
    bigRaiseX: 2,
    /** the big count-matched raise's gain (S8's big-bet-at-TC line, retained) */
    bigRaise: 20,
    /** each correct I18/F4 deviation — the crime is being right (the eye in the back room reads the count) */
    i18Play: 8,
    /** the loud subset: index insurance and the at-index 10-10 split — S8's loudest reads, retained */
    loudTell: 20,
  },
  /** dial 2's coolers — deliberate leaks that buy bar room (E23 slashed the ambient mercy: the house no longer relaxes for free) */
  coolers: {
    /** any side wager this round (E21's kept hook) */
    sideBet: 10,
    /** the first visible blunder of the round — a non-basic, non-index action, or an off-index insurance take (E23 capped it: a string of blunders reads as drunk, not as camouflage) */
    blunder: 5,
    /** lowering the wager while the TC is at/above the count-match line — the anti-correlation */
    betLowered: 6,
    /** a loss streak counts from this many consecutive lost rounds */
    lossStreakLen: 3,
    /** each lost round while the streak runs (E23: a token mercy — the ignoring counter can no longer coast on it) */
    lossStreakCool: 1,
  },
  /** a staked Camouflage multiplies gains by this (the chip's E6 law) */
  camouflageMult: 0.5,
} as const;

/** What one settled round tells the dials — the harness computes every field, the system does the arithmetic. */
export interface HeatRoundInput {
  /** the round's net in units (main + side + insurance + fees) — positive wins the streak round, negative loses it */
  net: number;
  /** this round's initial main wager (units) */
  wager: number;
  /** the previous round's initial main wager (units) */
  prevWager: number;
  /** the floored true count when the wager was placed; null when the count is off/blind */
  tcAtBet: number | null;
  /** correct I18/F4 deviations made this round (the plain subset) */
  i18Plays: number;
  /** the loud subset — index insurance takes and at-index 10-10 splits */
  loudTells: number;
  /** visible blunders — non-basic non-index actions and off-index insurance takes */
  blunders: number;
  /** any side wager rode this round */
  sideBetPlayed: boolean;
  /** a staked Camouflage rode this round (gains ×0.5) */
  camouflage: boolean;
  /** a staked Tourist chip lost this round — the file is torn up (the chip's E6 reset law) */
  touristLost: boolean;
}

/** What the dials did with a round — the felt speaks the announcements, the harness tallies the rest. */
export interface HeatRoundReport {
  /** dial 1's state after this round */
  watched: boolean;
  /** the streak crossed the threshold this round — "The Pit Boss is Watching" */
  watchFired: boolean;
  /** dial 2 after gains, coolers, and the Decision */
  gauge: number;
  /** raw gain points applied (before coolers) */
  gained: number;
  /** raw cooler points applied */
  cooled: number;
  /** the Decision's new placards, in draw order — empty most rounds */
  firedEffects: readonly HeatEffectDef[];
  /** the gauge held zero long enough — the player returned to normal (unwatched) */
  returnedToNormal: boolean;
  /** the settle law's lock remaining (E24) — the meter's acting state reads it */
  cooldownLeft: number;
}

/** The watch's diegetic line — spoken once, when the meter appears. */
export const HEAT_WATCH_LINE = 'The Pit Boss is Watching.';

/** The zero-hold's diegetic line — spoken when the pit looks away. */
export const HEAT_NORMAL_LINE = 'The pit boss loses interest and drifts away.';

/** The two dials + the Decision: pure state machine over the accrual table, session-scoped. */
export class HeatSystem {
  /** dial 2 — the gauge, 0..100 */
  gauge: number = HEAT_TABLE.gaugeStart;
  /** dial 1 — consecutive won rounds (pushes neutral) */
  streak = 0;
  /** dial 1's verdict — the pit boss's eyes are on you */
  watched = false;
  /** consecutive lost rounds — the streak cooler's memory */
  private lossStreak = 0;
  /** rounds spent at zero while watched — the hold that returns the player to normal */
  zeroHold = 0;
  /** rounds since the watch mounted — the minimum run's ledger (ruled 2026-11-21) */
  watchRounds = 0;
  /** the settle law's lock (E24): rounds remaining before the next placard may hang */
  cooldown = 0;
  private readonly fired: HeatEffectId[] = [];

  /** The active effects (draw order) — the harness reads this each round to patch the table. */
  effects(): readonly HeatEffectId[] {
    return this.fired;
  }

  /** True when the effect's placard hangs in the pit. */
  has(id: HeatEffectId): boolean {
    return this.fired.includes(id);
  }

  /** The debug door (E24): hang one placard by id — the felt's testing ladder (the roster's dedupe keeps the law). */
  forceDebug(id: HeatEffectId): void {
    if (!this.fired.includes(id)) this.fired.push(id);
  }

  /** Fold one settled round through both dials and the Decision; the report carries the announcements. */
  onRound(r: HeatRoundInput): HeatRoundReport {
    // dial 1 first — the streak watch is count-blind and bet-blind, just winning
    if (r.net > 0) this.streak++;
    else if (r.net < 0) this.streak = 0;
    const watchFired = !this.watched && this.streak >= HEAT_TABLE.watchStreak;
    if (watchFired) {
      this.watched = true;
      this.zeroHold = 0; // the hold counts fresh rounds at zero, while watched
    }
    if (this.watched) this.watchRounds++; // the minimum run's ledger climbs every watched round (ruled 2026-11-21)

    // dial 2 — the gain: the ledger (won rounds while the meter is on), count-matched raises, and accuracy (E23)
    let gained = 0;
    if (this.watched && r.net > 0) gained += HEAT_TABLE.gains.winWhileWatched * r.wager;
    const countMatched = r.tcAtBet !== null && r.tcAtBet >= HEAT_TABLE.gains.countMatchTc;
    if (r.wager > r.prevWager && countMatched) {
      gained += r.wager >= r.prevWager * HEAT_TABLE.gains.bigRaiseX ? HEAT_TABLE.gains.bigRaise : HEAT_TABLE.gains.raise;
    }
    gained += r.i18Plays * HEAT_TABLE.gains.i18Play + r.loudTells * HEAT_TABLE.gains.loudTell;
    if (!this.watched) gained *= HEAT_TABLE.unwatchedGainMult;
    if (r.camouflage) gained *= HEAT_TABLE.camouflageMult;

    // the coolers: deliberate leaks — the only pressure valve (the no-absence law, E22)
    let cooled = 0;
    if (r.sideBetPlayed) cooled += HEAT_TABLE.coolers.sideBet;
    if (r.blunders > 0) cooled += HEAT_TABLE.coolers.blunder; // the first blunder only — a string reads as drunk, not as camouflage (E23)
    if (r.wager < r.prevWager && countMatched) cooled += HEAT_TABLE.coolers.betLowered;
    if (r.net < 0) {
      this.lossStreak++;
      if (this.lossStreak >= HEAT_TABLE.coolers.lossStreakLen) {
        // a streak in flight — every further loss cools (a lone loss never does; E23 cut the raised-loss extra)
        cooled += HEAT_TABLE.coolers.lossStreakCool;
      }
    } else if (r.net > 0) {
      this.lossStreak = 0;
    }

    // Tourist's reset law (E6): the lost chip tears the file up before the arithmetic
    if (r.touristLost) this.gauge = 0;
    this.gauge = Math.min(HEAT_TABLE.gaugeMax, Math.max(0, this.gauge + gained - cooled));

    // the Decision — max: the next placard in ladder order (no repeats), the gauge re-arms at half.
    // the settle law (E24): the lock holds while the previous effect settles — the gauge parks at cap, the fire waits
    if (this.cooldown > 0) this.cooldown--;
    const firedEffects: HeatEffectDef[] = [];
    if (this.gauge >= HEAT_TABLE.gaugeMax && this.cooldown === 0) {
      const next = HEAT_EFFECTS.find((e) => !this.fired.includes(e.id));
      if (next) {
        this.fired.push(next.id);
        firedEffects.push(next);
      }
      this.gauge = HEAT_TABLE.rearmPercent;
      if (firedEffects.length > 0) this.cooldown = HEAT_TABLE.placardCooldownRounds;
    }

    // the Decision — zero: hold long enough while watched and the pit looks away; the file stays clean.
    // the watch's minimum run (ruled 2026-11-21) gates the return — the pit's attention never evaporates in a turn
    let returnedToNormal = false;
    if (this.gauge <= 0) {
      this.zeroHold++;
      if (this.watched && this.zeroHold >= HEAT_TABLE.zeroHoldRounds && this.watchRounds >= HEAT_TABLE.watchMinimumRounds) {
        this.watched = false;
        this.zeroHold = 0;
        this.watchRounds = 0;
        returnedToNormal = true;
      }
    } else {
      this.zeroHold = 0;
    }

    return { watched: this.watched, watchFired, gauge: this.gauge, gained, cooled, firedEffects, returnedToNormal, cooldownLeft: this.cooldown };
  }

  /** The session boundary (ruled 2026-11-12): placards, watch, and gauge die with the sitting. */
  onSessionEnd(): void {
    this.gauge = HEAT_TABLE.gaugeStart;
    this.streak = 0;
    this.watched = false;
    this.lossStreak = 0;
    this.zeroHold = 0;
    this.watchRounds = 0;
    this.cooldown = 0;
    this.fired.length = 0;
  }
}
