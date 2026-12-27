/**
 * The side-bet regime journeys (the sidebets row's cells): the keyboard path
 * stakes both ears from saved slots and closes the ledger exactly on the
 * round's net; the touch path stakes through the builder's named buttons with
 * no key at all. Seed 46 (soft 20 v seven): the main hand wins, Twin Match
 * loses, and the Demolition pays 2:1 on the forced dealer completion — net +10.
 */
import { test, expect } from "@playwright/test";
import { heard, bankroll, mark, bootToCut, cutWithKeyboard, key, playRound, transcript, SEED_PLAIN } from "./helpers.ts";

test("e2e: the side-bet journey — stake, settle, conserve", async ({ page }) => {
  test.skip(test.info().project.name !== "keyboard", "keyboard project only");
  // the literal is inlined: the init script serializes without its closure — a module const reads as undefined in the page
  await page.addInitScript(() => localStorage.setItem("numero.table", JSON.stringify({ max: 500, promoDrops: false, sideA: "perfect-pairs", sideB: "buster" })));
  await bootToCut(page, SEED_PLAIN);
  // the pay tables speak for the SR layer — the felt registers them from boot
  await expect(page.locator("#sr-state")).toContainText("pay table");
  await cutWithKeyboard(page);

  // save $5 to slot 3 through the workflow's slot builder
  await key(page, "d");
  await expect(page.locator("#numero-wager")).toBeVisible();
  if (await page.getByRole("button", { name: "Bet the main bet" }).isVisible()) {
    await page.getByRole("button", { name: "Bet the main bet" }).click(); // step T renders on tables with sides
    await heard(page, "Select your amount.");
  }
  await page.getByRole("button", { name: /Slot 3 is empty/ }).click();
  await page.getByLabel(/Amount to save, in dollars, for slot 3/).fill("5");
  await page.getByRole("button", { name: "Save to slot 3", exact: true }).click();
  await heard(page, "Saved $5 to slot 3.");
  await page.getByRole("button", { name: "Close the bet slot builder" }).click();
  await expect(page.locator("#numero-wager")).toBeHidden();

  // the main bet: another $5
  await key(page, "d");
  await expect(page.locator("#numero-wager")).toBeVisible();
  if (await page.getByRole("button", { name: "Bet the main bet" }).isVisible()) {
    await page.getByRole("button", { name: "Bet the main bet" }).click();
    await heard(page, "Select your amount.");
  }
  await page.getByLabel(/Custom amount for the main bet/).fill("5");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: /Done: stake your bet and close the builder/ }).click();
  await heard(page, "Your current main bet is $5.");
  await page.waitForTimeout(400);

  // the stakes: the empty slot opens the slot builder (the no-drag door) and moves nothing; both ears stake; a repeat replaces
  const before = await bankroll(page);
  const m0 = await mark(page);
  await key(page, "Control+4");
  await heard(page, "Bet slot 4 is empty — opening the bet builder.", { since: m0 });
  expect(await bankroll(page)).toBe(before);
  await page.getByRole("button", { name: "Close the bet slot builder" }).click();
  await expect(page.locator("#numero-wager")).toBeHidden();
  await key(page, "Alt+3");
  await heard(page, "Side bet placed, $5", { since: m0 });
  await key(page, "Control+3");
  await heard(page, "Side bet placed, $5", { since: m0 });
  await page.waitForTimeout(900);
  await key(page, "Control+3"); // the same slot again — the replace law: one $5 stands, never two
  await heard(page, "Side bet placed, $5", { since: m0 });
  await page.waitForTimeout(900);
  expect(await bankroll(page)).toBe(before); // staking moves money, never makes it
  await expect(page.locator("#sr-state")).toContainText("$5 staked");

  // the round settles: the twin loses, the demolition pays 2:1 on the forced completion, the main hand wins — net +10
  await playRound(page, ["s"]);
  await heard(page, "Twin Match side bet loses.");
  await heard(page, /Demolition.*plus 10 units/);
  const after = await bankroll(page);
  expect(after - before).toBe(10); // the ledger closes exactly on the announced net — the conservation law

  // the second deal: the sweep carried the winnings home — the ears stake nothing they weren't given
  // (the stranding bug, ruled 2026-11-07: a landing mint raced the sweep and the next door staked it)
  await expect(page.locator("#sr-state")).not.toContainText("$5 staked"); // the ears went home with the sweep
  const before2 = await bankroll(page);
  const m2 = await mark(page);
  for (let i = 0; i < 12 && (await page.locator("#numero-wager").getAttribute("data-open")) !== "true"; i++) {
    await key(page, "d"); // the busy bar refuses the door — the retry rides until the sweep lets go
    await page.waitForTimeout(600);
  }
  await expect(page.locator("#numero-wager")).toBeVisible();
  if (await page.getByRole("button", { name: "Bet the main bet" }).isVisible()) {
    await page.getByRole("button", { name: "Bet the main bet" }).click(); // step T renders on tables with sides
    await heard(page, "Select your amount.");
  }
  await page.getByLabel(/Custom amount for the main bet/).fill("5");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: /Done: stake your bet and close the builder/ }).click();
  await expect(page.locator("#numero-wager")).toBeHidden();
  await expect(page.locator("#sr-state")).not.toContainText("$5 staked"); // the door heard no side stakes
  await playRound(page, ["s"], { since: m2 });
  const t2 = (await transcript(page)).slice(m2);
  expect(t2).not.toMatch(/pays \d+ to 1/); // no side wager existed to settle — the leftover can't stake itself
  const line2 = t2.match(/Round over, (plus|minus) (-?[\d.,]+) units/);
  expect(line2).not.toBeNull();
  const net2 = (line2![1] === "minus" ? -1 : 1) * parseFloat(line2![2].replace(/,/g, ""));
  expect(await bankroll(page) - before2).toBe(net2); // the second ledger closes on its own net alone
});

test("e2e: the side bet stakes through the builder's buttons", async ({ page }) => {
  test.skip(test.info().project.name !== "touch", "touch project only");
  await page.addInitScript(() => localStorage.setItem("numero.table", JSON.stringify({ max: 500, promoDrops: false, sideA: "perfect-pairs", sideB: "buster" })));
  await bootToCut(page, SEED_PLAIN);
  await cutWithKeyboard(page);
  const before = await bankroll(page);

  // the Deal button opens the workflow; step T routes the leg to an ear — no key touched
  await page.locator("#numero-btn-deal-double").click();
  await expect(page.locator("#numero-wager")).toBeVisible();
  await page.getByRole("button", { name: "Bet the Demolition side bet" }).click();
  await page.getByLabel(/Custom amount for the Demolition side bet/).fill("5");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: /Done: stake your bet and close the builder/ }).click();
  await expect(page.locator("#numero-wager")).toBeHidden();
  await heard(page, "Your side bet stake is $5."); // the workflow's ear stake speaks the recap, not the digit seam's spot line
  expect(await bankroll(page)).toBe(before); // staking moves money, never makes it
  await expect(page.locator("#sr-state")).toContainText("$5 staked");
});

test("e2e: the side-bet rules window — the pay-table click teaches, the Side Bets button reaches it", async ({ page }) => {
  test.skip(test.info().project.name !== "keyboard", "keyboard project only");
  await page.addInitScript(() => localStorage.setItem("numero.table", JSON.stringify({ max: 500, promoDrops: false, sideA: "lucky-lucky", sideB: "twenty-one-plus-three" })));
  await bootToCut(page, SEED_PLAIN);
  await cutWithKeyboard(page);
  // the felt's pay-table tap: the probe aims the box's center, the click opens that bet's rules (the confusion law, ruled 2026-11-13)
  const tables = await page.evaluate(() =>
    (window as unknown as { __numero?: { payTables?: () => { bet: string; x: number; y: number }[] } }).__numero?.payTables?.() ?? [],
  );
  expect(tables.length).toBe(2);
  const canvas = await page.locator("canvas").boundingBox();
  const trio = tables.find((t) => t.bet === "lucky-lucky") as { bet: string; x: number; y: number };
  await page.mouse.click((canvas?.x ?? 0) + trio.x, (canvas?.y ?? 0) + trio.y);
  await expect(page.locator("#numero-siderules")).toBeVisible();
  await expect(page.locator("#numero-siderules")).toContainText("TRIO TWENTY-ONE");
  await expect(page.locator("#numero-siderules")).toContainText("the dealer's up-card make one of the designated hands");
  await expect(page.locator("#numero-siderules")).toContainText("Aces count as 1 or 11");
  await heard(page, "Side-bet rules open. Escape closes.");
  // the modal law: Escape closes
  await key(page, "Escape");
  await expect(page.locator("#numero-siderules")).toBeHidden();
  // the named door: the Side Bets button lists both actives with their laws (the keyboard path, 2.1.1)
  await page.getByRole("button", { name: /Side Bets — how each side bet works/ }).click();
  await expect(page.locator("#numero-siderules")).toBeVisible();
  await expect(page.locator("#numero-siderules")).toContainText("TRIO TWENTY-ONE");
  await expect(page.locator("#numero-siderules")).toContainText("3-CARD POKER");
  await expect(page.locator("#numero-siderules")).toContainText("straight flush"); // the ruled paytable rides beside the prose
  await key(page, "Escape");
  await expect(page.locator("#numero-siderules")).toBeHidden();
});