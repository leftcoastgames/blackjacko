/**
 * The deploy ritual as one deliberate command: the gate, the build, the rsync,
 * the verify pass. The web target lives in the git-ignored deploy.local.json —
 * never in the repo.
 */

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";

/** Run one command with inherited output; true when it exited clean. */
function run(cmd: string, args: string[]): boolean {
  const r = spawnSync(cmd, args, { stdio: "inherit" });
  return r.status === 0;
}

/** Spawn quietly and capture stdout as text. */
function capture(cmd: string, args: string[]): string {
  const r = spawnSync(cmd, args, { encoding: "utf8" });
  return r.stdout?.trim() ?? "";
}

/** Read the git-ignored deploy target — { target, verifyUrl? } from deploy.local.json. */
function readLocal(): { target: string; verifyUrl?: string } | null {
  const path = "deploy.local.json";
  if (!existsSync(path)) {
    console.error("deploy.local.json is missing — copy deploy.local.example.json beside it and fill in your server's target.");
    return null;
  }
  try {
    const parsed = JSON.parse(readFileSync(path, "utf8")) as { target?: string; verifyUrl?: string };
    if (!parsed.target) {
      console.error('deploy.local.json has no "target" — the rsync destination, e.g. "your-alias:opt/web/game/".');
      return null;
    }
    return parsed as { target: string; verifyUrl?: string };
  } catch {
    console.error("deploy.local.json is not valid JSON.");
    return null;
  }
}

/** The ritual: the gate, the build, the rsync, the verify pass. */
function main(): void {
  const local = readLocal();
  if (!local) process.exit(1);
  const head = capture("git", ["rev-parse", "--short", "HEAD"]) || "unknown";
  const dirty = capture("git", ["status", "--porcelain"]) !== "";
  console.log(`deploying ${head}${dirty ? " (dirty tree — deploying anyway; the log deserves the truth)" : ""}`);
  for (const step of [
    ["npm", ["run", "check"]],
    ["npm", ["run", "build:website"]],
  ] as const) {
    if (!run(step[0], [...step[1]])) {
      console.error(`${step[0]} ${step[1].join(" ")} failed — deploying nothing.`);
      process.exit(1);
    }
  }
  if (!existsSync("dist/index.html")) {
    console.error("the build produced no dist/index.html — deploying nothing.");
    process.exit(1);
  }
  const rsync = spawnSync("rsync", ["-rv", "--delete", "dist/", local.target], { stdio: "inherit" });
  if (rsync.error) {
    console.error("rsync is not available on this machine — install it, or run the step by hand.");
    process.exit(1);
  }
  if (rsync.status !== 0) {
    console.error("rsync failed — the deploy did not land.");
    process.exit(1);
  }
  if (local.verifyUrl) {
    const code = capture("curl", ["-s", "-o", "/dev/null", "-w", "%{http_code}", local.verifyUrl]);
    console.log(`verify: ${local.verifyUrl} returned ${code || "?"} — check the page title and the bundle load on the device you test with.`);
  }
  console.log("deployed.");
}

main();
