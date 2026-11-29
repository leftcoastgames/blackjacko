/**
 * The axe battery — automated WCAG scanning over every mounted shell state
 * (axe-core in jsdom): the bar in each mode, the wager builder, the Book.
 * The floor, not the ceiling — the regime journeys are the guarantee
 * (Deque: automated tools find ~57% of issues; GDS: all tools combined miss
 * 29%). Color-contrast is covered exactly by contrast.test.ts against the
 * real palette — jsdom cannot compute canvas ink, so the rule is disabled
 * here rather than lied about.
 */
// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import axe from "axe-core";
import { CommandBus } from "../src/ui/input/bus.ts";
import { mountControls } from "../src/ui/input/controls.ts";
import { mountWagerPanel, type WagerBoardApi } from "../src/ui/wager.ts";
import { mountBook } from "../src/ui/book/book.ts";
import { mountHelp } from "../src/ui/help.ts";
import { mountDomShell, mountUtilityButtons } from "../src/ui/domshell.ts";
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

const fakeBoard: WagerBoardApi = {
  wagerPool: () => [5, 5, 5, 5, 5, 25],
  slotValue: () => 0,
  placeWager: () => Promise.resolve(true),
  stakeSide: () => true,
  sidePicks: () => [undefined, undefined],
  stageIntoSlot: () => Promise.resolve(true),
  reclaimFelt: () => undefined,
  heldPromos: () => [],
  stakes: () => ({ min: 1, max: 25 }),
  standingStake: () => ({ main: 0, mainPromos: [], sides: [0, 0] }),
};

/** The scan queue — axe-core hard-errors on concurrent runs, so scans serialize behind each other (the load-cascade's guard). */
let scanChain: Promise<unknown> = Promise.resolve();

/** Scan the current document (serialized) and fail with the violations printed. */
async function scan(): Promise<{ violations: { id: string; impact: string; nodes: { target: string[] }[] }[]; testEngine: { name: string }; incomplete: unknown }> {
  const run = scanChain.then(async () =>
    axe.run(document.body, {
      // canvas ink is untestable in jsdom — contrast.test.ts owns the palette law
      rules: { "color-contrast": { enabled: false } },
    }),
  );
  scanChain = run.catch(() => undefined); // a failed scan never poisons the queue
  return run as unknown as ReturnType<typeof scan>;
}

/** Scan and fail with the violations printed. */
async function expectClean(): Promise<void> {
  const results = await scan();
  const lines = results.violations.map(
    (v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`,
  );
  expect(lines, `axe violations:\n${lines.join("\n")}`).toEqual([]);
}

let controls: ReturnType<typeof mountControls>;

beforeEach(() => {
  localStorage.clear();
  mountShellHtml();
  mountDomShell();
  mountUtilityButtons();
  controls = mountControls(new CommandBus());
  controls.setMode("idle");
});

afterEach(() => {
  controls.destroy();
});

describe("axe over the mounted shells", () => {
  it("idle bar: clean", async () => {
    await expectClean();
  });

  it("play bar: clean", async () => {
    controls.setMode("play", { double: true, split: true, surrender: true });
    await expectClean();
  });

  it("insurance bar (even money, hedge unaffordable): clean", async () => {
    controls.setMode("insurance", { evenMoney: true, afford: false });
    await expectClean();
  });

  it("bust bar (the retry door): clean", async () => {
    controls.setMode("bust");
    await expectClean();
  });

  it("the wager builder, open with a staged bet: clean", async () => {
    const wager = mountWagerPanel(fakeBoard);
    wager.open({ kind: "bet" });
    await expectClean();
    wager.destroy();
  });

  it("the Book, open: clean", async () => {
    const book = mountBook(blackjackRuleset({ decks: 1 }));
    book.toggle();
    await expectClean();
    book.destroy();
  }, 30_000);

  it("the shortcuts card, open: clean", async () => {
    const help = mountHelp();
    help.toggle();
    await expectClean();
    help.destroy();
  }, 30_000);

  it("the engine itself is wired — a scan runs and reports axe-core", async () => {
    const results = await scan();
    expect(results.testEngine.name).toBe("axe-core"); // the engine ran
  }, 30_000);
});
