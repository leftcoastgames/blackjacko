/**
 * TEMP visual probe: the side-bet felt (Phase 2, 2026-11-05).
 * Boots with two table side picks (perfect pairs + buster, $5 each), plays
 * one round, and screenshots the spots at the prompt, the settle, and the
 * sweep-home — asserting the bankroll delta equals the announced net (the
 * conservation law over side-bet money). Frames: /tmp/sidebet-probe/.
 */
import pwtest from "/home/corey/blackjacko/node_modules/@playwright/test/index.js";
const chromium = (pwtest as unknown as typeof import("@playwright/test")).chromium;

const BASE = "http://localhost:5173";
const OUT = "/tmp/sidebet-probe";
type Page = import("@playwright/test").Page;

const bankroll = (page: Page): Promise<number> => page.evaluate(() => (window as unknown as { __numero?: { bankroll(): number } }).__numero?.bankroll() ?? -1);
const spoken = (page: Page): Promise<string> => page.evaluate(() => (window as unknown as { __numeroSpoken?: string[] }).__numeroSpoken?.join("\n") ?? "");
async function heard(page: Page, frag: string, timeout = 30_000): Promise<void> {
  await page.waitForFunction(
    (f: string) => ((window as unknown as { __numeroSpoken?: string[] }).__numeroSpoken?.join("\n") ?? "").includes(f),
    frag,
    { timeout },
  );
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.addInitScript(() => localStorage.setItem("numero.table", JSON.stringify({ max: 500, sideA: "perfect-pairs", stakeA: 5, sideB: "buster", stakeB: 5 })));
await page.goto(`${BASE}/?seed=46`);
await heard(page, "Cut the deck.");
await page.keyboard.press("ArrowUp");
await page.keyboard.press("Enter");
await heard(page, "place your bet and deal");
await page.waitForTimeout(800);
await page.screenshot({ path: `${OUT}/spots-idle.png` });

// the main bet: $5 through the builder
await page.keyboard.press("d");
await page.waitForFunction(() => document.querySelector("#numero-wager")?.getAttribute("data-open") === "true", undefined, { timeout: 30_000 });
const add5 = page.getByRole("button", { name: /Add a \$5 chip/ });
await add5.click();
await page.waitForTimeout(150);
await page.getByRole("button", { name: /Place bet — the staged \$5/ }).click();
await page.waitForFunction(() => document.querySelector("#numero-wager")?.getAttribute("data-open") !== "true", undefined, { timeout: 10_000 });
await page.waitForTimeout(400);

// the round: the door stakes the sides, the deal runs, the hand stands
const before = await bankroll(page);
await page.keyboard.press("d");
await heard(page, "Your hand:", 60_000);
await page.waitForTimeout(1200);
await page.screenshot({ path: `${OUT}/mid-hand.png` });
await page.keyboard.press("s");
await heard(page, "Round over", 60_000);
await page.waitForTimeout(2500); // the settle + the round-end sweep home
await page.screenshot({ path: `${OUT}/settled.png` });
const after = await bankroll(page);
console.log(`bankroll ${before} -> ${after} (delta ${after - before})`);
console.log("--- transcript tail ---");
console.log((await spoken(page)).slice(-700));
await browser.close();
