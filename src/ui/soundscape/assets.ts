/**
 * The soundscape's asset layout: asset keys to served file paths, per level.
 * The loader loads by these paths, the website build trims by them, and the
 * tests pin them — one home for the music/ambience directory law.
 */

import { ESCALATION_LEVELS, levelAssetKeys } from "./levels.ts";

/** The website build's ambience: the Quiet Card Room's set, index 0 (ruled 2026-11-05: the website level is Corey's Table sandbox — it shares level 1's ambience; it is not ladder level 1). */
export const WEBSITE_LEVEL = 0;

/** The two audio formats every file ships in — the loader offers both, Phaser picks per browser. */
const FORMATS = ["ogg", "mp3"] as const;

/** One level's audio files as served paths — music under audio/music/, everything else under audio/ambience/, ogg and mp3 both; throws on a bad index. */
export function levelAudioFiles(level: number): string[] {
  const lvl = ESCALATION_LEVELS[level];
  if (!lvl) throw new Error(`[soundscape] no escalation level ${level}`);
  const ambience = new Set(levelAssetKeys(level));
  const files: string[] = [];
  for (const music of lvl.music.playlist) {
    ambience.delete(music); // a key is music or ambience, never both
    for (const ext of FORMATS) files.push(`audio/music/${music}.${ext}`);
  }
  for (const key of ambience) {
    for (const ext of FORMATS) files.push(`audio/ambience/${key}.${ext}`);
  }
  return files;
}

/** Every audio file the full game ships — all levels' files, deduplicated. */
export function allAudioFiles(): string[] {
  const files = new Set<string>();
  for (let i = 0; i < ESCALATION_LEVELS.length; i++) {
    for (const f of levelAudioFiles(i)) files.add(f);
  }
  return [...files];
}

/** The website build's audio files: the website ambience's set only. */
export function websiteAudioFiles(): string[] {
  return levelAudioFiles(WEBSITE_LEVEL);
}

/** One key's served path per extension — music_ keys live under audio/music/, everything else under audio/ambience/; the runtime loader pairs ogg and mp3 through this. */
export function audioPathFor(key: string, ext: "ogg" | "mp3"): string {
  const dir = key.startsWith("music_") ? "music" : "ambience";
  return `audio/${dir}/${key}.${ext}`;
}
