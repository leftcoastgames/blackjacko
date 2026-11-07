/**
 * TEMP visual probe: the side-bet felt, the Mickey-ears rework (2026-11-06).
 * Boots with two side picks (perfect pairs + buster, types only), saves $5 to
 * slot 3, stakes both ears with CTRL+3 / ALT+3, proves the empty-slot refusal,
 * plays one round with the stakes standing, and asserts the ledger never leaks
 * on a stake (the conservation law over side-bet money). Frames: /tmp/sidebet-probe/.
 */
import pwtest from "/home/corey/blackjacko/node_modules/@playwright/test/index.js";
const chromium = (pwtest as unknown as typeof import("@playwright/test")).chromium;

const BASE = "http://localhost:5173";
const OUT = "/tmp/sidebet-probe";
type Page = import("@playwright/test").Page;

const bankroll = (page: Page): Promise<number> => page.evaluate(() => (window as unknown as { __numero?: { bankroll(): number } }).__numero?.bankroll() ?? -1);
const spoken = (page: Page): Promise<string> => page.evaluate(() => (window as unknown as { __numeroSpoken?: string[] }).__numeroSpoken?.join("\n") ?? "");
const spokenLen = (page: Page): Promise<number> => page.evaluate(() => (window as unknown as { __numeroSpoken?: string[] }).__numeroSpoken?.length ?? 0);
async function heard(page: Page, frag: string, timeout = 30_000): Promise<void> {
  await page.waitForFunction(
    (f: string) => ((window as unknown as { __numeroSpoken?: string[] }).__numeroSpoken?.join("\n") ?? "").includes(f),
    frag,
    { timeout },
  );
}
/** Wait for a FRESH announce — one spoken after marker n (the history is forever; stale lines resolve instantly otherwise). */
async function heardFresh(page: Page, marker: number, frag: string, timeout = 90_000): Promise<void> {
  await page.waitForFunction(
    (arg: unknown) => {
      const [n, f] = arg as [number, string];
      const a = (window as unknown as { __numeroSpoken?: string[] }).__numeroSpoken ?? [];
      return a.length > n && a.slice(n).join("\n").includes(f);
    },
    [marker, frag],
    { timeout },
  );
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.addInitScript(() => localStorage.setItem("numero.table", JSON.stringify({ max: 500, sideA: "perfect-pairs", sideB: "buster" })));
await page.goto(`${BASE}/?seed=46`);
await heard(page, "Cut the deck.");
await page.keyboard.press("ArrowUp");
await page.keyboard.press("Enter");
await heard(page, "place your bet and deal");
await page.waitForTimeout(800);
await page.screenshot({ path: `${OUT}/mickey-idle.png` }); // the ears flanking the main circle, labels inside

// slot 3 saves $5: the builder stages, the slot row saves, the builder closes
await page.keyboard.press("d");
await page.waitForFunction(() => document.querySelector("#numero-wager")?.getAttribute("data-open") === "true", undefined, { timeout: 30_000 });
await page.getByRole("button", { name: /Add a \$5 chip/ }).click();
await page.waitForTimeout(150);
await page.getByRole("button", { name: /^3 — save the staged \$5 to slot 3/ }).click();
await page.waitForFunction(() => document.querySelector("#numero-wager")?.getAttribute("data-open") !== "true", undefined, { timeout: 10_000 });

// the main bet: another $5 through the builder
await page.keyboard.press("d");
await page.waitForFunction(() => document.querySelector("#numero-wager")?.getAttribute("data-open") === "true", undefined, { timeout: 10_000 });
await page.getByRole("button", { name: /Add a \$5 chip/ }).click();
await page.waitForTimeout(150);
await page.getByRole("button", { name: /Place bet — the staged \$5/ }).click();
await page.waitForFunction(() => document.querySelector("#numero-wager")?.getAttribute("data-open") !== "true", undefined, { timeout: 10_000 });
await page.waitForTimeout(400);

// the refusals first: an unpicked ear and an empty slot must speak, and stake nothing
const base = await bankroll(page);
await page.keyboard.press("Alt+3"); // ear 2 carries buster — picked, so this one STAKES; the no-type path needs the other order
await page.waitForTimeout(600);
await page.keyboard.press("Control+4"); // slot 4 was never saved
await heard(page, "Slot 4 is empty");
const afterRefusal = await bankroll(page);
if (afterRefusal !== base) throw new Error(`the refusal leaked money: ${base} -> ${afterRefusal}`);

// the stakes: CTRL+3 presses slot 3 onto ear 1 — the replace law: a second press swaps the stake, never stacks
await page.keyboard.press("Control+3");
await page.waitForTimeout(900); // the absorb flights + the color-up
await page.keyboard.press("Control+3"); // the same slot again — the ear still holds exactly $5
await page.waitForTimeout(900);
await page.screenshot({ path: `${OUT}/staked-ears.png` }); // chips standing on both ears
const afterStake = await bankroll(page);
if (afterStake !== base) throw new Error(`staking leaked the ledger: ${base} -> ${afterStake}`);

// the round: the door reads the standing stakes, the deal runs, the hand stands
const before = await bankroll(page);
await page.keyboard.press("d");
await heard(page, "Your hand:", 60_000);
await page.waitForTimeout(1200);
await page.screenshot({ path: `${OUT}/mid-hand.png` }); // the stakes stand at the ears through the hand
await page.keyboard.press("s");
await page.waitForFunction(
  (v: number) => (window as unknown as { __numero?: { bankroll(): number } }).__numero?.bankroll() === v,
  before + 10,
  { timeout: 90_000 },
); // the ledger flips when the settle applies — the floats fire within this window
await heard(page, "Round over", 60_000);
await heard(page, "Round over", 60_000);
const m1 = await spokenLen(page);
await page.keyboard.press("d"); // round 2's deal — its closing setBankroll carries round 1's +15: the floats' birth
for (let i = 0; i < 6; i++) {
  await page.screenshot({ path: `${OUT}/settle-burst-${i}.png` }); // the delta float + odometer — slow cadence: rapid CDP captures starve RAF and stall the pump's tweens (the freeze lesson)
  await page.waitForTimeout(1000);
}
await heardFresh(page, m1, "Your hand:");
await page.waitForTimeout(1300); // the controls' mode flips after the announce — the original probe's proven pacing
await page.keyboard.press("s"); // round 2: stand — its settle moves the ledger again
await heardFresh(page, m1, "Round over"); // round 2's OWN round-over (the history is forever — stale lines would resolve instantly)
await page.waitForTimeout(2500); // the settle choreography completes before the next deal
const m2 = await spokenLen(page);
await page.keyboard.press("d"); // deal 3: setBankroll now carries round 2's delta — the floats' birth
let built3 = true;
try {
  await page.waitForFunction(() => document.querySelector("#numero-wager")?.getAttribute("data-open") === "true", undefined, { timeout: 2000 });
} catch {
  built3 = false; // dealt straight through on the standing bet
}
if (built3) {
  await page.getByRole("button", { name: /Add a \$5 chip/ }).click();
  await page.waitForTimeout(150);
  await page.getByRole("button", { name: /Place bet — the staged \$5/ }).click();
  await page.waitForTimeout(300);
  await page.keyboard.press("d");
}
await heardFresh(page, m2, "Your hand:");
await page.screenshot({ path: `${OUT}/settled.png` });
const after = await bankroll(page);
console.log(`bankroll ${before} -> ${after} (delta ${after - before})`);
console.log("--- transcript tail ---");
console.log((await spoken(page)).slice(-700));
await browser.close();
