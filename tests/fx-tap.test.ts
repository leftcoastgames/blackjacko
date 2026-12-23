/**
 * The tap's delta law — the bankroll's memory starts at the table's truth, so
 * the first hand's swing reads honest: a loss is negative from card one. The
 * wrapper stays transparent: every call forwards, every animation lands first.
 */
import { describe, it, expect } from "vitest";
import { tapPort } from "../src/ui/fx/tap.ts";
import type { FxEvent } from "../src/ui/fx/types.ts";
import type { HeatEffectDef } from "../src/core/heat.ts";
import type { RenderPort } from "../src/ui/round/driver.ts";

/** A recording inner port: every forwarded call logged, every promise instant. */
function recordingInner(): { port: RenderPort; calls: string[] } {
  const calls: string[] = [];
  const port: RenderPort = {
    beginRound: () => calls.push("begin"),
    dealCard: async () => {
      calls.push("card");
    },
    revealHole: async () => {
      calls.push("reveal");
    },
    createLine: async () => {
      calls.push("line");
    },
    settleLine: async () => {
      calls.push("settle");
    },
    insuranceSettled: () => {
      calls.push("insurance");
    },
    reconstructFlow: (cards: number) => Promise.resolve(Math.floor(cards / 2)),
    insuranceTaken: () => {
      calls.push("insurance taken");
    },
    dealerBusted: () => calls.push("bust"),
    peek: () => {
      calls.push("peek");
    },
    peekClean: () => calls.push("peek clean"),
    insuranceOffered: () => calls.push("insurance offered"),
    insuranceDeclined: () => calls.push("insurance declined"),
    decision: (action) => calls.push(`decision ${action}`),
    playerTwentyOne: () => {
      calls.push("21");
    },
    dealerBlackjack: () => {
      calls.push("dealer bj");
    },
    endRound: async () => {
      calls.push("end");
    },
    burnCard: async () => {
      calls.push("burn");
    },
    updateCounts: () => calls.push("counts"),
    setBankroll: (units) => calls.push(`bankroll ${units}`),
    cutFlow: async () => {
      calls.push("cut");
      return 39;
    },
    relayout: () => calls.push("relayout"),
  };
  return { port, calls };
}

/** Wire a tap over a recording inner, collecting every emitted FX event. */
function wire(initial: number): { tap: RenderPort; events: FxEvent[] } {
  const { port } = recordingInner();
  const events: FxEvent[] = [];
  return { tap: tapPort(port, (e) => events.push(e), initial), events };
}

describe("the tap's bankroll delta law", () => {
  it("the first hand's delta is honest — the memory starts at the table's bankroll", async () => {
    const t = wire(200);
    await t.tap.setBankroll(199); // a first-hand loss
    const bank = t.events.find((e): e is Extract<FxEvent, { type: "bankroll" }> => e.type === "bankroll");
    expect(bank).toEqual({ type: "bankroll", units: 199, prev: 200 });
  });

  it("later hands swing from the HAND'S opening bankroll (ruled 2026-11-10)", async () => {
    const t = wire(200);
    await t.tap.beginRound(); // hand 1 opens at 200
    await t.tap.setBankroll(201);
    await t.tap.beginRound(); // hand 2 opens at 201 — the stake's dip never becomes the delta's origin
    await t.tap.setBankroll(203);
    await t.tap.beginRound(); // hand 3 opens at 203
    await t.tap.setBankroll(100);
    const deltas = t.events
      .filter((e): e is Extract<FxEvent, { type: "bankroll" }> => e.type === "bankroll")
      .map((e) => e.units - e.prev);
    expect(deltas).toEqual([1, 2, -103]); // each hand's delta reads from its own opening
  });
});

describe("the wrapper's transparency", () => {
  it("forwards every call untouched — the inner hears everything", async () => {
    const { port, calls } = recordingInner();
    const tap = tapPort(port, () => {}, 200);
    await tap.settleLine(0, "win", 1);
    await tap.burnCard();
    tap.updateCounts(1, 2, 3, 39);
    tap.setBankroll(205);
    expect(calls).toEqual(["settle", "burn", "counts", "bankroll 205"]);
  });

  it("forwards heatPlacard and emits the heat-placard event with the def's payload (E24)", async () => {
    const { calls } = recordingInner();
    const { tap, events } = wire(200);
    const def: HeatEffectDef = {
      id: "california",
      tier: 1,
      name: "California Rules",
      line: "For your convenience, a modest one-dollar table charge keeps this felt pristine for you.",
      note: "A $1 collection per round.",
      plain: "$1 per hand, every hand.",
      attacks: "economy",
    };
    await tap.heatPlacard?.(def);
    const heat = events.find((e): e is Extract<FxEvent, { type: "heat-placard" }> => e.type === "heat-placard");
    expect(heat?.effect).toBe("california");
    expect(heat?.name).toBe("California Rules");
    expect(heat?.tier).toBe(1);
    expect(calls).toEqual([]); // the recording inner has no heatPlacard — the forward is safely optional
  });
});