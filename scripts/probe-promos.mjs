/**
 * TEMP probe: the promo shelf's live round — the shelf, the drag stake, Hot
 * Hand's burn, the settle, and the conservation (Landing 3 evidence), driven
 * through the debug door's chip spawn.
 */
import pwtest from "../node_modules/playwright/index.mjs";

const BASE = "http://localhost:5173";
const b = await pwtest.chromium.launch();
const page = await (await b.newContext({ viewport: { width: 1280, height: 800 } })).newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(String(e)));
await page.addInitScript(() => {
  localStorage.setItem("numero.table", JSON.stringify({ max: 500, promoDrops: true }));
  localStorage.setItem("numero.progress", JSON.stringify({ level: "sandbox", unlocked: ["sandbox", "tutorial"], shoes: 0 }));
});
await page.goto(`${BASE}/?seed=46`);
await page.waitForTimeout(9000);

// the shelf is session state — the chip arrives through the debug door (the journey's law, ruled 2026-11-07)
await page.getByRole("button", { name: /Options/ }).click();
await page.getByRole("button", { name: /Debug/ }).click();
await page.getByLabel("Pick the promo chip to spawn").selectOption("hot-hand-2");
await page.getByRole("button", { name: /Spawn a \$1 copy/ }).click();
await page.waitForTimeout(1500); // the spawn lands — the menu closes itself (the jump's own law)

const canvas = await page.evaluate(() => {
  const cv = document.querySelector("canvas");
  const r = cv.getBoundingClientRect();
  return { x: r.x, y: r.y };
});
const shelf = await page.evaluate(() => window.__numero.shelf());
console.log("shelf:", JSON.stringify(shelf));
const chip = shelf.find((s) => s.name.startsWith("Hot Hand"));
if (!chip) {
  console.log("VERDICT: FAIL — no Hot Hand on the shelf");
  await b.close();
  process.exit(1);
}
const spot = await page.evaluate(() => {
  const l = window.__numero.layout();
  return { x: l.betSpots[0].x + l.betSpots[0].w / 2, y: l.betSpots[0].y + l.betSpots[0].h / 2 };
});
const bank0 = await page.evaluate(() => window.__numero.bankroll());

// the drag: the spawned chip → circle
await page.mouse.move(canvas.x + chip.x, canvas.y + chip.y);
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

// deal: the ceremony cuts first when it's due (ArrowUp then Enter), then the hand plays — the burn fires at the Deal press (ruled 2026-11-10)
// the transcript accumulates forever — every anchor polls FRESH content only (Addendum 125's lesson)
const spoken = () => page.evaluate(() => String(window.__numeroSpoken ?? ""));
let mark = (await spoken()).length;
await page.keyboard.press("d");
// the ceremony answers only when it's due — blind cut keys land on the live bar and open Options (the wedge, ruled out 2026-11-10)
await page.waitForFunction((m) => /sets the cut|Hot Hand burns/.test(String(window.__numeroSpoken ?? "").slice(m)), mark, { timeout: 20000 });
const cutDue = (await spoken()).slice(mark).includes("sets the cut");
if (cutDue) {
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
}
await page.waitForFunction((m) => String(window.__numeroSpoken ?? "").slice(m).includes("Hot Hand burns"), mark, { timeout: 20000 });
const burnLine = (await spoken()).match(/Hot Hand burns (\d+) low card/);
const burnCount = burnLine ? Number(burnLine[1]) : 0;
console.log("burn heard: true burned:", burnCount);
mark = (await spoken()).length;
// the play loop: the burn can flip the dealer's up card to an ace — the round may open on the insurance question (the helper's own law)
try {
  for (let guard = 0; guard < 10; guard++) {
    await page.waitForFunction(
      (m) => /Your hand:|Would you like|Round over/.test(String(window.__numeroSpoken ?? "").slice(m)),
      mark,
      { timeout: 30000 },
    );
    const t = await spoken();
    const fresh = t.slice(mark);
    if (fresh.includes("Round over")) break;
    mark = t.length; // consume the prompt — the next wait sees only what follows
    const answer = /Would you like/.test(fresh) ? "n" : "s"; // insurance declines; the hand stands
    // the race-proof gate: the key waits for its on-screen button to light (the helper's own law)
    await page.waitForFunction(() => {
      const b = document.querySelector("#numero-btn-stand-pass");
      return !!b && !b.hasAttribute("disabled");
    }, undefined, { timeout: 15000 });
    await page.keyboard.press(answer);
    await page.waitForTimeout(400);
  }
} catch {
  const t = await spoken();
  console.log("WEDGED — transcript tail:", JSON.stringify(t.slice(-500)));
  await page.screenshot({ path: "/tmp/promo-probe/wedged.png" });
  throw new Error("the round wedged after the burn");
}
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
console.log(conserved && afterStake.bank === bank0 && burnCount === 5 ? "VERDICT: CONSERVED + STAKED + BURNED" : "VERDICT: FAIL");
console.log("page errors:", errors.length);
await b.close();
