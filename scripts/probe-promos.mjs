/** TEMP probe: the promo shelf's live round — the shelf, the drag stake, Hot Hand's burn, the settle, and the conservation (Landing 3 evidence). */
import pwtest from "../node_modules/playwright/index.mjs";

const BASE = "http://localhost:5173";
const b = await pwtest.chromium.launch();
const page = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
await page.addInitScript(() => {
  localStorage.setItem("numero.promos", JSON.stringify([{ id: "hot-hand-2", denom: 25 }, { id: "mulligan-1", denom: 5 }, { id: "peek", denom: 50 }]));
  localStorage.setItem("numero.progress", JSON.stringify({ level: "sandbox", unlocked: ["sandbox", "tutorial"], shoes: 0 }));
});
await page.goto(`${BASE}/?seed=46`);
await page.waitForTimeout(9000);

const canvas = await page.evaluate(() => {
  const cv = document.querySelector("canvas");
  const r = cv.getBoundingClientRect();
  return { x: r.x, y: r.y };
});
const shelf = await page.evaluate(() => window.__numero.shelf());
console.log("shelf:", JSON.stringify(shelf));
const spot = await page.evaluate(() => {
  const l = window.__numero.layout();
  return { x: l.betSpots[0].x + l.betSpots[0].w / 2, y: l.betSpots[0].y + l.betSpots[0].h / 2 };
});
const bank0 = await page.evaluate(() => window.__numero.bankroll());

// the drag: shelf → circle
await page.mouse.move(canvas.x + shelf[0].x, canvas.y + shelf[0].y);
await page.mouse.down();
await page.mouse.move(canvas.x + spot.x, canvas.y + spot.y, { steps: 12 });
await page.mouse.up();
await page.waitForTimeout(1200);

const afterStake = await page.evaluate(() => ({
  bank: window.__numero.bankroll(),
  shelf: window.__numero.shelf().length,
}));
console.log("after stake:", JSON.stringify(afterStake), "bank delta (expect 0):", afterStake.bank - bank0);

await page.screenshot({ path: "/tmp/promo-probe/staked.png" });

// deal: the ceremony cuts first (the journey's law — ArrowUp then Enter), then the hand plays
await page.keyboard.press("d");
await page.waitForTimeout(3500);
await page.keyboard.press("ArrowUp");
await page.keyboard.press("Enter");
await page.waitForTimeout(4000);
const spoken = () => page.evaluate(() => String(window.__numeroSpoken ?? ""));
const burnLine = (await spoken()).match(/Hot Hand burns (\d+) low card/);
const burnCount = burnLine ? Number(burnLine[1]) : 0;
const burnHeard = burnCount > 0;
console.log("burn heard:", burnHeard, "burned:", burnCount);
await page.keyboard.press("s"); // the soft 20 stands
await page.waitForTimeout(6000);
const settledText = await spoken();
const bank1 = await page.evaluate(() => window.__numero.bankroll());
const handLine = (settledText.match(/Hand 1:[^.]*\./g) ?? [""])[0];
const net = handLine.includes("plus") ? Number(handLine.match(/plus (\d+)/)?.[1] ?? 0) : handLine.includes("minus") ? -Number(handLine.match(/minus (\d+)/)?.[1] ?? 0) : 0;
console.log("hand line:", handLine.trim(), "net:", net, "bank after settle:", bank1);
console.log("transcript tail:", (settledText.match(/Hand 1[^\n]*|Round over[^\n]*|Hot Hand[^\n]*/g) ?? []).join(" | "));
await page.screenshot({ path: "/tmp/promo-probe/settled.png" });

// the next deal: the stake holds through the bet door (the 2026-10-30 law) — the bet carries into the next hand
await page.keyboard.press("d");
await page.waitForTimeout(5000);
const afterNext = await page.evaluate(() => ({
  bank: window.__numero.bankroll(),
  shelf: window.__numero.shelf().length,
}));
console.log("after next deal:", JSON.stringify(afterNext));

const delta = bank1 - bank0;
const conserved = delta === net;
console.log(conserved && afterStake.bank === bank0 && burnHeard && burnCount === 5 ? "VERDICT: CONSERVED + STAKED + BURNED" : "VERDICT: FAIL");
console.log("page errors:", errors.length);
await b.close();
