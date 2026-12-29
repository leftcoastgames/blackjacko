/**
 * The promo journey — ride, settle, conserve: the Ghost chip rides the main
 * bet, its win settles with the round, and the conservation law holds —
 * the keyboard path only, seed 46, drops off.
 */
import { test, expect } from "@playwright/test";
import { heard, bankroll, bootToCut, cutWithKeyboard, key, mark, playRound, transcript, SEED_PLAIN } from "./helpers.ts";

test("e2e: the promo journey — ride, settle, conserve", async ({ page }) => {
  test.skip(test.info().project.name !== "keyboard", "keyboard project only");
  // the literal is inlined: the init script serializes without its closure — a module const reads as undefined in the page
  // promoDrops off keeps the money deterministic; the Ghost arrives through the debug spawn (the shelf is session state)
  await page.addInitScript(() => localStorage.setItem("numero.table", JSON.stringify({ max: 500, promoDrops: false })));
  await bootToCut(page, SEED_PLAIN);
  await cutWithKeyboard(page);

  // the spawn: the Debug tab's select names the Ghost, the button mints a $1 copy onto the shelf
  await page.getByRole("button", { name: /Options/ }).click();
  await page.getByRole("button", { name: /Debug/ }).click();
  await page.getByLabel("Pick the promo chip to spawn").selectOption("martingales-ghost");
  await page.getByRole("button", { name: /Spawn a \$1 copy/ }).click();
  await heard(page, "joins the shelf");
  // the spawn handler closes the menu itself — the jump's own law
  await cutWithKeyboard(page);

  // the workflow's promo step lists the held promo with its name, tier, and law — the SR cell's surface
  await page.getByRole("button", { name: "Bet — open the bet builder" }).click();
  await expect(page.locator("#numero-wager")).toBeVisible();
  if (await page.getByRole("button", { name: "Bet the main bet" }).isVisible()) {
    await page.getByRole("button", { name: "Bet the main bet" }).click(); // step T renders on tables with sides
    await heard(page, "Select your amount.");
  }
  await page.getByLabel(/Custom amount for the main bet/).fill("5");
  await page.getByRole("button", { name: "Continue" }).click();
  const ride = page.getByRole("button", { name: /Add Martingale's Ghost/ });
  await expect(ride).toBeVisible();
  await expect(ride).toContainText("Ride Martingale's Ghost");
  await ride.click(); // the toggle: the chip rides the next commit
  await page.getByRole("button", { name: /Done — stake every configured bet/ }).click();
  await expect(page.locator("#numero-wager")).toBeHidden();
  await heard(page, /Martingale's Ghost is in play/); // the felt's teaching line speaks the promo in play

  // the hand plays out; whatever the net, the ledger closes on it exactly — promo money is money
  const before = await bankroll(page);
  await playRound(page, ["s"]);
  const after = await bankroll(page);
  const t = await transcript(page);
  const line = t.match(/Round over, (plus|minus) (-?[\d.,]+) units/);
  expect(line).not.toBeNull();
  const net = (line![1] === "minus" ? -1 : 1) * parseFloat(line![2].replace(/,/g, ""));
  expect(after - before).toBe(net); // the conservation law with promo money in the stake
});

test("e2e: the mulligan chord — one M press spends exactly one use", async ({ page }) => {
  test.skip(test.info().project.name !== "keyboard", "keyboard project only");
  // the repro: Mulligan II's offer pause, one M press — the offer's bar binding and the floating
  // card's key twin used to both emit (the document → window microtask checkpoint), spending every use at once
  await page.addInitScript(() => localStorage.setItem("numero.table", JSON.stringify({ max: 500, promoDrops: false })));
  await bootToCut(page, SEED_PLAIN);
  await cutWithKeyboard(page);

  // the spawn: Mulligan II (two uses) onto the shelf
  await page.getByRole("button", { name: /Options/ }).click();
  await page.getByRole("button", { name: /Debug/ }).click();
  await page.getByLabel("Pick the promo chip to spawn").selectOption("mulligan-2");
  await page.getByRole("button", { name: /Spawn a \$1 copy/ }).click();
  await heard(page, "joins the shelf");
  await cutWithKeyboard(page);

  // ride it on a $5 main bet
  await page.getByRole("button", { name: "Bet — open the bet builder" }).click();
  await expect(page.locator("#numero-wager")).toBeVisible();
  if (await page.getByRole("button", { name: "Bet the main bet" }).isVisible()) {
    await page.getByRole("button", { name: "Bet the main bet" }).click();
    await heard(page, "Select your amount.");
  }
  await page.getByLabel(/Custom amount for the main bet/).fill("5");
  await page.getByRole("button", { name: "Continue" }).click();
  const ride = page.getByRole("button", { name: /Add Mulligan II/ });
  await expect(ride).toBeVisible();
  await ride.click();
  await page.getByRole("button", { name: /Done — stake every configured bet/ }).click();
  await expect(page.locator("#numero-wager")).toBeHidden();
  await heard(page, /Mulligan II is in play/);

  // deal — the resolution interrupt offers the mulligan at the hand's pause
  const wmDeal = await mark(page);
  await key(page, "d");
  await heard(page, "Play the Mulligan", { since: wmDeal });
  await expect(page.getByRole("button", { name: /discard the last card/ })).toBeVisible();

  // ONE press spends ONE use: one replacement draws and the re-offer stirs — the old bug spent use 2 within ~1ms of the first
  const wm1 = await mark(page);
  await key(page, "m");
  await heard(page, "You receive", { since: wm1 }); // the replacement draws (the mulligan narrates through the card sights)
  await page.waitForTimeout(800); // outlive the double-fire window before counting
  const fresh = (await transcript(page)).slice(wm1);
  expect((fresh.match(/You receive/g) ?? []).length).toBe(1); // one discard+draw, not two
  await heard(page, "Take a mulligan?", { since: wm1 }); // the re-offer — a use remains

  // the second press spends the last use; the offer closes and the hand resumes to its decision
  const wm2 = await mark(page);
  await key(page, "m");
  await heard(page, "You receive", { since: wm2 });
  await expect(page.locator("#numero-btn-stand-pass")).toHaveAttribute("aria-label", /Stand/, { timeout: 15_000 });
  await expect(page.locator("#numero-btn-stand-pass")).toBeEnabled({ timeout: 10_000 });
  await key(page, "s");
  await heard(page, "Round over", { since: wm2 });
});
