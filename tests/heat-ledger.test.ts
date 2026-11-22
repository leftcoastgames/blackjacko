/**
 * The effects ledger's laws (E22, ruled 2026-11-21): the FIFO over the line
 * budget — house rules first, the placards appending in fire order, the top
 * erasing when the dealer area would take a line, and erased rules staying
 * in effect (the print is memory, not law).
 */
import { describe, expect, it } from "vitest";
import { ledgerLines } from "../src/ui/heat-ledger.ts";

const HOUSE = ["S17 • RSA • DAS", "Blackjack Pays 3:2"];

describe("the effects ledger (E22)", () => {
  it("no effects means today's print exactly — the house rules alone", () => {
    expect(ledgerLines(HOUSE, [], 4)).toEqual({ lines: HOUSE, erased: 0 });
  });

  it("under budget, every placard's line appends below the house rules in fire order", () => {
    const plan = ledgerLines(HOUSE, ["New Player Orientation Pamphlet", "California Rules"], 5);
    expect(plan.lines).toEqual([...HOUSE, "New Player Orientation Pamphlet", "California Rules"]);
    expect(plan.erased).toBe(0);
  });

  it("over budget, the top erases and the rest ratchet up — erased rules stay in effect", () => {
    const plan = ledgerLines(HOUSE, ["Pamphlet", "California", "Renaissance"], 3);
    expect(plan.lines).toEqual(["Blackjack Pays 3:2", "Pamphlet", "California", "Renaissance"].slice(1));
    expect(plan.erased).toBe(2);
  });

  it("a zero budget erases everything the law allows — the plan never goes negative", () => {
    const plan = ledgerLines(HOUSE, ["Pamphlet"], 0);
    expect(plan.lines).toEqual([]);
    expect(plan.erased).toBe(3);
  });
});