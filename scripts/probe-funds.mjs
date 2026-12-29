/**
 * TEMP probe: the exchange flow with the funds gate printed at the double
 * decision — the disabled-double conviction's live evidence, seed 46, with
 * the page errors captured and the double decision's disabled state dumped.
 */
import pwtest from "../node_modules/playwright/index.mjs";

const BASE = "http://localhost:5173";
const b = await pwtest.chromium.launch();
const page = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
await page.addInitScript(() => localStorage.setItem("numero.table", JSON.stringify({ max: 500 })));
await page.goto(`${BASE}/?seed=46`);
await page.waitForTimeout(9000);
await page.keyboard.press("ArrowUp");
await page.keyboard.press("Enter");
await page.waitForTimeout(4000);

const BASE = "http://localhost:5173";
const b = await pwtest.chromium.launch();
const page = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
await page.addInitScript(() => localStorage.setItem("numero.table", JSON.stringify({ max: 500 })));
await page.goto(`${BASE}/?seed=46`);
await page.waitForTimeout(9000);
await page.keyboard.press("ArrowUp");
await page.keyboard.press("Enter");
await page.waitForTimeout(4000);

await page.keyboard.press("d");
await page.waitForTimeout(1500);
const add25 = page.getByRole("button", { name: /Add a \$25 chip/ });
for (let i = 0; i < 4; i++) { await add25.click(); await page.waitForTimeout(150); }
await page.getByRole("button", { name: /Place bet — the staged \$100/ }).click();
await page.waitForTimeout(1200);
const funds = await page.evaluate(() => { const f = window.__numero.funds(); return { available: f.available, stake: f.stake, double: f.double }; });
const bank = await page.evaluate(() => window.__numero.bankroll());
console.log("after bet:", JSON.stringify({ funds, bank }));
await page.waitForTimeout(1200); // the modal's mute lapses before the next key lands (the spec's own law)
await page.keyboard.press("d");

const waitSpoken = async (frag) => {
  for (let i = 0; i < 40; i++) {
    const s = await page.evaluate(() => String(window.__numeroSpoken ?? ""));
    if (s.includes(frag)) return true;
    await page.waitForTimeout(500);
  }
  return false;
};
// the sampler: the bet stack's denoms every 250ms across the deal — the absorption moment names itself
await page.evaluate(() => {
  const samples = [];
  const t0 = Date.now();
  (window).__numeroStopSample = () => clearInterval((window).__numeroSampleIv);
  (window).__numeroSampleIv = setInterval(() => {
    try {
      const d = window.__numero.fundsDebug();
      samples.push({ t: Date.now() - t0, stake: d.stake, stacks: d.stacks.map((s) => s.denoms.join(",")).join(" || ") });
    } catch { /* the felt mid-beat */ }
  }, 250);
  window.__numeroSamples = samples;
});
console.log("dealt:", await waitSpoken("Your hand:"));
await page.waitForTimeout(1500);
await page.evaluate(() => window.__numeroStopSample());
const funds2 = await page.evaluate(() => window.__numero.fundsDebug());
const spokenText = await page.evaluate(() => String(window.__numeroSpoken ?? ""));
console.log("at the play prompt:", JSON.stringify(funds2));
console.log("timeline:");
for (const s of await page.evaluate(() => window.__numeroSamples)) if (s.stake !== undefined) console.log(" ", JSON.stringify(s));
console.log("transcript tail:", (spokenText).match(/Your hand[^\n]*|You receive[^\n]*|You stand[^\n]*|Hand 1[^\n]*/g)?.join(" | "));
await page.screenshot({ path: "/tmp/promo-probe/funds.png" });
console.log("page errors:", errors.length);
await b.close();
