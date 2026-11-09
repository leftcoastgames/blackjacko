/**
 * The table's spoken laws: the payout clause rides the config everywhere it's
 * read — the welcome sentence, the tab summary, and the menu's toggle — so a
 * 6:5 table can never introduce itself as 3:2 (ruled 2026-11-07).
 */
import { describe, expect, it } from "vitest";
import { COREYS_DEFAULT, describeTable, payoutPhrase, payoutTag, type TableConfig } from "../src/ui/table/table.ts";

describe("the payout clause", () => {
  it("Corey's defaults pay 3:2 in the summary and the clause", () => {
    expect(payoutPhrase(COREYS_DEFAULT)).toBe("pays 3:2");
    expect(describeTable(COREYS_DEFAULT)).toContain("pays 3:2");
  });

  it("a 6:5 table says 6:5 in both voices", () => {
    const cfg: TableConfig = { ...COREYS_DEFAULT, bjPayout: 1.2 };
    expect(payoutPhrase(cfg)).toBe("pays 6:5");
    expect(describeTable(cfg)).toContain("pays 6:5");
    expect(describeTable(cfg)).not.toContain("3:2");
  });

  it("Spanish 21 rides the bonus law, never a multiplier", () => {
    const cfg: TableConfig = { ...COREYS_DEFAULT, game: "sp21", bjPayout: 1.2 };
    expect(payoutPhrase(cfg)).toBe("pays the Spanish bonus table");
    expect(describeTable(cfg)).toContain("pays the Spanish bonus table");
  });
});


describe("the felt print's payout tag", () => {
  it("derives the rung from the ruleset — never a constant (the 6:5 truth)", () => {
    expect(payoutTag(1.5)).toBe("Blackjacks Pay 3:2");
    expect(payoutTag(1.2)).toBe("Blackjacks Pay 6:5"); // at a Spanish table the tag is absent — the felt's bonus print owns the numbers
  });
});