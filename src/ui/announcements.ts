/**
 * The announcement map — every RoundEvent kind phrased for speech and
 * captions (spec E8: one string, two sinks). The Record types over the event
 * and outcome unions make a missed kind a compile error.
 */
import type { Action, PlayerView } from "../core/strategy/view.ts";
import type { LineOutcome, RoundEvent } from "../core/resolver.ts";
import { SIDE_BETS } from "../core/sidebets.ts";
import { formatMoney } from "./chips/defs.ts";

const RANK_WORDS = ["ace", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "jack", "queen", "king"];
const SUIT_WORDS = ["spades", "hearts", "diamonds", "clubs"];
const ACTION_WORDS: Record<Action, string> = {
  H: "hit",
  S: "stand",
  D: "double down",
  P: "split",
  R: "surrender",
  M: "mulligan — the last card goes to the discard and a replacement draws",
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
    case "made-hand":
      return `A hard ${e.total} — made.`;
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
    case "insurance-settled":
      return e.won
        ? `Insurance pays ${e.payout} units${e.odds !== undefined && e.odds !== 2 ? ` at ${e.odds} to 1 — the Scam rides` : ""}.`
        : "The insurance bet is lost.";
    case "dealer-busted":
      return `Dealer busts with ${e.total}!`;
    case "peek":
      return "The dealer peeks at the hole card.";
    case "peek-clean":
      return "The peek is clean — no blackjack.";
    case "mulligan-offer":
      return "A Mulligan stirs — play it, or press Deal to continue.";
    case "insurance-offered":
      return "Insurance is offered.";
    case "insurance-declined":
      return "Insurance declined.";
    case "insurance-taken":
      return `Insurance taken for ${e.amount}.`;
    case "collection":
      return `The house collects its $${e.amount} table charge. Thank you for keeping this felt pristine.`;
    case "player-twenty-one":
      return `You draw to twenty-one on hand ${e.line + 1}.`;
    case "dealer-blackjack":
      return "The dealer turns over a natural.";
    case "sight":
      return e.what === "hole" ? `Peek — the dealer's hole card is the ${speakCard(e.card)}.` : `Psychic — the shoe's next card is the ${speakCard(e.card)}.`;
    case "mulligan":
      return `Mulligan — the ${speakCard(e.discarded)} goes to the discard, and a replacement draws.`;
    case "prediction-swap":
      return `Perfect Prediction — the dealer's hole card becomes the ${speakCard(e.to)}.`;
    case "sidebet-settled": {
      const name = SIDE_BETS[e.bet].name;
      if (!e.won) return `${name} side bet loses.`;
      return `${name}: ${e.tier}, pays ${e.pays} to 1 — plus ${e.net} units.`;
    }
    case "line-settled": {
      const net = e.net === 0 ? "" : e.net > 0 ? `, plus ${e.net} units` : `, minus ${Math.abs(e.net)} units`;
      const bonus = e.bonus ? `, ${BONUS_WORDS[`${e.bonus.id}-${e.bonus.suits}`]}` : "";
      const promo = e.promo
        ? e.promo.airbagTaken.length > 0
          ? " — the Airbag takes the loss, the rest of the line walks."
          : e.promo.pushConverted
            ? " — Push Power pays the push as a win."
            : e.promo.ghostMult > 1
              ? ` — Martingale's Ghost multiplies it ${e.promo.ghostMult}-fold.`
              : ""
        : "";
      return `Hand ${e.line + 1}: ${OUTCOME_WORDS[e.outcome]}${bonus}${net}.${promo}`;
    }
    case "round-end": {
      const pen = e.result.deepPenWins ? ` Deep Pen deepens ${e.result.deepPenWins} ${e.result.deepPenWins === 1 ? "hand" : "hands"}.` : "";
      return `Round over, ${e.result.net >= 0 ? "plus" : "minus"} ${Math.abs(e.result.net)} units.${pen}`;
    }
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

/** The bankroll line, spoken and registered — the money layer's standing truth (S3's refresh law). */
export function bankrollPhrase(units: number): string {
  return `Bankroll ${formatMoney(units)}.`;
}

/** The standing-stake recap — the parley truth spoken after the count line, each clause conditional (the bet workflow's step 0, ruled 2026-11-12). */
export function stakeRecapPhrases(stake: { main: number; mainPromos: string[]; sides: number[] }): string[] {
  if (stake.main === 0 && stake.sides.every((v) => v === 0)) return [];
  const lines: string[] = [];
  if (stake.main > 0) {
    lines.push(`Your current stake is ${formatMoney(stake.main)}.`);
    if (stake.mainPromos.length > 0) {
      lines.push(`It includes the promo chip${stake.mainPromos.length === 1 ? "" : "s"} ${stake.mainPromos.join(" and ")}.`);
    }
  }
  const sides = stake.sides.filter((v) => v > 0);
  if (sides.length > 0) {
    lines.push(`Your side bet stake${sides.length === 1 ? " is" : "s are"} ${sides.map((v) => formatMoney(v)).join(" and ")}.`);
  }
  return lines;
}

/** The bet workflow's step-7 confirmation — the whole staked truth, each clause conditional (ruled 2026-11-12). */
export function betConfirmationPhrases(stake: { main: number; mainPromos: string[]; sides: number[] }): string[] {
  const lines: string[] = [];
  if (stake.main > 0) {
    lines.push(`Your current main bet is ${formatMoney(stake.main)}.`);
    if (stake.mainPromos.length > 0) {
      lines.push(`It contains the promo chip${stake.mainPromos.length === 1 ? "" : "s"} ${stake.mainPromos.join(" and ")}.`);
    }
  }
  const sides = stake.sides.filter((v) => v > 0);
  if (sides.length > 0) {
    lines.push(`Your side bet stake${sides.length === 1 ? " is" : "s are"} ${sides.map((v) => formatMoney(v)).join(" and ")}.`);
  }
  return lines;
}

/** The wager builder's staging line — one phrase for the readout, the speech, and the caption. */
export function wagerStagedPhrase(staged: number, available: number): string {
  return `Staged ${formatMoney(staged)}, ${formatMoney(available)} still spendable.`;
}

/** The placed wager's line — the builder's commit beat. */
export function wagerPlacedPhrase(value: number): string {
  return `Bet placed — ${formatMoney(value)} on the circle. Deal when ready.`;
}

/** The slot-save's line — the builder's commit beat for a saved composition. */
export function wagerSlotSavedPhrase(n: number, value: number): string {
  return `Slot ${n} saved at ${formatMoney(value)}. Press ${n} to bet it.`;
}

/** The make-change line — one chip broken into its exact change. */
export function wagerMakeChangePhrase(denom: number): string {
  return `One ${formatMoney(denom)} chip breaks into change.`;
}

/** The insurance refusal's line — an unaffordable hedge press is refused out loud, never a silent no-op (S7). */
export function insuranceRefusalPhrase(): string {
  return "The rack can't cover the hedge — insurance sits this one out.";
}

/** The retry's line — the new buy-in, spoken as the night continues. */
export function retryPhrase(bankroll: number): string {
  return `New buy-in — ${formatMoney(bankroll)} in red chips. The night continues.`;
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
  if (v.mulliganOffer) return `Your hand: ${hand}, dealer shows ${UP_WORDS[v.up] ?? v.up}${count}. Play the Mulligan, or press Deal to continue.`;
  return `Your hand: ${hand}, dealer shows ${UP_WORDS[v.up] ?? v.up}${count}.`;
}