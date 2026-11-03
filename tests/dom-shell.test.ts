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
  feltKeysMuted,
  anyModalOpen,
} from "../src/ui/domshell.ts";
import { mountBook } from "../src/ui/book/book.ts";
import { blackjackRuleset } from "../src/core/rules.ts";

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

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  mountShellHtml();
  mountDomShell();
  setSingleKeysEnabled(true);
});

afterEach(() => {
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
