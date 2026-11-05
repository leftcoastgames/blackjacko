/**
 * The build ritual as one command: typecheck, vite build, and for the demo
 * variant the audio prune — dist/audio trimmed to the demo level's files.
 * `full` is the complete-game door; the web deploy runs `demo`.
 */

import { spawnSync } from "node:child_process";
import { existsSync, readdirSync, rmSync } from "node:fs";
import { join, sep } from "node:path";
import { DEMO_LEVEL, demoAudioFiles } from "../src/ui/soundscape/assets.ts";

/** Run one command with inherited output; true when it exited clean. */
function run(cmd: string, args: string[]): boolean {
  const r = spawnSync(cmd, args, { stdio: "inherit" });
  return r.status === 0;
}

/** The demo prune: drop every dist/audio file outside the demo level's set. */
function pruneDemoAudio(): void {
  const keep = new Set(demoAudioFiles());
  const audioDir = join("dist", "audio");
  if (!existsSync(audioDir)) {
    console.log("build: no dist/audio — the soundscape assets are not staged yet; nothing to prune.");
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
    console.error(`build: the demo prune kept nothing of ${keep.size} expected files — the path law is broken; failing the build.`);
    process.exit(1);
  }
  console.log(`build: demo audio prune — kept ${kept}, dropped ${dropped} (the demo ships level ${DEMO_LEVEL + 1} only).`);
}

/** The ritual: typecheck, vite build (mode per variant), the demo prune when demo. */
function main(): void {
  const variant = process.argv[2];
  if (variant !== "demo" && variant !== "full") {
    console.error("usage: node scripts/build.ts demo|full");
    process.exit(1);
  }
  if (!run("tsc", [])) {
    console.error("typecheck failed — building nothing.");
    process.exit(1);
  }
  const viteArgs = variant === "demo" ? ["build", "--mode", "demo"] : ["build"];
  if (!run("npx", ["vite", ...viteArgs])) {
    console.error("vite build failed.");
    process.exit(1);
  }
  if (variant === "demo") pruneDemoAudio();
  console.log(`build: ${variant} done.`);
}

main();
