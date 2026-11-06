/**
 * The conservation chaos battery (TEMP probe, 2026-11-05): a seeded,
 * rerunnable sequence of legal money-layer actions — manual cage color-ups,
 * make-change, sorts, builder bets and slot saves, slot-key bets, canvas
 * drags, and full rounds — asserting after EVERY beat that the ledger moved
 * by exactly the expected net. Verdict: CONSERVED (n beats, seed S), or the
 * first violating beat with its log. Usage: node --experimental-strip-types
 * scripts/probe-conservation.ts [seed] [beats].
 */
import pwtest from "/home/corey/blackjacko/node_modules/@playwright/test/index.js";
const chromium = (pwtest as unknown as typeof import("@playwright/test")).chromium;

const BASE = "http://localhost:5173";
const SEED = Number(process.argv[2] ?? 7);
const BEATS = Number(process.argv[3] ?? 40);

/** mulberry32 — the beat scheduler's deterministic stream. */
function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type Page = import("@playwright/test").Page;
const spoken = (page: Page): Promise<string> => page.evaluate(() => (window as unknown as { __numeroSpoken?: string[] }).__numeroSpoken?.join("\n") ?? "");
const bankroll = (page: Page): Promise<number> => page.evaluate(() => (window as unknown as { __numero?: { bankroll(): number } }).__numero?.bankroll() ?? -1);
const tray = (page: Page): Promise<{ x: number; y: number }[]> => page.evaluate(() => (window as unknown as { __numero?: { tray(): { x: number; y: number }[] } }).__numero?.tray() ?? []);
async function heard(page: Page, frag: string | RegExp, timeout = 30_000): Promise<void> {
  await page.waitForFunction(
    (f: string) => {
      const t = (window as unknown as { __numeroSpoken?: string[] }).__numeroSpoken?.join("\n") ?? "";
      return f.startsWith("/") ? new RegExp(f.slice(1, -1)).test(t) : t.includes(f);
    },
    String(frag),
    { timeout },
  );
}

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
await page.addInitScript(() => localStorage.setItem("numero.table", JSON.stringify({ max: 500 })));
await page.goto(`${BASE}/?seed=${SEED}`);
await heard(page, "Cut the deck.");
await page.keyboard.press("ArrowUp");
await page.keyboard.press("Enter");
await heard(page, "The shoe is fresh");

const random = rng(SEED);
const pick = <T>(xs: readonly T[]): T => xs[Math.floor(random() * xs.length)] as T;
const log: string[] = [];
let violations = 0;
let stalls = 0;

/** Checkpoint: the ledger reads exactly what the law says it must. */
async function expectLedger(expected: number, beat: string): Promise<void> {
  const have = await bankroll(page);
  if (Math.abs(have - expected) > 1e-9) {
    violations += 1;
    console.log(`VIOLATION at beat "${beat}": bankroll ${have} — expected ${expected} (drift ${have - expected})`);
    console.log(log.slice(-6).join("\n"));
  } else log.push(`${beat}: bankroll ${have} ✓`);
}

/** Open the builder via the Bet door (D deals when a bet stands — the door always opens), run tools ops or place/save, and close. */
async function builderBeat(ops: string[], rungs: string[], save?: number, place?: RegExp): Promise<void> {
  await page.click("#numero-bet-btn");
  await page.waitForFunction(() => document.querySelector("#numero-wager")?.getAttribute("data-open") === "true", undefined, { timeout: 30_000 });
  for (const r of rungs) {
    await page.getByRole("button", { name: new RegExp(r) }).click();
    await page.waitForTimeout(120);
  }
  for (const o of ops) {
    await page.getByRole("button", { name: new RegExp(o) }).click();
    await page.waitForTimeout(300);
  }
  if (save !== undefined) await page.getByRole("button", { name: new RegExp(`save the staged .* to slot ${save}`) }).click();
  else if (place) await page.getByRole("button", { name: place }).click();
  await page.waitForFunction(() => document.querySelector("#numero-wager")?.getAttribute("data-open") !== "true", undefined, { timeout: 10_000 }).catch(() => {});
}

/** One full round: deal (placing a fresh bet through the builder when the circle is empty), take the double sometimes, stand, parse the net. Returns the round's net. */
async function roundBeat(expected: number): Promise<number> {
  const before = expected;
  const mark = (await spoken(page)).length;
  await page.keyboard.press("d");
  // the empty circle opens the builder; a held bet deals straight away — race both
  const opened = await page
    .waitForFunction(() => document.querySelector("#numero-wager")?.getAttribute("data-open") === "true", undefined, { timeout: 2500 })
    .then(() => true)
    .catch(() => false);
  if (opened) {
    const bank = await bankroll(page);
    const rungs = bank >= 30 ? (random() < 0.5 ? ["Add a \\$25 chip"] : ["Add a \\$25 chip", "Add a \\$5 chip"]) : bank >= 25 ? ["Add a \\$25 chip"] : bank >= 5 ? ["Add a \\$5 chip"] : ["Add a \\$1 chip"];
    for (const r of rungs) {
      await page.getByRole("button", { name: new RegExp(r) }).click();
      await page.waitForTimeout(150);
    }
    await page.getByRole("button", { name: /Place bet — the staged/ }).click();
    let placed = true;
    await page
      .waitForFunction(() => document.querySelector("#numero-wager")?.getAttribute("data-open") !== "true", undefined, { timeout: 5000 })
      .catch(async () => {
        // the rack couldn't compose the staged multiset — a legal refusal: cancel and skip the round (net-zero, never a violation)
        placed = false;
        await page.getByRole("button", { name: /Cancel — close the bet builder/ }).click();
        await page.waitForTimeout(300);
      });
    if (!placed) {
      console.log("beat: the compose refused the stage — the round skipped (net 0, legal)");
      await expectLedger(before, "round skipped");
      return 0;
    }
    await page.waitForTimeout(400); // the mute lapses with the modal
    await page.keyboard.press("d");
    await page.waitForTimeout(400); // the mute lapses with the modal
    await page.keyboard.press("d");
  }
  await heard(page, "Your hand:", 60_000);
  const dbl = await page.evaluate(() => document.querySelector<HTMLButtonElement>("#numero-btn-deal-double"));
  if (dbl && !dbl.disabled && random() < 0.5) {
    await page.keyboard.press("d");
    await page.waitForTimeout(400);
  }
  for (let guard = 0; guard < 60; guard++) {
    const tail = (await spoken(page)).slice(mark);
    if (tail.includes("Round over")) {
      const m = tail.match(/(plus|minus) ([\d.]+) units/);
      const net = m ? (m[1] === "plus" ? 1 : -1) * Number(m[2]) : 0;
      await expectLedger(before + net, `round (net ${net})`);
      return net;
    }
    // a D press that lands in a dead beat does nothing — retry the deal rather than gamble on the prompt
    if (guard > 0 && guard % 10 === 0 && !tail.includes("Your hand:")) {
      await page.keyboard.press("d");
      await page.waitForTimeout(800);
      continue;
    }
    if (/Cut the deck\.|Cut position \d+ of \d+/.test(tail)) {
      // the mid-session shuffle: the ceremony waits for the player's cut — seat the standard one
      await page.keyboard.press("ArrowUp");
      await page.keyboard.press("Enter");
      await page.waitForTimeout(1500);
      continue;
    }
    if (/Would you like/.test(tail)) {
      const no = await page.evaluate(() => document.querySelector<HTMLButtonElement>("#numero-btn-stand-pass"));
      if (no && !no.disabled) await page.keyboard.press("n");
      await page.waitForTimeout(600);
      continue;
    }
    if (tail.includes("Your hand:")) {
      const d = await page.evaluate(() => document.querySelector<HTMLButtonElement>("#numero-btn-deal-double"));
      const s = await page.evaluate(() => document.querySelector<HTMLButtonElement>("#numero-btn-stand-pass"));
      // past guard 40 the presses go out unconditionally — a refused key means the gate never painted, and that is the finding
      if (d && !d.disabled && (random() < 0.3 || guard > 45)) await page.keyboard.press("d");
      else if (!s || !s.disabled || guard > 45) await page.keyboard.press("s");
      await page.waitForTimeout(800);
      continue;
    }
    await page.waitForTimeout(600);
  }
  stalls += 1;
  console.log("STALL (suspected felt-freeze — needs eyes; not counted as a conservation drift):");
  console.log("diag:", JSON.stringify(await page.evaluate(() => {
    const d = (window as unknown as { __numero?: { diag?: () => unknown } }).__numero?.diag?.();
    return d ?? null;
  })));
  console.log("--- transcript tail at the stall ---");
  console.log((await spoken(page)).slice(-600));
  await page.screenshot({ path: `/tmp/conservation-stall-${SEED}.png` });
  return 0;
}

/** The idle-beat pool: everything value-neutral by law. */
async function idleBeat(kind: string): Promise<void> {
  if (kind === "colorup") {
    const ts = await tray(page);
    if (ts.length === 0) return;
    const t = pick(ts);
    await page.mouse.dblclick(t.x, t.y);
    await page.waitForTimeout(500);
  } else if (kind === "makechange" || kind === "sort") {
    await builderBeat(kind === "makechange" ? ["Make change — break the largest rack chip"] : ["Sort rack — denomination stacks, high to low"], []);
  } else if (kind === "save") {
    const bank = await bankroll(page);
    await builderBeat([], [bank >= 5 || bank < 1 ? "Add a \\$1 chip" : "Add a \\$5 chip"], 1 + Math.floor(random() * 6));
  } else if (kind === "slotbet") {
    await page.keyboard.press(String(1 + Math.floor(random() * 6)));
    await page.waitForTimeout(500);
    await page.keyboard.press("Escape");
    await page.waitForTimeout(300);
  } else if (kind === "drag") {
    const ts = await tray(page);
    if (ts.length === 0) return;
    const from = pick(ts);
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    for (let s = 1; s <= 5; s++) await page.mouse.move(from.x + s * 8, from.y - s * 6);
    await page.mouse.up();
    await page.waitForTimeout(400);
  }
}

let expected = 200; // the tracked ledger — every beat must land exactly here
await expectLedger(expected, "boot");
for (let beat = 0; beat < BEATS && violations === 0 && stalls === 0; beat++) {
  const bank = await bankroll(page);
  if (bank < 1) {
    console.log(`CONSERVED — the session busted at beat ${beat} with the law held (bankroll ${bank})`);
    await browser.close();
    process.exit(0);
  }
  if (random() < 0.3) {
    const net = await roundBeat(expected);
    expected += net;
    log.push(`beat ${beat}: round (net ${net})`);
  } else {
    const kind = pick(["colorup", "makechange", "sort", "save", "slotbet", "drag"] as const);
    await idleBeat(kind);
    await expectLedger(expected, `beat ${beat}: ${kind}`);
  }
}
await browser.close();
if (violations > 0) {
  console.log(`BROKEN — ${violations} conservation drift(s) on seed ${SEED}`);
  process.exit(1);
}
if (stalls > 0) {
  console.log(`STALLED — ${stalls} felt-freeze(s) on seed ${SEED}; the ledger conserved up to the stall`);
  process.exit(1);
}
console.log(`CONSERVED (${BEATS} beats, seed ${SEED})`);

