/**
 * The dry-run — the take's proof pass: it boots the shoe exactly as the felt
 * does, plays every hand through the real resolver with a scripted strategy,
 * and verifies each round against the compiled plan. A PASS records clean.
 */

import { phraseFor } from "../ui/announcements.ts";
import { deriveStream } from "../core/rng.ts";
import { playRound, type RoundEvent } from "../core/resolver.ts";
import type { Strategy, Action } from "../core/strategy/view.ts";
import { SHOE_SALT } from "../config.ts";
import { COREYS_DEFAULT, rulesetOf } from "../ui/table/table.ts";
import { cardName } from "../core/card.ts";
import { compileTake, type CompiledTake } from "./compile.ts";
import { ScriptedShoe } from "./scripted-shoe.ts";
import { StudioDirector } from "./director.ts";
import type { Take } from "./take.ts";

/** One hand's dry-run evidence: the transcript, the counts, the verdict. */
export interface DryHand {
  index: number;
  label: string;
  transcript: string[];
  /** the floored TC the table showed at each decision prompt (insurance first) — the staged-count evidence */
  decisionTc: number[];
  /** the running/true count snapshot taken at the round's end */
  rc: number;
  tc: number;
  net: number;
  outcome: string;
  problems: string[];
}

/** A take's full dry-run result. */
export interface TakeReport {
  take: Take;
  compiled: CompiledTake;
  hands: DryHand[];
  /** the boot shoe's opening floored TC after the forced count (0 when unforced) */
  openingTc: number;
  ok: boolean;
  totalNet: number;
}

/** The strategy the dry-run plays with: the take's actions, one per prompt, guarded. A "D" on an already-doubled hand is the Spanish 21 redouble. */
function takeStrategy(take: Take, compiled: CompiledTake, cursor: { hand: number; action: number }, tcLog: number[][]): Strategy {
  return {
    insurance: async (view) => {
      (tcLog[cursor.hand] ??= []).push(view.tc ?? Number.NaN);
      return take.hands[cursor.hand]?.insurance ?? false;
    },
    play: async (view) => {
      const hand = take.hands[cursor.hand];
      const plan = compiled.hands[cursor.hand];
      const where = `hand ${cursor.hand + 1} of "${take.id}"`;
      if (!hand || !plan) throw new Error(`[studio] ${where}: the resolver prompted but the script is over`);
      const action = hand.actions[cursor.action];
      if (!action) throw new Error(`[studio] ${where}: prompted at ${view.total} v ${view.up} with no scripted action left`);
      (tcLog[cursor.hand] ??= []).push(view.tc ?? Number.NaN);
      cursor.action++;
      // the legality guard — clampAction would silently rewrite a mis-scripted take into a different one
      const legal =
        action === "S" ||
        (action === "H" && !view.doubled) ||
        (action === "D" && (view.doubled ? view.canRedouble : view.canDouble));
      if (!legal) {
        throw new Error(
          `[studio] ${where}: scripted "${action}" is not legal at ${view.total} v ${view.up}` +
            `${view.doubled ? " (doubled — the post-double decision is redouble or stand)" : ""} — the compile and the resolver disagree`,
        );
      }
      const expected = plan.decisionTotals[cursor.action - 1];
      if (expected !== undefined && view.total !== expected) {
        throw new Error(`[studio] ${where}: the resolver shows ${view.total} where the script predicted ${expected} — the take is misaligned`);
      }
      return (view.doubled && action === "D" ? "REDOUBLE" : action) as Action;
    },
  };
}

/** Run one take headlessly, exactly as the felt would boot it, and verify every hand. */
export async function runTake(take: Take): Promise<TakeReport> {
  const compiled = compileTake(take);
  const table = { ...COREYS_DEFAULT, ...take.table };
  const ruleset = rulesetOf(table);
  const director = new StudioDirector("?studio=1");
  director.mountTake(take);

  // the boot shoe, exactly as the felt builds it: the ceremony's makeShoe is the second derived stream
  const shoe = new ScriptedShoe(ruleset, deriveStream(take.seed, SHOE_SALT + 2 * 0x1000193), director);
  // the ceremony's law: shuffle, the player's cut (the studio's standard half), then the count
  shoe.shuffle();
  shoe.cut(Math.floor(shoe.total / 2));
  director.prepareShoe(shoe);
  const openingTc = shoe.count.trueCount();
  if (ruleset.burn) shoe.deal(); // the ceremony's fresh-shoe burn, before the first hand

  const cursor = { hand: 0, action: 0 };
  const tcLog: number[][] = [];
  const strategy = takeStrategy(take, compiled, cursor, tcLog);
  const betUnits = take.betUnits ?? table.min;
  const hands: DryHand[] = [];

  for (const plan of compiled.hands) {
    const events: RoundEvent[] = [];
    const res = await playRound({
      ruleset,
      shoe,
      strategy,
      betUnits,
      unitDollars: 1,
      events: (e) => events.push(e),
    });
    const decisionTc = tcLog[plan.index] ?? [];
    const problems = verifyHand(plan, events, res.net);
    // the staged count: the first prompt's floored TC must be the take's number, exactly
    const scriptedTc = take.hands[plan.index]?.tc;
    if (scriptedTc !== undefined && decisionTc[0] !== scriptedTc) {
      problems.push(
        `hand ${plan.index + 1}: the staged count missed — the table showed ${decisionTc[0]} at the first prompt, the take staged ${scriptedTc}`,
      );
    }
    const settled = events.find((e) => e.kind === "line-settled");
    hands.push({
      index: plan.index,
      label: plan.label,
      transcript: events.map((e) => phraseFor(e)).filter(Boolean),
      decisionTc,
      rc: shoe.count.runningCount(),
      tc: shoe.count.trueCount(),
      net: res.net,
      outcome: settled && settled.kind === "line-settled" ? settled.outcome : "—",
      problems,
    });
    cursor.hand++;
    cursor.action = 0;
  }

  const ok = hands.every((h) => h.problems.length === 0);
  return { take, compiled, hands, openingTc, ok, totalNet: hands.reduce((a, h) => a + h.net, 0) };
}

/** Verify one played round against its compiled plan; returns the problems (empty = clean). */
function verifyHand(
  plan: CompiledTake["hands"][number],
  events: RoundEvent[],
  net: number,
): string[] {
  const where = `hand ${plan.index + 1}`;
  const problems: string[] = [];
  const dealt = events.filter((e): e is Extract<RoundEvent, { kind: "card" }> => e.kind === "card");

  const initial = dealt.filter((e) => e.to === "player" && e.role === "initial").map((e) => e.card ?? -1);
  const wantInitial = plan.slots.filter((s) => s.role === "p1" || s.role === "p2").map((s) => s.card);
  if (initial.length !== wantInitial.length || initial.some((c, i) => c !== wantInitial[i])) {
    problems.push(`${where}: player cards [${initial.map(cardName).join(", ")}] — script pinned [${wantInitial.map(cardName).join(", ")}]`);
  }

  const up = dealt.find((e) => e.to === "dealer" && e.role === "up")?.card;
  const wantUp = plan.slots.find((s) => s.role === "up")?.card;
  if (up !== wantUp) problems.push(`${where}: dealer up ${up === undefined ? "—" : cardName(up)} — script pinned ${wantUp === undefined ? "—" : cardName(wantUp)}`);

  const hole = events.find((e) => e.kind === "hole-revealed")?.card;
  const wantHole = plan.slots.find((s) => s.role === "hole")?.card;
  if (hole !== wantHole) problems.push(`${where}: dealer hole ${hole === undefined ? "—" : cardName(hole)} — script pinned ${wantHole === undefined ? "—" : cardName(wantHole)}`);

  const playerDraws = dealt.filter((e) => e.to === "player" && (e.role === "hit" || e.role === "double")).map((e) => e.card ?? -1);
  const wantDraws = plan.slots.filter((s) => s.role === "draw").map((s) => s.card);
  if (playerDraws.length !== wantDraws.length || playerDraws.some((c, i) => c !== wantDraws[i])) {
    problems.push(`${where}: player draws [${playerDraws.map(cardName).join(", ")}] — script pinned [${wantDraws.map(cardName).join(", ")}]`);
  }

  const dealerHits = dealt.filter((e) => e.to === "dealer" && e.role === "hit").map((e) => e.card ?? -1);
  const wantHits = plan.slots.filter((s) => s.role === "dealerHit").map((s) => s.card);
  if (dealerHits.length !== wantHits.length || dealerHits.some((c, i) => c !== wantHits[i])) {
    problems.push(`${where}: dealer hits [${dealerHits.map(cardName).join(", ")}] — script pinned [${wantHits.map(cardName).join(", ")}]`);
  }

  // the outcome check: the line-settled verdict must be the compile's prediction
  const settled = events.find((e) => e.kind === "line-settled");
  if (settled && settled.kind === "line-settled") {
    if (plan.outcome !== null && settled.outcome !== plan.outcome) {
      problems.push(`${where}: settled "${settled.outcome}" — script predicted "${plan.outcome}"`);
    }
    if (plan.outcome === null && settled.outcome !== "blackjack" && settled.outcome !== "bust" && settled.outcome !== "surrender") {
      problems.push(`${where}: settled "${settled.outcome}" — script predicted no standing line`);
    }
    if (plan.outcome === "blackjack" && settled.outcome !== "blackjack") {
      problems.push(`${where}: settled "${settled.outcome}" — script predicted a natural`);
    }
  } else {
    problems.push(`${where}: the round never settled`);
  }

  // the money check: naturals pay bjPayout, everything else even money — the resolver owns the math,
  // the take only asserts the sign the plan promised
  if (plan.outcome === "blackjack" && net <= 0) problems.push(`${where}: a natural settled at ${net}`);
  if (plan.outcome === "twenty-one" && net <= 0) problems.push(`${where}: a Spanish 21 settled at ${net}`);
  if (plan.outcome === "win" && net <= 0) problems.push(`${where}: a win settled at ${net}`);
  if (plan.outcome === "lose" && !plan.insurance && net >= 0) problems.push(`${where}: a loss settled at ${net}`);
  if (plan.outcome === "push" && net !== 0) problems.push(`${where}: a push settled at ${net}`);
  // the insured natural: the hedge is the bit — taken, paid at 2:1, and the round washes to exactly zero
  if (plan.insurance) {
    const taken = events.find((e) => e.kind === "insurance-taken");
    const paid = events.find((e) => e.kind === "insurance-settled");
    if (!taken) problems.push(`${where}: insurance was scripted but never taken`);
    if (!paid || paid.kind !== "insurance-settled" || !paid.won) problems.push(`${where}: the insured natural never paid the hedge`);
    if (net !== 0) problems.push(`${where}: the insured natural settled at ${net} — the hedge must wash to zero`);
  }
  return problems;
}
