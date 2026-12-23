/**
 * The regime journeys (Layer 2) — one scripted game, four ways of driving it.
 * Every test title is a feature-matrix cell: tests/feature-matrix.test.ts
 * fails the build if a matrix row names a test that does not exist.
 *
 * The seeds are deterministic (scripts/find-e2e-seeds.ts): every journey cuts
 * at the standard mid-shoe position, so the keyboard and structure journeys
 * assert exact cards, exact settle lines, and exact bankrolls.
 */
import { test, expect } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import {
  SEED_INSURANCE,
  SEED_PLAIN,
  SEED_SPLIT,
  bankroll,
  betWithKeyboard,
  bootToCut,
  cutWithKeyboard,
  heard,
  key,
  mark,
  playRound,
  tabTo,
  transcript,
} from "./helpers.ts";

/** On a failure, dump the spoken transcript — the journeys' assertions all read it, so the stall is in these lines. */
test.afterEach(async ({ page }, testInfo) => {
  if (testInfo.status === "failed" || testInfo.status === "timedOut") {
    const t = await page
      .evaluate(() => (window as unknown as { __numeroSpoken?: string[] }).__numeroSpoken?.join("\n") ?? "")
      .catch((e) => `transcript evaluate failed: ${e.message}`);
    const boot = await page.evaluate(() => performance.timeOrigin).catch(() => "n/a");
    console.log(`\n=== failed: ${testInfo.title} — bootTime ${boot} — the spoken transcript ===\n${t}\n=== end transcript ===`);
  }
});

test.describe("the golden journey — keyboard (the switch/OS-voice proxy)", () => {
  test.skip(({ browserName }) => test.info().project.name !== "keyboard", "keyboard project only");

  test("e2e: golden journey — keyboard", async ({ page }) => {
    await bootToCut(page, SEED_PLAIN);
    await cutWithKeyboard(page);
    const betMark = await mark(page);
    await betWithKeyboard(page);
    await playRound(page, ["s"], { since: betMark }); // soft 20 v seven: stand
    await heard(page, "Your hand: soft 20, dealer shows seven");
    await heard(page, "Dealer busts with 24!");
    await heard(page, "Hand 1: win, plus 5 units.");
    await heard(page, "Round over, plus 5 units.");
    await expect(await bankroll(page)).toBe(205);
    // the bankroll's SR entry refreshed with the paint (S3)
    await expect
      .poll(() => page.locator("#sr-state").textContent())
      .toContain("Bankroll $205");

    // the saved slots: build one, then bet it by digit — the money layer's memory.
    // The Bet corner button is the door that works with a bet still standing on the
    // circle (K4: the bankroll tap's hidden gesture could never serve a keyboard).
    const since = await mark(page);
    await page.getByRole("button", { name: /^Bet — open the bet builder/ }).click();
    await heard(page, "The bet workflow. Select your bet.", { since });
    await tabTo(page, /Bet the main bet/);
    await key(page, "Enter");
    await heard(page, "Select your amount.", { since });
    await tabTo(page, /Slot 2 is empty/); // the slot quick picks — an empty one opens the slot builder
    await key(page, "Enter");
    await heard(page, "The bet slot builder — enter an amount for slot 2.", { since });
    await page.getByLabel(/Amount to save, in dollars, for slot 2/).fill("25");
    await page.getByRole("button", { name: "Save to slot 2", exact: true }).click(); // exact: the slot pickers' aria ("Save to slot 2 (empty)") substring-matches the same words
    await heard(page, "Saved $25 to slot 2.", { since });
    await page.getByRole("button", { name: "Close the bet slot builder" }).click();
    await expect(page.locator("#numero-wager")).toBeHidden();
    await key(page, "2");
    await heard(page, "Slot 2 — $25 to the circle.", { since });
    await expect(await bankroll(page)).toBe(205);
  });

  test("e2e: the insurance question is spoken and answerable", async ({ page }) => {
    await bootToCut(page, SEED_INSURANCE);
    await cutWithKeyboard(page);
    const betMark = await mark(page);
    await betWithKeyboard(page);
    await playRound(page, ["s"], { since: betMark }); // decline the hedge, then stand on twelve
    // S2's proof in the real page: the question reaches the SR layer, not just the captions
    await heard(page, "Would you like to buy insurance?");
    await heard(page, "Your hand: 12, dealer shows ace");
    await heard(page, "Hand 1: loss, minus 5 units.");
    await heard(page, "Round over, minus 5 units.");
    await expect(await bankroll(page)).toBe(195);
  });

  test("e2e: the split journey", async ({ page }) => {
    await bootToCut(page, SEED_SPLIT);
    await cutWithKeyboard(page);
    const betMark = await mark(page);
    await betWithKeyboard(page);
    await playRound(page, ["p", "s", "s"], { since: betMark });
    await heard(page, "Your hand: a pair of twos, dealer shows seven");
    await heard(page, "You won both split hands.");
    await heard(page, "Round over, plus 10 units.");
    await expect(await bankroll(page)).toBe(210);
  });

  test("e2e: the bust retry — the New Buy-In door (C1)", async ({ page }) => {
    await bootToCut(page, SEED_PLAIN);
    await cutWithKeyboard(page);
    // raise the table minimum over the whole bank: the Options tab stages it, the next shoe applies it
    await page.getByRole("button", { name: /^Options — toggle/ }).click();
    await page.getByRole("button", { name: /^Table —/ }).click();
    await page.getByLabel("Table minimum bet").fill("1000");
    await page.keyboard.press("Escape"); // closing commits the staged batch — the clean break: save and reload
    await heard(page, "Cut the deck.", { timeout: 90_000 }); // the reload's boot ceremony — the fresh page's transcript is all new
    await key(page, "d");
    await heard(page, "Your bank is under the table minimum");
    // the defeat question — the same Yes/No bindings as insurance (ruled 2026-11-07)
    await heard(page, "you have busted. Retry level? Yes or No.");
    await expect(page.getByRole("button", { name: /^No/ })).toBeEnabled();
    await key(page, "n"); // No first — the manual door stands beneath the question (C1)
    await heard(page, "Staying down — the New Buy-In door stands.");
    await expect(page.getByRole("button", { name: /New Buy-In/ })).toBeVisible();
    await key(page, "d");
    await heard(page, "New buy-in — $200 in red chips. The night continues.");
    await expect(await bankroll(page)).toBe(200);
    // the accuracy accounting reset with the buy-in
    const accuracy = await page.evaluate(() => (window as unknown as { __numero?: { accuracy(): unknown } }).__numero?.accuracy());
    expect(accuracy).toMatchObject({ mistake: "—", shoe: "—", session: "—" });
  });

  test("e2e: the Book opens as a modal and stands the felt's keys down", async ({ page }) => {
    await bootToCut(page, SEED_PLAIN);
    await cutWithKeyboard(page);
    await key(page, "b");
    await heard(page, "Strategy card open");
    const lines = (await transcript(page)).split("\n").length;
    await key(page, "h"); // a play key under the open card — nothing happens
    await page.waitForTimeout(300);
    expect((await transcript(page)).split("\n").length).toBe(lines);
    await key(page, "Escape");
    await expect(page.locator("#numero-book")).toBeHidden();
  });

  test("e2e: repeat-last re-speaks through the button path", async ({ page }) => {
    await bootToCut(page, SEED_PLAIN);
    await cutWithKeyboard(page);
    const since = await mark(page);
    await key(page, "z");
    await heard(page, /shoe is fresh/, { since }); // the repeat carries the recent ring, freshly
    const since2 = await mark(page);
    await page.getByRole("button", { name: /Repeat — re-speak/ }).click();
    await heard(page, /shoe is fresh/, { since: since2 });
  });

  test("e2e: the shortcuts card opens by key and by button", async ({ page }) => {
    await bootToCut(page, SEED_PLAIN);
    await key(page, "?");
    await heard(page, "Shortcuts card open.");
    await key(page, "Escape");
    await expect(page.locator("#numero-help")).toBeHidden();
    await page.getByRole("button", { name: /Shortcuts and controls/ }).click();
    await heard(page, "Shortcuts card open.");
  });

  test("e2e: the workflow stakes by name — amount, continue, done", async ({ page }) => {
    await bootToCut(page, SEED_PLAIN);
    await cutWithKeyboard(page);
    await key(page, "d");
    await heard(page, "The bet workflow. Select your bet."); // the seed's table carries sides — the target step speaks
    await page.getByRole("button", { name: "Bet the main bet" }).click();
    await heard(page, "Select your amount.");
    await page.getByRole("textbox").fill("10");
    await page.getByRole("button", { name: /^Continue/ }).click();
    await page.getByRole("button", { name: /^Done/ }).click();
    await heard(page, "Bet placed"); // the cage composed and staked — value true
  });
});

test.describe("the golden journey — touch", () => {
  test.skip(({ browserName }) => test.info().project.name !== "touch", "touch project only");

  test("e2e: golden journey — touch", async ({ page }) => {
    await bootToCut(page, SEED_PLAIN);
    // tap-to-cut (T1): the tap's own row seats the cut
    const { width, height } = page.viewportSize() ?? { width: 390, height: 844 };
    await page.touchscreen.tap(width / 2, height / 2);
    await heard(page, "Cut set.");
    await heard(page, "The shoe is fresh");
    // the no-drag bet: tap the Deal button, then the workflow's buttons — one question per step
    await page.getByRole("button", { name: /^Deal \(key D\)$/ }).tap();
    await heard(page, "The bet workflow. Select your bet.");
    await page.getByRole("button", { name: "Bet the main bet" }).tap();
    await heard(page, "Select your amount.");
    await page.getByLabel(/Custom amount for the main bet/).fill("25");
    await page.getByRole("button", { name: "Continue" }).tap();
    await heard(page, /Use any promo chips\?|Add another bet, or press Done\./);
    await page.getByRole("button", { name: /Done — stake every configured bet/ }).tap();
    await heard(page, "Your current main bet is $25.");
    await expect(page.locator("#numero-wager")).toBeHidden();
    await page.getByRole("button", { name: /^Deal \(key D\)$/ }).tap();
    await heard(page, "New hand.");
    // answer whatever the shoe deals: stand by tap, decline any hedge by tap
    for (let guard = 0; guard < 12; guard++) {
      await expect
        .poll(async () => {
          const t = await transcript(page);
          return /Your hand:|Would you like|Round over/.test(t) ? "prompt" : "wait";
        })
        .toBe("prompt");
        const t = await transcript(page);
        if (t.includes("Round over")) break;
        if (/Would you like/.test(t)) {
          await page.getByRole("button", { name: /No \(key N\)/ }).tap();
          continue;
        }
        await page.getByRole("button", { name: /^Stand \(key S\)$/ }).tap();
        await page.waitForTimeout(400);
    }
    await heard(page, /Hand 1: (win|loss|push)/);
    await heard(page, "Round over");
    // the saved slots by touch: build one through the corner Bet door's slot builder (the circle may
    // still hold the settled bet — the Deal button would deal), bet it through the workflow's quick pick
    await page.getByRole("button", { name: /^Bet — open the bet builder/ }).tap();
    await heard(page, "The bet workflow. Select your bet.");
    await page.getByRole("button", { name: "Bet the main bet" }).tap();
    await heard(page, "Select your amount.");
    await page.getByRole("button", { name: /Slot 2 is empty/ }).tap();
    await heard(page, "The bet slot builder — enter an amount for slot 2.");
    await page.getByLabel(/Amount to save, in dollars, for slot 2/).fill("5");
    await page.getByRole("button", { name: "Save to slot 2", exact: true }).tap();
    await heard(page, "Saved $5 to slot 2.");
    await page.getByRole("button", { name: "Close the bet slot builder" }).tap();
    await expect(page.locator("#numero-wager")).toBeHidden();
    await page.getByRole("button", { name: /^Bet — open the bet builder/ }).tap();
    await page.getByRole("button", { name: "Bet the main bet" }).tap();
    await page.getByRole("button", { name: /Bet \$5 from saved slot 2/ }).tap();
    await page.getByRole("button", { name: /Done — stake every configured bet/ }).tap();
    await heard(page, "Your current main bet is $5.");
    // the touch tail: every remaining corner-and-dialog act, by tap alone —
    // the builder's rack tools are gone by ruling (make change and sort are the cage's automatic laws) —
    await page.getByRole("button", { name: /Repeat — re-speak/ }).tap();
    await heard(page, /Your current main bet is \$5\./); // the repeat re-speaks the recent ring — the recap is the last word
    // the Book — a named dialog with a named close —
    await page.getByRole("button", { name: /^Book / }).tap();
    await heard(page, "Strategy card open");
    await page.getByRole("button", { name: /Close the strategy card/ }).tap();
    await expect(page.locator("#numero-book")).toBeHidden();
    // the shortcuts card —
    await page.getByRole("button", { name: /Shortcuts and controls/ }).tap();
    await heard(page, "Shortcuts card open.");
    await page.getByRole("button", { name: /Close the shortcuts card/ }).tap();
    await expect(page.locator("#numero-help")).toBeHidden();
    // the options menu — open, then its own Close button (Escape's button path) —
    await page.getByRole("button", { name: /^Options — toggle/ }).tap();
    await expect(page.locator("#numero-fx-panel")).toBeVisible();
    await page.getByRole("button", { name: /Close the options menu/ }).tap();
    await expect(page.locator("#numero-fx-panel")).toBeHidden();
    // the spoken state panel keeps the truth where a pointer player can't see it: sections, not a run-on line
    await expect
      .poll(() => page.locator("#sr-state").textContent())
      .toContain("Bankroll $");
  });

  test("e2e: the tap-to-cut waits for the release (WCAG 2.5.2, T1)", async ({ page }) => {
    await bootToCut(page, SEED_PLAIN);
    const { width, height } = page.viewportSize() ?? { width: 390, height: 844 };
    // press and hold on the deck: the cut must not seat on the down event
    await page.mouse.move(width / 2, height / 2);
    await page.mouse.down();
    await page.waitForTimeout(600);
    expect((await transcript(page))).not.toContain("Cut set.");
    await page.mouse.up();
    await heard(page, "Cut set.");
  });

  test("e2e: the bust retry door by touch", async ({ page }) => {
    await bootToCut(page, SEED_PLAIN);
    const { width, height } = page.viewportSize() ?? { width: 390, height: 844 };
    // the tap seats the cut on its release — retry until the ceremony confirms (the
    // pointer arming can race the prompt's announce on a cold page)
    for (let attempt = 0; attempt < 5 && !(await transcript(page)).includes("Cut set."); attempt++) {
      await page.touchscreen.tap(width / 2, height / 2);
      await page.waitForTimeout(1500);
    }
    await heard(page, "Cut set.");
    await heard(page, "The shoe is fresh");
    // raise the table minimum over the whole bank. The number field takes an OS keyboard —
    // standard touch fare — everything else on this journey is a tap.
    await page.getByRole("button", { name: /^Options — toggle/ }).tap();
    await page.getByRole("button", { name: /^Table —/ }).tap();
    console.log("[touch-bust] timeOrigin@menu:", await page.evaluate(() => performance.timeOrigin));
    await page.getByLabel("Table minimum bet").fill("1000");
    await page.getByRole("button", { name: /Close the options menu/ }).tap(); // the Close is Escape's button path — closing commits the staged batch: the clean break, save and reload
    await heard(page, "Cut the deck.", { timeout: 90_000 }); // the reload's boot ceremony — the fresh page's transcript is all new, the new minimum is live
    await page.getByRole("button", { name: /Standard Cut/ }).tap(); // the cut mode's own button — the standard cut deals straight into the bust gate
    await heard(page, "Cut set.");
    await heard(page, "Your bank is under the table minimum");
    // the defeat question — answered No: the manual retry door stands beneath it (C1)
    await heard(page, "you have busted. Retry level? Yes or No.");
    await page.getByRole("button", { name: /^No/ }).tap();
    await heard(page, "Staying down — the New Buy-In door stands.");
    // the retry door is a named, tappable button — not a dead end (C1)
    await page.getByRole("button", { name: /New Buy-In/ }).tap();
    await heard(page, "New buy-in — $200 in red chips. The night continues.");
    await expect(await bankroll(page)).toBe(200);
  });
});

test.describe("the golden journey — screen-reader structure", () => {
  test.skip(({ browserName }) => test.info().project.name !== "structure", "structure project only");

  test("e2e: golden journey — screen-reader structure", async ({ page }) => {
    await bootToCut(page, SEED_PLAIN);
    // the D button's dual role speaks in cut mode: "Standard Cut" (the sixth button's context law)
    await expect(page.locator("#numero-btn-deal-double")).toHaveAccessibleName(/Standard Cut/);
    await cutWithKeyboard(page);
    // every bar button carries an accessible name that contains its visible label (2.5.3 Label in Name)
    const barIds: [string, string][] = [
      ["numero-btn-book", "Book"],
      ["numero-btn-deal-double", "Deal"],
      ["numero-btn-hit-take", "Hit"],
      ["numero-btn-stand-pass", "Stand"],
      ["numero-btn-split", "Split"],
      ["numero-btn-surrender-rescue", "Surrender"],
    ];
    for (const [id, label] of barIds) {
      await expect(page.locator(`#${id}`)).toHaveAccessibleName(new RegExp(label));
    }
    // the aria tree of the idle bar: the golden snapshot
    const snapshot = await page.locator("#numero-controls").ariaSnapshot();
    for (const label of ["Book", "Deal", "Hit", "Stand", "Split", "Surrender"]) {
      expect(snapshot).toContain(`- button "${label}`);
    }
    // the same journey, driven by roles
    await cutWithKeyboard(page);
    await betWithKeyboard(page);
    await page.getByRole("button", { name: /^Deal \(key D\)$/ }).click();
    await heard(page, "New hand.");
    await page.getByRole("button", { name: /^Stand \(key S\)$/ }).click();
    await heard(page, "Hand 1: win, plus 5 units.");
    await heard(page, "Round over, plus 5 units.");
    await expect(await bankroll(page)).toBe(205);
  });

  test("e2e: hands-free — every control is name-addressable (2.5.3)", async ({ page }) => {
    await bootToCut(page, SEED_PLAIN);
    await cutWithKeyboard(page);
    // open the builder so its buttons are in the tree too
    await key(page, "d");
    await heard(page, "The bet workflow. Select your bet.");
    // one snapshot of every visible button: its accessible name and its visible label
    const controls = await page.evaluate(() =>
      [...document.querySelectorAll<HTMLElement>("#numero-app button")]
        .filter((b) => b.offsetParent !== null || b.getClientRects().length > 0)
        .map((b) => ({
          name: b.getAttribute("aria-label") ?? b.textContent?.trim() ?? "",
          // the visible label is the span's text (the kbd chip is a key hint, not the label)
          visible: b.querySelector("span")?.textContent?.trim() ?? b.textContent?.trim() ?? "",
        })),
    );
    expect(controls.length).toBeGreaterThan(10);
    for (const [i, c] of controls.entries()) {
      expect(c.name.length, `button ${i} has no accessible name`).toBeGreaterThan(0);
      if (c.visible.length > 0) {
        // Label in Name: the visible text lives inside the accessible name — what voice users say is what lands
        expect(c.name, `button "${c.visible}" — its name must contain its visible label`).toContain(c.visible);
      }
    }
  });

  test("e2e: axe scans the live states (wcag 2.x A/AA + 2.2 AA)", async ({ page }) => {
    await bootToCut(page, SEED_PLAIN);
    const scan = async (): Promise<void> => {
      const results = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag22aa"]).analyze();
      const lines = results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`);
      expect(lines, `axe violations:\n${lines.join("\n")}`).toEqual([]);
    };
    await scan(); // the cut prompt state
    await cutWithKeyboard(page);
    await scan(); // idle with the felt
    await key(page, "d");
    await heard(page, "The bet workflow. Select your bet.");
    await scan(); // the open workflow
    await page.getByRole("button", { name: /Close — cancel the bet/ }).click();
    await page.getByRole("button", { name: /^Options — toggle/ }).click();
    await scan(); // the options menu — every toggle and field, the state the keyboard journey edits
    await page.getByRole("button", { name: /Close the options menu/ }).click();
  });
});
