/**
 * TEMP probe — the override table's workflow shape (the exchange trio's boot):
 * the panel's open state, the main-bet button, and the header text after `d`,
 * walked into the full commit like the auto-exchange does.
 */
import { chromium } from "playwright";

const b = await chromium.launch();
const p = await b.newPage();
await p.addInitScript(() => localStorage.setItem("numero.table", JSON.stringify({ max: 500, promoDrops: false })));
await p.goto("http://localhost:5173");
await p.waitForTimeout(2500);
await p.keyboard.press("d");
await p.waitForTimeout(1000);
const shape = await p.evaluate(() => {
  const btns = [...document.querySelectorAll("#numero-wager button")].map((x) => x.textContent?.trim());
  return {
    open: document.querySelector("#numero-wager")?.getAttribute("data-open"),
    hasMain: btns.includes("Bet the main bet"),
    head: document.querySelector("#numero-wager")?.innerText.slice(0, 90),
  };
});
console.log("OVERRIDE SHAPE:", JSON.stringify(shape));
// walk the whole commit like the auto-exchange does
await p.getByRole("button", { name: "Bet the main bet" }).click();
await p.waitForTimeout(300);
await p.getByLabel(/Custom amount for the main bet/).fill("100");
await p.waitForTimeout(200);
await p.getByRole("button", { name: "Continue" }).click();
await p.waitForTimeout(300);
const step = await p.evaluate(() => document.querySelector("#numero-wager")?.innerText.slice(0, 60));
console.log("AFTER CONTINUE:", step);
await p.getByRole("button", { name: /Done — stake/ }).click();
await p.waitForTimeout(1500);
const after = await p.evaluate(() => ({
  open: document.querySelector("#numero-wager")?.getAttribute("data-open"),
  sr: (document.querySelector("#sr-state")?.textContent || "").slice(-260),
}));
console.log("AFTER DONE:", JSON.stringify(after, null, 1));
await b.close();
