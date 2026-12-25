import { describe, it, expect } from 'vitest';
import { blackjackRuleset } from '../src/core/rules.ts';
import { newTally, playRound, type RewindCheckpoint, type RoundEvent } from '../src/core/resolver.ts';
import { SideBetTally } from '../src/core/sidebets.ts';
import { makeCard, A, TWO, THREE, FIVE, SIX, SEVEN, EIGHT, NINE, TEN, K, SPADES, HEARTS, DIAMONDS, CLUBS } from '../src/core/card.ts';
import { frontLoad, makeShoe } from './helpers.ts';
import type { Action, Strategy } from '../src/core/strategy/view.ts';
import type { PromoChip } from '../src/core/promos.ts';
import type { SideBetOutcome } from '../src/core/sidebets.ts';

const c = (r: number, s: number): number => makeCard(r, s);

const mull = (uses: 1 | 2): PromoChip[] => [{ denom: 25, id: uses === 1 ? 'mulligan-1' : 'mulligan-2' }];

/** The scripted human: insurance answers ride their own flag, play answers walk the queue in order. */
const script = (plays: Action[], insurance = false): Strategy => {
  let i = 0;
  return { insurance: () => insurance, play: () => plays[i++] ?? 'S' };
};

/** A one-shot intent: the first gate consumes the press, later gates see nothing. */
const oneIntent = (): (() => boolean) => intentAt(1);

/** An intent that fires at the Nth open-window gate — the earlier gates pass untouched. */
const intentAt = (n: number): (() => boolean) => {
  let seen = 0;
  return () => {
    seen++;
    return seen === n;
  };
};

interface Capture {
  events: RoundEvent[];
  checkpoints: RewindCheckpoint[];
  net: number;
  tally: ReturnType<typeof newTally> | undefined;
}

async function run(deal: number[], strategy: Strategy, promos: PromoChip[] | undefined, opts?: { takeRewind?: () => boolean; insurance?: boolean; tally?: boolean }): Promise<Capture> {
  const rules = blackjackRuleset({ decks: 6 });
  const shoe = makeShoe(rules, 42);
  frontLoad(shoe, deal);
  const events: RoundEvent[] = [];
  const checkpoints: RewindCheckpoint[] = [];
  const tally = opts?.tally ? newTally() : undefined;
  const result = await playRound({
    ruleset: rules,
    shoe,
    strategy,
    betUnits: 1,
    unitDollars: 25,
    events: (e) => events.push(e),
    promos: promos ? { lines: [promos], field: [], lostLastHand: false } : undefined,
    checkpointSink: (cp) => checkpoints.push(cp),
    takeRewind: opts?.takeRewind,
    tally,
  });
  return { events, checkpoints, net: result.net, tally };
}

const windows = (events: RoundEvent[]): Extract<RoundEvent, { kind: 'mulligan-window' }>[] =>
  events.filter((e): e is Extract<RoundEvent, { kind: 'mulligan-window' }> => e.kind === 'mulligan-window');
const rewinds = (events: RoundEvent[]): Extract<RoundEvent, { kind: 'rewind' }>[] =>
  events.filter((e): e is Extract<RoundEvent, { kind: 'rewind' }> => e.kind === 'rewind');
const decisions = (events: RoundEvent[]): Extract<RoundEvent, { kind: 'decision' }>[] =>
  events.filter((e): e is Extract<RoundEvent, { kind: 'decision' }> => e.kind === 'decision');

describe('the mulligan window (the standing-window rework, slice 2: the rewind core)', () => {
  it('the window opens at the first answered enabled decision — the anchor commits with the pre-answer state', async () => {
    // K+9 v 5: no insurance, no peek, one stand decision
    const { events, checkpoints } = await run(
      [c(K, SPADES), c(FIVE, DIAMONDS), c(NINE, HEARTS), c(SIX, CLUBS)],
      script(['S']),
      mull(1),
    );
    const w = windows(events);
    expect(w).toHaveLength(1); // one open, no close — the window survives the dealer phase (spec §3)
    expect(w[0]).toMatchObject({ open: true, line: 0 });
    expect(checkpoints).toHaveLength(1);
    const cp = checkpoints[0]!;
    expect(cp.site).toBe('main');
    expect(cp.idx).toBe(0);
    expect(cp.usesAtCut).toBe(1);
    expect(cp.lines[0]?.cards).toHaveLength(2);
    expect(cp.net).toBe(0); // pre-answer: nothing has settled
    expect(cp.preSettled).toBe(false);
    expect(cp.initialSettled).toBe(true); // the initial side settle ran before the first decision
    expect(cp.holeExposed).toBe(false);
    const decisionAt = events.findIndex((e) => e.kind === 'decision');
    expect(cp.eventCursor).toBeLessThan(decisionAt);
    expect(events[cp.eventCursor]?.kind).toBe('mulligan-window'); // the cursor's first event is the window's own open
  });

  it('the insurance prompt cuts its own checkpoint — ace up anchors before the peek', async () => {
    const { events, checkpoints } = await run(
      [c(TEN, SPADES), c(A, SPADES), c(SIX, HEARTS), c(FIVE, CLUBS), c(TWO, DIAMONDS)],
      script(['S'], false),
      mull(1),
    );
    expect(checkpoints[0]?.site).toBe('insurance');
    expect(checkpoints[1]?.site).toBe('main');
    const w = windows(events);
    expect(w.filter((e) => e.open)).toHaveLength(2); // the insurance commit, then the main decision's re-commit
    expect(w.filter((e) => !e.open)).toHaveLength(0);
  });

  describe('the rewind core (slice 2)', () => {
    it('the M press rewinds to the anchor — the re-prompt offers the changed choice', async () => {
      // 8+8 v six: H draws the deuce (18), M rewinds the hit, the re-choice stands on 16
      const { events } = await run(
        [c(EIGHT, SPADES), c(FIVE, DIAMONDS), c(EIGHT, HEARTS), c(SIX, CLUBS), c(TWO, CLUBS)],
        script(['H', 'M', 'S']),
        mull(1),
      );
      expect(decisions(events).map((d) => d.action)).toEqual(['H', 'S']); // the M is a command, not a decision
      expect(rewinds(events)).toHaveLength(1);
      expect(rewinds(events)[0]?.line).toBe(0);
      const w = windows(events);
      expect(w.filter((e) => !e.open)).toHaveLength(1); // the last use spent — the button dies
    });

    it('a queued press during the dealer phase unwinds and re-asks the stand', async () => {
      // K+9 v six: stand, the dealer draws, the press rewinds, the re-choice hits instead
      const { events } = await run(
        [c(K, SPADES), c(FIVE, DIAMONDS), c(NINE, HEARTS), c(SIX, CLUBS), c(TWO, CLUBS), c(NINE, CLUBS)],
        script(['S', 'H']),
        mull(1),
        { takeRewind: oneIntent() },
      );
      expect(decisions(events).map((d) => d.action)).toEqual(['S', 'H']); // the stand re-asked — the player changed the choice
      expect(rewinds(events)).toHaveLength(1);
      expect(rewinds(events)[0]?.line).toBe(0);
      const dealerDraws = events.filter((e) => e.kind === 'card' && e.to === 'dealer' && e.role === 'hit');
      expect(dealerDraws.length).toBeGreaterThanOrEqual(1); // the dealer replayed on fresh cards
    });

    it('a mid-window bust un-books — the tally and the net restore, the re-choice stands', async () => {
      // 8+8 split: line 0 draws the seven (15), hits the king (25, bust — booked), line 1's gate rewinds
      const deal = [
        c(EIGHT, SPADES), c(FIVE, DIAMONDS), c(EIGHT, HEARTS), c(SIX, CLUBS),
        c(SEVEN, SPADES), c(K, HEARTS), // line 0's split card, then the busting hit
        c(THREE, HEARTS), // line 1's split card
      ];
      const { events, tally } = await run(
        deal,
        script(['P', 'H', 'S', 'S']),
        mull(1),
        { takeRewind: intentAt(2), tally: true }, // the first open gate (post-split) passes; the second (line 1, after the bust) rewinds
      );
      expect(rewinds(events)).toHaveLength(1);
      expect(tally?.busts).toBe(0); // the bust un-booked — the stat book rewinds with the table
      expect(decisions(events).map((d) => d.action)).toEqual(['P', 'H', 'S', 'S']); // the busting hit re-asked, the re-choice stood
    });

    it('the insurance anchor rewinds — the hedge re-asks and the refund restores', async () => {
      // K+6 v ace: insurance taken, the peek clean, the press rewinds to the hedge — declined this time
      const rules = blackjackRuleset({ decks: 6 });
      const shoe = makeShoe(rules, 42);
      frontLoad(shoe, [c(K, SPADES), c(A, SPADES), c(SIX, HEARTS), c(FIVE, CLUBS), c(TWO, DIAMONDS)]);
      const events: RoundEvent[] = [];
      const checkpoints: RewindCheckpoint[] = [];
      let fired = false;
      let insurance = true; // the first ask takes the hedge; the re-ask declines
      await playRound({
        ruleset: rules,
        shoe,
        strategy: { insurance: () => { const v = insurance; insurance = false; return v; }, play: () => 'S' }, // the first ask takes the hedge; the re-ask declines
        betUnits: 1,
        unitDollars: 25,
        events: (e) => events.push(e),
        promos: { lines: [mull(1)], field: [], lostLastHand: false },
        checkpointSink: (cp) => checkpoints.push(cp),
        takeRewind: () => {
          if (fired) return false;
          fired = true;
          return true;
        },
      });
      expect(rewinds(events)).toHaveLength(1);
      expect(events.filter((e) => e.kind === 'insurance-offered')).toHaveLength(2); // the hedge re-asked
      expect(events.filter((e) => e.kind === 'insurance-taken')).toHaveLength(1); // the re-ask declined — the take never re-books
      expect(checkpoints[0]?.site).toBe('insurance');
    });

    it('the replay re-reveals the hole without double-counting it', async () => {
      // K+9 v six: stand, the hole revealed at the dealer turn, the press rewinds mid-draw
      const rules = blackjackRuleset({ decks: 6 });
      const shoe = makeShoe(rules, 42);
      frontLoad(shoe, [c(K, SPADES), c(FIVE, DIAMONDS), c(NINE, HEARTS), c(SIX, CLUBS), c(TWO, CLUBS)]);
      const hole = c(SIX, CLUBS);
      const exposures: number[] = [];
      const expose = shoe.count.expose.bind(shoe.count);
      shoe.count.expose = (...cards: number[]) => {
        exposures.push(...cards);
        expose(...cards);
      };
      const events: RoundEvent[] = [];
      let fired = false;
      await playRound({
        ruleset: rules,
        shoe,
        strategy: script(['S', 'S']),
        betUnits: 1,
        unitDollars: 25,
        events: (e) => events.push(e),
        promos: { lines: [mull(1)], field: [], lostLastHand: false },
        takeRewind: () => {
          if (fired) return false;
          fired = true;
          return true;
        },
      });
      expect(events.filter((e) => e.kind === 'hole-revealed').length).toBe(2); // the original and the replay's reveal
      expect(exposures.filter((x) => x === hole).length).toBe(1); // the count exposed the hole exactly once — the knowledge law
    });

    it('the chain rewinds — mulligan II presses twice, each re-prompt re-anchors', async () => {
      // 8+8 v six: H the deuce (18), M rewind, H the trey (19), M rewind, S stands on 16
      const { events } = await run(
        [c(EIGHT, SPADES), c(FIVE, DIAMONDS), c(EIGHT, HEARTS), c(SIX, CLUBS), c(TWO, CLUBS), c(THREE, CLUBS)],
        script(['H', 'M', 'H', 'M', 'S']),
        mull(2),
      );
      expect(rewinds(events)).toHaveLength(2); // both uses spent — the chain held
      expect(decisions(events).map((d) => d.action)).toEqual(['H', 'H', 'S']);
      const w = windows(events);
      expect(w.filter((e) => !e.open)).toHaveLength(1); // the second spend killed the button once
    });

    it('the distance law — two cardless decisions after the spend close the window', async () => {
      // 8+8 v six: stand (the anchor), the dealer-phase press rewinds (the spend kills the use),
      // the split is cardless decision one, line 0's stand is cardless decision two — the close
      const { events, checkpoints } = await run(
        [c(EIGHT, SPADES), c(FIVE, DIAMONDS), c(EIGHT, HEARTS), c(SIX, CLUBS), c(TWO, HEARTS), c(THREE, SPADES)],
        script(['S', 'P', 'S', 'S']),
        mull(1),
        { takeRewind: oneIntent() },
      );
      expect(rewinds(events)).toHaveLength(1);
      expect(checkpoints).toHaveLength(1); // no re-cut — the use ran dry at the first cardless decision
      const w = windows(events);
      expect(w.filter((e) => e.open)).toHaveLength(1);
      expect(w.filter((e) => !e.open)).toHaveLength(2); // the spend's close, then the distance's close
    });

    it('no anchor yet — the first decision\u2019s M clamps to stand, nothing rewinds', async () => {
      const { events } = await run(
        [c(K, SPADES), c(FIVE, DIAMONDS), c(NINE, HEARTS), c(SIX, CLUBS)],
        script(['M']),
        mull(1),
      );
      expect(rewinds(events)).toHaveLength(0); // nothing to rewind — the clamp's law
      expect(decisions(events).map((d) => d.action)).toEqual(['S']); // the refused mulligan stands
    });

    it('no staked chip — the window never speaks and the round plays untouched', async () => {
      const { events, checkpoints } = await run(
        [c(K, SPADES), c(FIVE, DIAMONDS), c(NINE, HEARTS), c(SIX, CLUBS)],
        script(['S']),
        undefined,
      );
      expect(events.filter((e) => e.kind === 'mulligan-window')).toHaveLength(0);
      expect(checkpoints).toHaveLength(0);
    });
  });

  describe('the post-finish resume (slice 3)', () => {
    /** Run a round to completion, capturing every committed anchor — the caller resumes from the last. */
    const complete = async (deal: number[], plays: Action[], promos: PromoChip[] | undefined, opts?: { sideBets?: boolean }) => {
      const rules = blackjackRuleset({ decks: 6 });
      const shoe = makeShoe(rules, 42);
      frontLoad(shoe, deal);
      const events: RoundEvent[] = [];
      const checkpoints: RewindCheckpoint[] = [];
      const ledgerJournal: SideBetOutcome[] = [];
      const ledger = new SideBetTally();
      const result = await playRound({
        ruleset: rules,
        shoe,
        strategy: script(plays),
        betUnits: 1,
        unitDollars: 25,
        sideBets: opts?.sideBets ? [{ bet: 'buster', stake: 1 }] : undefined,
        ledgerJournal,
        sideLedger: opts?.sideBets ? ledger : undefined,
        events: (e) => events.push(e),
        promos: promos ? { lines: [promos], field: [], lostLastHand: false } : undefined,
        checkpointSink: (cp) => checkpoints.push(cp),
      });
      return { rules, shoe, events, checkpoints, result, ledgerJournal, ledger };
    };

    /** The bet-door press, headless: the same shoe and journal, the anchor re-entered. The resumed call's re-commits land in `sink`. */
    const resumeFrom = async (round: Awaited<ReturnType<typeof complete>>, cp: RewindCheckpoint, plays: Action[], sink?: (cp: RewindCheckpoint) => void): Promise<{ events: RoundEvent[]; net: number }> => {
      const events: RoundEvent[] = [];
      const result = await playRound({
        ruleset: round.rules,
        shoe: round.shoe,
        strategy: script(plays),
        betUnits: cp.betUnits,
        unitDollars: 25,
        sideBets: cp.sideWagers.length > 0 ? cp.sideWagers : undefined,
        promos: cp.promosSnap,
        ledgerJournal: round.ledgerJournal,
        sideLedger: round.ledger,
        checkpointSink: sink ?? (() => {}),
        events: (e) => events.push(e),
      }, { checkpoint: cp });
      return { events, net: result.net };
    };

    it('the post-finish resume re-enters at the anchor — the tray re-lives the cards and re-discards exactly once', async () => {
      // K+9 v six: stand, the dealer busts — the round finishes; the resume changes the choice to a hit
      const deal = [c(K, SPADES), c(FIVE, DIAMONDS), c(NINE, HEARTS), c(SIX, CLUBS), c(TWO, CLUBS), c(NINE, CLUBS)];
      const round1 = await complete(deal, ['S'], mull(1));
      const cp = round1.checkpoints.at(-1)!;
      const discardsAfterRound1 = round1.shoe.discards.length;
      const { events: events2 } = await resumeFrom(round1, cp, ['H', 'S']);
      expect(events2[0]?.kind).toBe('rewind');
      expect(decisions(events2)[0]?.action).toBe('H'); // the stand re-asked — the changed choice landed
      expect(events2.filter((e) => e.kind === 'hole-revealed')).toHaveLength(1); // the replay's reveal — the count exposed the hole once (the seams law)
      const r2Hits = events2.filter((e) => e.kind === 'card' && e.role === 'hit').length;
      const r2DealerDraws = events2.filter((e) => e.kind === 'card' && e.to === 'dealer' && e.role === 'hit').length;
      expect(round1.shoe.discards.length).toBe(discardsAfterRound1 + r2Hits + r2DealerDraws); // the anchor's cards re-discarded exactly once — the tray kept the window's
    });

    it('the resume retracts the window\u2019s ledger adds — the replay re-settles fresh, never twice', async () => {
      const deal = [c(K, SPADES), c(FIVE, DIAMONDS), c(NINE, HEARTS), c(SIX, CLUBS), c(TWO, CLUBS), c(NINE, CLUBS)];
      const round1 = await complete(deal, ['S'], mull(1), { sideBets: true });
      expect(round1.ledger.rounds('buster')).toBe(1); // the dealer-group settle booked
      const cp = round1.checkpoints.at(-1)!;
      await resumeFrom(round1, cp, ['S']);
      expect(round1.ledger.rounds('buster')).toBe(1); // retracted at the resume, re-settled by the replay — never twice
    });

    it('the chip-loss survival — a lost round\u2019s staked mulligan still rewinds on the resume', async () => {
      // T+6 v nine: the stand loses — the felt sweeps the chip; the stake-time snapshot keeps the uses
      const deal = [c(TEN, SPADES), c(NINE, HEARTS), c(SIX, DIAMONDS), c(TEN, HEARTS)];
      const round1 = await complete(deal, ['S'], mull(1));
      const cp = round1.checkpoints.at(-1)!;
      const { events: events2 } = await resumeFrom(round1, cp, ['M', 'S']);
      expect(rewinds(events2)).toHaveLength(1); // the lost chip's use still spent — the survival law
    });

    it('the chain holds across resumes — mulligan II presses again after the first re-entry', async () => {
      const deal = [c(K, SPADES), c(FIVE, DIAMONDS), c(NINE, HEARTS), c(SIX, CLUBS)];
      const round1 = await complete(deal, ['S'], mull(2));
      const cp1 = round1.checkpoints.at(-1)!;
      const { events: events2 } = await resumeFrom(round1, cp1, ['S'], (c) => round1.checkpoints.push(c)); // the first bet-door press — the restore's rewind, the re-choice stands
      expect(rewinds(events2)).toHaveLength(1);
      const cp2 = round1.checkpoints.at(-1)!; // the re-committed anchor — the sink's latest
      expect(cp2).not.toBe(cp1); // the re-commit advanced the anchor
      const { events: events3 } = await resumeFrom(round1, cp2, ['S']); // the second bet-door press
      expect(rewinds(events3)).toHaveLength(1); // the chain held — two resumes, two spends
    });
  });
});

