/**
 * The announcement map — every RoundEvent kind phrased for speech and
 * captions (spec E8: one string, two sinks). The Record types over the event
 * and outcome unions make a missed kind a compile error.
 */
import type { Action, PlayerView } from "../core/strategy/view.ts";
import type { LineOutcome, RoundEvent } from "../core/resolver.ts";

const RANK_WORDS = ["ace", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "jack", "queen", "king"];
const SUIT_WORDS = ["spades", "hearts", "diamonds", "clubs"];
const ACTION_WORDS: Record<Action, string> = {
  H: "hit",
  S: "stand",
  D: "double down",
  P: "split",
  R: "surrender",
  RESCUE: "rescue the doubled hand",
  REDOUBLE: "redouble",
};
const OUTCOME_WORDS: Record<LineOutcome, string> = {
  blackjack: "blackjack",
  "twenty-one": "twenty-one, automatic win",
  "super-bonus": "super bonus",
  win: "win",
  lose: "loss",
  push: "push",
  bust: "bust",
  surrender: "surrender",
  rescue: "rescued",
};

/** Speak a card byte as words: "ace of spades". */
export function speakCard(card: number): string {
  return `${RANK_WORDS[card >> 2]} of ${SUIT_WORDS[card & 3]}`;
}

/** The aggregate split-settlement line — the run's hands pay in one beat and speak as one sentence (ruled 2026-10-29). */
export function splitSettlePhrase(events: Extract<RoundEvent, { kind: "line-settled" }>[]): string {
  const won = events.filter((e) => e.net > 0).length;
  const lost = events.filter((e) => e.net < 0).length;
  const pushed = events.length - won - lost;
  const word = (n: number): string => (["zero", "one", "two", "three", "four"] as const)[n] ?? String(n);
  if (lost === 0 && pushed === 0) {
    const hands = events.length === 2 ? "both split hands" : `${word(events.length)} split hands`;
    return `You won ${hands}.`;
  }
  if (won === 0 && pushed === 0) return "You lost all your split hands.";
  let line = `You won ${word(won)} split hand${won === 1 ? "" : "s"}`;
  if (lost > 0) line += ` and lost ${word(lost)}`;
  if (pushed > 0) line += `, ${word(pushed)} pushed`;
  return `${line}.`;
}

/** The Sp21 bonus pay lines, spoken — the celebration and the caption name the same rule (Y3). */
const BONUS_WORDS: Record<string, string> = {
  "cards5": "five-card twenty-one, pays three to two",
  "cards6": "six-card twenty-one, pays two to one",
  "cards7": "seven-card twenty-one, pays three to one",
  "678-mixed": "six-seven-eight, mixed suits, pays three to two",
  "678-suited": "suited six-seven-eight, pays two to one",
  "678-spades": "six-seven-eight in spades, pays three to one",
  "777-mixed": "seven-seven-seven, mixed suits, pays three to two",
  "777-suited": "suited seven-seven-seven, pays two to one",
  "777-spades": "seven-seven-seven in spades, pays three to one",
};

/** Phrase a RoundEvent for speech and captions; never empty for a known kind. */
export function phraseFor(e: RoundEvent): string {
  switch (e.kind) {
    case "round-start":
      return "New hand.";
    case "burn":
      return "A card is burned.";
    case "card": {
      if (e.role === "hole") return "Dealer takes a card face down.";
      const name = e.card === undefined ? "a card" : speakCard(e.card);
      if (e.to === "dealer") {
        return e.role === "hit" ? `Dealer draws ${name}.` : `Dealer shows ${name}.`;
      }
      if (e.role === "double") return `Doubled — ${name}.`;
      return `You receive ${name}.`;
    }
    case "hole-revealed":
      return `Dealer's hole card: ${speakCard(e.card)}.`;
    case "decision":
      return `You ${ACTION_WORDS[e.action]}.`;
    case "line-created":
      return `Split hand ${e.line + 1} created.`;
    case "line-settled": {
      const net = e.net === 0 ? "" : e.net > 0 ? `, plus ${e.net} units` : `, minus ${Math.abs(e.net)} units`;
      const bonus = e.bonus ? `, ${BONUS_WORDS[`${e.bonus.id}-${e.bonus.suits}`]}` : "";
      return `Hand ${e.line + 1}: ${OUTCOME_WORDS[e.outcome]}${bonus}${net}.`;
    }
    case "insurance-settled":
      return e.won ? `Insurance pays ${e.payout} units.` : "The insurance bet is lost.";
    case "dealer-busted":
      return `Dealer busts with ${e.total}!`;
    case "peek":
      return "The dealer peeks at the hole card.";
    case "peek-clean":
      return "The peek is clean — no blackjack.";
    case "insurance-offered":
      return "Insurance is offered.";
    case "insurance-taken":
      return `Insurance taken for ${e.amount}.`;
    case "player-twenty-one":
      return `You draw to twenty-one on hand ${e.line + 1}.`;
    case "dealer-blackjack":
      return "The dealer turns over a natural.";
    case "round-end":
      return `Round over, ${e.result.net >= 0 ? "plus" : "minus"} ${Math.abs(e.result.net)} units.`;
  }
}

const UP_WORDS: Record<number, string> = {
  2: "two", 3: "three", 4: "four", 5: "five", 6: "six",
  7: "seven", 8: "eight", 9: "nine", 10: "ten", 11: "ace",
};

/** Speak a signed number the way a dealer would: "plus two", "minus one", "even". */
export function signedCount(n: number): string {
  if (n === 0) return "even";
  return n > 0 ? `plus ${n}` : `minus ${Math.abs(n)}`;
}

/** The count line, spoken after each settle — the betting number for the next hand. */
export function countPhrase(rc: number, tc: number): string {
  return `Count: running ${signedCount(rc)}, true ${signedCount(tc)}.`;
}

/** The play prompt, spoken as the bar opens: the hand, the upcard, and the count that drives the indexes. */
export function promptPhrase(v: PlayerView): string {
  // the pair value is stamped at split (resolver law) — an unstamped view falls back to the total, never "undefineds"
  const hand =
    v.fromSplit && v.cardCount === 2 && v.splitOf > 0
      ? `a pair of ${RANK_WORDS[v.splitOf === 11 ? 0 : v.splitOf - 1]}s`
      : v.soft
        ? `soft ${v.total}`
        : `${v.total}`;
  const count = v.tc === null ? "" : `, true count ${signedCount(v.tc)}`;
  return `Your hand: ${hand}, dealer shows ${UP_WORDS[v.up] ?? v.up}${count}.`;
}