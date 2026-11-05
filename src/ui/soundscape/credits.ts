/**
 * The soundscape's creditables: every sampled song and sound the game can
 * play, lifted from the payload's manifest into the credits registry. Songs
 * fire on track start, sounds on first play — the director's law from here.
 */

import manifest from "./manifest.json" with { type: "json" };
import { ESCALATION_LEVELS, levelAssetKeys } from "./levels.ts";
import type { Creditable } from "../credits/registry.ts";

/** One manifest file entry — the fields the credit lines come from. */
interface ManifestFile {
  id: string;
  kind: string;
  title: string;
  artist: string;
  source: string;
  source_url: string;
  license: string;
}

/** Every referenced asset key across the whole ladder — unreferenced candidates never play, so never credit. */
function referencedKeys(): Set<string> {
  const keys = new Set<string>();
  for (let i = 0; i < ESCALATION_LEVELS.length; i++) for (const k of levelAssetKeys(i)) keys.add(k);
  return keys;
}

/** The soundscape's creditables — one per referenced manifest file, `song:` for music and `sound:` for everything else. */
export function soundscapeCreditables(): Creditable[] {
  const ref = referencedKeys();
  const out: Creditable[] = [];
  for (const f of manifest.files as ManifestFile[]) {
    if (!ref.has(f.id)) continue;
    out.push({
      id: `${f.kind === "music" ? "song" : "sound"}:${f.id}`,
      kind: f.kind === "music" ? "song" : "sound",
      name: f.title,
      author: f.artist,
      license: f.license,
      source: f.source_url, // the page that serves the file and lists the credit — the canonical source law
    });
  }
  return out;
}
