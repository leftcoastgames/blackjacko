/**
 * The DOM shell battery (jsdom): the dual-region announcer and its pacer,
 * the repeat ring with its utility-cluster button, the one-time storage
 * migration to the numero.* names, and the state panel's navigable sections —
 * the domshell-scoped half of the four-regime guarantees.
 */
// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import {
  announce,
  mountDomShell,
  mountUtilityButtons,
  migrateStorage,
  recentAnnouncements,
  registerObject,
  setSingleKeysEnabled,
  singleKeysEnabled,
  feltKeysMuted,
  anyModalOpen,
} from "../src/ui/domshell.ts";
import { mountBook } from "../src/ui/book/book.ts";
import { blackjackRuleset } from "../src/core/rules.ts";
import { CommandBus } from "../src/ui/input/bus.ts";
import { mountControls, resolveButtons, type ControlsHandle } from "../src/ui/input/controls.ts";
import { HumanStrategy, type FundsGate } from "../src/ui/input/human.ts";

/** The shell's static HTML, exactly as index.html ships it. */
function mountShellHtml(): void {
  document.body.innerHTML = `
    <main id="numero-app">
      <div id="game"></div>
      <div id="sr-announcer" aria-live="polite" aria-atomic="true"><span id="sr-announcer-a"></span><span id="sr-announcer-b"></span></div>
      <div id="sr-state"></div>
    </main>`;
}

/** Fire one key at the felt the way a browser would. */
function press(key: string, target: HTMLElement = document.body): void {
  target.dispatchEvent(new KeyboardEvent("keydown", { key, bubbles: true, cancelable: true }));
}

/** The announcer's current line — the dual regions concatenate to exactly the last line. */
function spoken(): string {
  return document.getElementById("sr-announcer")?.textContent ?? "";
}

let bus: CommandBus;
let controls: ControlsHandle;
let seen: { kind: string; take?: boolean; slot?: number }[];

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  mountShellHtml();
  mountDomShell();
  setSingleKeysEnabled(true);
  bus = new CommandBus();
  seen = [];
  bus.on((c) => seen.push(c as { kind: string; take?: boolean; slot?: number }));
  controls = mountControls(bus);
  controls.setMode("idle");
});

afterEach(() => {
  controls.destroy();
  vi.useRealTimers();
});

describe("the announcer's dual regions (S6)", () => {
  it("speaks by alternating children — the same line twice still mutates", () => {
    announce("Line one.");
    expect(spoken()).toBe("Line one.");
    vi.advanceTimersByTime(700);
    announce("Line two.");
    expect(spoken()).toBe("Line two.");
    vi.advanceTimersByTime(700);
    announce("Line two."); // identical consecutive line
    expect(spoken()).toBe("Line two.");
    const a = document.getElementById("sr-announcer-a");
    const b = document.getElementById("sr-announcer-b");
    expect([a?.textContent, b?.textContent].filter((t) => t === "Line two.")).toHaveLength(1);
    expect(document.getElementById("sr-announcer")?.getAttribute("aria-live")).toBe("polite");
    expect(document.getElementById("sr-announcer")?.getAttribute("aria-atomic")).toBe("true");
  });

  it("paces a burst: one line per beat, in order", () => {
    announce("First.");
    announce("Second.");
    expect(spoken()).toBe("First.");
    vi.advanceTimersByTime(650);
    expect(spoken()).toBe("Second.");
  });
});

describe("the repeat ring (Z and its button)", () => {
  it("Z re-speaks the last lines without re-recording them", () => {
    announce("One.");
    vi.advanceTimersByTime(700);
    announce("Two.");
    vi.advanceTimersByTime(700);
    expect(recentAnnouncements()).toEqual(["One.", "Two."]);
    press("z");
    expect(spoken()).toMatch(/one\./i);
    expect(spoken()).toMatch(/two\./i);
    expect(recentAnnouncements()).toEqual(["One.", "Two."]); // the repeat is not a new line
  });

  it("the Repeat button rides the utility cluster — voice and switch can name it", () => {
    const cluster = mountUtilityButtons();
    const repeatBtn = document.getElementById("numero-repeat-btn") as HTMLButtonElement;
    expect(cluster.contains(repeatBtn)).toBe(true);
    expect(repeatBtn.getAttribute("aria-label")).toMatch(/repeat — re-speak the last announcements/i);
    announce("Something worth hearing.");
    vi.advanceTimersByTime(700);
    repeatBtn.click();
    expect(spoken()).toMatch(/something worth hearing/i);
  });
});

describe("the storage migration (the naming sweep's kindness)", () => {
  it("retired blackjacko.* and bjfx.* keys survive as numero.* — once, and the old names die", () => {
    localStorage.setItem("blackjacko.captions", "0");
    localStorage.setItem("blackjacko.verbosity", "0");
    localStorage.setItem("blackjacko.speed", "0.5");
    localStorage.setItem("blackjacko.table", JSON.stringify({ game: "sp21", decks: 2 }));
    localStorage.setItem("blackjacko.chips.slots", JSON.stringify([[5, 5], []]));
    localStorage.setItem("bjfx.sfx.muted", "1");
    localStorage.setItem("bjfx.vfx", "{}");
    localStorage.setItem("bjfx.chips", "{}");
    localStorage.setItem("numero.speed", "0.25"); // a newer value already stands — it wins
    migrateStorage();
    expect(localStorage.getItem("numero.captions")).toBe("0");
    expect(localStorage.getItem("numero.verbosity")).toBe("0");
    expect(localStorage.getItem("numero.speed")).toBe("0.25"); // preserved, not clobbered
    expect(localStorage.getItem("numero.table")).toContain("sp21");
    expect(localStorage.getItem("numero.chips.slots")).toContain("[5,5]");
    expect(localStorage.getItem("numero.sfx.muted")).toBe("1");
    expect(localStorage.getItem("numero.vfx")).toBe("{}");
    expect(localStorage.getItem("numero.chip-prefs")).toBe("{}");
    for (const oldKey of [
      "blackjacko.captions",
      "blackjacko.verbosity",
      "blackjacko.speed",
      "blackjacko.table",
      "blackjacko.chips.slots",
      "bjfx.sfx.muted",
      "bjfx.vfx",
      "bjfx.chips",
    ]) {
      expect(localStorage.getItem(oldKey)).toBeNull();
    }
  });
});

describe("the state panel's sections (S8)", () => {
  it("renders navigable headings — Money, Table, Controls — never one run-on line", () => {
    registerObject("bankroll", "text", "Bankroll $200 units."); // Money
    registerObject("control deal", "button", "Deal, double, standard cut, buy-in."); // Controls — role-routed
    registerObject("count hud", "text", "Running plus one, true plus one."); // Table — the default
    const panel = document.getElementById("sr-state") as HTMLElement;
    const headings = [...panel.querySelectorAll("h2")].map((h) => h.textContent);
    expect(headings).toEqual(["Money", "Table", "Controls"]); // the section order is the reading order
    expect(panel.textContent).not.toMatch(/ · /); // the run-on joiner is gone
  });
});

describe("the Book under the modal law (S4)", () => {
  it("the book opens as a modal and stands the felt's keys down", async () => {
    // a stand-in for the felt's single-key listener — the real one mounts with
    // the control bar (landing 5); the mechanism under test is the same gate
    const seen: string[] = [];
    window.addEventListener("keydown", (e) => {
      if (!feltKeysMuted(e)) seen.push(e.key);
    });
    const book = mountBook(blackjackRuleset({ decks: 1 }));
    book.toggle();
    expect(anyModalOpen()).toBe(true);
    press("h"); // a play command under the open card — refused by scoping
    expect(seen).toEqual([]);
    press("Escape");
    expect(anyModalOpen()).toBe(false);
    press("h"); // the card closed — the felt hears it again
    expect(seen).toEqual(["h"]);
    book.destroy();
  });
});

describe("the roving focus (K1)", () => {
  it("a mode flip that kills the focused button moves focus to the Book — and never yanks a live one", () => {
    const deal = document.getElementById("numero-btn-deal-double") as HTMLButtonElement;
    deal.focus();
    controls.setMode("busy"); // every action dies
    expect(document.activeElement?.id).toBe("numero-btn-book"); // the Book is the fallback
    controls.setMode("play", { double: true, split: true, surrender: true });
    expect(document.activeElement?.id).toBe("numero-btn-book"); // the Book still lives — focus is never stolen
    // but a dead focused action does move: idle kills Hit, and Deal (first live) takes the focus
    (document.getElementById("numero-btn-hit-take") as HTMLButtonElement).focus();
    controls.setMode("idle");
    expect(document.activeElement?.id).toBe("numero-btn-deal-double");
  });

  it("focus outside the bar is never stolen", () => {
    const outside = document.createElement("button");
    outside.id = "outside";
    document.body.appendChild(outside);
    outside.focus();
    controls.setMode("busy");
    expect(document.activeElement?.id).toBe("outside");
  });
});

describe("the single-key turn-off (2.1.4)", () => {
  it("off: bare letters do nothing, buttons keep commanding", () => {
    setSingleKeysEnabled(false);
    press("d");
    press("b");
    expect(seen).toEqual([]);
    // the button still works — the law's other half
    (document.getElementById("numero-btn-deal-double") as HTMLButtonElement).click();
    expect(seen.map((c) => c.kind)).toEqual(["deal"]);
    setSingleKeysEnabled(true);
  });

  it("off persists, and the bar's handles() follows", () => {
    setSingleKeysEnabled(false);
    expect(singleKeysEnabled()).toBe(false);
    expect(controls.handles("d")).toBe(false);
    expect(controls.handles("Enter")).toBe(true); // button activation is always a command
    setSingleKeysEnabled(true);
    expect(controls.handles("d")).toBe(true);
  });
});

describe("the refused press (S7, 3.3.1)", () => {
  it("an unaffordable insurance Y speaks its refusal and never resolves the prompt", async () => {
    const funds: FundsGate = { double: () => true, split: () => true, insurance: () => false };
    const human = new HumanStrategy(bus, controls, funds);
    const answer = human.insurance({
      ruleset: blackjackRuleset({ decks: 1 }),
      upcard: 11,
      betUnits: 1,
      tc: 3,
      rawTc: 3,
      playerCards: [8, 6],
    });
    // the question itself is spoken (S2) — captions alone are aria-hidden
    expect(spoken()).toMatch(/would you like to buy insurance\?/i);
    // the Yes button sits out (the afford law)
    expect(resolveButtons("insurance", { afford: false }).find((b) => b.id === "hit-take")?.enabled).toBe(false);
    // the Y press: refused out loud, the prompt stands
    press("y");
    expect(spoken()).toMatch(/can't cover the hedge/i);
    vi.advanceTimersByTime(10);
    // No resolves it
    press("n");
    await expect(answer).resolves.toBe(false);
    human.dispose();
  });

  it("a play prompt speaks the hand, and a disabled key press is never silent", () => {
    const human = new HumanStrategy(bus, controls, { double: () => true, split: () => true, insurance: () => true });
    void human.play({
      total: 16,
      soft: false,
      cardCount: 2,
      cards: [10, 6],
      up: 10,
      canDouble: true,
      canSplit: false,
      canSurrender: true,
      canRescue: false,
      canRedouble: false,
      doubled: false,
      fromSplit: false,
      splitOf: 0,
      tc: null,
    } as Parameters<HumanStrategy["play"]>[0]);
    expect(spoken()).toMatch(/your hand: 16, dealer shows ten/i);
    press("p"); // split is disabled on 10-6 — a refusal, not silence
    expect(spoken()).toMatch(/split is not available/i);
    press("h"); // hit resolves the prompt
    expect(seen.map((c) => c.kind)).toContain("hit");
    human.dispose();
  });
});
