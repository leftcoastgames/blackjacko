/**
 * TEMP diagnosis probe: the insurance-flow stall hunt (2026-11-05).
 * Boots the i18-top-five studio take (hand 4 scripts an ace up with
 * insurance) and answers each offer at a different timing — immediately,
 * +250ms, +600ms, the enabled-button wait, +1000ms — sampling the pump
 * diagnostics at every press. A hand that never closes dumps the diag,
 * the transcript, and a screenshot. Usage: node --experimental-strip-types
 * scripts/probe-insurance.ts.
 */
import pwtest from "/home/corey/blackjacko/node_modules/@playwright/test/index.js";
const chromium = (pwtest as unknown as typeof import("@playwright/test")).chromium;

const BASE = "http://localhost:5173";
const OUT = "/tmp/insurance-probe";

type Page = import("@playwright/test").Page;
interface DriverDiag {
  state: string;
  queue: number;
  draining: boolean;
}
interface Diag {
  driver: DriverDiag | null;
  pending: string | null;
}
const diag = (page: Page): Promise<Diag> =>
  page.evaluate(() => {
    const d = (window as unknown as { __numero?: { diag?: () => { driver: DriverDiag | null; pending: string | null } } }).__numero?.diag?.();
    return d ?? { driver: null, pending: "no-numero" };
  });
const spoken = (page: Page): Promise<string> => page.evaluate(() => (window as unknown as { __numeroSpoken?: string[] }).__numeroSpoken?.join("\n") ?? "");
async function heard(page: Page, frag: string, timeout = 30_000): Promise<void> {
  await page.waitForFunction(
    (f: string) => ((window as unknown as { __numeroSpoken?: string[] }).__numeroSpoken?.join("\n") ?? "").includes(f),
    frag,
    { timeout },
  );
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.goto(`${BASE}/?studio=1&take=i18-top-five`);
await heard(page, "Cut the shoe.");
await page.keyboard.press("ArrowUp");
await page.keyboard.press("Enter");
for (let i = 0; i < 120; i++) {
  if ((await diag(page)).driver?.state === "idle") break;
  await page.waitForTimeout(500);
}
const VARIANTS = [0, 250, 600, -1, 1000]; // ms after the announce; -1 = the enabled-button wait
for (let hand = 0; hand < 5; hand++) {
  await page.click("#numero-bet-btn");
  await page.waitForFunction(() => document.querySelector("#numero-wager")?.getAttribute("data-open") === "true", undefined, { timeout: 30_000 });
  await page.getByRole("button", { name: /Add a \$25 chip/ }).click();
  await page.waitForTimeout(150);
  await page.getByRole("button", { name: /Place bet — the staged \$25/ }).click();
  await page.waitForFunction(() => document.querySelector("#numero-wager")?.getAttribute("data-open") !== "true", undefined, { timeout: 10_000 });
  await page.waitForTimeout(400);
  const mark = (await spoken(page)).length;
  await page.keyboard.press("d");
  await heard(page, "Your hand:", 60_000);
  const variant = VARIANTS[hand];
  // hand 4 scripts the ace: the offer's Yes is the H button — the enabled wait is the gate's own law, the variant is the extra beat after it
  if (hand === 3) {
    await page.waitForFunction(() => document.querySelector<HTMLButtonElement>("#numero-btn-hit-take")?.disabled === false, undefined, { timeout: 15_000 });
    if (variant > 0) await page.waitForTimeout(variant);
    const sample = await diag(page);
    await page.keyboard.press("y");
    console.log(`hand ${hand + 1}: insurance variant ${variant}ms, diag ${JSON.stringify(sample)}`);
  }
  // every hand stands (the take's actions) — the enabled wait is the gate's own law
  await page.waitForFunction(() => document.querySelector<HTMLButtonElement>("#numero-btn-stand-pass")?.disabled === false, undefined, { timeout: 15_000 });
  await page.keyboard.press("s");
  const closed = await page
    .waitForFunction(
      (m: number) => ((window as unknown as { __numeroSpoken?: string[] }).__numeroSpoken?.join("\n") ?? "").slice(m).includes("Round over"),
      mark,
      { timeout: 45_000 },
    )
    .then(() => true)
    .catch(() => false);
  if (!closed) {
    console.log(`hand ${hand + 1}: STALL — variant ${variant}ms`);
    console.log("diag:", JSON.stringify(await diag(page)));
    console.log("transcript tail:", (await spoken(page)).slice(-500));
    await page.screenshot({ path: `${OUT}/stall-hand-${hand + 1}.png` });
    await browser.close();
    process.exit(1);
  }
  await page.waitForTimeout(1500); // the settle lands before the next bet
  console.log(`hand ${hand + 1}: closed ✓ (variant ${variant}ms)`);
}
console.log("ALL HANDS CLOSED — the insurance flow held under every timing");
await browser.close();
