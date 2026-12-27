/**
 * The DOM behavior battery (jsdom): the mounted bar's mode law, the roving
 * focus, the modal trap-and-restore, the single-key scoping and turn-off
 * (2.1.4), the spoken insurance question (S2), the refused press (S7), the
 * wager builder's whole flow, the repeat ring, and the storage migration —
 * the four-regime guarantees at the DOM layer.
 */
// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach, vi } from "vitest";
import { CommandBus } from "../src/ui/input/bus.ts";
import { mountControls, resolveButtons } from "../src/ui/input/controls.ts";
import { HumanStrategy, type FundsGate } from "../src/ui/input/human.ts";
import { mountWagerPanel, type WagerBoardApi } from "../src/ui/wager.ts";
import { mountBook } from "../src/ui/book/book.ts";
import {
  announce,
  mountDomShell,
  mountUtilityButtons,
  migrateStorage,
  recentAnnouncements,
  registerObject,
  setSingleKeysEnabled,
  singleKeysEnabled,
  anyModalOpen,
} from "../src/ui/domshell.ts";
import { blackjackRuleset } from "../src/core/rules.ts";
import { mountPamphlet } from "../src/ui/pamphlet.ts";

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

/** A fake board for the wager panel: a spendable pool, six slots, a log of every commit — plus the held promos (token-keyed, ruled 2026-11-10). */
function fakeBoard(
  pool: number[],
  promos: { token: number; id: string; name: string; tier: string; denom: number; describe: string }[] = [],
): WagerBoardApi & { placed: number[][]; placedPromos: number[][]; slots: Map<number, number[]>; log: string[] } {
  const state = {
    pool: [...pool],
    placed: [] as number[][],
    placedPromos: [] as number[][],
    slots: new Map<number, number[]>(),
    log: [] as string[],
  };
  return {
    ...state,
    wagerPool: () => [...state.pool],
    slotValue: (n) => (state.slots.get(n) ?? []).reduce((a, b) => a + b, 0),
    stakeSide: () => true,
    sidePicks: () => [undefined, undefined],
    placeWager: (target, promoTokens) => {
      state.placed.push([...target]);
      state.placedPromos.push([...(promoTokens ?? [])]);
      state.pool = state.pool.filter((v) => ![...target].includes(v)); // simplification: exact multiset pull
      return Promise.resolve(true);
    },
    stageIntoSlot: (n, target) => {
      state.slots.set(n, [...target]);
      return Promise.resolve(true);
    },
    heldPromos: () => promos,
    reclaimFelt: () => state.log.push("sweep"),
    stakes: () => ({ min: 1, max: 25 }),
    standingStake: () => ({ main: 0, mainPromos: [], sides: [0, 0] }),
  };
}

let bus: CommandBus;
let controls: ReturnType<typeof mountControls>;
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

describe("the modal law (A3 — trap, restore, and stand the felt down)", () => {
  it("opening traps Tab inside and Escape closes, restoring the invoker's focus", () => {
    const board = fakeBoard([5, 5, 5, 5, 5, 25]);
    const wager = mountWagerPanel(board);
    const deal = document.getElementById("numero-btn-deal-double") as HTMLButtonElement;
    deal.focus();
    wager.open({ kind: "bet" });
    expect(anyModalOpen()).toBe(true);
    // Tab from the last focusable wraps to the first
    const panel = document.getElementById("numero-wager") as HTMLElement;
    const focusables = [...panel.querySelectorAll("button")] as HTMLButtonElement[];
    focusables[focusables.length - 1]!.focus();
    press("Tab");
    expect(panel.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).not.toBe(focusables[focusables.length - 1]);
    // Escape closes and focus comes home
    press("Escape");
    expect(anyModalOpen()).toBe(false);
    expect(document.activeElement).toBe(deal);
  });

  it("while the builder is open, the felt's single keys stand down (2.1.4 scoping)", () => {
    const board = fakeBoard([5, 5, 5, 5, 5, 25]);
    const wager = mountWagerPanel(board);
    wager.open({ kind: "bet" });
    seen.length = 0;
    press("d"); // Deal's key — must not command the table under a modal
    press("h");
    press("1");
    expect(seen).toEqual([]);
    wager.destroy();
  });

  it("the workflow commits through the board: amount in, Continue, Done", async () => {
    const board = fakeBoard([5, 5, 5, 5, 5, 25]);
    const wager = mountWagerPanel(board);
    wager.open({ kind: "bet" });
    expect(spoken()).toMatch(/select your amount/i); // no sides — the target step skips itself
    const input = document.querySelector("#numero-wager input") as HTMLInputElement;
    input.value = "15";
    input.dispatchEvent(new Event("input"));
    const cont = [...document.querySelectorAll("#numero-wager button")].find((b) => b.textContent === "Continue") as HTMLButtonElement;
    expect(cont.disabled).toBe(false);
    cont.click();
    const done = [...document.querySelectorAll("#numero-wager button")].find((b) => b.textContent === "Done") as HTMLButtonElement;
    done.click();
    await vi.advanceTimersByTimeAsync(0); // the commit is async — drain the cage's answer under the suite's fake timers
    expect(board.placed.at(-1)!.reduce((a, b) => a + b, 0)).toBe(15); // the cage composes 15 by its own law
    expect(anyModalOpen()).toBe(false);
    wager.destroy();
  });

  it("under the table minimum, Continue stays disabled with its reason on show", () => {
    // a $10 minimum against a typed $5: the hint must name the table's number
    const steep: WagerBoardApi = {
      wagerPool: () => [5],
      slotValue: () => 0,
      placeWager: () => Promise.resolve(false),
      stakeSide: () => false,
      sidePicks: () => [undefined, undefined],
      stageIntoSlot: () => Promise.resolve(true),
      reclaimFelt: () => undefined,
      heldPromos: () => [],
      stakes: () => ({ min: 10, max: 100 }),
      standingStake: () => ({ main: 0, mainPromos: [], sides: [0, 0] }),
    };
    const w = mountWagerPanel(steep);
    w.open({ kind: "bet" });
    const input = document.querySelector("#numero-wager input") as HTMLInputElement;
    input.value = "5";
    input.dispatchEvent(new Event("input"));
    const cont = [...document.querySelectorAll("#numero-wager button")].find((b) => b.textContent === "Continue") as HTMLButtonElement;
    expect(cont.disabled).toBe(true);
    const hint = [...document.querySelectorAll("#numero-wager .note")].find((n) => n.textContent !== "");
    expect(hint?.textContent).toMatch(/table takes \$10/i);
    w.destroy();
  });

  it("slot mode saves the typed amount to the named slot, then chains", async () => {
    const board = fakeBoard([5, 5, 5, 5, 5, 25]);
    const wager = mountWagerPanel(board);
    wager.open({ kind: "slot", slot: 3 });
    expect(document.getElementById("numero-wager-title")?.textContent).toMatch(/slot 3/i);
    const input = document.querySelector("#numero-wager input") as HTMLInputElement;
    input.value = "12.50";
    input.dispatchEvent(new Event("input"));
    const save = [...document.querySelectorAll("#numero-wager button")].find((b) => b.textContent === "Save to slot 3") as HTMLButtonElement;
    save.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(board.slots.get(3)!.reduce((a, b) => a + b, 0)).toBe(12.5); // the cage composes 12.50 by its own law
    expect(document.getElementById("numero-wager-title")?.textContent).toMatch(/slot 4/i); // the chain advances
    expect(anyModalOpen()).toBe(true);
    wager.destroy();
  });

  it("the promo step's buttons carry the chip's name and tier, with the law beside", () => {
    const board = fakeBoard([5, 5, 5], [
      { token: 1, id: "martingales-ghost", name: "Martingale's Ghost", tier: "rare", denom: 5, describe: "After a lost hand, the next win pays double." },
    ]);
    const wager = mountWagerPanel(board);
    wager.open({ kind: "bet" });
    const input = document.querySelector("#numero-wager input") as HTMLInputElement;
    input.value = "10";
    input.dispatchEvent(new Event("input"));
    ([...document.querySelectorAll("#numero-wager button")].find((b) => b.textContent === "Continue") as HTMLButtonElement).click();
    const ride = [...document.querySelectorAll("#numero-wager button")].find((b) =>
      b.getAttribute("aria-label")?.startsWith("Add Martingale's Ghost"),
    ) as HTMLButtonElement;
    expect(ride).toBeDefined();
    expect(ride.getAttribute("aria-label")).toMatch(/rare/); // the tier
    expect(document.querySelector("#numero-wager .promo .law")?.textContent).toMatch(/after a lost hand/i); // the law
    wager.destroy();
  });

  it("the promo step rides the picked chip through Done", async () => {
    const board = fakeBoard([5, 5, 5], [
      { token: 1, id: "martingales-ghost", name: "Martingale's Ghost", tier: "rare", denom: 5, describe: "After a lost hand, the next win pays double." },
    ]);
    const wager = mountWagerPanel(board);
    wager.open({ kind: "bet" });
    const input = document.querySelector("#numero-wager input") as HTMLInputElement;
    input.value = "10";
    input.dispatchEvent(new Event("input"));
    ([...document.querySelectorAll("#numero-wager button")].find((b) => b.textContent === "Continue") as HTMLButtonElement).click();
    const ride = [...document.querySelectorAll("#numero-wager button")].find((b) =>
      b.getAttribute("aria-label")?.startsWith("Add Martingale's Ghost"),
    ) as HTMLButtonElement;
    const rideLabel = ride.getAttribute("aria-label");
    ride.click();
    const ridden = [...document.querySelectorAll("#numero-wager button")].find(
      (b) => b.getAttribute("aria-label") === rideLabel?.replace("Add", "Remove"),
    ) as HTMLButtonElement;
    expect(ridden.getAttribute("aria-pressed")).toBe("true");
    const done = [...document.querySelectorAll("#numero-wager button")].find((b) => b.textContent === "Done") as HTMLButtonElement;
    done.click();
    await vi.advanceTimersByTimeAsync(0);
    expect(board.placedPromos.at(-1)).toEqual([1]); // the chip's inventory token (ruled 2026-11-10)
    expect(board.placed.at(-1)!.reduce((a, b) => a + b, 0)).toBe(10); // the cage composes by its own law
    expect(anyModalOpen()).toBe(false);
    wager.destroy();
  });

  it("a side stake never sees the promo step — promos ride the main only", () => {
    const board = fakeBoard([5, 5], [
      { token: 7, id: "peek", name: "Peek", tier: "uncommon", denom: 25, describe: "The hole is known." },
    ]);
    const withSide: WagerBoardApi = { ...board, sidePicks: () => ["peek", undefined] };
    const wager = mountWagerPanel(withSide);
    wager.open({ kind: "bet" });
    // the target step shows now (sides exist); picking the side goes straight to the amount
    const side = [...document.querySelectorAll("#numero-wager button")].find(
      (b) => b.textContent === "Bet the peek side bet",
    ) as HTMLButtonElement;
    side.click();
    expect(document.getElementById("numero-wager-title")?.textContent).toMatch(/select your amount/i);
    expect(
      [...document.querySelectorAll("#numero-wager button")].some((b) => b.getAttribute("aria-label")?.includes("Add Peek")),
    ).toBe(false);
    wager.destroy();
  });

  it("the sweep fires through the board from the workflow's foot", () => {
    const board = fakeBoard([5, 5, 5, 5, 5, 25]);
    const wager = mountWagerPanel(board);
    wager.open({ kind: "bet" });
    const sweep = [...document.querySelectorAll("#numero-wager button")].find(
      (b) => b.textContent === "Sweep the felt",
    ) as HTMLButtonElement;
    sweep.click();
    expect(board.log).toContain("sweep");
    wager.destroy();
  });
});

describe("the Book under the modal law (S4)", () => {
  it("the book opens as a modal and stands the felt's keys down", async () => {
    const book = mountBook(blackjackRuleset({ decks: 1 }));
    book.toggle();
    expect(anyModalOpen()).toBe(true);
    seen.length = 0;
    press("h"); // a play command under the open card — refused by scoping
    expect(seen).toEqual([]);
    press("Escape");
    expect(anyModalOpen()).toBe(false);
    book.destroy();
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
    expect(spoken()).toMatch(/can't afford insurance/i);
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

  it("closing the pamphlet by Escape pops the modal stack — the felt's keys unmute (E22)", () => {
    const pamph = mountPamphlet();
    pamph.open();
    expect(anyModalOpen()).toBe(true); // the pamphlet holds the stack
    press("Escape");
    expect(anyModalOpen()).toBe(false); // the contract: onClose closes — the stack drains
    pamph.destroy();
  });

  it("the pamphlet strips the count from the play prompt (E22)", () => {
    const view = {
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
      tc: 3,
      rawTc: 3,
      runningCount: 9,
      decksRemaining: 3,
    } as Parameters<HumanStrategy["play"]>[0];
    const hidden = new HumanStrategy(bus, controls, { double: () => true, split: () => true, insurance: () => true }, undefined, () => true);
    void hidden.play(view);
    expect(spoken()).toMatch(/your hand: 16, dealer shows ten/i);
    expect(spoken()).not.toMatch(/true count/i); // the paper is over the HUD — the prompt loses its index clause
    hidden.dispose();
    const seen2 = new HumanStrategy(bus, controls, { double: () => true, split: () => true, insurance: () => true }, undefined, () => false);
    void seen2.play(view);
    expect(spoken()).toMatch(/true count plus 3/i); // without the pamphlet the index speaks as always
    seen2.dispose();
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
    registerObject("bankroll", "text", "Bankroll $200 units.");
    vi.advanceTimersByTime(16); // the coalesced rebuild flushes on the next macrotask
    const panel = document.getElementById("sr-state") as HTMLElement;
    const headings = [...panel.querySelectorAll("h2")].map((h) => h.textContent);
    expect(headings).toContain("Money");
    expect(headings).toContain("Controls");
    expect(panel.textContent).not.toMatch(/ · /); // the run-on joiner is gone
  });
  it("a staked ear's spoken name carries its standing value", () => {
    registerObject("side bet label 1", "text", "Perfect Pairs side bet spot, $5 staked.");
    vi.advanceTimersByTime(16); // the coalesced rebuild flushes on the next macrotask
    const panel = document.getElementById("sr-state") as HTMLElement;
    expect(panel.textContent).toContain("Perfect Pairs side bet spot");
    expect(panel.textContent).toContain("$5 staked");
  });
});
