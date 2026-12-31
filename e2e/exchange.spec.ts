/**
 * The auto-exchange law (the 2026-11-05 round): a doubled stake colors to the
 * bet's composition, the winnings reach the rack at round end, and a re-bet at
 * exactly-funds may still double. One keyboard journey on seed 46 (soft 20 v 7,
 * the double wins) against the big-max table — the operator's own scenario.
 */
import { test, expect } from "@playwright/test";
import { heard, bankroll, mark, betWithKeyboard, playRound } from "./helpers.ts";

test("the auto-exchange: the double funds, the winnings reach the rack, the re-bet may double", async ({ page }) => {
  test.skip(test.info().project.name !== "keyboard", "keyboard project only");
  test.setTimeout(120_000);
  await page.addInitScript(() => localStorage.setItem("numero.table", JSON.stringify({ max: 500, promoDrops: false })));
  await page.goto("/?seed=46");
  await heard(page, "Cut the deck.", { timeout: 90_000 }); // the cold-server boot
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  await heard(page, "The shoe is fresh");

  // hand 1: a $100 bet, deal, double
  await page.keyboard.press("d");
  await page.waitForFunction(() => document.querySelector("#numero-wager")?.getAttribute("data-open") === "true", undefined, { timeout: 30_000 });
  await page.getByRole("button", { name: "Bet the main bet" }).click();
  await page.getByLabel(/Custom amount for the main bet/).fill("100");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: /Done — stake every configured bet/ }).click();
  await heard(page, "Your current main bet is $100.");
  await expect(page.locator("#numero-wager")).toBeHidden(); // the modal's mute lapses before the next key lands
  await page.keyboard.press("d");
  await heard(page, "Your hand:");
  await expect(page.locator("#numero-btn-deal-double")).toBeEnabled(); // the bar's legality paints with the prompt — a key that races the gate is refused
  await page.keyboard.press("d"); // the double
  await heard(page, "Round over");
  await page.waitForTimeout(2800); // the payout mirror lands and the round closes
  expect(await bankroll(page)).toBe(400); // $200 staked, won: the whole bank back plus the win

  // the winnings reached the rack at round end: the workflow's commit reads them —
  // a $200 ask against exactly $200 passes the budget gate and stakes (the exactly-funds law)
  await page.click("#numero-bet-btn");
  await page.waitForFunction(() => document.querySelector("#numero-wager")?.getAttribute("data-open") === "true", undefined, { timeout: 30_000 });
  await page.getByRole("button", { name: "Bet the main bet" }).click();
  await page.getByLabel(/Custom amount for the main bet/).fill("200");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: /Done — stake every configured bet/ }).click();
  await heard(page, "Your current main bet is $200.");
  await expect(page.locator("#numero-wager")).toBeHidden();
  await page.waitForTimeout(800); // the placement's color ceremony settles before the deal

  // hand 2: a $200 bet with $200 remaining — the double must be legal at exactly-funds
  const since = await mark(page);
  await page.keyboard.press("d");
  await heard(page, "Your hand:");
  await expect(page.locator("#numero-btn-deal-double")).toBeEnabled();
  const blocked = await page.evaluate((m: number) => ((window as unknown as { __numeroSpoken?: string[] }).__numeroSpoken?.join("\n") ?? "").slice(m).includes("Not enough chips to double"), since);
  expect(blocked).toBe(false);
});

test("the slot builder rewrites: a second save to the same slot replaces the amount, never adds to it", async ({ page }) => {
  test.skip(test.info().project.name !== "keyboard", "keyboard project only");
  test.setTimeout(120_000);
  await page.addInitScript(() => localStorage.setItem("numero.table", JSON.stringify({ max: 500, promoDrops: false })));
  await page.goto("/?seed=46");
  await heard(page, "Cut the deck.", { timeout: 90_000 }); // the cold-server boot
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  await heard(page, "The shoe is fresh");

  // save $2 to slot 1, then $4 over it — the second save is a rewrite, not a top-up
  await page.keyboard.press("d");
  await page.waitForFunction(() => document.querySelector("#numero-wager")?.getAttribute("data-open") === "true", undefined, { timeout: 30_000 });
  if (await page.getByRole("button", { name: "Bet the main bet" }).isVisible()) {
    await page.getByRole("button", { name: "Bet the main bet" }).click();
    await heard(page, "Select your amount.");
  }
  await page.getByRole("button", { name: /Slot 1 is empty/ }).click();
  await page.getByLabel(/Amount to save, in dollars, for slot 1/).fill("2");
  await page.getByRole("button", { name: "Save to slot 1", exact: true }).click();
  await heard(page, "Saved $2 to slot 1.");
  await page.getByRole("button", { name: "Save to slot 1, replacing $2", exact: true }).click(); // the chain moved on to slot 2 — pick slot 1 again
  await page.getByLabel(/Amount to save, in dollars, for slot 1/).fill("4");
  await page.getByRole("button", { name: "Save to slot 1", exact: true }).click();
  await heard(page, "Saved $4 to slot 1.");
  await page.getByRole("button", { name: "Close the bet slot builder" }).click();
  await expect(page.locator("#numero-wager")).toBeHidden();
  expect(await bankroll(page)).toBe(200); // the rewrite is a move — the old bay went home, the new one came out

  // the quick pick reads the replacement: $4, never the $6 the old chore stacked onto the bay
  await page.keyboard.press("d");
  await page.waitForFunction(() => document.querySelector("#numero-wager")?.getAttribute("data-open") === "true", undefined, { timeout: 30_000 });
  if (await page.getByRole("button", { name: "Bet the main bet" }).isVisible()) {
    await page.getByRole("button", { name: "Bet the main bet" }).click();
    await heard(page, "Select your amount.");
  }
  await expect(page.getByRole("button", { name: "Bet $4 from saved slot 1" })).toBeVisible();
  await expect(page.getByRole("button", { name: /Bet \$6 from saved slot 1/ })).toHaveCount(0);
});

test("the saved-slot round-trip: the slot bet is ledger-true (the operator's -$1 repro)", async ({ page }) => {
  test.skip(test.info().project.name !== "keyboard", "keyboard project only");
  test.setTimeout(120_000);
  await page.addInitScript(() => localStorage.setItem("numero.table", JSON.stringify({ max: 500, promoDrops: false })));
  await page.goto("/?seed=46");
  await heard(page, "Cut the deck.", { timeout: 90_000 }); // the cold-server boot
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  await heard(page, "The shoe is fresh");

  // save $2 to slot 1 through the workflow's slot builder
  await page.keyboard.press("d");
  await page.waitForFunction(() => document.querySelector("#numero-wager")?.getAttribute("data-open") === "true", undefined, { timeout: 30_000 });
  if (await page.getByRole("button", { name: "Bet the main bet" }).isVisible()) {
    await page.getByRole("button", { name: "Bet the main bet" }).click(); // step T renders on tables with sides
    await heard(page, "Select your amount.");
  }
  await page.getByRole("button", { name: /Slot 1 is empty/ }).click();
  await page.getByLabel(/Amount to save, in dollars, for slot 1/).fill("2");
  await page.getByRole("button", { name: "Save to slot 1", exact: true }).click();
  await heard(page, "Saved $2 to slot 1.");
  await page.getByRole("button", { name: "Close the bet slot builder" }).click();
  await expect(page.locator("#numero-wager")).toBeHidden();
  expect(await bankroll(page)).toBe(200); // the save is a move, never a change

  // bet $1 on the circle, then press 1 — the slot bet with the set-semantics sweep
  await page.keyboard.press("d");
  await page.waitForFunction(() => document.querySelector("#numero-wager")?.getAttribute("data-open") === "true", undefined, { timeout: 30_000 });
  if (await page.getByRole("button", { name: "Bet the main bet" }).isVisible()) {
    await page.getByRole("button", { name: "Bet the main bet" }).click();
    await heard(page, "Select your amount.");
  }
  await page.getByLabel(/Custom amount for the main bet/).fill("1");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: /Done — stake every configured bet/ }).click();
  await heard(page, "Your current main bet is $1.");
  await expect(page.locator("#numero-wager")).toBeHidden();
  expect(await bankroll(page)).toBe(200); // the at-risk bet stays in the ledger
  await page.keyboard.press("1"); // the slot bet: the standing $1 goes home, the slot's $2 takes the circle, the refill restages
  await heard(page, /Slot 1/);
  await page.waitForTimeout(1200); // the cage exchange lands (the lock defers the chore — no double-fill)
  expect(await bankroll(page)).toBe(200); // the exchange is net-zero: the conservation checkpoint

  // play the $2 hand: soft 20 v 7, stand, the dealer busts — the ledger moves by the net alone
  await playRound(page, ["s"]);
  expect(await bankroll(page)).toBe(202);
});

test("the manual-exchange blitz: color-ups, make-change, and the sort are net-zero", async ({ page }) => {
  test.skip(test.info().project.name !== "keyboard", "keyboard project only");
  test.setTimeout(120_000);
  await page.addInitScript(() => localStorage.setItem("numero.table", JSON.stringify({ max: 500, promoDrops: false })));
  await page.goto("/?seed=46");
  await heard(page, "Cut the deck.", { timeout: 90_000 }); // the cold-server boot
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  await heard(page, "The shoe is fresh");
  expect(await bankroll(page)).toBe(200);

  // the double-tap color-up on two tray stacks (the manual cage)
  const trays = await page.evaluate(() => (window as unknown as { __numero?: { tray(): { x: number; y: number }[] } }).__numero?.tray() ?? []);
  expect(trays.length).toBeGreaterThan(1);
  for (const t of trays.slice(0, 2)) {
    await page.mouse.dblclick(t.x, t.y);
    await page.waitForTimeout(600); // the color ceremony lands before the next beat
    expect(await bankroll(page)).toBe(200);
  }

  // the workflow's transactional truth: the cage composes, the stake moves value, the sweep returns it — every step value-true
  await page.keyboard.press("d");
  await page.waitForFunction(() => document.querySelector("#numero-wager")?.getAttribute("data-open") === "true", undefined, { timeout: 30_000 });
  if (await page.getByRole("button", { name: "Bet the main bet" }).isVisible()) {
    await page.getByRole("button", { name: "Bet the main bet" }).click(); // step T renders on tables with sides
    await heard(page, "Select your amount.");
  }
  await page.getByRole("textbox").fill("10");
  await page.getByRole("button", { name: /^Continue/ }).click();
  await page.getByRole("button", { name: /^Done/ }).click();
  await heard(page, "Bet placed");
  expect(await bankroll(page)).toBe(200);
  // the workflow auto-closed at the commit — the Sweep lives in its foot, so knock again (K4: the door works with a bet standing)
  await page.click("#numero-bet-btn");
  await page.waitForFunction(() => document.querySelector("#numero-wager")?.getAttribute("data-open") === "true", undefined, { timeout: 30_000 });
  await page.getByRole("button", { name: /Sweep the felt/ }).click();
  await heard(page, "The felt sweeps — everything returns to the rack.");
  await page.waitForTimeout(600);
  expect(await bankroll(page)).toBe(200);
  await page.keyboard.press("Escape");
  await expect(page.locator("#numero-wager")).toBeHidden();
  expect(await bankroll(page)).toBe(200);
});

test("the halves round: the cage composes a piece-bearing bet, and the win conserve value", async ({ page }) => {
  test.skip(test.info().project.name !== "keyboard", "keyboard project only");
  test.setTimeout(120_000);
  await page.addInitScript(() => localStorage.setItem("numero.table", JSON.stringify({ max: 500, promoDrops: false })));
  await page.goto("/?seed=46");
  await heard(page, "Cut the deck.", { timeout: 90_000 }); // the cold-server boot
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  await heard(page, "The shoe is fresh");

  // the workflow composes the piece-bearing bet automatically — no make-change ritual (ruled 2026-11-12)
  await page.keyboard.press("d");
  await page.waitForFunction(() => document.querySelector("#numero-wager")?.getAttribute("data-open") === "true", undefined, { timeout: 30_000 });
  if (await page.getByRole("button", { name: "Bet the main bet" }).isVisible()) {
    await page.getByRole("button", { name: "Bet the main bet" }).click(); // step T renders on tables with sides
    await heard(page, "Select your amount.");
  }
  await page.getByRole("textbox").fill("2");
  await page.getByRole("button", { name: /^Continue/ }).click();
  await page.getByRole("button", { name: /^Done/ }).click();
  await heard(page, "Bet placed");
  await expect(page.locator("#numero-wager")).toBeHidden();
  expect(await bankroll(page)).toBe(200); // the placed halves colored to the bet's shape — value-true

  // soft 20 v 7: stand, the dealer busts, plus 2
  await playRound(page, ["s"]);
  expect(await bankroll(page)).toBe(202);
});

test("the split round: two stakes, two settles, one ledger — the delta equals the net", async ({ page }) => {
  test.skip(test.info().project.name !== "keyboard", "keyboard project only");
  test.setTimeout(120_000);
  await page.goto("/?seed=40"); // pair of twos v seven: split, stand twice, the dealer busts, both win
  await heard(page, "Cut the deck.", { timeout: 90_000 }); // the cold-server boot
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  await heard(page, "The shoe is fresh");
  await betWithKeyboard(page);
  await playRound(page, ["p", "s", "s"]);
  expect(await bankroll(page)).toBe(210); // $5 staked twice, both lines won: plus 10
});
