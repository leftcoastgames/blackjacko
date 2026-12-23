/**
 * The render-port tap — a transparent wrapper that forwards every call
 * untouched and, once each animation lands, emits the matching FX event.
 * The dealer bust rides the engine's own event — exact, no heuristic.
 */
import type { RenderPort } from "../round/driver.ts";
import type { FxEvent } from "./types.ts";

/** The tap's emit channel — the director's handle method. */
export type FxEmit = (e: FxEvent) => void;

/** Wrap one renderer: forward all, emit FX events as each animation lands. */
export function tapPort(inner: RenderPort, emit: FxEmit, initialBankroll = 0): RenderPort {
  let lastUnits = initialBankroll;
  let handStartBank = initialBankroll;
  let dealerBustFired = false;
  let insuranceWon = false;
  let evenMoneyTaken = false;
  const initial: Map<number, number[]> = new Map(); // each line's first two card bytes — the split ceremony's memory
  return {
    beginRound: () => {
      dealerBustFired = false;
      insuranceWon = false;
      evenMoneyTaken = false;
      initial.clear();
      handStartBank = lastUnits; // the hand's opening bank — the stake's dip never becomes the delta's origin (ruled 2026-11-10)
      inner.beginRound();
      emit({ type: "round-start" });
    },
    dealCard: async (dest, line, role, card) => {
      emit({ type: "deal-start", dest, line, role, card }); // the flight, not the landing — the flits hang here
      await inner.dealCard(dest, line, role, card);
      if (dest === "player" && role === "initial" && card !== undefined) {
        const pair = initial.get(line) ?? [];
        if (pair.length < 2) pair.push(card);
        initial.set(line, pair);
      }
      emit({ type: "deal", dest, line, role, card });
    },
    revealHole: async (card) => {
      await inner.revealHole(card);
      emit({ type: "hole-revealed", card });
    },
    createLine: async (hands, line, from) => {
      await inner.createLine(hands, line, from);
      const pair = initial.get(from);
      emit({ type: "line-created", hands, line, from, pair: pair && pair.length === 2 ? (pair as [number, number]) : undefined });
    },
    settleLine: async (line, outcome, net, bonus, promo) => {
      await inner.settleLine(line, outcome, net);
      const dealerBust = dealerBustFired;
      if (dealerBust) dealerBustFired = false; // fire once — the first win settle carries the bust
      emit({ type: "settle", line, outcome, dealerBust, insuranceWon, evenMoney: evenMoneyTaken, bonus });
    },
    insuranceSettled: (won, payout) => {
      if (won) insuranceWon = true;
      inner.insuranceSettled(won, payout);
      emit({ type: "insurance", won, amount: payout });
    },
    reconstructFlow: async (cards) => inner.reconstructFlow(cards),
    dealerBusted: (total) => {
      inner.dealerBusted(total);
      dealerBustFired = true;
      emit({ type: "dealer-busted", total });
    },
    playerTwentyOne: async (line) => {
      await inner.playerTwentyOne(line); // the stars fire the moment the drawn card lands (the timing law, 2026-12-22)
      emit({ type: "player-21", line });
    },
    madeHand: (line, total) => {
      inner.madeHand?.(line, total);
      emit({ type: "made-hand", line, total }); // the made-hand series' note (ruled 2026-11-10)
    },
    dealerBlackjack: async (card) => {
      await inner.dealerBlackjack(card);
      emit({ type: "dealer-bj" }); // the stamp lands after the flip — the cards move first, then the horror (ruled 2026-11-10)
    },
    insuranceDeclined: () => inner.insuranceDeclined(),
    insuranceTaken: (amount, evenMoney) => {
      if (evenMoney) evenMoneyTaken = true;
      void inner.insuranceTaken(amount, evenMoney);
      emit({ type: "insurance-taken", amount });
    },
    sideBetSettled: async (spot, bet, tier, won, net) => {
      await inner.sideBetSettled?.(spot, bet, tier, won, net);
      emit({ type: "sidebet", spot, bet, tier, won });
    },
    heatPlacard: (def) => {
      inner.heatPlacard?.(def);
      emit({ type: "heat-placard", effect: def.id, name: def.name, line: def.line, tier: def.tier }); // the favor ships loud (E24)
    },
    peek: () => {
      emit({ type: "peek" }); // the hiss and the stamp speak when the cards lift, not after they settle (ruled 2026-11-10)
      return inner.peek();
    },
    peekClean: () => {
      inner.peekClean();
      emit({ type: "peek-clean" });
    },
    insuranceOffered: () => {
      inner.insuranceOffered();
      emit({ type: "insurance-offer" });
    },
    decision: (action) => {
      inner.decision(action);
      emit({ type: "action", action });
    },
    endRound: async () => {
      await inner.endRound();
      emit({ type: "round-end" });
    },
    burnCard: async () => {
      await inner.burnCard();
      emit({ type: "burn" });
    },
    updateCounts: (rc, tc, dealt, cutAt) => {
      inner.updateCounts(rc, tc, dealt, cutAt);
      emit({ type: "counts", rc, tc, dealt, cutAt });
    },
    setBankroll: (units) => {
      inner.setBankroll(units);
      emit({ type: "bankroll", units, prev: handStartBank }); // the delta reads from the HAND'S opening bank — never from a mid-round stake dip (ruled 2026-11-10)
      lastUnits = units;
    },
    cutFlow: async (cards) => {
      emit({ type: "shuffle-start" }); // the ceremony begins — the soundscape hangs here, not after it
      const at = await inner.cutFlow(cards);
      emit({ type: "shuffle" });
      return at;
    },
    relayout: () => inner.relayout(),
  };
}
