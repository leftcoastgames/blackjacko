/**
 * The build ritual as one command: typecheck, vite build, and the website
 * profile's audio trim — dist/audio cut to the website ambience's files.
 * `local` is the complete-game door (nothing excluded); `website` excludes
 * the ladder feature and ships level 1's ambience only. The web deploy runs
 * the website door.
 */

import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, rmSync } from "node:fs";
import { join, sep } from "node:path";
import { WEBSITE_LEVEL, websiteAudioFiles } from "../src/ui/soundscape/assets.ts";
import type { FeatureId } from "../src/features.ts";

/** One build profile: what it excludes, its vite mode, whether audio trims. */
interface Profile {
  /** The feature ids this build excludes — the runtime reads the same list. */
  exclude: FeatureId[];
  /** The vite mode string — build identity, not discrimination (features carry that). */
  mode: string;
  /** True when dist/audio trims to the website ambience's set. */
  trimAudio: boolean;
}

/** The two builds: local keeps everything, the website excludes the ladder, the testLevel door, and the Debug tab (Corey's Table shares level 1's ambience; the sandbox itself is 0.4.0 wiring). */
const PROFILES: Record<"local" | "website", Profile> = {
  local: { exclude: [], mode: "production", trimAudio: false },
  website: { exclude: ["ladder", "testLevel", "debugTab"], mode: "website", trimAudio: true },
};

/** Run one command with inherited output; true when it exited clean. */
function run(cmd: string, args: string[], env?: Record<string, string>): boolean {
  const r = spawnSync(cmd, args, { stdio: "inherit", env: env ? { ...process.env, ...env } : process.env });
  return r.status === 0;
}

/** The website audio trim: drop every dist/audio file outside the website ambience's set. */
function pruneWebsiteAudio(): void {
  const keep = new Set(websiteAudioFiles());
  const audioDir = join("dist", "audio");
  if (!existsSync(audioDir)) {
    console.log("build: no dist/audio — the soundscape assets are not staged yet; nothing to trim.");
    return;
  }
  let kept = 0;
  let dropped = 0;
  const walk = (dir: string): void => {
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) {
        walk(path);
        continue;
      }
      // compare from the serve root — keep set paths look like `audio/music/x.ogg`
      const rel = path.split(sep).join("/").replace(/^dist\//, "");
      if (keep.has(rel)) {
        kept++;
      } else {
        rmSync(path);
        dropped++;
      }
    }
  };
  walk(audioDir);
  if (keep.size > 0 && kept === 0) {
    console.error(`build: the website trim kept nothing of ${keep.size} expected files — the path law is broken; failing the build.`);
    process.exit(1);
  }
  console.log(`build: website audio trim — kept ${kept}, dropped ${dropped} (the website ships level ${WEBSITE_LEVEL + 1}'s ambience only).`);
}

/** The ritual: typecheck, vite build (profile's mode + excludes via env), the trim when the profile trims. */
function main(): void {
  const name = process.argv[2] as keyof typeof PROFILES | undefined;
  const profile = name ? PROFILES[name] : undefined;
  if (!profile) {
    console.error(`usage: node scripts/build.ts ${Object.keys(PROFILES).join("|")}`);
    process.exit(1);
  }
  if (!run("tsc", [])) {
    console.error("typecheck failed — building nothing.");
    process.exit(1);
  }
  const env = profile.exclude.length > 0 ? { VITE_FEATURES_EXCLUDE: profile.exclude.join(",") } : undefined;
  if (!run("npx", ["vite", "build", "--mode", profile.mode], env)) {
    console.error("vite build failed.");
    process.exit(1);
  }
  if (profile.trimAudio) pruneWebsiteAudio();
  console.log(`build: ${name} done${profile.exclude.length > 0 ? ` (excludes: ${profile.exclude.join(", ")})` : " (everything rides)"}.`);
}

main();
