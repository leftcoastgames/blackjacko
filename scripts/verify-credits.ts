/**
 * The credits auditor: sweeps every creditable the registry serves against the
 * deterministic laws — shape, canonical licenses, URL sources, deny-lists,
 * mojibake, the objectionable wordlist, and file cross-checks. Offline by
 * default; `--online` fetches each source's live page and diffs the fields
 * (phase 2). Writes results/credits-audit.md and exits 1 on any FAIL.
 */

import { writeFileSync, mkdirSync, existsSync, readFileSync, readdirSync } from "node:fs";
import { ESCALATION_LEVELS, levelAssetKeys } from "../src/ui/soundscape/levels.ts";

/** Canonical license strings — anything else flags for ratification. */
const LICENSES = ["CC0 1.0", "CC-BY 4.0", "CC-BY 3.0", "Mixkit Stock Music Free License", "Pixabay Content License", "Public Domain"];
/** Hosts the source URL law trusts. */
const HOSTS = ["freesound.org", "incompetech.com", "mixkit.co", "pixabay.com", "kenney.nl", "commons.wikimedia.org", "upload.wikimedia.org", "wikimedia.org"];
/** Placeholder-artists that must never ship (case-insensitive match on the author line). */
const DENY = [/deleted[\s_-]*user/i, /^unknown/i, /anonymous/i, /^n\/?a$/i, /^test$/i, /^user\d+/i, /^unnamed/i, /contributor$/i];
/** The objectionable wordlist — flag-only, human-ruled, never auto-edited. */
const WORDLIST = ["fuck", "shit", "bitch", "cunt", "nigger", "faggot", "kike", "spic", "chink", "tranny", "rape", "whore", "dick", "cock", "asshole"];

/** One audit finding. */
interface Finding { kind: string; id: string; field: string; verdict: "FAIL" | "WARN" | "INFO"; detail: string }

type Lines = { name: string; author: string; license: string; source: string };

/** Every referenced asset key across the whole ladder — unreferenced manifest entries never play, so never credit. */
function referencedKeys(): Set<string> {
  const keys = new Set<string>();
  for (let i = 0; i < ESCALATION_LEVELS.length; i++) for (const k of levelAssetKeys(i)) keys.add(k);
  return keys;
}

/** Whitespace-clean a string for presentation-law checks (collapse runs, trim ends). */
function clean(s: string): string { return s.replace(/\s+/g, " ").trim(); }

/** True when the string carries mojibake markers (replacement chars or double-encoding pairs). */
function mojibake(s: string): boolean { return /\uFFFD|[ÃÂ][\u0080-\u00BF]|â€/.test(s); }

/** True when any wordlist term appears as a whole word; returns the term. */
function objectionable(s: string): string | null {
  const low = s.toLowerCase();
  for (const w of WORDLIST) if (new RegExp(`\\b${w}\\b`).test(low)) return w;
  return null;
}

/** Check one creditable's four lines against every offline law. */
function check(f: Finding[], kind: string, id: string, lines: Lines): void {
  for (const [field, val] of Object.entries(lines)) {
    if (!val || !val.trim()) f.push({ kind, id, field, verdict: "FAIL", detail: "empty line" });
    else if (val !== clean(val)) f.push({ kind, id, field, verdict: "WARN", detail: `whitespace: ${JSON.stringify(val.slice(0, 40))}` });
    if (mojibake(val)) f.push({ kind, id, field, verdict: "FAIL", detail: "mojibake" });
    const word = objectionable(val);
    if (word) f.push({ kind, id, field, verdict: "WARN", detail: `wordlist: "${word}" — human ruling` });
  }
  for (const [field, val] of [["author", lines.author], ["name", lines.name]] as const)
    for (const re of DENY) if (re.test(val)) f.push({ kind, id, field, verdict: "FAIL", detail: `deny-list: ${re}` });
  if (!LICENSES.includes(lines.license)) f.push({ kind, id, field: "license", verdict: "FAIL", detail: `non-canonical: "${lines.license}"` });
  try {
    const u = new URL(lines.source);
    if (u.protocol !== "https:") f.push({ kind, id, field: "source", verdict: "FAIL", detail: `not https: ${lines.source}` });
    else if (!HOSTS.includes(u.host)) f.push({ kind, id, field: "source", verdict: "WARN", detail: `host off-allowlist: ${u.host}` });
  } catch {
    f.push({ kind, id, field: "source", verdict: "FAIL", detail: `not a URL: "${lines.source}"` });
  }
}

/** The soundscape's entries — all 72 manifest files; unreferenced candidates marked INFO. */
function soundscape(f: Finding[]): void {
  const manifest: { files: { id: string; title: string; artist: string; license: string; source_url: string }[] } = JSON.parse(readFileSync("src/ui/soundscape/manifest.json", "utf8"));
  const ref = referencedKeys();
  for (const x of manifest.files) {
    const lines: Lines = { name: x.title, author: x.artist, license: x.license, source: x.source_url };
    check(f, "sound", x.id, lines);
    if (!ref.has(x.id)) f.push({ kind: "sound", id: x.id, field: "referenced", verdict: "INFO", detail: "never wired — candidate" });
  }
}

/** The decks' entries from every deck manifest. */
function decks(f: Finding[]): void {
  for (const n of readdirSync("src/ui/decks").filter((x) => x.endsWith("-manifest.json"))) {
    const m: { id: string; credit: { name: string; author: string; license: string; source: string } } = JSON.parse(readFileSync(`src/ui/decks/${n}`, "utf8"));
    check(f, "deck", m.id, m.credit);
  }
}

/** The felt's registered asset entries (the font credit lives here, not in a manifest). */
function assets(f: Finding[]): void {
  const s = readFileSync("src/scenes/feltscene.ts", "utf8");
  const re = /register\(\{ id: "([^"]+)", kind: "([^"]+)", name: "([^"]*)", author: "([^"]*)", license: "([^"]*)", source: "([^"]*)" \}\)/g;
  for (const m of s.matchAll(re)) {
    const [, id, , name, author, license, source] = m;
    check(f, "asset", id, { name, author, license, source });
  }
}

/** Cross-check the audio tree: referenced files exist; on-disk files belong to referenced keys. */
function crossCheck(f: Finding[]): void {
  const ref = referencedKeys();
  const serve = (key: string, ext: string): string => `public/audio/${key.startsWith("music_") ? "music" : "ambience"}/${key}${ext}`;
  for (const key of ref) for (const ext of [".ogg", ".mp3"]) {
    const p = serve(key, ext);
    if (!existsSync(p)) f.push({ kind: "file", id: key + ext, field: "exists", verdict: "FAIL", detail: `missing: ${p}` });
  }
  const seen = new Set<string>();
  for (const p of walk("public/audio")) {
    const rel = p.replace(/^public\/audio\/(music|ambience)\//, "");
    const key = rel.replace(/\.(ogg|mp3)$/, "");
    seen.add(key);
    if (!ref.has(key)) f.push({ kind: "file", id: p, field: "orphan", verdict: "INFO", detail: "on disk, never referenced" });
  }
  for (const key of ref) if (!seen.has(key)) f.push({ kind: "file", id: key, field: "missing-set", verdict: "FAIL", detail: "referenced but no files on disk" });
}

/** Walk a directory recursively, returning file paths. */
function walk(p: string): string[] {
  const out: string[] = [];
  for (const n of readdirSync(p, { withFileTypes: true })) {
    const full = `${p}/${n.name}`;
    if (n.isDirectory()) out.push(...walk(full)); else out.push(full);
  }
  return out;
}

/** The audit report — a sorted findings table with counts. */
function report(f: Finding[]): string {
  const order = { FAIL: 0, WARN: 1, INFO: 2 } as const;
  const sorted = [...f].sort((a, b) => order[a.verdict] - order[b.verdict] || a.kind.localeCompare(b.kind) || a.id.localeCompare(b.id));
  const counts = { FAIL: 0, WARN: 0, INFO: 0 };
  for (const x of f) counts[x.verdict]++;
  return ["# Credits audit", "", `FAIL ${counts.FAIL} · WARN ${counts.WARN} · INFO ${counts.INFO}`, "", ...sorted.map((x) => `- **${x.verdict}** ${x.kind} \`${x.id}\` ${x.field}: ${x.detail}`)].join("\n") + "\n";
}

/** The entry: run every offline check, write the report, exit nonzero on FAIL. */
function main(): void {
  const f: Finding[] = [];
  soundscape(f);
  decks(f);
  assets(f);
  crossCheck(f);
  mkdirSync("results", { recursive: true });
  writeFileSync("results/credits-audit.md", report(f));
  const fail = f.filter((x) => x.verdict === "FAIL").length;
  console.log(`credits audit: ${f.length} findings (FAIL ${fail}) → results/credits-audit.md`);
  if (fail > 0) process.exit(1);
}

main();

