/**
 * The journeys' shared law: every assertion reads the cumulative spoken
 * transcript (`window.__numeroSpoken`) — the same string the SR announcer
 * and the captions band consume — so no regime's proof depends on catching
 * a transient 600ms line.
 */
import { expect, type Page } from "@playwright/test";

/** The boot seeds, found by scripts/find-e2e-seeds.ts through the real resolver:
 *  every journey cuts at ArrowUp-then-Enter (position 27 of 52), so the deals are exact. */
export const SEED_PLAIN = 46; // soft 20 v seven: stand, dealer busts with 24, win +5 → bankroll $205
export const SEED_INSURANCE = 34; // twelve v ace: insurance offered, declined, stand, dealer 20, −5 → $195
export const SEED_SPLIT = 40; // pair of twos v seven: split, stand twice, dealer busts, both win +10 → $210

/** The whole spoken transcript, joined — one pollable string. The clean break navigates: a destroyed context reads as empty and the poll rides the reload. */
export async function transcript(page: Page): Promise<string> {
  try {
    return await page.evaluate(() => (window as unknown as { __numeroSpoken?: string[] }).__numeroSpoken?.join("\n") ?? "");
  } catch {
    return "";
  }
}

/** The current transcript length — a watermark for "only what comes after this". */
export async function mark(page: Page): Promise<number> {
  return (await transcript(page)).length;
}

/** Wait until the transcript contains a fragment — optionally only past a watermark
 *  (journeys that repeat a step must not match the first pass's stale lines).
 *  `timeout` raises the budget for the boot waits: a cold dev server compiles the
 *  whole module graph before the ceremony speaks (the 30s default is a warm-boot budget). */
export async function heard(page: Page, fragment: string | RegExp, opts: { since?: number; timeout?: number } = {}): Promise<void> {
  const since = opts.since ?? 0;
  const timeout = opts.timeout ?? 30_000;
  if (typeof fragment === "string") {
    await expect
      .poll(async () => (await transcript(page)).slice(since), { timeout })
      .toContain(fragment);
    return;
  }
  // Playwright's toContain is substring-only — regexes poll their own predicate
  await expect
    .poll(
      async () => (fragment.test((await transcript(page)).slice(since)) ? "heard" : "waiting"),
      { timeout },
    )
    .toBe("heard");
}

/** The bankroll line from the live money layer (the e2e/debug namespace). */
export async function bankroll(page: Page): Promise<number> {
  try {
    return await page.evaluate(() => (window as unknown as { __numero?: { bankroll(): number } }).__numero?.bankroll() ?? -1);
  } catch {
    return -1; // the clean break navigates — the poll rides the reload
  }
}

/** One key at the felt. */
export async function key(page: Page, k: string): Promise<void> {
  await page.keyboard.press(k);
}

/** The felt-vs-resolver census: the table's witnesses must agree — the driver's truth, the renderer's ledger, and the sprites (the standing-window rework's witness, 2026-12-29). */
export async function expectFeltTrue(page: Page): Promise<void> {
  const read = async (): Promise<{ ok: boolean; diffs: string[] }> =>
    page.evaluate(() => {
      const probe = (window as unknown as { __numero?: { tableCensus?: () => { ok: boolean; diffs: string[] } } }).__numero?.tableCensus?.();
      return probe ? { ok: probe.ok, diffs: probe.diffs } : { ok: true, diffs: [] };
    });
  await expect
    .poll(async () => ((await read()).ok ? "ok" : "drift"), { timeout: 15_000 })
    .toBe("ok");
  const r = await read();
  expect(r.diffs, "the felt drifted from the resolver").toEqual([]);
}

/** Boot to the cut prompt: the opening ceremony plays itself out. The journeys play the SANDBOX —
 *  the campaign's level boot has its own beats (the ladder's journeys opt into numero.progress). */
export async function bootToCut(page: Page, seed: number): Promise<void> {
  await page.addInitScript(() => {
    // the deterministic money journeys pin the drops off — the drop economy's coverage is the promo probes;
    // the merge keeps any staged table (a test's min override survives its own clean-break reload)
    const stored = JSON.parse(localStorage.getItem("numero.table") ?? "{}");
    localStorage.setItem("numero.table", JSON.stringify({ ...stored, promoDrops: false }));
  });
  await page.addInitScript(() =>
    localStorage.setItem("numero.progress", JSON.stringify({ level: "sandbox", unlocked: ["sandbox", "tutorial"], shoes: 0 })),
  );
  await page.goto(`/?seed=${seed}`);
  await heard(page, "Cut the deck.", { timeout: 90_000 }); // the cold-server boot: compile + ceremony before the prompt speaks
}

/** Cut with the keyboard at the standard position — the deterministic deal. */
export async function cutWithKeyboard(page: Page): Promise<void> {
  await key(page, "ArrowUp"); // one row up — the position feedback speaks
  await heard(page, /Cut position \d+ of 52\./);
  await key(page, "Enter");
  await heard(page, "Cut set.");
  await heard(page, "The shoe is fresh");
}

/** Tab until the focused button's accessible name matches — the keyboard-pure navigation (no tab-counting brittleness). */
export async function tabTo(page: Page, matcher: RegExp, max = 10): Promise<void> {
  for (let i = 0; i < max; i++) {
    const label = await page.evaluate(
      () => document.activeElement?.getAttribute("aria-label") ?? document.activeElement?.textContent ?? "",
    );
    if (matcher.test(label)) return;
    await key(page, "Tab");
  }
  throw new Error(`tabTo: no focused button matched ${matcher}`);
}

/** Build a $5 bet through the wager builder with the keyboard, then leave the panel closed. */
export async function betWithKeyboard(page: Page): Promise<void> {
  await key(page, "d"); // Deal with an empty circle opens the bet workflow (WCAG 2.5.7)
  await heard(page, "The bet workflow. Select your bet.");
  await tabTo(page, /Bet the main bet/); // step T — the target row's first choice
  await key(page, "Enter");
  await heard(page, "Select your amount.");
  await page.getByLabel(/Custom amount for the main bet/).fill("5");
  await tabTo(page, /^Continue$/);
  await key(page, "Enter");
  // the promo step when chips are held (the boots drop four), the closing beat otherwise — Done sits on both
  await tabTo(page, /Done — stake every configured bet/);
  await key(page, "Enter");
  await heard(page, "Your current main bet is $5.");
  await expect(page.locator("#numero-wager")).toBeHidden();
}

/** The answer key's bound button — the enabled-state gate before the key press (the bar's mode/legality lands with the paint). */
const ANSWER_BUTTON: Record<string, string> = {
  s: "#numero-btn-stand-pass",
  h: "#numero-btn-hit-take",
  p: "#numero-btn-split",
  d: "#numero-btn-deal-double",
  r: "#numero-btn-surrender-rescue",
  n: "#numero-btn-stand-pass", // insurance No rides the Stand/No button
};

/** Deal and answer the round's prompts with the queued keys; insurance is always
 *  declined. The watermark rides from BEFORE the bet (the journeys pass it): the
 *  felt queues the deal behind the builder-opening D press, so the round's prompt
 *  may already have spoken before this call — the scan must start early enough to
 *  see it. Each answer waits for its bound button to enable (the bar's mode and
 *  legality land with the paint — a key press that races the gate is refused).
 *  Resolves when the round is over ("Round over"). */
export async function playRound(page: Page, answers: string[], opts: { since?: number } = {}): Promise<void> {
  let mark = opts.since ?? (await transcript(page)).length;
  await key(page, "d");
  let queued = [...answers];
  for (let guard = 0; guard < 12; guard++) {
    await expect
      .poll(
        async () => {
          const t = await transcript(page);
          const hit = /Your hand:|Would you like|Round over/.test(t.slice(mark));
          if (process.env.E2E_POLL_DEBUG) console.log(`[poll] mark=${mark} len=${t.length} hit=${hit} tail=${JSON.stringify(t.slice(-120))}`);
          return hit ? "prompt" : "wait";
        },
        { timeout: 30_000 },
      )
      .toBe("prompt");
    const t = await transcript(page);
    const fresh = t.slice(mark);
    if (fresh.includes("Round over")) return;
    mark = t.length; // consume the prompt — the next wait sees only what follows
    if (/Would you like to buy insurance\?|Would you like even money\?/.test(fresh)) {
      await expect(page.locator(ANSWER_BUTTON.n)).toBeEnabled({ timeout: 10_000 });
      await key(page, "n"); // the journeys always decline the hedge — the play prompt (or the settle) follows
      await page.waitForTimeout(400);
      continue;
    }
    const next = queued.shift() ?? "s";
    await expect(page.locator(ANSWER_BUTTON[next] ?? ANSWER_BUTTON.s)).toBeEnabled({ timeout: 10_000 });
    await key(page, next);
    await page.waitForTimeout(400);
  }
  throw new Error("the round never settled — too many prompts");
}
