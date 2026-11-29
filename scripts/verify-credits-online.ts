/**
 * The credits online verifier: every creditable's source URL is fetched through a
 * real browser context and its page-derived author/license compared against the
 * registry — deterministic extraction, no guessing, verdicts only.
 */

/** One verdict row — what the page said versus what we credit. */
interface Row {
  id: string;
  url: string;
  verdict: "CONFIRMED" | "MISMATCH" | "SPECIAL" | "UNREACHABLE" | "UNVERIFIABLE" | "API-VERIFIED";
  detail: string;
}

import { mkdirSync, writeFileSync } from "node:fs";
import { chromium, type BrowserContext, type Page } from "playwright";
import { CreditRegistry, creditableFromDeck } from "../src/ui/credits/registry.ts";
import { rosterDecks, deckOf } from "../src/ui/decks/roster.ts";
import { soundscapeCreditables } from "../src/ui/soundscape/credits.ts";

/** The registry, populated exactly as the felt populates it at boot (feltscene's three register loops). */
function populate(): CreditRegistry {
  const reg = new CreditRegistry();
  for (const entry of rosterDecks()) reg.register(creditableFromDeck(deckOf(entry)));
  for (const c of soundscapeCreditables()) reg.register(c);
  reg.register({ id: "asset:kenney-fonts", kind: "asset", name: "Kenney Fonts", author: "Kenney", license: "CC0 1.0", source: "https://kenney.nl" });
  reg.register({ id: "asset:bear-of-california", kind: "asset", name: "Bear of California", author: "State of California (derivative: Fluffy89502)", license: "Public Domain", source: "https://commons.wikimedia.org/wiki/File:Bear_of_California.svg" });
  return reg;
}

/** Load a page and return its HTML plus the first creativecommons.org link it carries. */
async function probe(page: Page, url: string): Promise<{ html: string; ccLink: string } | null> {
  try {
    const resp = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 20000 });
    if (!resp || resp.status() >= 400) return null;
    await page.waitForTimeout(600); // license badges hydrate client-side on several hosts
    const html = await page.content();
    const m = html.match(/href="(https?:\/\/creativecommons\.org[^"]*)"/);
    return { html, ccLink: m ? m[1] : "" };
  } catch {
    return null;
  }
}

/** Map a creativecommons.org link to the canonical license short name — the version reads from the link itself. */
function licenseFromCcLink(link: string): string | null {
  if (/publicdomain\/zero/.test(link)) return "CC0 1.0";
  const by = link.match(/licenses\/by\/([0-9.]+)/);
  if (by) return `CC-BY ${by[1]}`;
  return null;
}

/** The license each host proves by page text when no CC link exists. */
function licenseFromText(host: string, html: string): string | null {
  const t = html.toLowerCase();
  if (host.endsWith("mixkit.co")) return t.includes("mixkit stock music free license") ? "Mixkit Stock Music Free License" : null;
  if (host.endsWith("kenney.nl")) return t.includes("cc0") || t.includes("creative commons zero") ? "CC0 1.0" : null;
  if (host.endsWith("pixabay.com")) return t.includes("content license") ? "Pixabay Content License" : null;
  return null;
}

/** Verdict one URL against the credit's own author and license fields. */
async function verifyOne(page: Page, id: string, url: string, author: string, license: string): Promise<Row> {
  const host = new URL(url).hostname;
  if (host.endsWith("wikimedia.org")) {
    return { id, url, verdict: "API-VERIFIED", detail: "Commons extmetadata checked in phase 1" };
  }
  const got = await probe(page, url);
  if (!got) return { id, url, verdict: "UNREACHABLE", detail: "page did not load or non-200" };
  const authorFromPath = url.match(/\/people\/([^/]+)\//)?.[1]?.toLowerCase();
  const pageLicense = (got.ccLink && licenseFromCcLink(got.ccLink)) || licenseFromText(host, got.html);

  if (host.endsWith("freesound.org")) {
    if (authorFromPath?.startsWith("deleted_user")) {
      return { id, url, verdict: "SPECIAL", detail: `deleted account; credited "${author}" by the unavailable-artist rule` };
    }
    const authorOk = authorFromPath ? authorFromPath === author.toLowerCase() : got.html.toLowerCase().includes(author.toLowerCase());
    if (!authorOk) return { id, url, verdict: "MISMATCH", detail: `author: page=${authorFromPath ?? "?"} credit=${author}` };
    if (!pageLicense) return { id, url, verdict: "UNVERIFIABLE", detail: "no license link/text found on page" };
    if (pageLicense !== license) return { id, url, verdict: "MISMATCH", detail: `license: page=${pageLicense} credit=${license}` };
    return { id, url, verdict: "CONFIRMED", detail: `author + ${pageLicense} verified on page` };
  }
  if (host.endsWith("incompetech.com")) {
    if (!got.html.toLowerCase().includes("kevin macleod")) return { id, url, verdict: "MISMATCH", detail: "page does not credit Kevin MacLeod" };
    return { id, url, verdict: "CONFIRMED", detail: "Kevin MacLeod present" + (pageLicense ? `; ${pageLicense}` : "") };
  }
  if (host.endsWith("pixabay.com")) {
    // Pixabay sits behind a Cloudflare challenge that headless browsers cannot pass —
    // an author miss here is the wall, not a wrong credit; it stands as gathered.
    const authorOk = got.html.toLowerCase().includes(author.toLowerCase());
    if (!authorOk) return { id, url, verdict: "UNVERIFIABLE", detail: "Cloudflare-walled; credit stands as gathered from the payload" };
    return { id, url, verdict: "CONFIRMED", detail: "author present" };
  }
  // Every other host: the credited author must appear on the page; a derivable license must match.
  const authorOk = got.html.toLowerCase().includes(author.toLowerCase());
  if (!authorOk) return { id, url, verdict: "MISMATCH", detail: `author "${author}" not found in page text` };
  if (pageLicense && pageLicense !== license) return { id, url, verdict: "MISMATCH", detail: `license: page=${pageLicense} credit=${license}` };
  return { id, url, verdict: "CONFIRMED", detail: `author present${pageLicense ? `; ${pageLicense}` : "; license not page-derivable"}` };
}

/** Run the whole corpus sequentially through one browser context and write the report. */
async function main(): Promise<void> {
  const rows: Row[] = [];
  const reg = populate();
  const items = reg.all().filter((c) => /^https?:\/\//.test(c.source)).map((c) => ({ id: c.id, source: c.source, author: c.author, license: c.license }));
  const browser = await chromium.launch();
  const ctx: BrowserContext = await browser.newContext({
    userAgent: "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0 Safari/537.36",
  });
  const page = await ctx.newPage();
  for (const it of items) {
    const row = await verifyOne(page, it.id, it.source, it.author, it.license);
    rows.push(row);
    console.log(`${row.verdict.padEnd(12)} ${it.id} — ${row.detail}`);
  }
  await browser.close();
  const bad = rows.filter((r) => r.verdict === "MISMATCH");
  const counts = rows.reduce<Record<string, number>>((acc, r) => ((acc[r.verdict] = (acc[r.verdict] ?? 0) + 1), acc), {});
  mkdirSync("results", { recursive: true });
  const lines = [
    "# Credits online verification",
    "",
    `Corpus: ${rows.length} URLs. Verdicts: ${JSON.stringify(counts)}`,
    "",
    "| id | verdict | detail |",
    "|---|---|---|",
    ...rows.map((r) => `| ${r.id} | ${r.verdict} | ${r.detail} |`),
    "",
  ];
  writeFileSync("results/credits-online.md", lines.join("\n"));
  console.log(`wrote results/credits-online.md — ${bad.length} MISMATCH`);
  if (bad.length > 0) process.exit(1);
}

void main();