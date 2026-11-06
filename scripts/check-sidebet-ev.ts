/**
 * Exact-EV enumeration for the three-card side bets: walks every combination
 * of a fresh shoe through the core resolver — no sampling, no noise — and
 * prints the closed-form EV to adjudicate the battery targets.
 */
import { resolveSideBet, type SideBetId } from "../src/core/sidebets.ts";
import { buildDeck } from "../src/core/card.ts";

/** Enumerate every 3-card combination of the shoe through one symmetric bet. */
function enumerate(bet: SideBetId, decks: number, spanish: boolean): void {
  const cards = buildDeck(decks, spanish);
  const n = cards.length;
  let combos = 0;
  let ret = 0;
  let wins = 0;
  for (let i = 0; i < n - 2; i++) {
    for (let j = i + 1; j < n - 1; j++) {
      const a = cards[i] as number;
      const b = cards[j] as number;
      for (let k = j + 1; k < n; k++) {
        const r = resolveSideBet(bet, { player: [a, b], up: cards[k] as number, dealerCards: [], dealerNatural: false, dealerBusted: false });
        ret += r.pays;
        if (r.pays > 0) wins++;
        combos++;
      }
    }
  }
  const ev = (ret - (combos - wins)) / combos;
  console.log(`${bet} @ ${decks}D${spanish ? " Spanish" : ""}: ${combos.toLocaleString()} combos, hit ${(wins / combos * 100).toFixed(4)}%, exact EV ${(ev * 100).toFixed(4)}%`);
}

enumerate("lucky-lucky", 6, false);
enumerate("twenty-one-plus-three", 6, false);
