/**
 * The California ante's felt law (Addendum 163): the hang drafts one mandatory,
 * non-interactable dollar onto the bear; the Deal press that starts a hand takes
 * it through the bet-loss machinery (lerp to top center, then the burn); the hand
 * ends and a fresh dollar drafts — never two, never a ghost sprite. The probe
 * reads the board's own census (`__numero.collection`: chips ≡ sprites) and the
 * money layer's bankroll against the announced round net.
 */
import { test, expect, type Page } from "@playwright/test";
import { playRound, bankroll, heard, transcript } from "./helpers.ts";

type Census = { stacks: number; chips: number; sprites: number; value: number };

/** Poll the bear's neighborhood until exactly one settled ante stands — chips, sprites, and value all one (a ghost never matches). */
async function anteSettled(page: Page): Promise<Census> {
  let census: Census = { stacks: 0, chips: 0, sprites: 0, value: 0 };
  await expect
    .poll(async () => {
      census =
        (await page.evaluate(() =>
          (window as unknown as { __numero?: { collection(): Census } }).__numero?.collection(),
        )) ?? census;
      return `${census.stacks}:${census.chips}:${census.sprites}:${census.value}`;
    }, { timeout: 15_000 })
    .toBe("1:1:1:1");
  return census;
}

/** The last "Round over" net spoken since the mark, in units — the core's fold of the outcome and the fee. */
async function heardNet(page: Page, since: number): Promise<number> {
  let net = NaN;
  await expect
    .poll(async () => {
      const m = (await transcript(page)).slice(since).match(/Round over, (plus|minus) (\d+) units?\./g);
      const last = m?.at(-1);
      if (!last) return "waiting";
      const n = Number(last.match(/(\d+)/)?.[1] ?? 0);
      net = last.includes("plus") ? n : -n;
      return "heard";
    }, { timeout: 20_000 })
    .toBe("heard");
  return net;
}

/** Stage a $5 main bet through the builder — the boot's Perfect Prediction gift rides nothing (Done alone). */
async function betFive(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Bet — open the bet builder" }).click();
  if (await page.getByRole("button", { name: "Bet the main bet" }).isVisible()) {
    await page.getByRole("button", { name: "Bet the main bet" }).click();
  }
  await page.getByLabel(/Custom amount for the main bet/).fill("5");
  await page.getByRole("button", { name: "Continue" }).click();
  await page.getByRole("button", { name: /Done/ }).click();
  await heard(page, "Your current main bet is $5.");
  await expect(page.locator("#numero-wager")).toBeHidden(); // the modal's mute lapses before the next key lands — the swallowed-Deal race (2026-12-22)
}

test("california: the ante is drafted at the hang, taken at Deal, never stacks", async ({ page }) => {
  test.setTimeout(240_000);
  const pageErrors: string[] = [];
  const consoleTail: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(String(err))); // the felt's uncaught exceptions — the wedge diagnostic
  page.on("console", (msg) => consoleTail.push(`[${msg.type()}] ${msg.text()}`));
  await page.addInitScript(() => {
    document.addEventListener("visibilitychange", () => console.log(`[visibility] ${document.visibilityState}`)); // the loop-freeze diagnostic
    localStorage.setItem("numero.progress", JSON.stringify({ level: "one", unlocked: ["sandbox", "tutorial", "one"], shoes: 0 }));
    const stored = JSON.parse(localStorage.getItem("numero.table") ?? "{}");
    localStorage.setItem("numero.table", JSON.stringify({ ...stored, promoDrops: false }));
  });
  await page.goto("/?seed=46");
  await heard(page, "Cut the deck.", { timeout: 90_000 }); // the cold-server boot: compile + ceremony before the prompt speaks
  await page.keyboard.press("ArrowUp"); // level one is two decks — the generic cut, position spoken of the real count
  await heard(page, /Cut position \d+ of \d+\./);
  await page.keyboard.press("Enter");
  await heard(page, "Cut set.");
  await heard(page, "The shoe is fresh");

  // hang California through the real fire path (the debug door — the fire path is live at level one)
  await page.getByRole("button", { name: /Options/ }).click();
  await page.getByRole("button", { name: /Debug/ }).click();
  await page.getByLabel(/Pick the heat effect to hang/).selectOption("california");
  await page.getByLabel(/Hang the picked heat effect now/).click();
  await heard(page, "California Rules.");
  const hang = await anteSettled(page); // the hang's ante stands alone — one chip, one sprite, one dollar
  expect(hang.value).toBe(1);
  expect(await bankroll(page)).toBe(500); // the ante is still the player's money — the bankroll moves only when the house takes it

  // each round: the standing ante is lost at Deal (the lerp to top center), a fresh one
  // drafts at the hand's end, and the bankroll moves exactly the announced net (the core
  // folds the fee into the round net — the felt's burn mirrors it)
  const beat = async (round: number, pressBet: boolean): Promise<void> => {
    const before = await bankroll(page);
    const betMark = (await transcript(page)).length; // the journeys' own pattern: the prompt may speak while the builder closes
    try {
      if (pressBet) await betFive(page);
      await playRound(page, ["s"], { since: betMark });
      const net = await heardNet(page, betMark);
      const idle = await anteSettled(page); // exactly one ante again — chips ≡ sprites, the pile never stacks
      expect(idle.value, `round ${round}: the fresh ante is one dollar`).toBe(1);
      expect(await bankroll(page), `round ${round}: the bankroll moves exactly the announced net`).toBe(before + net);
    } catch (err) {
      console.log(`[beat ${round}] pageerrors:`, JSON.stringify(pageErrors));
      console.log(`[beat ${round}] consoleTail:`, JSON.stringify(consoleTail.slice(-16)));
      console.log(`[beat ${round}] spoken:`, JSON.stringify((await transcript(page)).slice(betMark)));
      console.log(`[beat ${round}] census:`, JSON.stringify(await page.evaluate(() => (window as unknown as { __numero?: { collection(): Census } }).__numero?.collection())));
      console.log(`[beat ${round}] bankroll:`, await bankroll(page));
      throw err;
    }
  };

  await beat(1, true); // the builder stages the $5 and the round rides the Deal press
  await beat(2, true); // a lost hand empties the circle — round two stages fresh through the builder
  console.log("[end dump] heartbeat tail:", JSON.stringify(consoleTail.filter((m) => m.includes("runner diagnostic") || m.includes("visibility")).slice(-40)));
});
