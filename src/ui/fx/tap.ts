/**
 * The render-port tap — a transparent wrapper that forwards every call
 * untouched and, once each animation lands, emits the matching FX event.
 * One heuristic: a player win over a four-plus-card dealer row = dealer bust.
 */
import type { LineOutcome } from "../../core/resolver.ts";
import type { RenderPort } from "../round/driver.ts";
import type { FxEvent } from "./types.ts";

/** The tap's emit channel — the director's handle method. */
export type FxEmit = (e: FxEvent) => void;

/** Wrap one renderer: forward all, emit FX events as each animation lands. */
export function tapPort(inner: RenderPort, emit: FxEmit, dealerCount: () => number): RenderPort {
  let prevBankroll = 0;
  let dealerBustFired = false;
  return {
    beginRound: () => {
      dealerBustFired = false;
      inner.beginRound();
      emit({ type: "round-start" });
    },
    dealCard: async (dest, line, role, card) => {
      await inner.dealCard(dest, line, role, card);
      emit({ type: "deal", dest, line, role, card });
    },
    revealHole: async (card) => {
      await inner.revealHole(card);
      emit({ type: "hole-revealed", card });
    },
    createLine: async (hands, line, from) => {
      await inner.createLine(hands, line, from);
      emit({ type: "line-created", hands, line, from });
    },
    settleLine: async (line, outcome) => {
      await inner.settleLine(line, outcome);
      const dealerBust = detectDealerBust(outcome, dealerCount(), dealerBustFired);
      if (dealerBust) dealerBustFired = true;
      emit({ type: "settle", line, outcome, dealerBust });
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
      emit({ type: "bankroll", units, prev: prevBankroll });
      prevBankroll = units;
    },
    cutFlow: async (cards) => {
      const at = await inner.cutFlow(cards);
      emit({ type: "shuffle" });
      return at;
    },
    relayout: () => inner.relayout(),
  };
}

/** The dealer-bust heuristic: a player win over a fat dealer row, once a round. */
function detectDealerBust(outcome: LineOutcome, dealerCards: number, alreadyFired: boolean): boolean {
  if (alreadyFired) return false;
  const playerWon = outcome === "win" || outcome === "twenty-one" || outcome === "super-bonus" || outcome === "blackjack";
  return playerWon && dealerCards >= 4;
}
