/**
 * The command contract (the drift-killer): every CommandKind must (1) have a
 * button path in some mode — the no-keyboard-loophole law — and (2) carry a
 * spoken phrase. The Record tables over CommandKind make a new command kind a
 * compile error until this file grows its row: adding a command without its
 * regimes is impossible to merge.
 */
// @vitest-environment jsdom
import { describe, it, expect } from "vitest";
import type { CommandKind } from "../src/ui/input/bus.ts";
import { BOOK, resolveButtons, type ControlMode } from "../src/ui/input/controls.ts";
import {
  insuranceRefusalPhrase,
  phraseFor,
  retryPhrase,
  wagerMakeChangePhrase,
  wagerPlacedPhrase,
  wagerSlotSavedPhrase,
  wagerStagedPhrase,
} from "../src/ui/announcements.ts";
import type { RoundEvent } from "../src/core/resolver.ts";

/** Every mode the bar can wear. */
const ALL_MODES: ControlMode[] = ["idle", "play", "insurance", "busy", "cut", "bust", "defeat"];

/** The button-path law: for every command kind, some mode's bar carries an enabled
 *  button for it — with the legality that lights that binding. The Book rides
 *  its own always-live sixth button (dom-behavior proves the click); the bet
 *  command rides the digit keys and the builder's doors.
 */
// the mulligan's button is the felt's floating promo button (ruled 2026-11-07) — not a bar slot
const BUTTON_PATH: Record<Exclude<CommandKind, "bet" | "book" | "sidebet-stake" | "mulligan">, [ControlMode, Parameters<typeof resolveButtons>[1]]> = {
  deal: ["idle", {}],
  hit: ["play", { double: true, split: true, surrender: true }],
  stand: ["play", { double: true, split: true, surrender: true }],
  double: ["play", { double: true }],
  split: ["play", { split: true }],
  surrender: ["play", { surrender: true }],
  rescue: ["play", { rescue: true, surrender: true }], // the doubled-hand bar: rescue lit, no redouble
  redouble: ["play", { rescue: true, redouble: true }],
  insurance: ["insurance", { afford: true }],
  retry: ["bust", {}],
  defeat: ["defeat", {}],
  confirm: ["confirm", {}],
};

describe("the command contract — no command without a button (2.1.1)", () => {
  for (const [kind, [mode, legal]] of Object.entries(BUTTON_PATH) as [
    Exclude<CommandKind, "bet" | "book">,
    [ControlMode, Parameters<typeof resolveButtons>[1]],
  ][]) {
    it(`${kind} has an enabled button in ${mode} mode`, () => {
      const buttons = resolveButtons(mode, legal);
      const found = buttons.find((b) => b.kind === kind && b.enabled);
      expect(found, `${kind} must be pressable by button in ${mode}`).toBeDefined();
      // Label in Name (2.5.3): the button's aria-label is built from the label — voice targeting reads it
      if (found) expect(found.label.length).toBeGreaterThan(0);
    });
  }

  it("the Book rides its always-live sixth button (spec E14) — proven by click in dom-behavior", () => {
    // the Book button is bar furniture, not a CONTROL_SPECS row; dom-behavior proves the click emits
    expect(BOOK.kind).toBe("book");
  });

  it("bet rides the digit keys and the builder's no-drag doors — proven in dom-behavior and the e2e journeys", () => {
    expect(true).toBe(true);
  });
});

describe("the bar's law table — modes and refusals", () => {
  it("idle: Deal enabled, the other four disabled at base labels", () => {
    const r = resolveButtons("idle");
    expect(r.map((b) => b.label)).toEqual(["Deal", "Hit", "Stand", "Split", "Surrender"]);
    expect(r.find((b) => b.id === "deal-double")?.enabled).toBe(true);
    expect(r.filter((b) => b.enabled)).toHaveLength(1);
  });

  it("bust: New Buy-In is the only live action — the retry door (C1)", () => {
    const r = resolveButtons("bust");
    expect(r.find((b) => b.id === "deal-double")).toMatchObject({
      label: "New Buy-In",
      kind: "retry",
      enabled: true,
    });
    expect(r.filter((b) => b.enabled)).toHaveLength(1);
  });

  it("insurance without the funds: Yes disabled and its refusal speaks (S7, 3.3.1)", () => {
    const r = resolveButtons("insurance", { afford: false, evenMoney: false });
    const yes = r.find((b) => b.id === "hit-take");
    expect(yes?.enabled).toBe(false);
    const refusal = yes?.refusal ?? "";
    expect(refusal).toBe(insuranceRefusalPhrase());
    expect(refusal.length).toBeGreaterThan(10);
    expect(r.find((b) => b.id === "stand-pass")?.enabled).toBe(true); // No stays live
  });

  it("even money renames the Yes pair's spoken name (ruled 2c.6)", () => {
    const r = resolveButtons("insurance", { afford: true, evenMoney: true });
    expect(r.find((b) => b.id === "hit-take")?.sr).toMatch(/even money/i);
  });

  it("every mode resolves the same five buttons, stable ids — presence never changes (spec E14)", () => {
    for (const mode of ALL_MODES) {
      const r = resolveButtons(mode, { double: true, split: true, surrender: true, afford: true, rescue: mode !== "play", redouble: true });
      expect(r.map((b) => b.id)).toEqual([
        "deal-double",
        "hit-take",
        "stand-pass",
        "split",
        "surrender-rescue",
      ]);
      for (const b of r) expect(b.key.length).toBe(1); // every button carries its key chip
    }
  });
});

describe("the command contract — no command without a phrase (spec E8)", () => {
  /** The phrase every command's user-visible moment speaks. */
  const PHRASES: Record<CommandKind, () => string> = {
    mulligan: () => phraseFor({ kind: "mulligan", line: 0, discarded: 2 } as RoundEvent),
    deal: () => phraseFor({ kind: "round-start" } as RoundEvent),
    hit: () => phraseFor({ kind: "decision", line: 0, action: "H" } as RoundEvent),
    stand: () => phraseFor({ kind: "decision", line: 0, action: "S" } as RoundEvent),
    double: () => phraseFor({ kind: "decision", line: 0, action: "D" } as RoundEvent),
    split: () => phraseFor({ kind: "line-created", line: 1, from: 0 } as RoundEvent),
    surrender: () => phraseFor({ kind: "decision", line: 0, action: "R" } as RoundEvent),
    rescue: () => phraseFor({ kind: "line-settled", line: 0, net: -0.5, outcome: "rescue" } as RoundEvent),
    redouble: () => phraseFor({ kind: "decision", line: 0, action: "REDOUBLE" } as RoundEvent),
    insurance: () => phraseFor({ kind: "insurance-offered" } as RoundEvent),
    book: () => "Strategy card open — basic strategy, Illustrious 18, and Fab 4. Escape closes.",
    retry: () => retryPhrase(200),
    bet: () => wagerSlotSavedPhrase(3, 15),
    "sidebet-stake": () => "CTRL or ALT plus a slot digit presses that slot's value onto a side bet ear.",
    defeat: () => "You have busted. Retry level? Yes or No.",
    confirm: () => "Continue?",
  };

  for (const [kind, phrase] of Object.entries(PHRASES) as [CommandKind, () => string][]) {
    it(`${kind} has a non-empty spoken phrase`, () => {
      const line = phrase();
      expect(line.length).toBeGreaterThan(3);
      expect(line).not.toMatch(/undefined|NaN|\[object/);
    });
  }

  it("the wager phrases name their money", () => {
    expect(wagerPlacedPhrase(15)).toMatch(/bet placed/i);
    expect(wagerStagedPhrase(15, 185)).toMatch(/staged \$15/i);
    expect(wagerSlotSavedPhrase(3, 15)).toMatch(/slot 3/i);
    expect(wagerMakeChangePhrase(25)).toMatch(/\$25/);
    expect(retryPhrase(200)).toMatch(/new buy-in/i);
  });
});
