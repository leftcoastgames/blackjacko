/**
 * TEMP diagnosis probe: the boot ghost-shoe round (2026-11-05).
 * Boots both ceremony paths (the default single-deck table and the studio
 * take's 8-deck shoe), screenshots the mid-ceremony prompt (the corner must
 * be clear), fires a resize mid-prompt (it may not conjure), completes the
 * cut (the row must stand), and resizes with the row standing (it must
 * reposition). Screenshots land in /tmp/ghost-probe/.
 */
import { chromium } from "@playwright/test";

const BASE = "http://localhost:5173";
const OUT = "/tmp/ghost-probe";

const boots = [
  { url: `${BASE}/?seed=46`, name: "deck-1d", cutPhrase: "Cut the deck." },
  { url: `${BASE}/?studio=1&take=always-double`, name: "shoe-8d", cutPhrase: "Cut the shoe." },
];

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
for (const boot of boots) {
  await page.goto(boot.url);
  await page.waitForFunction(
    (p: string) => ((window as unknown as { __numeroSpoken?: string[] }).__numeroSpoken?.join("\n") ?? "").includes(p),
    boot.cutPhrase,
    { timeout: 30_000 },
  );
  await page.waitForTimeout(800); // the clock settles at the prompt — the ceremony is mid-flight
  await page.screenshot({ path: `${OUT}/${boot.name}-mid-ceremony.png` });
  await page.setViewportSize({ width: 1100, height: 700 }); // a resize mid-prompt must not conjure
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${OUT}/${boot.name}-mid-resize.png` });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.waitForTimeout(500);
  await page.keyboard.press("ArrowUp");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => ((window as unknown as { __numeroSpoken?: string[] }).__numeroSpoken?.join("\n") ?? "").includes("Cut set."), undefined, { timeout: 30_000 });
  await page.waitForFunction(() => ((window as unknown as { __numeroSpoken?: string[] }).__numeroSpoken?.join("\n") ?? "").includes("The shoe is fresh"), undefined, { timeout: 30_000 });
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${OUT}/${boot.name}-post-cut.png` });
  await page.setViewportSize({ width: 1200, height: 760 }); // a resize with the row standing must reposition it
  await page.waitForTimeout(800);
  await page.screenshot({ path: `${OUT}/${boot.name}-post-cut-resize.png` });
  await page.setViewportSize({ width: 1280, height: 720 });
  console.log(`probe: ${boot.name} done`);
}
await browser.close();
