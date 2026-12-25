/**
 * The announcement map's coverage law (spec E8): every RoundEvent kind has a
 * non-empty phrase, and the hole card stays hidden until it is revealed — no
 * visual event can ever ship unvoiced, and none can leak what it must not.
 */
import { describe, it, expect } from "vitest";
import { phraseFor, promptPhrase } from "../src/ui/announcements.ts";
import { blackjackRuleset } from "../src/core/rules.ts";
import type { PlayerView } from "../src/core/strategy/view.ts";
import type { RoundEvent } from "../src/core/resolver.ts";

const EVENTS: RoundEvent[] = [
  { kind: "round-start" },
  { kind: "card", to: "player", line: 0, role: "initial", card: 0 },
  { kind: "card", to: "player", line: 0, role: "hit", card: 5 },
  { kind: "card", to: "player", line: 0, role: "double", card: 9 },
  { kind: "card", to: "dealer", line: 0, role: "up", card: 1 },
  { kind: "card", to: "dealer", line: 0, role: "hole" },
  { kind: "hole-revealed", card: 3 },
  { kind: "decision", line: 0, action: "S" },
  { kind: "line-created", line: 1, from: 0 },
  { kind: "line-settled", line: 0, net: 1.5, outcome: "blackjack" },
  { kind: "line-settled", line: 1, net: -2, outcome: "bust" },
  {
    kind: "line-settled",
    line: 0,
    net: 3,
    outcome: "win",
    promo: { ghostMult: 2, pushConverted: false, airbagTaken: [] },
  },
  { kind: "insurance-settled", won: true, payout: 6, odds: 6 },
  { kind: "sight", what: "hole", card: 9 },
  { kind: "sight", what: "top", card: 5 },
  { kind: "rewind", line: 0, cursor: 0, stakes: [], insurance: 0 },
  { kind: "prediction-swap", from: 3, to: 25 },
  {
    kind: "round-end",
    result: { net: 1.5, initialWager: 1, totalAtRisk: 1, hands: 1, naturals: 1 },
  },
];

describe("announcement map (spec E8)", () => {
  it("phrases every RoundEvent kind, non-empty", () => {
    for (const e of EVENTS) {
      const p = phraseFor(e);
      expect(p.length, `kind ${e.kind} has no phrase`).toBeGreaterThan(0);
    }
  });

  it("phrases promo settlements and drops for speech and captions, never empty", () => {
    // the ledger's modifiers name themselves: Ghost's multiplier, the converted push, the Airbag's walk
    const ghost = phraseFor({
      kind: "line-settled",
      line: 0,
      net: 3,
      outcome: "win",
      promo: { ghostMult: 2, pushConverted: false, airbagTaken: [] },
    });
    expect(ghost).toMatch(/Ghost multiplies it 2-fold/);
    const push = phraseFor({
      kind: "line-settled",
      line: 0,
      net: 1,
      outcome: "push",
      promo: { ghostMult: 1, pushConverted: true, airbagTaken: [] },
    });
    expect(push.length).toBeGreaterThan(0);
    const airbag = phraseFor({
      kind: "line-settled",
      line: 0,
      net: -5,
      outcome: "lose",
      promo: { ghostMult: 1, pushConverted: false, airbagTaken: [25] },
    });
    expect(airbag.length).toBeGreaterThan(0);
    // the scam's raised odds speak their number
    const scam = phraseFor({ kind: "insurance-settled", won: true, payout: 6, odds: 6 });
    expect(scam).toMatch(/6/);
    // the sights and the mulligan name what happened
    expect(phraseFor({ kind: "sight", what: "hole", card: 9 })).toMatch(/hole/i);
    expect(phraseFor({ kind: "sight", what: "top", card: 5 })).toMatch(/next card/i);
    expect(phraseFor({ kind: "rewind", line: 0, cursor: 0, stakes: [], insurance: 0 })).toMatch(/mulligan/i);
    expect(phraseFor({ kind: "prediction-swap", from: 3, to: 25 })).toMatch(/hole/i);
  });

  it("hides the hole card until it is revealed", () => {
    const hidden = phraseFor({ kind: "card", to: "dealer", line: 0, role: "hole" });
    expect(hidden).toMatch(/face down/);
    expect(hidden).not.toMatch(/of (spades|hearts|diamonds|clubs)/i);
    expect(phraseFor({ kind: "hole-revealed", card: 0 })).toMatch(/ace of spades/i);
  });

  it("speaks the settled outcome with its net", () => {
    expect(phraseFor({ kind: "line-settled", line: 0, net: 1.5, outcome: "blackjack" })).toMatch(/blackjack, plus 1\.5 units/);
    expect(phraseFor({ kind: "line-settled", line: 1, net: -2, outcome: "bust" })).toMatch(/bust, minus 2 units/);
  });

  it("the split prompt names the pair's rank — the pair value rides the view (ruled 2026-11-02)", () => {
    const base = {
      ruleset: blackjackRuleset(),
      cards: [], total: 16, soft: false, cardCount: 2, doubled: false, doubles: 0,
      upcard: 0, up: 11,
      canDouble: false, canRedouble: false, canSplit: false, canSurrender: false, canRescue: false, canMulligan: false, mulliganOffer: false,
      tc: 0, rawTc: 0, runningCount: 0, decksRemaining: 6,
    };
    expect(promptPhrase({ ...base, fromSplit: true, splitOf: 8 } as PlayerView)).toMatch(/a pair of eights/);
    expect(promptPhrase({ ...base, fromSplit: true, splitOf: 11 } as PlayerView)).toMatch(/a pair of aces/);
    expect(promptPhrase({ ...base, fromSplit: true, splitOf: 0 } as PlayerView)).not.toMatch(/undefined/);
  });
});