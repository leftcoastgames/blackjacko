/**
 * The demo takes — recording scripts exercising the studio end to end, each
 * a data file: the table, the seed, the boot count, the hands. dry-run proves
 * every hand through the real resolver and prints the transcript to voice.
 */

import type { Take } from "./take.ts";

/** The gag tutorial: hard 11–20 v 10, every hand doubled into 21 against a pat dealer 20. */
export const ALWAYS_DOUBLE: Take = {
  id: "always-double",
  title: "The Always Double Down tutorial",
  blurb: "Eleven through twenty versus a ten — every hand's correct play is, of course, a double down.",
  table: { game: "bj", decks: 8, s17: true, das: true, rsa: true, surrender: false, burn: false, startTc: 0, pen: 0.75, min: 5, max: 500 },
  seed: 7,
  hands: [
    { player: "6S+5H", dealerUp: "10S", dealerHole: "10D", playerDraws: ["10H"], actions: ["D"], label: "11 v 10 — double" },
    { player: "7S+5D", dealerUp: "10H", dealerHole: "JD", playerDraws: ["9H"], actions: ["D"], label: "12 v 10 — double" },
    { player: "8S+5C", dealerUp: "10D", dealerHole: "QH", playerDraws: ["8H"], actions: ["D"], label: "13 v 10 — double" },
    { player: "9S+5S", dealerUp: "10C", dealerHole: "KC", playerDraws: ["7H"], actions: ["D"], label: "14 v 10 — double" },
    { player: "9H+6S", dealerUp: "10S", dealerHole: "10C", playerDraws: ["6H"], actions: ["D"], label: "15 v 10 — double" },
    { player: "9D+7S", dealerUp: "10H", dealerHole: "JS", playerDraws: ["5H"], actions: ["D"], label: "16 v 10 — double" },
    { player: "9C+8D", dealerUp: "10D", dealerHole: "QD", playerDraws: ["4H"], actions: ["D"], label: "17 v 10 — double" },
    { player: "9H+9S", dealerUp: "10C", dealerHole: "KH", playerDraws: ["3H"], actions: ["D"], label: "18 v 10 — double" },
    { player: "10S+9D", dealerUp: "10S", dealerHole: "10H", playerDraws: ["2H"], actions: ["D"], label: "19 v 10 — double" },
    { player: "KD+QC", dealerUp: "10H", dealerHole: "JC", playerDraws: ["AH"], actions: ["D"], label: "20 v 10 — double" },
  ],
};

/** The count-staging showcase: a boot shoe forced to TC +6, then two naturals. */
export const HOT_SHOE_NATURALS: Take = {
  id: "hot-shoe-naturals",
  title: "The hot shoe",
  blurb: "The boot shoe opens at true count +6 and pays two naturals in a row — the forced-count feature as a camera angle.",
  table: { game: "bj", decks: 6, s17: true, das: true, rsa: true, surrender: false, burn: false, startTc: 0, pen: 0.75, min: 25, max: 500 },
  seed: 11,
  tc: 6,
  hands: [
    { player: "AS+KD", dealerUp: "6C", dealerHole: "9D", actions: [], label: "natural v 6 at TC +6" },
    { player: "AC+QD", dealerUp: "7C", dealerHole: "9H", actions: [], label: "natural v 7 at TC +6" },
  ],
};

/** The variance bit: three standing hands, the dealer drawing to 21 every time. */
export const DEALER_STREAK: Take = {
  id: "dealer-streak",
  title: "The dealer's answer",
  blurb: "Three textbook stands against small upcards, and the dealer draws to 21 three times running.",
  table: { game: "bj", decks: 6, s17: true, das: true, rsa: true, surrender: false, burn: false, startTc: 0, pen: 0.75, min: 5, max: 100 },
  seed: 23,
  hands: [
    { player: "10H+8D", dealerUp: "6S", dealerHole: "5H", dealerHits: ["KS"], actions: ["S"], label: "18 v 6 — stand, dealer 21" },
    { player: "JD+7C", dealerUp: "4S", dealerHole: "7D", dealerHits: ["QS"], actions: ["S"], label: "17 v 4 — stand, dealer 21" },
    { player: "9C+9D", dealerUp: "3S", dealerHole: "8C", dealerHits: ["10S"], actions: ["S"], label: "18 v 3 — stand, dealer 21" },
  ],
};

/**
 * The Spanish 21 tough-bets reel — every scripted play is the Book's own
 * line (H17 + redoubling, no surrender, no rescue): the charts hit a hard 12
 * and a hard 17, chase the 6-7-8 bonus out of a hard 14, double on three
 * cards, and climb the post-double ladder four doubles deep.
 */
export const SP21_TOUGH_PLAYS: Take = {
  id: "sp21-tough-plays",
  title: "Spanish 21's tough bets",
  blurb: "The Spanish-deck book plays nobody believes: hit the 12, hit the 17, chase the bonus, and double until the table begs you to stop.",
  table: {
    game: "sp21", decks: 6, s17: false, das: true, rsa: true,
    sp21Redoubles: true, sp21Surrender: false, sp21Rescue: false,
    burn: false, startTc: 0, pen: 0.75, min: 5, max: 500,
  },
  seed: 29,
  hands: [
    // hard 12 v 6 — the standard-BJ stand spot; the Spanish chart hits every 12
    { player: "8S+4D", dealerUp: "6C", dealerHole: "5H", playerDraws: ["7D"], dealerHits: ["3S", "9H"], actions: ["H", "S"], label: "12 v 6 — hit (Spanish 21 never stands on 12)" },
    // hard 17 v A — the RH cell: with surrender off the book HITS it; staged to TC 0 so the counted 17 v A stand row stays quiet
    { player: "JS+7D", dealerUp: "AC", dealerHole: "8S", playerDraws: ["4C"], actions: ["H"], tc: 0, label: "17 v A — hit (no surrender on this felt)" },
    // hard 14 v 4 — the S4* cell: the 6-7-8 chase overrides the stand; hit, draw the seven, 3:2 bonus
    { player: "6S+8D", dealerUp: "4H", dealerHole: "9C", playerDraws: ["7C"], actions: ["H"], tc: -1, label: "14 v 4 — hit (the 6-7-8 chase)" },
    // hard 5 v 2 — hit to 11, then the any-number-of-cards double lands 21 on the doubled wager
    { player: "2D+3C", dealerUp: "2S", dealerHole: "8H", playerDraws: ["6C", "KD"], actions: ["H", "D"], label: "5 v 2 — hit, then double on three cards" },
    // 5 v 6 — the redouble ladder: four doubles deep (the 1 + redoubleMax cap), sixteen bets on thirteen points
    { player: "2H+3S", dealerUp: "6D", dealerHole: "5C", playerDraws: ["2C", "2D", "2H", "2S"], dealerHits: ["4S", "9D"], actions: ["D", "D", "D", "D"], label: "5 v 6 — the redouble ladder, four doubles deep" },
  ],
};

/**
 * The Illustrious 18's top five, in the order a heating shoe reveals them:
 * each hand is staged to its own decision-point true count (the per-hand tc
 * law — the HUD and the Book read exactly that number at the prompt), so the
 * deviation fires on camera precisely where the index says it should.
 */
export const I18_TOP_FIVE: Take = {
  id: "i18-top-five",
  title: "The Illustrious 18, top five",
  blurb: "The five counted plays that pay for the whole system: 16 v 10 at 0, 12 v 3 at +2, 12 v 2 at +3, insurance at +3, 15 v 10 at +4.",
  table: { game: "bj", decks: 6, s17: true, das: true, rsa: true, surrender: false, burn: false, startTc: 0, pen: 0.75, min: 25, max: 500 },
  seed: 47,
  hands: [
    { player: "KS+6H", dealerUp: "JD", dealerHole: "5C", playerDraws: [], dealerHits: ["8D"], actions: ["S"], tc: 0, label: "16 v 10 — stand (basic hits; the index is 0)" },
    { player: "8D+4S", dealerUp: "3C", dealerHole: "9H", playerDraws: [], dealerHits: ["KS"], actions: ["S"], tc: 2, label: "12 v 3 — stand at +2" },
    { player: "9S+3D", dealerUp: "2C", dealerHole: "6H", playerDraws: [], dealerHits: ["7S", "9D"], actions: ["S"], tc: 3, label: "12 v 2 — stand at +3" },
    { player: "QH+8S", dealerUp: "AD", dealerHole: "KD", actions: [], insurance: true, tc: 3, label: "insurance at +3 — the top deviation" },
    { player: "9C+6D", dealerUp: "JH", dealerHole: "4S", playerDraws: [], dealerHits: ["8C"], actions: ["S"], tc: 4, label: "15 v 10 — stand at +4" },
  ],
};

/** The operator's repro (Addendum 130's live proof): the dealer's natural against a lone Lucky Ladies win on the right ear — the sweep and the mint, in one hand. */
export const NATURAL_LADIES: Take = {
  id: "natural-ladies",
  title: "The pit's natural vs. the ladies",
  blurb: "The dealer turns a natural while the player's queen-of-hearts pair pays the top tier on the right ear — the win, the sweep, and the ledger, in one hand.",
  table: { decks: 8, sideB: "lucky-ladies" },
  seed: 5,
  hands: [
    { player: "QH+QH", dealerUp: "AH", dealerHole: "10D", insurance: true, actions: [], label: "Q-heart pair 1000:1 on the right ear, v the dealer's natural" },
  ],
};

/** Every take the registry knows, in the order the dry-run prints them. */
export const ALL_TAKES: Take[] = [ALWAYS_DOUBLE, HOT_SHOE_NATURALS, DEALER_STREAK, SP21_TOUGH_PLAYS, I18_TOP_FIVE, NATURAL_LADIES];

/** Look a take up by id (undefined when unknown). */
export function takeById(id: string): Take | undefined {
  return ALL_TAKES.find((t) => t.id === id);
}

/** The registry's ids, for the unknown-take error line. */
export function listTakeIds(): string[] {
  return ALL_TAKES.map((t) => t.id);
}
