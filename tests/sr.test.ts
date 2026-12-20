/**
 * The virtual screen reader battery (@guidepup/virtual-screen-reader): what a
 * real reader would say, asserted as spoken-phrase logs. The virtual reader
 * walks the mounted shell — the bar's buttons carry their names, the state
 * panel's headings navigate, and the announcer's live region speaks its line.
 */
// @vitest-environment jsdom
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { virtual } from "@guidepup/virtual-screen-reader";
import { CommandBus } from "../src/ui/input/bus.ts";
import { mountControls } from "../src/ui/input/controls.ts";
import { mountWagerPanel, type WagerBoardApi } from "../src/ui/wager.ts";
import { mountDomShell, registerObject } from "../src/ui/domshell.ts";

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

let controls: ReturnType<typeof mountControls>;
let wager: ReturnType<typeof mountWagerPanel>;

beforeEach(async () => {
  localStorage.clear();
  mountShellHtml();
  mountDomShell();
  const bus = new CommandBus();
  controls = mountControls(bus);
  controls.setMode("idle");
  wager = mountWagerPanel(fakeBoard);
  registerObject("bankroll", "text", "Bankroll $200 units.");
  // the state panel rebuilds on the next macrotask (domshell coalesces
  // registrations) — flush it before the reader starts so traversal and
  // heading navigation see the sections (guidepup 0.33 requirement)
  await new Promise((resolve) => setTimeout(resolve, 0));
  await virtual.start({ container: document.body });
});

afterEach(async () => {
  await virtual.stop();
  controls.destroy();
  wager.destroy();
});

describe("the virtual screen reader — the bar and the panels", () => {
  it("speaks every control bar button with its accessible name", async () => {
    // walk until the bar's Deal button is spoken (capped) — the state panel
    // + utilities read first under guidepup 0.33
    for (let i = 0; i < 60; i++) {
      await virtual.next();
      const spoken = (await virtual.spokenPhraseLog()).join(" | ");
      if (/button, Deal/i.test(spoken)) break;
    }
    const log = await virtual.spokenPhraseLog();
    const spoken = log.join(" | ");
    expect(spoken).toMatch(/deal/i);
    expect(spoken).toMatch(/book/i);
    // the aria-labels carry the key chips — the names a voice user targets
    expect(spoken).toMatch(/\(key D\)/);
  });

  it("the state panel's headings navigate — Money and Controls are speakable sections", async () => {
    // walk until the bankroll section is spoken (capped) — traversal position
    // varies with environment timing, the flush only guarantees it is speakable
    for (let i = 0; i < 60; i++) {
      await virtual.next();
      const spoken = (await virtual.spokenPhraseLog()).join(" | ");
      if (/bankroll/i.test(spoken)) break;  // the heading + its section text are both in the log
    }
    const log = await virtual.spokenPhraseLog();
    const spoken = log.join(" | ");
    expect(spoken).toMatch(/heading, Money, level 2/i);
    expect(spoken).toMatch(/bankroll \$200/i);
  });

  it("the wager workflow's buttons speak their names — slots, custom amount, continue, sweep", async () => {
    wager.open({ kind: "bet" });
    for (let i = 0; i < 110; i++) await virtual.next();
    const log = await virtual.spokenPhraseLog();
    const spoken = log.join(" | ");
    expect(spoken).toMatch(/select your amount for the main bet/i);
    expect(spoken).toMatch(/slot 1 is empty — open the bet slot builder/i);
    expect(spoken).toMatch(/custom amount for the main bet, in dollars/i);
    expect(spoken).toMatch(/sweep the felt/i);
  });
});
