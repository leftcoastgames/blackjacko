/**
 * TEMP visual probe: the cut card's ceremony law (2026-11-05).
 * Drives both ceremonies — the i18 take's six-deck ASM fan and the default
 * single-deck center ceremony — screenshotting the cut prompt (the floater
 * must match the deck's card size), mid-fan (the floater flies with the
 * deck), and the resting shoe (the row stands, the cut buried). Frames land
 * in /tmp/cut-probe/. Usage: node --experimental-strip-types
 * scripts/probe-cut.ts [port].
 */
import pwtest from "/home/corey/blackjacko/node_modules/@playwright/test/index.js";
const chromium = (pwtest as unknown as typeof import("@playwright/test")).chromium;

const PORT = process.argv[2] ?? "5173";
const OUT = "/tmp/cut-probe";

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });

// --- the ASM path: the i18 take's six-deck shoe ---
await page.goto(`http://localhost:${PORT}/?studio=1&take=i18-top-five`);
await page.waitForFunction(() => ((window as unknown as { __numeroSpoken?: string[] }).__numeroSpoken?.join("\n") ?? "").includes("Cut the shoe."), undefined, { timeout: 60_000 });
await page.waitForTimeout(800);
await page.screenshot({ path: `${OUT}/asm-cut-prompt.png` });
await page.keyboard.press("ArrowUp");
await page.keyboard.press("Enter");
await page.waitForTimeout(2200); // mid-cut-sequence: the exchange, the cut card's insert, the fan
await page.screenshot({ path: `${OUT}/asm-mid-fan.png` });
await page.waitForTimeout(2500);
await page.screenshot({ path: `${OUT}/asm-resting.png` });
console.log("asm frames captured");

// --- the center ceremony: the default single-deck table ---
await page.goto(`http://localhost:${PORT}/?seed=46`);
await page.waitForFunction(() => ((window as unknown as { __numeroSpoken?: string[] }).__numeroSpoken?.join("\n") ?? "").includes("Cut the deck."), undefined, { timeout: 60_000 });
await page.waitForTimeout(800);
await page.screenshot({ path: `${OUT}/deck-cut-prompt.png` });
await page.keyboard.press("ArrowUp");
await page.keyboard.press("Enter");
await page.waitForTimeout(2600); // mid-close: the deck flying home, the floater riding it
await page.screenshot({ path: `${OUT}/deck-mid-home.png` });
await page.waitForTimeout(2500);
await page.screenshot({ path: `${OUT}/deck-resting.png` });
console.log("deck frames captured");
await browser.close();
