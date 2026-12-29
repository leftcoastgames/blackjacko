/**
 * TEMP probe — the bet workflow's live anatomy, step by step: the panel's
 * DOM shape, the console's [commit]/placeWager chatter, and every page error
 * captured for the helpers' rewrite oracle.
 */
import { chromium } from "playwright";

const b = await chromium.launch();
const p = await b.newPage();
const errs = [];
p.on("console", (m) => {
  const t = m.text();
  if (t.includes("[commit]") || t.includes("placeWager") || m.type() === "error") errs.push(t.slice(0, 300));
});
p.on("pageerror", (e) => errs.push(String(e)));
p.on("unhandledrejection", (e) => errs.push("REJECTION: " + String(e?.reason ?? e)));
await p.goto("http://localhost:5173");
await p.waitForTimeout(2500);
await p.keyboard.press("d");
await p.waitForTimeout(1200);

const dump = async (tag) => {
  const panel = await p.evaluate(() => {
    const el = document.querySelector("#numero-wager");
    return el && !el.hidden ? el.innerText.slice(0, 400) : "PANEL GONE";
  });
  const btns = await p.evaluate(() =>
    [...document.querySelectorAll("#numero-wager button")].map(
      (x) => x.textContent?.trim() + (x.getAttribute("aria-label") ? ` [${x.getAttribute("aria-label")}]` : ""),
    ),
  );
  const sr = await p.evaluate(() => document.querySelector("#sr-state")?.textContent || "");
  console.log(`=== ${tag} ===\npanel: ${panel}\nbuttons: ${JSON.stringify(btns)}\nsr-tail: …${sr.slice(-160)}`);
};

await dump("STEP T (after D)");
await p.getByRole("button", { name: "Bet the main bet" }).click();
await p.waitForTimeout(400);
await dump("STEP A (after main)");
await p.getByLabel(/Custom amount for the main bet/).fill("5");
await p.waitForTimeout(300);
await p.getByRole("button", { name: "Continue" }).click();
await p.waitForTimeout(400);
await dump("STEP P or CLOSING (after amount)");
const doneLoc = p.getByRole("button", { name: /^Done/ });
console.log("=== DONE COUNT ===", await doneLoc.count());
await p.evaluate(() => {
  window.__rej = [];
  window.addEventListener("unhandledrejection", (e) => window.__rej.push(String(e?.reason ?? e)));
  window.__err = [];
  window.addEventListener("error", (e) => window.__err.push(String(e?.error ?? e)));
});
try {
  await doneLoc.click({ timeout: 3000 });
  console.log("playwright click: OK");
} catch (e) {
  console.log("playwright click FAILED:", String(e).slice(0, 200));
}
await p.waitForTimeout(1200);
const rej = await p.evaluate(() => ({ rej: window.__rej, err: window.__err }));
console.log("=== IN-PAGE REJECTIONS/ERRORS ===", JSON.stringify(rej, null, 1));
await p.waitForTimeout(900);
const before = await p.evaluate(() => document.querySelector("#numero-wager")?.innerText.slice(0, 80));
if (!before?.includes("Your current")) {
  console.log("fallback: raw DOM click on Done");
  await p.evaluate(() => {
    const b = [...document.querySelectorAll("#numero-wager button")].find((x) => x.textContent === "Done");
    b?.click();
  });
  await p.waitForTimeout(900);
}
await dump("AFTER DONE");
const openState = await p.evaluate(() => document.querySelector("#numero-wager")?.getAttribute("data-open"));
console.log("=== PANEL OPEN? ===", openState);
// the second-open door: the corner Bet button after a successful commit (the auto-exchange's path)
await p.click("#numero-bet-btn");
await p.waitForTimeout(900);
const reopen = await p.evaluate(() => ({
  open: document.querySelector("#numero-wager")?.getAttribute("data-open"),
  srTail: (document.querySelector("#sr-state")?.textContent || "").slice(-200),
}));
console.log("=== AFTER BET-BTN ===", JSON.stringify(reopen, null, 1));
const full = await p.evaluate(() => document.querySelector("#sr-state")?.textContent || "");
console.log("=== TRANSCRIPT SCAN ===");
for (const key of ["Refused", "Your current main bet", "That's", "stakes stand", "bet is"]) {
  const i = full.lastIndexOf(key);
  if (i >= 0) console.log(`  …${full.slice(Math.max(0, i - 80), i + 120)}`);
}
const guard = await p.evaluate(() => document.querySelector("#numero-wager")?.innerText || "");
console.log("=== GUARD/panel full ===", guard.slice(0, 300));
console.log("=== PAGE ERRORS ===", errs.length ? errs : "none");
console.log("=== FINAL PANEL ===", (await p.evaluate(() => document.querySelector("#numero-wager")?.innerText.slice(0, 120))));
await b.close();
