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
      if (dest === "player" && role === "double") board.onDouble(line);
    },
    revealHole: (card) => inner.revealHole(card),
    createLine: async (hands, line, from) => {
      await inner.createLine(hands, line, from);
      board.onSplit(line);
    },
    settleLine: async (line, outcome, net) => {
      await inner.settleLine(line, outcome, net);
      await board.onSettle(line, outcome, net);
    },
    peek: () => inner.peek(),
    peekClean: () => inner.peekClean(),
    insuranceOffered: () => inner.insuranceOffered(),
    decision: (action) => inner.decision(action),
    insuranceTaken: (amount) => {
      inner.insuranceTaken(amount);
      board.onInsuranceTaken(amount);
    },
    insuranceSettled: (won, payout) => {
      inner.insuranceSettled(won, payout);
      return board.onInsurance(won, payout);
    },
    sideBetSettled: async (spot, bet, tier, won, net) => {
      await inner.sideBetSettled?.(spot, bet, tier, won, net);
      await board.onSideBetSettle(spot, won, won ? net : 0); // awaited — the round-end sweep may not race a loss flight home (the push, ruled 2026-11-06)
    },
    reconstructFlow: async (cards) => inner.reconstructFlow(cards),
    dealerBusted: (total) => inner.dealerBusted(total),
    playerTwentyOne: (line) => inner.playerTwentyOne(line),
    dealerBlackjack: () => inner.dealerBlackjack(),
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
