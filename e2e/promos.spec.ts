import { test, expect } from "@playwright/test";
import { heard, bankroll, bootToCut, cutWithKeyboard, playRound, transcript, SEED_PLAIN } from "./helpers.ts";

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

  // the builder lists the held promo with its name, tier, and law — the SR cell's surface
  await page.getByRole("button", { name: "Bet — open the bet builder" }).click();
  await expect(page.locator("#numero-wager")).toBeVisible();
  const ride = page.getByRole("button", { name: /Add Martingale's Ghost/ });
  await expect(ride).toBeVisible();
  await expect(ride).toContainText("Ride Martingale's Ghost");
  await ride.click(); // the toggle: the chip rides the next Place
  // stage $5 plain, then place both — the Place button names the ride-along
  await page.getByRole("button", { name: /Add a \$5 chip/ }).click();
  await page.getByRole("button", { name: /Place bet — the staged \$5 and your Martingale's Ghost/ }).click();
  await expect(page.locator("#numero-wager")).toBeHidden();
  await heard(page, "Your Martingale's Ghost rides the bet.");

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
