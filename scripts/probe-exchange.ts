/**
 * TEMP diagnosis probe: the auto-exchange round (2026-11-05).
 * Drives the operator's scenario on seed 46 (soft 20 v 7, dealer busts):
 * bet $100, deal, double (the clone must color to the donor's black),
 * win, then re-bet $200 and read the Double button's gate at the prompt —
 * the operator's block. Screenshots and a state dump land in /tmp/exchange-probe/.
 */
import pwtest from "/home/corey/blackjacko/node_modules/@playwright/test/index.js";
const chromium = (pwtest as unknown as typeof import("@playwright/test")).chromium;
const BASE = "http://localhost:5173";
const OUT = "/tmp/exchange-probe";

const bankroll = (page: import("@playwright/test").Page): Promise<number> =>
  page.evaluate(() => (window as unknown as { __numero?: { bankroll(): number } }).__numero?.bankroll() ?? -1);
const doubleBtn = (page: import("@playwright/test").Page) =>
  page.evaluate(() => {
    const b = document.querySelector<HTMLButtonElement>("#numero-btn-deal-double");
    return b ? { disabled: b.disabled, aria: b.getAttribute("aria-disabled") } : null;
  });

const browser = await chromium.launch();
const SEEDS = [46, 34, 40, 45, 47, 48, 50, 52, 55, 60];
for (const seed of SEEDS) {
  const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
  // the operator's scenario runs on a big-max table: the default $25 cap would trim the bets
  await page.addInitScript(() => localStorage.setItem("numero.table", JSON.stringify({ max: 500 })));
  await page.goto(`${BASE}/?seed=${seed}`);
  await page.waitForFunction(() => ((window as unknown as { __numeroSpoken?: string[] }).__numeroSpoken?.join("\n") ?? "").includes("Cut the deck."), undefined, { timeout: 30_000 });
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => ((window as unknown as { __numeroSpoken?: string[] }).__numeroSpoken?.join("\n") ?? "").includes("The shoe is fresh"), undefined, { timeout: 30_000 });

  // --- hand 1: the $100 bet, four $25 rungs ---
  await page.keyboard.press("d");
  await page.waitForFunction(() => document.querySelector("#numero-wager")?.getAttribute("data-open") === "true", undefined, { timeout: 30_000 });
  const add25 = page.getByRole("button", { name: /Add a \$25 chip/ });
  for (let i = 0; i < 4; i++) { await add25.click(); await page.waitForTimeout(200); }
  await page.getByRole("button", { name: /Place bet — the staged \$100/ }).click();
  await page.waitForFunction((f: string) => ((window as unknown as { __numeroSpoken?: string[] }).__numeroSpoken?.join("\n") ?? "").includes(f), "Bet placed", { timeout: 30_000 });

  // --- deal, then double; the clone's composition is the question ---
  await page.keyboard.press("d");
  await page.waitForFunction((f: string) => ((window as unknown as { __numeroSpoken?: string[] }).__numeroSpoken?.join("\n") ?? "").includes(f), "Your hand:", { timeout: 30_000 });
  await page.waitForTimeout(1200);
  await page.keyboard.press("d");
  await page.waitForTimeout(2200);
  await page.screenshot({ path: `${OUT}/h1-doubled-${seed}.png` });
  await page.waitForFunction((f: string) => ((window as unknown as { __numeroSpoken?: string[] }).__numeroSpoken?.join("\n") ?? "").includes(f), "Round over", { timeout: 60_000 });
  await page.waitForTimeout(2800); // the payout mirror lands
  await page.screenshot({ path: `${OUT}/h1-settled-${seed}.png` });
  const bank = await bankroll(page);
  console.log(`seed ${seed}: h1 settled, bankroll ${bank}`);
  if (bank < 350) {
    console.log(`seed ${seed}: the doubled hand did not win — next seed`);
    await page.close();
    continue;
  }
  await hand2(page, seed, browser);
  break;
}
async function hand2(page: import("@playwright/test").Page, seed: number, b: import("@playwright/test").Browser): Promise<void> {
  // --- hand 2: the $200 bet through the Bet door (set semantics clear the standing money) ---
  await page.click("#numero-bet-btn");
  await page.waitForFunction(() => document.querySelector("#numero-wager")?.getAttribute("data-open") === "true", undefined, { timeout: 30_000 });
  const add25b = page.getByRole("button", { name: /Add a \$25 chip/ });
  for (let i = 0; i < 8; i++) { await add25b.click(); await page.waitForTimeout(200); }
  await page.getByRole("button", { name: /Place bet — the staged \$200/ }).click();
  await page.waitForFunction((f: string) => ((window as unknown as { __numeroSpoken?: string[] }).__numeroSpoken?.join("\n") ?? "").includes(f), "Bet placed", { timeout: 30_000 });
  await page.waitForTimeout(1200);
  await page.screenshot({ path: `${OUT}/h2-bet-placed-${seed}.png` });

  // --- deal hand 2; read the gate at the prompt ---
  await page.keyboard.press("d");
  await page.waitForFunction((f: string) => ((window as unknown as { __numeroSpoken?: string[] }).__numeroSpoken?.join("\n") ?? "").includes(f), "Your hand:", { timeout: 60_000 });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: `${OUT}/h2-dealt-${seed}.png` });
  console.log(`seed ${seed}: h2 double button:`, JSON.stringify(await doubleBtn(page)));
  console.log(`seed ${seed}: h2 bankroll:`, await bankroll(page));
  const spoken = await page.evaluate(() => (window as unknown as { __numeroSpoken?: string[] }).__numeroSpoken?.join("\n") ?? "");
  console.log("--- transcript tail ---");
  console.log(spoken.slice(-700));
  await b.close();
}

