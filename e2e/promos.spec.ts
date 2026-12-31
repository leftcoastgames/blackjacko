import { test, expect } from "@playwright/test";
import { heard, bankroll, bootToCut, cutWithKeyboard, expectFeltTrue, key, mark, playRound, transcript, SEED_PLAIN } from "./helpers.ts";

test("e2e: the promo journey — ride, settle, conserve", async ({ page }) => {
  test.skip(test.info().project.name !== "keyboard", "keyboard project only");
  test.setTimeout(120_000); // the heaviest journeys: the cold-server boot rides the same 90s the boot wait uses — exchange carries this budget (fixed 2026-12-29)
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
  await heard(page, /Martingale's Ghost rides the bet/); // the felt's ride line appends the chip's law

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

test("e2e: the standing window — the mulligan never pauses", async ({ page }) => {
  test.skip(test.info().project.name !== "keyboard", "keyboard project only");
  test.setTimeout(120_000); // the heaviest journeys: the cold-server boot rides the same 90s the boot wait uses — exchange carries this budget (fixed 2026-12-29)
  // the rework (2026-12-23): the interrupt pauses are gone — the decision prompt arrives
  // directly, the window's button lives on the felt, and the M press rewinds to the anchor
  await page.addInitScript(() => localStorage.setItem("numero.table", JSON.stringify({ max: 500, promoDrops: false })));
  await bootToCut(page, SEED_PLAIN);
  await cutWithKeyboard(page);

  // the spawn: Mulligan II (two uses) onto the shelf, staked on the main bet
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
  await heard(page, /Mulligan II rides the bet/);

  // the deal: NO pause — the decision prompt arrives directly, no interrupt phrase spoken;
  // the window opens on the ANSWER — the button then survives the settle to the bet door
  const wmDeal = await mark(page);
  await key(page, "d");
  await heard(page, "Your hand", { since: wmDeal }); // the decision prompt — the game never stopped
  await expect(page.locator("#numero-btn-stand-pass")).toBeEnabled({ timeout: 15_000 });
  const wmText = (await transcript(page)).slice(wmDeal).split("\n");
  expect(wmText.some((l) => /Play the Mulligan|A Mulligan stirs/.test(l))).toBe(false); // the pauses are gone
  await key(page, "s"); // the answer commits the anchor — the window opens
  await heard(page, "A Mulligan waits beside your hand", { since: wmDeal }); // the window's button announced
  await heard(page, "Round over", { since: wmDeal }); // the round played out — no pauses
  await expect(page.getByRole("button", { name: /Mulligan/ })).toBeVisible({ timeout: 15_000 }); // the button survives to the bet door
});

test("e2e: the bet-door rewind — the finished round re-asks", async ({ page }) => {
  test.skip(test.info().project.name !== "keyboard", "keyboard project only");
  test.setTimeout(120_000); // the heaviest journeys: the cold-server boot rides the same 90s the boot wait uses — exchange carries this budget (fixed 2026-12-29)
  // the window survives the settle to the bet door — the press rewinds the finished round, nothing deals
  await page.addInitScript(() => localStorage.setItem("numero.table", JSON.stringify({ max: 500, promoDrops: false })));
  await bootToCut(page, SEED_PLAIN);
  await cutWithKeyboard(page);

  // the spawn: Mulligan II (two uses) onto the shelf, staked on the main bet
  await page.getByRole("button", { name: /Options/ }).click();
  await page.getByRole("button", { name: /Debug/ }).click();
  await page.getByLabel("Pick the promo chip to spawn").selectOption("mulligan-2");
  await page.getByRole("button", { name: /Spawn a \$1 copy/ }).click();
  await heard(page, "joins the shelf");
  // a saved slot rides the rewind too — its bay must survive the chips' snapshot restore
  await page.getByRole("button", { name: "Bet — open the bet builder" }).click();
  await expect(page.locator("#numero-wager")).toBeVisible();
  if (await page.getByRole("button", { name: "Bet the main bet" }).isVisible()) {
    await page.getByRole("button", { name: "Bet the main bet" }).click();
    await heard(page, "Select your amount.");
  }
  await page.getByRole("button", { name: /Slot 1 is empty/ }).click();
  await page.getByLabel(/Amount to save, in dollars, for slot 1/).fill("2");
  await page.getByRole("button", { name: "Save to slot 1", exact: true }).click();
  await heard(page, "Saved $2 to slot 1.");
  await page.getByRole("button", { name: "Close the bet slot builder" }).click();
  await expect(page.locator("#numero-wager")).toBeHidden();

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
  await heard(page, /Mulligan II rides the bet/);

  // the hand plays out — the button persists at the bet door (the window's life, spec §3)
  const wmDeal = await mark(page);
  await key(page, "d");
  await heard(page, "Your hand", { since: wmDeal });
  await expect(page.locator("#numero-btn-stand-pass")).toBeEnabled({ timeout: 15_000 });
  await key(page, "s");
  await heard(page, "Round over", { since: wmDeal });
  const mulliganBtn = page.getByRole("button", { name: /Mulligan/ });
  await expect(mulliganBtn).toBeVisible({ timeout: 15_000 }); // the window survived the settle to the door

  // the press at the door: the finished round re-asks — nothing deals
  const wm = await mark(page);
  await key(page, "m");
  await heard(page, /turns back the hand/, { since: wm });
  await expect(page.locator("#numero-btn-stand-pass")).toBeEnabled({ timeout: 15_000 }); // the re-asked decision
  await expectFeltTrue(page); // the census: the felt shows exactly what the resolver shows (the split's cure, witnessed)
  await expect(page.locator("#sr-state")).toContainText("Saved bet slot 1: $2", { timeout: 15_000 }); // the bay survived the snapshot restore — its piles stay in their bays (the slot-in-snapshot fix)
  await key(page, "s");
  await heard(page, "Round over", { since: wm }); // the replayed round closes normally
  await expectFeltTrue(page); // the census holds at the settle
});

test("e2e: the split rewind — the moved card walks back to its lane", async ({ page }) => {
  test.skip(test.info().project.name !== "keyboard", "keyboard project only");
  test.setTimeout(420_000); // hands until a pair lands at the prompt — the Mulligan rides every hand, so the rewind is armed whenever it does
  // the census rides every rewind here: the felt must show exactly what the resolver shows, lane for lane (the split's cure)
  await page.addInitScript(() => localStorage.setItem("numero.table", JSON.stringify({ max: 500, promoDrops: false })));
  await bootToCut(page, SEED_PLAIN);
  await cutWithKeyboard(page);

  let pair = false;
  for (let hand = 0; hand < 14 && !pair; hand++) {
    // a fresh Mulligan II every hand — a lost hand eats the chip, the shelf re-stocks
    await page.getByRole("button", { name: /Options/ }).click();
    await page.getByRole("button", { name: /Debug/ }).click();
    await page.getByLabel("Pick the promo chip to spawn").selectOption("mulligan-2");
    await page.getByRole("button", { name: /Spawn a \$1 copy/ }).click();
    await heard(page, "joins the shelf");

    await page.getByRole("button", { name: "Bet — open the bet builder" }).click();
    await expect(page.locator("#numero-wager")).toBeVisible();
    if (await page.getByRole("button", { name: "Bet the main bet" }).isVisible()) {
      await page.getByRole("button", { name: "Bet the main bet" }).click();
      await heard(page, "Select your amount.");
    }
    await page.getByLabel(/Custom amount for the main bet/).fill("5");
    await page.getByRole("button", { name: "Continue" }).click();
    await page.getByRole("button", { name: /Add Mulligan II/ }).click();
    await page.getByRole("button", { name: /Done — stake every configured bet/ }).click();
    await expect(page.locator("#numero-wager")).toBeHidden();
    await heard(page, /Mulligan II rides the bet/);

    // the deal: a natural self-settles with no decision (the probe skips it); a pair lights the Split
    const wm = await mark(page);
    await key(page, "d");
    await expect
      .poll(async () => ((await transcript(page)).slice(wm).match(/Your hand:|Round over/)?.[0] ?? "waiting"), { timeout: 30_000 })
      .toMatch(/Your hand:|Round over/);
    const tail = (await transcript(page)).slice(wm);
    if (!/Your hand:/.test(tail)) continue; // the hand self-settled (a natural) — no decision, no pair
    await expect(page.locator("#numero-btn-stand-pass")).toBeEnabled({ timeout: 15_000 }); // the bar lights before the split reads — the pump's own gate
    const split = page.getByRole("button", { name: /Split/ });
    if (!(await split.isEnabled())) {
      await key(page, "s"); // not a pair — the next hand rides a fresh Mulligan
      await heard(page, "Round over", { timeout: 30_000 });
      continue;
    }
    pair = true;
  }
  expect(pair, "no pair landed within the probe hands").toBe(true);

  // the split: line 1's decision prompts directly (no pause) — M rewinds to the pre-split anchor
  await key(page, "p");
  await heard(page, "Split hand 2 created.", { timeout: 15_000 });
  await expect(page.locator("#numero-btn-stand-pass")).toBeEnabled({ timeout: 15_000 }); // line 1's decision
  await key(page, "m"); // the rewind: the anchor's table reconciles the lanes — the moved card walks back
  await heard(page, /turns back the hand/, { timeout: 15_000 });
  await expectFeltTrue(page); // the census: lane for lane, the felt shows the resolver's pair
  await expect(page.locator("#numero-btn-stand-pass")).toBeEnabled({ timeout: 15_000 }); // the pair re-asks
  await key(page, "s");
  await heard(page, "Round over", { timeout: 30_000 });
  await expectFeltTrue(page); // the census holds at the settle

  // a use remains — the window lives to the door, and the swept table re-seats wholly from the tray
  await expect(page.getByRole("button", { name: /Mulligan/ })).toBeVisible({ timeout: 15_000 });
  await key(page, "m");
  await heard(page, /turns back the hand/, { timeout: 15_000 });
  await expectFeltTrue(page);
  await expect(page.locator("#numero-btn-stand-pass")).toBeEnabled({ timeout: 15_000 });
  await key(page, "s");
  await heard(page, "Round over", { timeout: 30_000 });
  await expectFeltTrue(page);
});
