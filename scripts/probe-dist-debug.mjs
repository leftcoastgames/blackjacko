/**
 * The dist's Debug-tab proof: boots a served build, reads the Options menu's
 * tab strip, and reports the Debug face (pane, spawner string, cluster).
 * Usage: node scripts/probe-dist-debug.mjs [url]
 */
import { chromium } from "playwright";

const url = process.argv[2] ?? "http://localhost:4179/";
const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(url, { waitUntil: "domcontentloaded" });
await page.waitForSelector("#numero-fx-tabs", { timeout: 30000, state: "attached" });
const tabs = await page.$$eval("#numero-fx-tabs button", (els) => els.map((e) => e.textContent));
console.log("TABS:", JSON.stringify(tabs));
console.log("DBG PANE:", await page.locator("#numero-fx-dbg").count());
console.log("SPAWNER STRING:", (await page.content()).includes("Spawn a $1 copy"));
await page.click("#numero-fx-btn");
await page.waitForSelector('#numero-fx-panel[data-open="true"]', { timeout: 5000 });
console.log("PANEL OPENS: true");
console.log("VISIBLE TABS:", JSON.stringify(await page.locator("#numero-fx-tabs button:visible").allTextContents()));
console.log("OPTIONS BTN:", await page.locator("#numero-fx-btn").textContent());
console.log("UTILITY CLUSTER:", JSON.stringify(await page.locator("#numero-utilities button").allTextContents()));
await browser.close();
