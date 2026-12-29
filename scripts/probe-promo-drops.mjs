/**
 * TEMP probe: the drop economy's seed search and boot assert — a promo lands
 * in the buy-in rain (E21's evidence), derived offline through the same
 * mulberry32 + PROMO_SALT stream the runtime drops with.
 */
import pwtest from "../node_modules/playwright/index.mjs";

const BASE = "http://localhost:5173";
const PROMO_SALT = 0x5eed;
const RATE = 1 / 20;
const mulberry32 = (seed) => {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};
const deriveStream = (seed, salt) => mulberry32(((seed ^ salt) >>> 0) || 1);

// the offline search: a seed whose buy-in rain lands a promo in the first five chips
let dropSeed = -1;
for (let s = 1; s < 400 && dropSeed < 0; s++) {
  const rng = deriveStream(s, PROMO_SALT);
  for (let chip = 0; chip < 5; chip++) {
    if (rng() < RATE) {
      rng(); rng(); // the family and tier draws — consumed on a hit
      dropSeed = s;
      break;
    }
  }
  if (dropSeed >= 0) break;
}
console.log("drop seed:", dropSeed);
if (dropSeed < 0) { console.log("no seed found — widen the search"); process.exit(1); }

const b = await pwtest.chromium.launch();
const page = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
await page.goto(`${BASE}/?seed=${dropSeed}`);
await page.waitForTimeout(500);
await page.waitForTimeout(9000);
const inv = await page.evaluate(() => ({ inv: window.__numero.invDump(), mints: window.__numero.fundsDebug().dropMints, shelf: window.__numero.shelf() }));
console.log("inventory:", JSON.stringify(inv.inv), "drop mints:", inv.mints, "shelf:", inv.shelf.length);

console.log("shelf at boot:", JSON.stringify(inv.shelf), "bank (the promo's face counts):", bank);
await page.screenshot({ path: "/tmp/promo-probe/drop-boot.png" });
console.log(inv.shelf.length > 0 && errors.length === 0 ? "VERDICT: THE DROP LANDS AT BOOT" : "VERDICT: FAIL");
console.log("page errors:", errors.length);
await b.close();
