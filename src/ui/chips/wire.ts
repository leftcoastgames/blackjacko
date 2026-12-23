/**
 * The chip port — the money layer's tap on the render port: every call
 * forwards untouched while the hooked moments (double, split, settlement,
 * round lock) land on the chip board after the felt's own animation.
 */
import type { RenderPort } from "../round/driver.ts";
import type { ChipBoard } from "./board.ts";

/** Wrap one renderer: forward all, hook the chip board's money moments. */
export function chipPort(inner: RenderPort, board: ChipBoard): RenderPort {
  return {
    beginRound: () => {
      inner.beginRound();
      board.beginRound();
    },
    dealCard: async (dest, line, role, card) => {
      await inner.dealCard(dest, line, role, card);
      if (dest === "player" && role === "double") await board.onDouble(line);
    },
    revealHole: (card) => inner.revealHole(card),
    createLine: async (hands, line, from) => {
      await inner.createLine(hands, line, from);
      await board.onSplit(line);
    },
    settleLine: async (line, outcome, net, bonus, promo) => {
      await inner.settleLine(line, outcome, net);
      await board.onSettle(line, outcome, net, promo, bonus); // the promo ledger steers the flights — the Airbag shields, the loss takes (ruled 2026-11-07)
    },
    peek: () => inner.peek(),
    peekClean: () => inner.peekClean(),
    insuranceOffered: () => inner.insuranceOffered(),
    insuranceDeclined: () => inner.insuranceDeclined(),
    decision: (action) => inner.decision(action),
    insuranceTaken: async (amount, evenMoney) => {
      inner.insuranceTaken(amount, evenMoney);
      await board.onInsuranceTaken(amount, evenMoney);
    },
    insuranceSettled: (won, payout) => {
      inner.insuranceSettled(won, payout);
      return board.onInsurance(won, payout);
    },
    heatPlacard: (def) => inner.heatPlacard?.(def),
    sideBetSettled: async (spot, bet, tier, won, net) => {
      await inner.sideBetSettled?.(spot, bet, tier, won, net);
      await board.onSideBetSettle(spot, won, won ? net : 0); // awaited — the round-end sweep may not race a loss flight home (the push, ruled 2026-11-06)
    },
    reconstructFlow: async (cards) => inner.reconstructFlow(cards),
    dealerBusted: (total) => inner.dealerBusted(total),
    playerTwentyOne: (line) => inner.playerTwentyOne(line),
    madeHand: (line, total) => inner.madeHand?.(line, total),
    dealerBlackjack: (card) => inner.dealerBlackjack(card),
    endRound: async () => {
      // the money is settled — the felt reopens before the discard sweep, never mid-at-risk
      board.onRoundEnd();
      await inner.endRound();
    },
    burnCard: () => inner.burnCard(),
    updateCounts: (rc, tc, dealt, cutAt) => {
      inner.updateCounts(rc, tc, dealt, cutAt);
    },
    setBankroll: (units) => {
      inner.setBankroll(units);
    },
    cutFlow: (cards) => inner.cutFlow(cards),
    relayout: () => {
      inner.relayout();
      board.relayout();
    },
  };
}
