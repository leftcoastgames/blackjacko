/**
 * The side-bet regime journeys (the sidebets row's cells): the keyboard path
 * stakes both ears from saved slots and closes the ledger exactly on the
 * round's net; the touch path stakes through the builder's named buttons with
 * no key at all. Seed 46 (soft 20 v seven): the main hand wins, Perfect Pairs
 * loses, and the Buster pays 2:1 on the forced dealer completion — net +10.
 */
import { test, expect } from "@playwright/test";
import { heard, bankroll, mark, bootToCut, cutWithKeyboard, key, playRound, SEED_PLAIN } from "./helpers.ts";

test("e2e: the side-bet journey — stake, settle, conserve", async ({ page }) => {
  test.skip(test.info().project.name !== "keyboard", "keyboard project only");
  // the literal is inlined: the init script serializes without its closure — a module const reads as undefined in the page
  await page.addInitScript(() => localStorage.setItem("numero.table", JSON.stringify({ max: 500, sideA: "perfect-pairs", sideB: "buster" })));
  await bootToCut(page, SEED_PLAIN);
  // the pay tables speak for the SR layer — the felt registers them from boot
  await expect(page.locator("#sr-state")).toContainText("pay table");
  await cutWithKeyboard(page);

  // save $5 to slot 3 through the builder
  await key(page, "d");
  await expect(page.locator("#numero-wager")).toBeVisible();
  await page.getByRole("button", { name: /Add a \$5 chip/ }).click();
  await page.getByRole("button", { name: /^3 — save the staged \$5 to slot 3/ }).click();
  await expect(page.locator("#numero-wager")).toBeHidden();

  // the main bet: another $5
  await key(page, "d");
  await expect(page.locator("#numero-wager")).toBeVisible();
  await page.getByRole("button", { name: /Add a \$5 chip/ }).click();
  await page.getByRole("button", { name: /Place bet — the staged \$5/ }).click();
  await expect(page.locator("#numero-wager")).toBeHidden();
  await page.waitForTimeout(400);

  // the stakes: the empty slot refuses aloud and moves nothing; both ears stake; a repeat replaces
  const before = await bankroll(page);
  const m0 = await mark(page);
  await key(page, "Control+4");
  await heard(page, "Slot 4 is empty", { since: m0 });
  expect(await bankroll(page)).toBe(before);
  await key(page, "Alt+3");
  await heard(page, "$5 to the right side spot", { since: m0 });
  await key(page, "Control+3");
  await heard(page, "$5 to the left side spot", { since: m0 });
  await page.waitForTimeout(900);
  await key(page, "Control+3"); // the same slot again — the replace law: one $5 stands, never two
  await heard(page, "$5 to the left side spot", { since: m0 });
  await page.waitForTimeout(900);
  expect(await bankroll(page)).toBe(before); // staking moves money, never makes it
  await expect(page.locator("#sr-state")).toContainText("$5 staked");

  // the round settles: PP loses, Buster pays 2:1 on the forced completion, the main hand wins — net +10
  await playRound(page, ["s"]);
  await heard(page, "Perfect Pairs side bet loses.");
  await heard(page, /Buster Blackjack.*plus 10 units/);
  const after = await bankroll(page);
  expect(after - before).toBe(10); // the ledger closes exactly on the announced net — the conservation law
});

test("e2e: the side bet stakes through the builder's buttons", async ({ page }) => {
  test.skip(test.info().project.name !== "touch", "touch project only");
  await page.addInitScript(() => localStorage.setItem("numero.table", JSON.stringify({ max: 500, sideA: "perfect-pairs", sideB: "buster" })));
  await bootToCut(page, SEED_PLAIN);
  await cutWithKeyboard(page);
  const before = await bankroll(page);

  // the Deal button opens the builder; the STAKE TARGET row routes the staged chips to an ear — no key touched
  await page.locator("#numero-btn-deal-double").click();
  await expect(page.locator("#numero-wager")).toBeVisible();
  await page.getByRole("button", { name: "Buster Blackjack spot", exact: true }).click();
  await page.getByRole("button", { name: /Add a \$5 chip/ }).click();
  await page.getByRole("button", { name: /Stake the staged \$5 on the Buster Blackjack spot/ }).click();
  await expect(page.locator("#numero-wager")).toBeHidden();
  await heard(page, "$5 to the right side spot");
  expect(await bankroll(page)).toBe(before); // staking moves money, never makes it
  await expect(page.locator("#sr-state")).toContainText("$5 staked");
});