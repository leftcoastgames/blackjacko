/**
 * HandResolver (S12): deal+expose → insurance (ace up) → US peek → player turn →
 * dealer turn → settle; the hole counts only at reveal (S3). E22's heat rules ride
 * the ruleset: ENHC, Push 22, the collection fee, the shill's pre-hit burn.
 */
import type { Ruleset } from './rules.ts';
import type { Shoe } from './shoe.ts';
import {
  handTotal,
  isNatural,
  isSplitPair,
  sp21BonusMultiplier,
  sp21BonusOf,
  isSuitedTripleSeven,
} from './hand.ts';
import type { Sp21Bonus } from './hand.ts';
import { cardFaceValue, cardValue, isAce, isTenValue } from './card.ts';
import { SIDE_BETS, settleSideBet, type SideBetGroup, type SideBetId, type SideBetLedger, type SideBetWager } from './sidebets.ts';
import type { PromoBase, PromoChip } from './promos.ts';
import { mulliganUsesFor, promoDef, settleModsFor, type SettleMods } from './promos.ts';
import type { Action, InsuranceView, PlayerView, Strategy } from './strategy/view.ts';

type Phase = 'play' | 'standing' | 'done';

interface Line {
  cards: number[];
  stake: number; // original main-bet for this line, units
  doubled: boolean;
  /** total doubles on the line — 1 after the double, up to 1 + redoubleMax with redoubling (Sp21) */
  doubles: number;
  fromSplit: boolean;
  splitAces: boolean;
  /** the pair's card value when this line came from a split — the spoken pair phrase reads it */
  splitValue: number;
  phase: Phase;
  net: number;
  natural: boolean;
}

export interface RoundResult {
  net: number;
  initialWager: number;
  totalAtRisk: number;
  hands: number;
  naturals: number;
  /** won lines carrying a staked Deep Pen — the felt/driver ramps pen or the CSM window per count (E6b) */
  deepPenWins?: number;
}

export interface RoundTally {
  hands: number;
  rounds: number;
  naturals: number;
  dealerNaturals: number;
  plain21Wins: number;
  bonus21_15: number;
  bonus21_2: number;
  bonus21_3: number;
  superBonus: number;
  wins: number;
  losses: number;
  pushes: number;
  busts: number;
  dealerBusts: number;
  surrenders: number;
  rescues: number;
  doubles: number;
  splits: number;
  insuranceTaken: number;
  insuranceWon: number;
}

/** A zeroed RoundTally for optional diagnostics collection. */
export function newTally(): RoundTally {
  return {
    hands: 0, rounds: 0, naturals: 0, dealerNaturals: 0, plain21Wins: 0,
    bonus21_15: 0, bonus21_2: 0, bonus21_3: 0, superBonus: 0,
    wins: 0, losses: 0, pushes: 0, busts: 0, dealerBusts: 0,
    surrenders: 0, rescues: 0, doubles: 0, splits: 0,
    insuranceTaken: 0, insuranceWon: 0,
  };
}

/** What happened to one settled line — the UI's vocabulary for flashes and announcer lines. */
export type LineOutcome =
  | 'blackjack'
  | 'twenty-one'
  | 'super-bonus'
  | 'win'
  | 'lose'
  | 'push'
  | 'bust'
  | 'surrender'
  | 'rescue';

/** The promo effects applied to one settled line — the felt's money layer animates from it (E6b). */
export interface PromoLedger {
  /** the line's payout multiplier from staked Ghosts (1 = none) */
  ghostMult: number;
  /** a staked Push Power converted this line's push to a win */
  pushConverted: boolean;
  /** the face values of the Airbags the house took on a line loss */
  airbagTaken: number[];
}

/** The render feed for one round: the sim ignores these, the felt animates from them. Hole identities stay hidden until 'hole-revealed'. */
export type RoundEvent =
  | { kind: 'round-start' }
  | { kind: 'burn' }
  | { kind: 'card'; to: 'player' | 'dealer'; line: number; role: 'initial' | 'hit' | 'rehit' | 'double' | 'up' | 'hole'; card?: number }
  | { kind: 'hole-revealed'; card: number }
  | { kind: 'decision'; line: number; action: Action }
  | { kind: 'line-created'; line: number; from: number }
  | { kind: 'line-settled'; line: number; net: number; outcome: LineOutcome; bonus?: Sp21Bonus; promo?: PromoLedger }
  | { kind: 'sidebet-settled'; index: number; bet: SideBetId; tier: string; won: boolean; pays: number; stake: number; net: number }
  | { kind: 'insurance-settled'; won: boolean; payout: number; odds?: number }
  | { kind: 'dealer-busted'; total: number }
  | { kind: 'peek' }
  | { kind: 'peek-clean' }
  | { kind: 'insurance-offered' }
  | { kind: 'collection'; amount: number }
  | { kind: 'insurance-declined' }
  | { kind: 'insurance-taken'; amount: number; evenMoney: boolean }
  | { kind: 'player-twenty-one'; line: number }
  | { kind: 'made-hand'; line: number; total: number }
  | { kind: 'dealer-blackjack'; card: number }
  | { kind: 'sight'; what: 'hole' | 'top'; card: number }
  | { kind: 'mulligan'; line: number; discarded: number }
  | { kind: 'mulligan-offer'; line: number }
  | { kind: 'prediction-swap'; from: number; to: number }
  | { kind: 'round-end'; result: RoundResult };

export interface RoundEnv {
  ruleset: Ruleset;
  shoe: Shoe;
  strategy: Strategy;
  betUnits: number;
  unitDollars: number;
  /** optional render-feed sink; the felt animates from these, sims leave it unset */
  events?: (e: RoundEvent) => void;
  /** optional diagnostics collector */
  tally?: RoundTally;
  /** mid-hand shoe exhaustion: receives the live table cards, resolves with the player's cut position (the felt's ceremony); absent, the standard cut applies */
  onExhaustion?: (live: readonly number[]) => Promise<number>;
  /** the staked side bets (erratum E21) — resolved at their moments, their net folded into the round */
  sideBets?: readonly SideBetWager[];
  /** optional per-bet accumulator for the battery and diagnostics */
  sideLedger?: SideBetLedger;
  /** the staked promos (S4/S5): per line in stake order, the table's field, and Ghost's lost-last-hand trigger — absent means the stage-1 game, untouched */
  promos?: {
    lines: readonly (readonly PromoChip[])[];
    field: readonly PromoChip[];
    lostLastHand: boolean;
  };
  /** the live re-read for mid-round promo changes — the scam rider joins the field at the insurance take, after the start-of-round snapshot (ruled 2026-11-10) */
  freshPromos?:
    | (() =>
        | {
            lines: readonly (readonly PromoChip[])[];
            field: readonly PromoChip[];
            lostLastHand: boolean;
          }
        | undefined)
    | undefined;
}

/** A fresh play-phase line carrying one stake. */
function newLine(stake: number): Line {
  return { cards: [], stake, doubled: false, doubles: 0, fromSplit: false, splitAces: false, splitValue: 0, phase: 'play', net: 0, natural: false };
}

/** The line's live wager: the stake doubled once per double/redouble. */
function wagerOf(line: Line): number {
  return line.stake * 2 ** line.doubles;
}

/** Play one full round to settlement; net/initialWager/atRisk are in units. Awaits promise-returning strategies at every decision point. */
export async function playRound(env: RoundEnv): Promise<RoundResult> {
  const { ruleset: rules, shoe, strategy, betUnits, unitDollars, tally, events, onExhaustion, promos, freshPromos } = env;
  const emit = (e: RoundEvent): void => {
    events?.(e);
  };
  emit({ kind: 'round-start' });
  if (!rules.peek && !rules.noHoleCard) throw new Error('stage 1 supports US hole-card (peek) rulesets only');
  if (rules.noHoleCard && rules.spanish) throw new Error('ENHC rides standard rulesets only (E22)');
  if (tally) tally.rounds++;

  // California Rules (E22): the per-round collection rides the net from the first chip — pushes become losses, the streak watch sees the fee
  let net = rules.collectionPerHand ? -rules.collectionPerHand / unitDollars : 0;
  if (rules.collectionPerHand) emit({ kind: 'collection', amount: rules.collectionPerHand }); // the felt's money layer books the take (E22)
  let atRisk = 0;
  let naturals = 0;
  let deepPenWins = 0;
  const mulligansUsed: number[] = [];

  // --- the promo scopes (S5): the field's effects, the line's own, and the per-line helpers ---
  const NO_MODS: SettleMods = { insuranceOddsBonus: 0, lineWinBonus: 0, pushWins: false, airbags: 0 };
  const modsFor = (idx: number): SettleMods =>
    promos ? settleModsFor(promos.lines[idx] ?? [], promos.field, promos.lostLastHand) : NO_MODS;
  const lineCarries = (idx: number, base: PromoBase): boolean =>
    promos ? (promos.lines[idx] ?? []).some((c) => promoDef(c.id).base === base) : false;
  const fieldCarries = (base: PromoBase): boolean =>
    promos ? promos.field.some((c) => promoDef(c.id).base === base) : false;
  const airbagDenoms = (idx: number): number[] =>
    promos ? (promos.lines[idx] ?? []).filter((c) => promoDef(c.id).base === 'airbag').map((c) => c.denom) : [];
  const mulliganUsesLeft = (idx: number): number =>
    promos ? mulliganUsesFor(promos.lines[idx] ?? []) - (mulligansUsed[idx] ?? 0) : 0;

  // --- the sights (E6b): Peek's hole at the deal, Psychic's top at every new top while staked ---
  const psychic = fieldCarries('psychic');
  const sightTop = (): void => {
    if (!psychic) return;
    const top = shoe.nextCard();
    if (top === undefined) return;
    shoe.count.peekQuantify(top);
    emit({ kind: 'sight', what: 'top', card: top });
  };

  // --- the shoe guard: mid-hand exhaustion reconstructs the shoe Vegas-style —
  // discards return to the queue, the table's live cards stay out, the player cuts ---
  const roundCards: number[] = [];
  let holeByte = -1;
  let holeExposed = false;
  const ensureCards = async (): Promise<void> => {
    if (shoe.remaining() > 0) return;
    const seen = holeExposed ? roundCards : roundCards.filter((c) => c !== holeByte);
    const at = onExhaustion ? await onExhaustion(seen) : Math.floor(shoe.cards.length / 2);
    shoe.reconstruct(roundCards, seen, at);
  };
  const drawOne = async (sight = true): Promise<number> => {
    await ensureCards();
    const c = shoe.deal();
    roundCards.push(c);
    if (sight) sightTop(); // Psychic: every new top card is seen and quantified while staked (E6b)
    return c;
  };
  // Company at Third Base (E22): the shill's burn — one extra unseen, uncounted card before every player-requested draw
  const playerDraw = async (): Promise<number> => {
    if (rules.shillBurn) {
      await ensureCards();
      shoe.deal();
      emit({ kind: 'burn' });
    }
    return drawOne();
  };

  // --- the burns: face-down, uncounted — one at every fresh shoe's start, one before every hand (ruled 2026-10-30) ---
  if (rules.burn) {
    if (shoe.dealtCount() === 0) {
      await ensureCards();
      shoe.deal();
      emit({ kind: 'burn' });
    }
    await ensureCards();
    shoe.deal();
    emit({ kind: 'burn' });
  }

  // --- deal: player, up, player, hole (ENHC: no hole — the dealer's second card waits for the turn, E22) ---
  const p1 = await drawOne();
  const up = await drawOne();
  let p2 = await drawOne(false); // the shoe's next card is the hole — private, never sighted (ruled 2026-11-10)
  let hole = -1;
  if (!rules.noHoleCard) {
    hole = await drawOne();
    if (fieldCarries('perfect-prediction')) {
      // Perfect Prediction (E6): the hole becomes a random live ten-value — the original returns unseen
      const replacement = shoe.swapForPrediction(hole);
      if (replacement !== hole) {
        emit({ kind: 'prediction-swap', from: hole, to: replacement });
        hole = replacement;
      }
    }
    holeByte = hole;
  }
  const dealerCards: number[] = rules.noHoleCard ? [up] : [up, hole];

  // exposure rides each emit: every card is counted as it becomes visible
  shoe.count.expose(p1);
  emit({ kind: 'card', to: 'player', line: 0, role: 'initial', card: p1 });
  shoe.count.expose(up);
  emit({ kind: 'card', to: 'dealer', line: 0, role: 'up', card: up });
  shoe.count.expose(p2);
  emit({ kind: 'card', to: 'player', line: 0, role: 'initial', card: p2 });
  if (!rules.noHoleCard) emit({ kind: 'card', to: 'dealer', line: 0, role: 'hole' }); // the hole: uncounted until reveal — ENHC deals no hole slot (E22)
  // Peek (E6a) sees the hole only when there is one — ENHC's no-hole-card law beats the hole-card chips (E22)
  if (fieldCarries('peek') && !rules.noHoleCard) {
    // Peek (E6a, unconditional): the hole is the player's knowledge now — quantified on sight, the reveal absorbs (E6b)
    shoe.count.peekQuantify(hole);
    emit({ kind: 'sight', what: 'hole', card: hole });
  }

  const upVal = cardFaceValue(up);
  const upIsAce = isAce(up);
  const dealerHasNatural = isNatural(dealerCards);

  // --- side bets (erratum E21): resolved at their moments, net folded into the round ---
  const sideWagers: SideBetWager[] = env.sideBets ? [...env.sideBets] : [];
  const dealerSideActive = sideWagers.some((w) => SIDE_BETS[w.bet].group === 'dealer');
  /** One mulligan (E6): the line's last card discards — seen and counted — and a replacement draws; the new total returns. */
  const doMulligan = async (idx: number, line: Line): Promise<number> => {
    const discarded = line.cards.pop() as number;
    shoe.discard(discarded); // already counted at exposure — the tray takes it, the knowledge stays
    mulligansUsed[idx] = (mulligansUsed[idx] ?? 0) + 1;
    emit({ kind: 'mulligan', line: idx, discarded });
    const c = await playerDraw(); // the rehit is player-requested — the shill burns first (E22)
    line.cards.push(c);
    shoe.count.expose(c);
    emit({ kind: 'card', to: 'player', line: idx, role: 'rehit', card: c });
    return handTotal(line.cards).total;
  };
  /** The resolution interrupt (ruled 2026-11-10): the hand's last word — M plays the chip, anything else resolves. True when the hand lives. At a terminal site (ruled 2026-11-12) every landing re-offers while uses remain — a living rehit loops instead of stranding the rest of the chip. */
  const offerMulligan = async (idx: number, line: Line, terminal = false): Promise<boolean> => {
    while (mulliganUsesLeft(idx) > 0) {
      emit({ kind: 'mulligan-offer', line: idx });
      const view = buildView(line, lines, up, upVal, rules, shoe, true, true);
      if ((await strategy.play(view)) !== 'M') return false; // Deal was pressed — the hand resolves
      const tm = await doMulligan(idx, line);
      if (tm > 21) continue; // the rehit can die too — the interrupt holds
      if (!terminal) return true; // the hand lives — the game continues (the site still holds decisions)
      if (tm === 21) return false; // a mulligan-made 21 resolves — nothing to improve (the doubled-21 precedent)
    }
    return false; // the uses ran dry with the hand still dead
  };
  const settleSideBets = (group: SideBetGroup, dealerNatural: boolean, dealerBusted: boolean, playerPair?: number[]): void => {
    for (const [i, w] of sideWagers.entries()) {
      if (SIDE_BETS[w.bet].group !== group) continue;
      // the window's live pair (ruled 2026-11-12): a first-pause mulligan re-made the second card — the wager settles on what it became
      const o = settleSideBet(w, { player: playerPair ?? [p1, p2], up, dealerCards, dealerNatural, dealerBusted });
      net += o.net;
      atRisk += o.stake;
      emit({ kind: 'sidebet-settled', index: i, bet: o.bet, tier: o.tier, won: o.won, pays: o.pays, stake: o.stake, net: o.net });
      env.sideLedger?.add(o);
    }
  };
  // the dealer's draw-out to its standing rule — shared by the turn and the Buster's forced completion
  const completeDealer = async (): Promise<number> => {
    let dt = handTotal(dealerCards);
    while (dt.total < 17 || (dt.total === 17 && dt.soft && !rules.s17)) {
      const c = await drawOne();
      dealerCards.push(c);
      shoe.count.expose(c);
      emit({ kind: 'card', to: 'dealer', line: 0, role: 'hit', card: c });
      dt = handTotal(dealerCards);
    }
    return handTotal(dealerCards).total;
  };

  // --- Spanish 21: every player 21 pays immediately, before insurance or the peek (ruled 2026-10-30) ---
  let preSettled = false;
  if (rules.player21AlwaysWins && isNatural([p1, p2])) {
    preSettled = true;
    const win = betUnits * rules.bjPayout;
    net += win;
    naturals++;
    atRisk += betUnits;
    if (tally) tally.naturals++;
    emit({ kind: 'line-settled', line: 0, net: win, outcome: 'blackjack' });
  }

  // --- insurance (ace up; skipped when the player's 21 already paid), then peek ---
  let insuranceBet = 0;
  if (upIsAce && !preSettled) {
    const insView: InsuranceView = {
      ruleset: rules,
      upcard: up,
      betUnits,
      tc: shoe.count.trueCount(),
      rawTc: shoe.count.rawTrueCount(),
      playerCards: [p1, p2],
    };
    emit({ kind: 'insurance-offered' });
    if (await strategy.insurance(insView)) {
      insuranceBet = betUnits / 2;
      atRisk += insuranceBet;
      emit({ kind: 'insurance-taken', amount: insuranceBet, evenMoney: isNatural([p1, p2]) });
      if (tally) tally.insuranceTaken++;
    } else {
      emit({ kind: 'insurance-declined' }); // the line dies at the answer — it lives only for the bet's duration (the operator's law, 2026-12-22)
    }
  }
  // a winning hedge's pay — shared by the US peek and ENHC's dealer turn (E22): the scams on the felt raise the odds
  // additively (S5), and the odds read LIVE, mid-round — the rider joined the hedge after the round's snapshot (ruled 2026-11-10)
  const settleInsuranceWon = (): void => {
    const livePromos = freshPromos?.() ?? promos;
    const odds = 2 + (livePromos ? settleModsFor(livePromos.lines[0] ?? [], livePromos.field, livePromos.lostLastHand).insuranceOddsBonus : 0);
    const pay = insuranceBet * odds;
    net += pay;
    emit({ kind: 'insurance-settled', won: true, payout: pay, odds });
  };

  const exposeHole = (): void => {
    if (holeByte >= 0 && !holeExposed) {
      shoe.count.expose(hole);
      holeExposed = true;
      emit({ kind: 'hole-revealed', card: hole });
    }
  };

  const finish = (handsCount: number): RoundResult => {
    exposeHole(); // the universal reveal: the hole always shows before the round's cards discard (ruled 2026-10-30)
    for (const c of roundCards) shoe.discard(c);
    const result: RoundResult = { net, initialWager: betUnits, totalAtRisk: atRisk, hands: handsCount, naturals, deepPenWins };
    emit({ kind: 'round-end', result });
    return result;
  };

  // --- peek (US hole card) — ENHC never peeks: there is no hole card to check (E22) ---
  if ((isTenValue(up) || upIsAce) && !rules.noHoleCard) {
    emit({ kind: 'peek' });
    if (dealerHasNatural) {
      // the money settles before the cards move — the flip is finish()'s reveal, after every bet (ruled 2026-11-10)
      emit({ kind: 'dealer-blackjack', card: hole });
      if (insuranceBet > 0) settleInsuranceWon();
      if (!preSettled && !isNatural([p1, p2]) && mulliganUsesLeft(0) > 0) {
        // the resolution interrupt (ruled 2026-11-10): chase the natural — a saved hand pushes instead of losing
        // even money never offers the chase: the flat pay already ended the hand (ruled 2026-11-10)
        // the chase loops while uses remain and the hand isn't yet a natural (ruled 2026-11-12) — a Mulligan II holder keeps chasing
        const probe = newLine(betUnits);
        probe.cards.push(p1, p2);
        while (!isNatural([p1, p2]) && mulliganUsesLeft(0) > 0) {
          emit({ kind: 'mulligan-offer', line: 0 });
          const view = buildView(probe, [probe], up, upVal, rules, shoe, true, true);
          if ((await strategy.play(view)) !== 'M') break; // Deal was pressed — the loss resolves
          shoe.discard(p2); // already counted at exposure — the tray takes it, the knowledge stays
          mulligansUsed[0] = (mulligansUsed[0] ?? 0) + 1;
          emit({ kind: 'mulligan', line: 0, discarded: p2 });
          const c = await playerDraw(); // the natural chase is player-requested — the shill burns first (E22)
          p2 = c;
          probe.cards[probe.cards.length - 1] = c;
          shoe.count.expose(c);
          emit({ kind: 'card', to: 'player', line: 0, role: 'rehit', card: c });
        }
      }
      if (tally) tally.dealerNaturals++;
      if (tally && insuranceBet > 0) tally.insuranceWon++;
      if (!preSettled) {
        const gm = modsFor(0);
        if (isNatural([p1, p2])) {
          naturals++;
          if (rules.playerBjBeatsDealerBj) {
            net += betUnits * rules.bjPayout; // Sp21: player BJ beats dealer BJ
            emit({ kind: 'line-settled', line: 0, net: betUnits * rules.bjPayout, outcome: 'blackjack' });
          } else if (gm.pushWins && insuranceBet === 0) {
            // Push Power (E6a): the pushed natural converts — the natural pays its own rate
            // the insurance umbrella (ruled 2026-11-10): even money overrides Push Power — the insured natural pushes flat
            const won = betUnits * rules.bjPayout;
            net += won;
            emit({ kind: 'line-settled', line: 0, net: won, outcome: 'blackjack', promo: { ghostMult: 1, pushConverted: true, airbagTaken: [] } });
          } else {
            // standard: natural pushes against dealer natural
            emit({ kind: 'line-settled', line: 0, net: 0, outcome: 'push' });
          }
        } else {
          // the insurance umbrella (ruled 2026-11-10): insurance overrides Airbag — the shield only guards when the hedge was declined
          const taken = insuranceBet > 0 ? [] : airbagDenoms(0);
          const loss = gm.airbags > 0 && taken.length > 0 ? -(taken.reduce((a, b) => a + b, 0) / unitDollars) : -betUnits;
          net += loss;
          emit({ kind: 'line-settled', line: 0, net: loss, outcome: 'lose', promo: taken.length > 0 ? { ghostMult: 1, pushConverted: false, airbagTaken: taken } : undefined });
        }
        atRisk += betUnits;
      }
      settleSideBets('initial', true, false);
      settleSideBets('dealer', true, false); // a dealer natural is no bust — Buster bets lose
      return finish(1);
    }
    // no dealer natural: taken insurance is lost; the hole card stays unknown — the peek's cause speaks before the hedge falls (ruled 2026-11-10)
    emit({ kind: 'peek-clean' });
    if (insuranceBet > 0) {
      net -= insuranceBet;
      emit({ kind: 'insurance-settled', won: false, payout: 0 });
    }
  }
  // the initial side-bet settle (ruled 2026-11-12): one beat, after the mulligan pause and before
  // the first decision — the possibly re-made pair is what the wagers settle on
  let initialSettled = false;
  const settleInitialOnce = (): void => {
    if (initialSettled) return;
    initialSettled = true;
    // the live pair: a first-pause mulligan re-made the second card in the line — the wager settles on what it became
    const pair = lines[0]?.cards.length === 2 ? [lines[0]!.cards[0]!, lines[0]!.cards[1]!] : undefined;
    settleSideBets('initial', false, false, pair);
  };

  // --- main line ---
  const main = newLine(betUnits);
  main.cards.push(p1, p2);
  main.natural = isNatural(main.cards);
  const lines: Line[] = [main];

  // PROMO: dispatch(DEAL) — Perfect Prediction swaps the hole card in stage 3

  if (preSettled) {
    main.phase = 'done'; // already paid before the peek (ruled 2026-10-30)
    settleInitialOnce(); // the window never opened — the dealt pair was final all along
    // a staked Buster bet still gets its moment: the dealer plays the hand out (docs/sidebets.md)
    if (dealerSideActive) {
      const dealerTotal = await completeDealer();
      const dealerBust = dealerTotal > 21;
      settleSideBets('dealer', false, dealerBust);
    }
    return finish(1);
  }

  // the pre-decision beat (ruled 2026-11-12): a staked mulligan gets its pause here — every landing
  // re-offers while uses remain, the second card re-makes, and a re-made pair re-rates the natural —
  // then the initial side bets settle. All of it lands BEFORE the player's first decision, so no
  // settle ever sits between an action press and its card.
  if (mulliganUsesLeft(0) > 0) {
    await offerMulligan(0, main, true);
    main.natural = isNatural(main.cards); // the re-made pair re-rates — a mulligan natural pays as one
  }
  settleInitialOnce();
  if (rules.noHoleCard && main.natural) {
    // ENHC (E22): the natural defers its moment — it settles at the dealer's second card
    main.phase = 'standing';
    atRisk += betUnits;
    // falls through: the player-turn loop skips a standing line, and the dealer turn pays or pushes it
  } else if (main.natural) {
    main.phase = 'done';
    main.net = main.stake * rules.bjPayout;
    const gm = modsFor(0);
    if (gm.lineWinBonus > 0) main.net *= 1 + gm.lineWinBonus; // Martingale's Ghost doubles the natural's settlement (E6b: 3:2 → 3:1)
    if (lineCarries(0, 'deep-pen')) deepPenWins++;
    if (tally) tally.naturals++;
    net += main.net;
    naturals++;
    atRisk += betUnits;
    emit({
      kind: 'line-settled', line: 0, net: main.net, outcome: 'blackjack',
      promo: gm.lineWinBonus > 0 ? { ghostMult: 1 + gm.lineWinBonus, pushConverted: false, airbagTaken: [] } : undefined,
    });
    exposeHole(); // dealer reveals the hole when paying
    // a staked Buster bet still gets its moment: the dealer plays the hand out (docs/sidebets.md)
    if (dealerSideActive) {
      const dealerTotal = await completeDealer();
      const dealerBust = dealerTotal > 21;
      settleSideBets('dealer', false, dealerBust);
    }
    return finish(1);
  } else {
    atRisk += betUnits;
  }

  // --- a line loss with a staked Airbag: the house takes the Airbag chips, the line's rest walks (E6) ---
  const takeAirbagLoss = (line: Line, lineIdx: number): PromoLedger | undefined => {
    const taken = airbagDenoms(lineIdx);
    const gm = modsFor(lineIdx);
    if (!(gm.airbags > 0 && taken.length > 0)) return undefined;
    line.net = -(taken.reduce((a, b) => a + b, 0) / unitDollars);
    return { ghostMult: 1, pushConverted: false, airbagTaken: taken };
  };

  // --- Spanish 21 21-win settlement (player 21 always wins) ---
  const settleSp21Win = (line: Line, lineIdx: number): void => {
    let outcome: LineOutcome = 'twenty-one';
    let desc: Sp21Bonus | undefined;
    const gm = modsFor(lineIdx);
    let ledger: PromoLedger | undefined;
    if (rules.superBonus && isSuitedTripleSeven(line.cards) && upVal === 7 && !line.doubled && !line.fromSplit) {
      const betDollars = line.stake * unitDollars;
      line.net = (betDollars >= 25 ? 5000 : 1000) / unitDollars;
      outcome = 'super-bonus';
      if (tally) tally.superBonus++;
    } else {
      let bonus = 0;
      const eligible =
        rules.bonus21 &&
        !line.doubled &&
        !(line.fromSplit && rules.voidBonusAfterSplit);
      if (eligible) {
        bonus = sp21BonusMultiplier(line.cards);
        desc = sp21BonusOf(line.cards) ?? undefined; // the descriptor the felt's celebrations key on (Y1)
      }
      const mult = line.doubled ? 2 : bonus > 1 ? bonus : 1;
      line.net = line.doubled ? wagerOf(line) : line.stake * mult; // even money on the full doubled wager — every double counts (X1: a redoubled win paid stake×2, not stake×2^doubles)
      if (tally) {
        if (bonus >= 3) tally.bonus21_3++;
        else if (bonus >= 2) tally.bonus21_2++;
        else if (bonus >= 1.5) tally.bonus21_15++;
        else tally.plain21Wins++;
      }
    }
    // Martingale's Ghost doubles the whole settlement — Sp21 bonus payouts included (E6b)
    if (gm.lineWinBonus > 0) {
      line.net *= 1 + gm.lineWinBonus;
      ledger = { ghostMult: 1 + gm.lineWinBonus, pushConverted: false, airbagTaken: [] };
    }
    if (lineCarries(lineIdx, 'deep-pen')) deepPenWins++;
    line.phase = 'done';
    net += line.net;
    emit({ kind: 'line-settled', line: lineIdx, net: line.net, outcome, bonus: desc, promo: ledger });
  };

  // --- player turn ---
  let idx = 0;
  while (idx < lines.length) {
    const line = lines[idx]!;
    if (line.phase !== 'play') {
      idx++;
      continue;
    }

    // split lines take their second card when played
    if (line.cards.length === 1) {
      const c = await drawOne();
      line.cards.push(c);
      shoe.count.expose(c);
      emit({ kind: 'card', to: 'player', line: idx, role: 'initial', card: c });
    }

    const ht = handTotal(line.cards);

    // Sp21: any 21 is an immediate win
    if (rules.player21AlwaysWins && ht.total === 21) {
      settleSp21Win(line, idx);
      idx++;
      continue;
    }

    // standard 21 after draws: auto-stand
    if (!rules.player21AlwaysWins && ht.total >= 21) {
      line.phase = 'standing';
      idx++;
      continue;
    }

    // split aces without draw: one card, done — except a possible resplit
    if (line.splitAces && !rules.hitSplitAces && line.cards.length >= 2) {
      if (isSplitPair(line.cards) && canSplit(line, lines, rules)) {
        const v = buildView(line, lines, up, upVal, rules, shoe);
        if ((await strategy.play(v)) === 'P') {
          splitLine(line, lines, betUnits);
          emit({ kind: 'line-created', line: lines.length - 1, from: lines.indexOf(line) });
          atRisk += betUnits;
          if (tally) tally.splits++;
          continue;
        }
      }
      await offerMulligan(idx, line, true); // the resolution interrupt — chase the natural even on the no-draw aces (ruled 2026-11-10); terminal: the landing is the hand's last word (ruled 2026-11-12)
      if (handTotal(line.cards).total === 21) emit({ kind: 'player-twenty-one', line: idx }); // a mulligan-made 21 announces its moment
      if (rules.player21AlwaysWins && handTotal(line.cards).total === 21) settleSp21Win(line, idx);
      line.phase = 'standing';
      idx++;
      continue;
    }

    const view = buildView(line, lines, up, upVal, rules, shoe, mulliganUsesLeft(idx) > 0 && line.cards.length >= 2 && !line.doubled);
    const action = clampAction(await strategy.play(view), view);
    emit({ kind: 'decision', line: idx, action });

    switch (action) {
      case 'H': {
        const c = await playerDraw(); // player-requested — the shill burns first (E22)
        line.cards.push(c);
        shoe.count.expose(c);
        emit({ kind: 'card', to: 'player', line: idx, role: 'hit', card: c });
        if (handTotal(line.cards).total > 21) await offerMulligan(idx, line); // the resolution interrupt (ruled 2026-11-10) — a non-busting hit keeps decisions, no offer
        const t2 = handTotal(line.cards);
        if (t2.total > 21) {
          const ledger = takeAirbagLoss(line, idx);
          if (!ledger) line.net = -wagerOf(line);
          line.phase = 'done';
          net += line.net;
          if (tally) tally.busts++;
          emit({ kind: 'line-settled', line: idx, net: line.net, outcome: 'bust', promo: ledger });
        } else if (t2.total === 21) {
          emit({ kind: 'player-twenty-one', line: idx }); // every drawn 21 announces its moment — hit, double, redouble, both games (ruled 2026-10-30)
          if (rules.player21AlwaysWins) settleSp21Win(line, idx);
          else line.phase = 'standing';
        } else if (!t2.soft && t2.total >= 17 && t2.total <= 20) {
          emit({ kind: 'made-hand', line: idx, total: t2.total }); // the made-hand series: a hit into hard 17-20 sings its note (ruled 2026-11-10)
        }
        break;
      }
      case 'S':
        line.phase = 'standing';
        break;
      case 'M': {
        // Mulligan (E6): the line's last card discards — seen and counted — and a replacement draws; uses bound it
        if (line.cards.length < 2 || mulliganUsesLeft(idx) <= 0) {
          line.phase = 'standing'; // a refused mulligan stands (the clamp's law)
          break;
        }
        if ((await doMulligan(idx, line)) > 21) await offerMulligan(idx, line); // the rehit can die too — the interrupt holds (ruled 2026-11-10)
        const tm = handTotal(line.cards);
        if (tm.total > 21) {
          const ledger = takeAirbagLoss(line, idx);
          if (!ledger) line.net = -wagerOf(line);
          line.phase = 'done';
          net += line.net;
          if (tally) tally.busts++;
          emit({ kind: 'line-settled', line: idx, net: line.net, outcome: 'bust', promo: ledger });
        } else if (tm.total === 21) {
          if (line.cards.length === 2 && isNatural(line.cards)) {
            // a mulligan-made two-card 21 IS a blackjack — the natural pays its own rate (ruled 2026-11-10)
            naturals++;
            if (tally) tally.naturals++;
            line.net = wagerOf(line) * rules.bjPayout;
            net += line.net;
            line.phase = 'done';
            emit({ kind: 'line-settled', line: idx, net: line.net, outcome: 'blackjack' });
          } else if (rules.player21AlwaysWins) {
            settleSp21Win(line, idx);
          } else {
            emit({ kind: 'player-twenty-one', line: idx });
            line.phase = 'standing';
          }
        }
        break;
      }
      case 'D': {
        // the double, and any redoubles: one card per double, the post-double decision after each (ruled 2026-10-30)
        for (;;) {
          const c = await playerDraw(); // player-requested — the shill burns first (E22)
          line.cards.push(c);
          shoe.count.expose(c);
          emit({ kind: 'card', to: 'player', line: idx, role: 'double', card: c });
          const inc = wagerOf(line); // the standing wager doubles: this double's increment is its full current size (X1: a redouble added stake, not the standing wager)
          line.doubles += 1;
          line.doubled = true;
          atRisk += inc;
          if (tally) tally.doubles++;
          if (handTotal(line.cards).total !== 21) await offerMulligan(idx, line, true); // every double-card landing is a resolution moment — the hand stands on the card, so busts and standing totals alike offer, and a living rehit re-offers while uses remain; a doubled 21 keeps its no-offer (ruled 2026-11-10, terminal 2026-11-12)
          const t2 = handTotal(line.cards);
          if (t2.total > 21) {
            const ledger = takeAirbagLoss(line, idx);
            if (!ledger) line.net = -wagerOf(line);
            line.phase = 'done';
            net += line.net;
            if (tally) tally.busts++;
            emit({ kind: 'line-settled', line: idx, net: line.net, outcome: 'bust', promo: ledger });
            break;
          }
          if (t2.total === 21) emit({ kind: 'player-twenty-one', line: idx }); // the draw-to-21 moment — doubles and redoubles owe the stars too
          if (!t2.soft && t2.total >= 17 && t2.total <= 20) emit({ kind: 'made-hand', line: idx, total: t2.total }); // the made-hand series: hard 17-20 off a double (ruled 2026-11-10)
          if (rules.player21AlwaysWins && t2.total === 21) {
            settleSp21Win(line, idx); // bonus void after double: even money on the doubled wager
            break;
          }
          if (rules.rescue || canRedouble(line, rules)) {
            // the post-double decision: redouble again, rescue, or stand
            const v = buildView(line, lines, up, upVal, rules, shoe);
            const post = clampAction(await strategy.play(v), v);
            emit({ kind: 'decision', line: idx, action: post }); // the re-prompt's answer is spoken like every other decision (E8)
            if (post === 'REDOUBLE') continue; // another card at twice the wager
            if (post === 'RESCUE') {
              line.net = -line.stake; // forfeit the original bet, retrieve everything doubled past it
              line.phase = 'done';
              net += line.net;
              if (tally) tally.rescues++;
              emit({ kind: 'line-settled', line: idx, net: line.net, outcome: 'rescue' });
              break;
            }
          }
          line.phase = 'standing';
          break;
        }
        break;
      }
      case 'P':
        splitLine(line, lines, betUnits);
        emit({ kind: 'line-created', line: lines.length - 1, from: lines.indexOf(line) });
        atRisk += betUnits;
        if (tally) tally.splits++;
        break;
      case 'R':
        line.net = -line.stake / 2;
        line.phase = 'done';
        net += line.net;
        if (tally) tally.surrenders++;
        emit({ kind: 'line-settled', line: idx, net: line.net, outcome: 'surrender' });
        break;
      case 'RESCUE':
        // unreachable (only queried on doubled hands via clampAction)
        line.phase = 'standing';
        break;
    }
  }

  // --- dealer turn ---
  const anyStanding = lines.some((l) => l.phase === 'standing');
  if (!rules.noHoleCard) exposeHole(); // knowledge rule: the hole card is revealed at round end — ENHC has none (E22)
  let dealerBust = false;
  let dealerTotal = 0;
  if (rules.noHoleCard && (anyStanding || dealerSideActive || insuranceBet > 0)) {
    // ENHC (E22): the dealer's second card arrives now, face up — a live hedge demands the reveal even on a dead table
    const second = await drawOne();
    dealerCards.push(second);
    shoe.count.expose(second);
    emit({ kind: 'card', to: 'dealer', line: 0, role: 'hole', card: second });
    if (isNatural(dealerCards)) {
      // the European verdict: naturals push, every other standing line loses in full — doubled and split wagers included
      if (tally) tally.dealerNaturals++;
      if (insuranceBet > 0) {
        settleInsuranceWon();
        if (tally) tally.insuranceWon++;
      }
      for (const [lineIdx, line] of lines.entries()) {
        if (line.phase !== 'standing') continue;
        if (line.natural) {
          line.net = 0;
          naturals++;
          if (tally) tally.naturals++;
          emit({ kind: 'line-settled', line: lineIdx, net: 0, outcome: 'push' });
        } else {
          const gm = modsFor(lineIdx);
          const taken = insuranceBet > 0 ? [] : airbagDenoms(lineIdx); // the umbrella (ruled 2026-11-10): insurance overrides Airbag
          const ledger = gm.airbags > 0 && taken.length > 0 ? { ghostMult: 1, pushConverted: false, airbagTaken: taken } : undefined;
          line.net = ledger ? -(taken.reduce((a, b) => a + b, 0) / unitDollars) : -wagerOf(line);
          if (tally) tally.losses++;
          emit({ kind: 'line-settled', line: lineIdx, net: line.net, outcome: 'lose', promo: ledger });
        }
        line.phase = 'done';
        net += line.net;
      }
      settleSideBets('dealer', true, false); // a dealer natural is no bust — Buster wagers lose
      return finish(lines.length);
    }
    if (insuranceBet > 0) {
      net -= insuranceBet;
      emit({ kind: 'insurance-settled', won: false, payout: 0 });
    }
    for (const [lineIdx, line] of lines.entries()) {
      if (line.phase !== 'standing' || !line.natural) continue;
      // the deferred naturals pay now — the dealer has no natural of its own
      const gm = modsFor(lineIdx);
      line.net = line.stake * rules.bjPayout;
      if (gm.lineWinBonus > 0) line.net *= 1 + gm.lineWinBonus; // Ghost doubles the natural's settlement (E6b)
      if (lineCarries(lineIdx, 'deep-pen')) deepPenWins++;
      line.phase = 'done';
      net += line.net;
      naturals++;
      if (tally) tally.naturals++;
      emit({ kind: 'line-settled', line: lineIdx, net: line.net, outcome: 'blackjack', promo: gm.lineWinBonus > 0 ? { ghostMult: 1 + gm.lineWinBonus, pushConverted: false, airbagTaken: [] } : undefined });
    }
  }
  if (anyStanding || dealerSideActive) {
    // a staked Buster bet gives the dealer its moment even on a dead table (erratum E21)
    dealerTotal = await completeDealer();
    dealerBust = dealerTotal > 21;
    if (dealerBust) {
      if (tally) tally.dealerBusts++;
      emit({ kind: 'dealer-busted', total: dealerTotal });
    }
    for (const [lineIdx, line] of lines.entries()) {
      if (line.phase !== 'standing') continue;
      const pt = handTotal(line.cards).total;
      const wager = wagerOf(line);
      const gm = modsFor(lineIdx);
      let ledger: PromoLedger | undefined;
      let outcome: LineOutcome;
      if (rules.push22 === true && dealerTotal === 22) {
        // Push 22 (E22): the friendly push — a staked Push Power converts it right back (the chip's own law)
        if (gm.pushWins) {
          line.net = wager;
          outcome = 'win';
          if (tally) tally.wins++;
          ledger = { ghostMult: 1, pushConverted: true, airbagTaken: [] };
          if (gm.lineWinBonus > 0) {
            line.net *= 1 + gm.lineWinBonus;
            ledger = { ghostMult: 1 + gm.lineWinBonus, pushConverted: true, airbagTaken: [] };
          }
          if (lineCarries(lineIdx, 'deep-pen')) deepPenWins++;
        } else {
          line.net = 0;
          outcome = 'push';
          if (tally) tally.pushes++;
        }
      } else if (dealerTotal > 21 || pt > dealerTotal) {
        line.net = wager;
        outcome = 'win';
        if (tally) tally.wins++;
        if (gm.lineWinBonus > 0) {
          line.net *= 1 + gm.lineWinBonus; // Martingale's Ghost doubles the line's settlement (E6b)
          ledger = { ghostMult: 1 + gm.lineWinBonus, pushConverted: false, airbagTaken: [] };
        }
        if (lineCarries(lineIdx, 'deep-pen')) deepPenWins++;
      } else if (pt < dealerTotal) {
        outcome = 'lose';
        ledger = takeAirbagLoss(line, lineIdx);
        if (!ledger) line.net = -wager;
        if (tally) tally.losses++;
      } else if (gm.pushWins) {
        // Push Power (E6a): any push converts to a win (no per-shoe cap)
        line.net = wager;
        outcome = 'win';
        if (tally) tally.wins++;
        ledger = { ghostMult: 1, pushConverted: true, airbagTaken: [] };
        if (gm.lineWinBonus > 0) {
          line.net *= 1 + gm.lineWinBonus; // a converted win is a win — Ghost rides it too (S5: every staked promo triggers)
          ledger = { ghostMult: 1 + gm.lineWinBonus, pushConverted: true, airbagTaken: [] };
        }
        if (lineCarries(lineIdx, 'deep-pen')) deepPenWins++;
      } else {
        line.net = 0;
        outcome = 'push';
        if (tally) tally.pushes++;
      }
      line.phase = 'done';
      net += line.net;
      emit({ kind: 'line-settled', line: lineIdx, net: line.net, outcome, promo: ledger });
    }
  }
  if (dealerSideActive) settleSideBets('dealer', false, dealerBust);
  return finish(lines.length);
}

// ---------------------------------------------------------------------------

/** Split legality: pair, not doubled, under resplitMax, aces honor rsa on a resplit. */
function canSplit(line: Line, lines: Line[], rules: Ruleset): boolean {
  if (line.cards.length !== 2) return false;
  if (line.doubled) return false;
  if (!isSplitPair(line.cards)) return false;
  if (lines.length >= rules.resplitMax) return false;
  const pairValue = cardValue(line.cards[0]!);
  if (pairValue === 11 && line.fromSplit && !rules.rsa) return false;
  return true;
}

/** Pop the pair's second card into a child line; both lines carry fromSplit/splitAces and the pair's value. */
function splitLine(line: Line, lines: Line[], betUnits: number): void {
  const c2 = line.cards.pop()!;
  const pairValue = cardValue(line.cards[0]!);
  const child = newLine(betUnits);
  child.cards.push(c2);
  child.fromSplit = true;
  child.splitAces = pairValue === 11;
  child.splitValue = pairValue;
  line.fromSplit = true;
  line.splitAces = pairValue === 11;
  line.splitValue = pairValue;
  line.natural = false;
  lines.push(child);
}

/** Double-range legality ('any' | '9-11' | '10-11'; restricted ranges are hard totals only). */
function doubleOnOk(rules: Ruleset, ht: { total: number; soft: boolean }): boolean {
  if (rules.doubleOn === 'any') return true;
  if (ht.soft) return false;
  if (rules.doubleOn === '9-11') return ht.total >= 9 && ht.total <= 11;
  return ht.total >= 10 && ht.total <= 11; // '10-11'
}

/** Redouble legality: a Sp21 redoubling game, already doubled, under the 1 + redoubleMax doubles cap. */
function canRedouble(line: Line, rules: Ruleset): boolean {
  return rules.redoubleMax > 0 && line.doubles >= 1 && line.doubles < 1 + rules.redoubleMax;
}

/** Assemble the PlayerView for a line, computing every legality flag and the live count values. */
function buildView(line: Line, lines: Line[], up: number, upVal: number, rules: Ruleset, shoe: Shoe, canMulligan = false, mulliganOffer = false): PlayerView {
  const ht = handTotal(line.cards);
  const cardCount = line.cards.length;
  const canDbl =
    !line.doubled &&
    (cardCount === 2 || (rules.doubleAnyNumberOfCards && ht.total < 21)) &&
    (line.fromSplit ? rules.das : true) &&
    (line.splitAces ? rules.hitSplitAces : true) &&
    doubleOnOk(rules, ht);
  return {
    ruleset: rules,
    line: lines.indexOf(line),
    cards: line.cards.slice(),
    total: ht.total,
    soft: ht.soft,
    cardCount,
    doubled: line.doubled,
    doubles: line.doubles,
    fromSplit: line.fromSplit,
    splitOf: line.splitValue || (line.splitAces ? 11 : 0),
    upcard: up,
    up: upVal,
    canDouble: canDbl,
    canRedouble: canRedouble(line, rules),
    canSplit: canSplit(line, lines, rules),
    canSurrender: rules.surrender && !line.fromSplit && cardCount === 2 && !line.doubled,
    canRescue: rules.rescue && line.doubled,
    canMulligan: canMulligan || mulliganOffer,
    mulliganOffer,
    tc: shoe.count.trueCount(),
    rawTc: shoe.count.rawTrueCount(),
    runningCount: shoe.count.runningCount(),
    decksRemaining: shoe.count.decksRemaining(),
  };
}

/** Force an illegal action to its standard fallback (D→H, P→S, R→H, M→S, doubled hands → RESCUE/REDOUBLE/S). Exported for the heat auditor: the pit reads the clamped act, not the wish (E22). */
export function clampAction(action: Action, view: PlayerView): Action {
  if (view.doubled) {
    if (action === 'RESCUE' && view.canRescue) return 'RESCUE';
    if (action === 'REDOUBLE' && view.canRedouble) return 'REDOUBLE';
    return 'S';
  }
  if (action === 'D' && !view.canDouble) return 'H';
  if (action === 'P' && !view.canSplit) return 'S';
  if (action === 'R' && !view.canSurrender) return 'H';
  if (action === 'M' && !view.canMulligan) return 'S';
  if (action === 'RESCUE') return 'S';
  return action;
}
