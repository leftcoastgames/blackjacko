/**
 * The take compiler — a declarative hand recipe becomes the exact card queue
 * the ScriptedShoe deals, in the resolver's deal order, validated at compile
 * time against the real ruleset's walks, laws, and traps.
 */

import {
  RANK_IDX,
  SPADES,
  HEARTS,
  DIAMONDS,
  CLUBS,
  makeCard,
  cardName,
  cardFaceValue,
  isTenValue,
} from "../core/card.ts";
import { handTotal, isNatural } from "../core/hand.ts";
import type { Ruleset } from "../core/rules.ts";
import { COREYS_DEFAULT, rulesetOf } from "../ui/table/table.ts";
import { WILDCARD, type Take, type TakeAction } from "./take.ts";

/** One dealt card's plan: its slot in the round's deal order, its byte, and the token that named it. */
export interface SlotPlan {
  role: "burn" | "p1" | "up" | "p2" | "hole" | "draw" | "dealerHit";
  /** the pinned byte, or WILDCARD for a don't-care slot */
  card: number;
  /** the token that named the card — "?" for wildcards */
  token: string;
}

/** One compiled hand: the slots, the walk's facts, and the predicted outcome. */
export interface PlannedHand {
  index: number;
  /** the cue bar's / dry-run's label — the take's label or "13 v 10 — D" */
  label: string;
  /** the hand's slots in resolver deal order (burn first when the table burns) */
  slots: SlotPlan[];
  /** the player total the compiler predicted at each decision, in prompt order */
  decisionTotals: number[];
  /** the player's final total (21 for a natural) */
  playerFinal: number;
  /** the dealer's final total (only meaningful when dealerPlays) */
  dealerFinal: number;
  /** the predicted line-settled outcome; null when the line never stands (natural/bust) */
  outcome: "blackjack" | "twenty-one" | "win" | "lose" | "push" | null;
  /** whether the dealer plays out (a standing line exists) */
  dealerPlays: boolean;
  /** the hand buys insurance (an ace-up script — the hedge is part of the bit) */
  insurance: boolean;
}

/** A per-hand count stage: when the script serves queue slot `slot`, restage the shoe so the hand's first decision prompt reads exactly `tc` floored. `exposed` are the hand's p1/up/p2 bytes — the cards visible at that prompt. */
export interface StagePlan {
  slot: number;
  tc: number;
  exposed: number[];
}

/** A compiled take: the flat scripted queue, the per-hand plans, the count stages, the derived ruleset. */
export interface CompiledTake {
  take: Take;
  ruleset: Ruleset;
  /** every hand's slots flattened — the ScriptedShoe consumes it one deal() at a time */
  queue: number[];
  hands: PlannedHand[];
  /** the per-hand count stages, in queue order — the director serves them to the shoe */
  stages: StagePlan[];
  /** the take's own notes: the count trajectory is the dry-run's job, this is the compile's */
  notes: string[];
}

/** A parsed card token: a wildcard, a pinned byte, or a bare rank awaiting a suit. */
interface ParsedToken {
  kind: "wild" | "card" | "rank";
  card?: number;
  rank?: number;
  token: string;
}

const RANK_TOKENS: Record<string, number> = {
  A: RANK_IDX.ace,
  J: RANK_IDX.jack,
  Q: RANK_IDX.queen,
  K: RANK_IDX.king,
};
for (let r = 2; r <= 10; r++) RANK_TOKENS[String(r)] = r - 1;
const SUIT_TOKENS: Record<string, number> = { S: SPADES, H: HEARTS, D: DIAMONDS, C: CLUBS };

/** Parse one card token: "?", a full card ("10H"), or a bare rank ("6"). Throws on garbage. */
export function parseToken(raw: string): ParsedToken {
  const token = raw.trim().toUpperCase();
  if (token === "?" || token === "*") return { kind: "wild", token };
  const m = /^(10|[2-9AJQK])([SHDC])?$/.exec(token);
  if (!m) throw new Error(`[studio] bad card token "${raw}" — use "10H", "AS", a bare rank like "6", or "?"`);
  const rank = RANK_TOKENS[m[1] as string];
  const suitTok = m[2] as string | undefined;
  if (suitTok === undefined) return { kind: "rank", rank, token };
  return { kind: "card", card: makeCard(rank, SUIT_TOKENS[suitTok] as number), token };
}

/** Parse "6S+5H" into its two tokens. */
export function parsePair(raw: string): [ParsedToken, ParsedToken] {
  const parts = raw.split("+").map((p) => p.trim()).filter((p) => p.length > 0);
  if (parts.length !== 2) throw new Error(`[studio] player hand "${raw}" must be two tokens joined by "+", e.g. "6S+5H"`);
  return [parseToken(parts[0] as string), parseToken(parts[1] as string)];
}

/** A suit per bare rank, cycling S→H→D→C across the whole take — deterministic and collision-light. */
class SuitAllocator {
  private next = new Map<number, number>();

  /** The next suit for the rank, cycling S→H→D→C. */
  alloc(rank: number): number {
    const suit = (this.next.get(rank) ?? 0) % 4;
    this.next.set(rank, (this.next.get(rank) ?? 0) + 1);
    return suit;
  }
}

/** Resolve a token to a byte now, allocating a suit for bare ranks. */
function resolve(tok: ParsedToken, suits: SuitAllocator): number {
  if (tok.kind === "wild") return WILDCARD;
  if (tok.kind === "card") return tok.card as number;
  return makeCard(tok.rank as number, suits.alloc(tok.rank as number));
}

/** The hand's auto label when the take does not name one: "13 v 10 — D". */
function autoLabel(playerTotal: number, upByte: number, actions: TakeAction[]): string {
  const up = isTenValue(upByte) ? (cardFaceValue(upByte) === 11 ? "A" : "10") : String(cardFaceValue(upByte));
  return `${playerTotal} v ${up} — ${actions.length > 0 ? actions.join(" ") : "natural"}`;
}

/** Compile a take: validate every hand against the live ruleset and emit the flat queue. */
export function compileTake(take: Take): CompiledTake {
  const table = { ...COREYS_DEFAULT, ...take.table };
  const rules = rulesetOf(table);
  const suits = new SuitAllocator();
  const hands: PlannedHand[] = [];
  const stages: StagePlan[] = [];
  const notes: string[] = [];
  /** the queue index of each hand's first slot — the ceremony's burn, when the table burns, deals first */
  let queueBase = rules.burn ? 1 : 0;

  for (const [index, hand] of take.hands.entries()) {
    const where = `hand ${index + 1} of "${take.id}"`;
    const slots: SlotPlan[] = [];
    const decisionTotals: number[] = [];

    // the resolver's pre-hand burn (and the ceremony's, queued separately below) — any card will do
    if (rules.burn) slots.push({ role: "burn", card: WILDCARD, token: "?" });

    const [p1Tok, p2Tok] = parsePair(hand.player);
    const openTokens: [SlotPlan["role"], ParsedToken][] = [
      ["p1", p1Tok],
      ["up", parseToken(hand.dealerUp)],
      ["p2", p2Tok],
      ["hole", parseToken(hand.dealerHole)],
    ];
    const opening: number[] = [];
    for (const [slot, tok] of openTokens) {
      const card = resolve(tok, suits);
      opening.push(card);
      slots.push({ role: slot, card, token: tok.token });
    }
    const [p1, up, p2, hole] = opening;

    // the staged count: the first three cards must be pinned — they are the ones visible at the prompt
    let stage: StagePlan | undefined;
    if (hand.tc !== undefined) {
      if (!Number.isInteger(hand.tc)) throw new Error(`[studio] ${where}: staged tc ${hand.tc} must be an integer (the HUD floors)`);
      const trio = (["p1", "up", "p2"] as const).map((role) => slots.find((s) => s.role === role) as SlotPlan);
      if (trio.some((s) => s.card === WILDCARD)) {
        throw new Error(`[studio] ${where}: a staged tc needs p1, the upcard, and p2 pinned — a wildcard slot cannot carry a count`);
      }
      const p1Idx = slots.findIndex((s) => s.role === "p1");
      stage = { slot: queueBase + p1Idx, tc: hand.tc, exposed: trio.map((s) => s.card as number) };
    }

    // the dealer-natural trap: a ten-value or ace up with a completing hole ends the hand at the peek —
    // unless the hand is an insurance bit, whose whole point is the dealer's natural
    if (isNatural([up, hole])) {
      const insured = hand.insurance === true && hand.actions.length === 0 && !isNatural([p1, p2]);
      if (!insured) {
        throw new Error(
          `[studio] ${where}: the hole card (${cardName(hole)}) gives the dealer a natural under a ${cardName(up)} up — ` +
            `the round ends at the peek and no player action is ever prompted. Pick a small hole card and complete the dealer with dealerHits` +
            `${hand.insurance === true ? ", or script a non-natural player hand with no actions for the insurance bit" : ""}.`,
        );
      }
      if (stage) stages.push(stage);
      hands.push({
        index,
        label: hand.label ?? `insurance v ${cardFaceValue(up)}`,
        slots,
        decisionTotals: [],
        playerFinal: handTotal([p1, p2]).total,
        dealerFinal: 21,
        outcome: "lose",
        dealerPlays: false,
        insurance: true,
      });
      queueBase += slots.length;
      continue;
    }

    const playerCards = [p1, p2];
    const draws = (hand.playerDraws ?? []).map((t) => parseToken(t));
    let drawIdx = 0;
    const nextDraw = (role: "draw"): number => {
      const tok = draws[drawIdx++];
      if (!tok) throw new Error(`[studio] ${where}: decision needs a playerDraws entry the script does not have`);
      const card = resolve(tok, suits);
      slots.push({ role, card, token: tok.token });
      return card;
    };

    let playerFinal = 0;
    let dealerPlays: boolean;
    let outcome: PlannedHand["outcome"] = null;

    if (isNatural(playerCards)) {
      if (hand.actions.length > 0) throw new Error(`[studio] ${where}: a natural takes no actions — the resolver settles it immediately`);
      if (stage) throw new Error(`[studio] ${where}: a natural takes no staged count — there is no decision prompt to measure it at`);
      playerFinal = 21;
      dealerPlays = false;
      outcome = "blackjack";
      if (drawIdx < draws.length) throw new Error(`[studio] ${where}: ${draws.length - drawIdx} playerDraws entries left over — a natural draws nothing`);
      hands.push({
        index,
        label: hand.label ?? `blackjack v ${cardFaceValue(up)}`,
        slots,
        decisionTotals,
        playerFinal,
        dealerFinal: handTotal([up, hole]).total,
        outcome,
        dealerPlays,
        insurance: hand.insurance === true,
      });
      queueBase += slots.length;
      continue;
    }

    // the action walk: mirror the resolver's prompt sequence, one draw per H/D
    let ended = false;
    let busted = false;
    let doubled = false;
    let doubles = 0;
    let settled21 = false; // Sp21: a drawn or doubled 21 pays on the spot — the dealer never plays
    for (const action of hand.actions) {
      if (ended) throw new Error(`[studio] ${where}: action "${action}" follows a hand that already ended`);
      const at = handTotal(playerCards);
      decisionTotals.push(at.total);
      if (action === "S") {
        ended = true;
        continue;
      }
      if (action === "H") {
        if (doubled) {
          throw new Error(`[studio] ${where}: a doubled hand cannot hit — the resolver's post-double decision is redouble ("D") or stand ("S")`);
        }
        playerCards.push(nextDraw("draw"));
        const t2 = handTotal(playerCards);
        playerFinal = t2.total;
        if (t2.total > 21) {
          busted = true;
          ended = true;
        } else if (rules.player21AlwaysWins && t2.total === 21) {
          settled21 = true;
          ended = true;
        } else if (t2.total === 21) {
          ended = true; // the standard game auto-stands a drawn 21
        }
        continue;
      }
      // D — the double, or (on an already-doubled line) the Spanish 21 redouble
      if (!doubled) {
        const legal =
          (playerCards.length === 2 || (rules.doubleAnyNumberOfCards && at.total < 21)) && doubleOnOk(rules, at);
        if (!legal) {
          throw new Error(
            `[studio] ${where}: scripted double on ${at.total}${at.soft ? " (soft)" : ""} with ${playerCards.length} card${playerCards.length === 1 ? "" : "s"} is not legal under doubleOn "${rules.doubleOn}"` +
              (rules.doubleAnyNumberOfCards ? "" : " (this table doubles on two cards only)"),
          );
        }
        doubled = true;
        doubles = 1;
      } else {
        if (!(rules.redoubleMax > 0 && doubles < 1 + rules.redoubleMax)) {
          throw new Error(
            `[studio] ${where}: scripted redouble #${doubles + 1} is past this table's cap (1 + redoubleMax ${rules.redoubleMax})`,
          );
        }
        doubles += 1;
      }
      playerCards.push(nextDraw("draw"));
      const t2 = handTotal(playerCards);
      playerFinal = t2.total;
      if (t2.total > 21) {
        busted = true;
        ended = true;
        continue;
      }
      if (rules.player21AlwaysWins && t2.total === 21) {
        settled21 = true;
        ended = true;
        notes.push(`${where}: the double lands on 21 — Spanish 21 pays it on the spot, even money on the doubled wager`);
        continue;
      }
      if (t2.total === 21) {
        notes.push(`${where}: the double lands on 21 — the felt marks the moment`);
      }
      // the post-double decision exists only when the resolver would re-prompt: a rescue door or another legal redouble
      const canRedoubleAgain = rules.redoubleMax > 0 && doubles < 1 + rules.redoubleMax;
      if (!rules.rescue && !canRedoubleAgain) ended = true; // no re-prompt: the line stands automatically
    }
    if (!ended) {
      throw new Error(`[studio] ${where}: the script runs out with the hand still live at ${handTotal(playerCards).total} — the resolver would keep prompting`);
    }
    if (drawIdx < draws.length) {
      throw new Error(`[studio] ${where}: ${draws.length - drawIdx} playerDraws entries left over — the actions never drew them`);
    }

    // the dealer's walk, only when a standing line exists
    dealerPlays = !busted && !settled21;
    let dealerFinal = handTotal([up, hole]).total;
    if (dealerPlays) {
      const dealerCards = [up, hole];
      const hits = (hand.dealerHits ?? []).map((t) => parseToken(t));
      let hitIdx = 0;
      let dt = handTotal(dealerCards);
      while (dt.total < 17 || (dt.total === 17 && dt.soft && !rules.s17)) {
        const tok = hits[hitIdx++];
        if (!tok) {
          throw new Error(
            `[studio] ${where}: the dealer draws past the script (up+hole ${dt.total}) — add dealerHits or pin a hole of 7+`,
          );
        }
        const card = resolve(tok, suits);
        slots.push({ role: "dealerHit", card, token: tok.token });
        dealerCards.push(card);
        dt = handTotal(dealerCards);
      }
      if (hitIdx < hits.length) {
        throw new Error(`[studio] ${where}: the dealer stands at ${dt.total} with ${hits.length - hitIdx} scripted hit(s) left over`);
      }
      dealerFinal = dt.total;
      const standing = playerFinal as number;
      // the resolver's law: any dealer bust pays every standing line
      outcome = dealerFinal > 21 || standing > dealerFinal ? "win" : standing < dealerFinal ? "lose" : "push";
    } else {
      outcome = settled21 ? "twenty-one" : null;
      if (hand.dealerHits && hand.dealerHits.length > 0) {
        throw new Error(`[studio] ${where}: dealerHits are scripted but the hand ends busted/settled — the dealer never plays`);
      }
    }

    if (stage) stages.push(stage);
    hands.push({
      index,
      label: hand.label ?? autoLabel(handTotal(playerCards).total, up, hand.actions),
      slots,
      decisionTotals,
      playerFinal: playerFinal as number,
      dealerFinal,
      outcome,
      dealerPlays,
      insurance: hand.insurance === true,
    });
    queueBase += slots.length;
  }

  // the flat queue: the ceremony's burn first (the driver burns the fresh shoe before the first hand), then every hand's slots
  const queue: number[] = [];
  if (rules.burn) queue.push(WILDCARD);
  for (const h of hands) for (const s of h.slots) queue.push(s.card);

  return { take, ruleset: rules, queue, hands, stages, notes };
}

/** Double-range legality ('any' | '9-11' | '10-11') — the resolver's own law, mirrored for compile-time checks. */
function doubleOnOk(rules: Ruleset, ht: { total: number; soft: boolean }): boolean {
  if (rules.doubleOn === "any") return true;
  if (ht.soft) return false;
  if (rules.doubleOn === "9-11") return ht.total >= 9 && ht.total <= 11;
  return ht.total >= 10 && ht.total <= 11;
}
