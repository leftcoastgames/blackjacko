/**
 * TEMP probe — the auto-exchange's seeded flow with the pre/post-commit bet
 * census: the wager panel's committed state before and after the exchange
 * trio, seed 46, one boot, console chatter echoed.
 */
import { chromium } from "playwright";

const b = await chromium.launch();
const p = await b.newPage();
p.on("console", (m) => {
  if (m.text().includes("[placeWager]")) console.log("PAGE:", m.text());
});
await p.addInitScript(() => localStorage.setItem("numero.table", JSON.stringify({ max: 500, promoDrops: false })));
await p.goto("http://localhost:5173/?seed=46");
await p.waitForTimeout(2500);
const sr = () => p.evaluate(() => (window.__numeroSpoken || []).join("\n"));
const spoken = async (fragment, timeout = 20000) => {
  await p.waitForFunction((f) => (window.__numeroSpoken || []).join("\n").includes(f), fragment, { timeout });
};
const census = () =>
  p.evaluate(() =>
    (window.__numero?.betCensus() || []).map((s) => ({ v: s.value, z: s.zone, l: s.line, d: s.chips.map((c) => c.denom) })),
  );
const bank = () => p.evaluate(() => window.__numero?.bankroll());

await p.waitForFunction(() => (window.__numeroSpoken || []).join("\n").includes("Cut the deck."), undefined, { timeout: 20000 });
await p.keyboard.press("ArrowUp");
await spoken("Cut position");
await p.keyboard.press("Enter");
await spoken("The shoe is fresh");

await p.keyboard.press("d"); // the workflow
await p.waitForFunction(() => document.querySelector("#numero-wager")?.getAttribute("data-open") === "true", undefined, { timeout: 20000 });
if (await p.getByRole("button", { name: "Bet the main bet" }).isVisible()) {
  await p.getByRole("button", { name: "Bet the main bet" }).click();
  await spoken("Select your amount.");
}
await p.getByLabel(/Custom amount for the main bet/).fill("100");
await p.getByRole("button", { name: "Continue" }).click();
await p.waitForTimeout(300);
await p.getByRole("button", { name: /Done — stake/ }).click();
await spoken("Your current main bet is $100.");
console.log("CENSUS AFTER STAKE 1:", JSON.stringify(await census()), "BANK:", await bank());

await p.keyboard.press("d"); // deal
await spoken("Your hand:");
await p.waitForFunction(() => document.querySelector("#numero-btn-deal-double")?.disabled === false, undefined, { timeout: 20000 });
await p.keyboard.press("d"); // the double
await spoken("Round over");
await p.waitForTimeout(3000);
console.log("CENSUS AFTER ROUND (the parley):", JSON.stringify(await census()), "BANK:", await bank());
console.log("TAIL:", (await sr()).slice(-300));

// the second stake — $200 against the parley
await p.click("#numero-bet-btn");
await p.waitForFunction(() => document.querySelector("#numero-wager")?.getAttribute("data-open") === "true", undefined, { timeout: 20000 });
if (await p.getByRole("button", { name: "Bet the main bet" }).isVisible()) {
  await p.getByRole("button", { name: "Bet the main bet" }).click();
  await spoken("Select your amount.");
}
await p.getByLabel(/Custom amount for the main bet/).fill("200");
await p.getByRole("button", { name: "Continue" }).click();
await p.waitForTimeout(300);
console.log("CENSUS PRE-COMMIT:", JSON.stringify(await census()));
await p.getByRole("button", { name: /Done — stake/ }).click();
await spoken("Bet placed");
await p.waitForTimeout(4000);
console.log("CENSUS POST-COMMIT:", JSON.stringify(await census()), "BANK:", await bank());
const t = await sr();
for (const key of ["Bet placed — $200", "Your current main bet is $200", "Your current main bet is $300", "Refused"]) {
  console.log(t.includes(key) ? `✓ ${key}` : `✗ missing: ${key}`);
}
await b.close();
