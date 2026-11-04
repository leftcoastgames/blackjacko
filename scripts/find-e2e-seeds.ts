/**
 * The e2e seed search (one-off, results hardcoded into e2e/journey.spec.ts):
 * walks candidate seeds through the REAL boot-shoe derivation and the REAL
 * resolver to find deterministic, scriptable hands — a plain stand hand, an
 * insurance offer, and a split pair — printing each one's exact announcement
 * sequence and settle net for the journeys to assert.
 *
 * Run: npx vite-node scripts/find-e2e-seeds.ts
 */
import { Shoe } from "../src/core/shoe.ts";
import { blackjackRuleset } from "../src/core/rules.ts";
import { playRound } from "../src/core/resolver.ts";
import type { RoundEvent } from "../src/core/resolver.ts";
import type { Strategy, Action } from "../src/core/strategy/view.ts";
import { deriveStream } from "../src/core/rng.ts";
import { SHOE_SALT } from "../src/config.ts";
import { phraseFor } from "../src/ui/announcements.ts";
import { cardValue } from "../src/core/card.ts";

const RULESET = blackjackRuleset({ decks: 1, s17: true, das: true, rsa: true, surrender: false, pen: 0.75, burn: false });

/** The boot shoe, exactly as the felt builds it: the ceremony's makeShoe is the second stream. */
function bootShoe(seed: number): Shoe {
  return new Shoe(RULESET, deriveStream(seed, SHOE_SALT + 2 * 0x1000193));
}

/** One scripted round: answers queued per prompt; stand after the queue empties. */
async function scriptRound(seed: number, answers: Action[], bet = 5): Promise<{ events: RoundEvent[]; net: number }> {
  const shoe = bootShoe(seed);
  shoe.shuffle();
  shoe.cut(27); // the journey's cutWithKeyboard: ArrowUp one row from the midpoint, then Enter
  let i = 0;
  const events: RoundEvent[] = [];
  const bot: Strategy = {
    play: async () => (answers[i++] ?? "S"),
    insurance: async () => false,
  };
  const out = await playRound({ ruleset: RULESET, shoe, strategy: bot, betUnits: bet, unitDollars: 1, events: (e) => events.push(e) });
  return { events, net: out.net };
}

const firstCards = (events: RoundEvent[]): { p: number[]; up: number } => {
  const p = events
    .filter((e) => e.kind === "card" && e.to === "player" && e.role === "initial")
    .map((e) => (e as { card: number }).card);
  const up = events.find((e) => e.kind === "card" && e.to === "dealer" && e.role === "up") as { card: number };
  return { p, up: up.card };
};

async function main(): Promise<void> {
  for (let seed = 1; seed < 500; seed++) {
    const { events, net } = await scriptRound(seed, ["S"], 5);
    const { p, up } = firstCards(events);
    if (p.length < 2) continue;
    const v1 = cardValue(p[0]!);
    const v2 = cardValue(p[1]!);
    const total = v1 + v2 > 21 ? v1 + v2 - 10 : v1 + v2;
    const offered = events.some((e) => e.kind === "insurance-offered");
    const isPair = v1 === v2;
    // the plain hand: hard 17-20, no ace up, no insurance, no pair, a clean win or loss
    if (!offered && !isPair && total >= 17 && total <= 20 && cardValue(up) !== 11 && net !== 0) {
      console.log(`\n=== PLAIN seed=${seed} player ${v1}+${v2}=${total} up=${cardValue(up)} net=${net}`);
      for (const e of events) console.log("  ", phraseFor(e));
    }
    // the insurance hand: ace up, offered, non-natural player hand
    if (offered && cardValue(up) === 11 && total >= 12 && total <= 20 && !isPair && net !== 0) {
      console.log(`\n=== INSURANCE seed=${seed} player total=${total} net=${net}`);
      for (const e of events) console.log("  ", phraseFor(e));
    }
    // the split hand: a mid pair, split then stand twice
    if (isPair && v1 <= 8 && v1 >= 2 && cardValue(up) !== 11 && !offered) {
      const s = await scriptRound(seed, ["P", "S", "S"], 5);
      console.log(`\n=== SPLIT seed=${seed} pair of ${v1}s up=${cardValue(up)} net=${s.net}`);
      for (const e of s.events) console.log("  ", phraseFor(e));
    }
  }
}

void main();
