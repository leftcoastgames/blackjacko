/**
 * The build seam's contract: the per-level key walk, the asset layout mapping,
 * and the demo set — the demo build ships exactly level 1's audio files, the
 * full build ships every level's, and the runtime flag never lies.
 */
import { describe, it, expect } from "vitest";
import { ESCALATION_LEVELS, escalationAssetKeys, levelAssetKeys } from "../src/ui/soundscape/levels.ts";
import { allAudioFiles, demoAudioFiles, levelAudioFiles } from "../src/ui/soundscape/assets.ts";
import { isDemoBuild } from "../src/config.ts";

describe("levelAssetKeys", () => {
  it("covers every playlist, bed, and event key of its level", () => {
    for (const level of ESCALATION_LEVELS) {
      const keys = new Set(levelAssetKeys(level.info.index));
      for (const k of level.music.playlist) expect(keys.has(k)).toBe(true);
      for (const l of level.bed.layers) expect(keys.has(l.key)).toBe(true);
      for (const e of level.events) {
        for (const k of e.keys) expect(keys.has(typeof k === "string" ? k : k.key)).toBe(true);
      }
    }
  });

  it("never repeats a key", () => {
    for (let i = 0; i < ESCALATION_LEVELS.length; i++) {
      const keys = levelAssetKeys(i);
      expect(new Set(keys).size).toBe(keys.length);
    }
  });

  it("the per-level walks union to the all-levels walk plus the playlists", () => {
    const union = new Set<string>();
    for (let i = 0; i < ESCALATION_LEVELS.length; i++) {
      for (const k of levelAssetKeys(i)) union.add(k);
    }
    const ambienceUnion = new Set(escalationAssetKeys());
    for (const level of ESCALATION_LEVELS) {
      for (const k of level.music.playlist) ambienceUnion.add(k);
    }
    expect(union).toEqual(ambienceUnion);
  });
});

describe("the audio layout", () => {
  it("music maps under audio/music, ambience under audio/ambience, ogg and mp3 both", () => {
    const level = ESCALATION_LEVELS[0] as (typeof ESCALATION_LEVELS)[number];
    const files = new Set(levelAudioFiles(0));
    for (const k of level.music.playlist) {
      expect(files.has(`audio/music/${k}.ogg`)).toBe(true);
      expect(files.has(`audio/music/${k}.mp3`)).toBe(true);
    }
    for (const l of level.bed.layers) {
      expect(files.has(`audio/ambience/${l.key}.ogg`)).toBe(true);
      expect(files.has(`audio/ambience/${l.key}.mp3`)).toBe(true);
    }
  });

  it("never lists the same file twice", () => {
    for (let i = 0; i < ESCALATION_LEVELS.length; i++) {
      const files = levelAudioFiles(i);
      expect(new Set(files).size).toBe(files.length);
    }
  });

  it("the demo set is exactly the demo level's files", () => {
    expect(demoAudioFiles()).toEqual(levelAudioFiles(0));
  });

  it("later levels' files sit outside the demo set", () => {
    const demo = new Set(demoAudioFiles());
    const last = levelAudioFiles(ESCALATION_LEVELS.length - 1);
    expect(last.some((f) => !demo.has(f))).toBe(true);
  });

  it("allAudioFiles covers every level's files", () => {
    const all = new Set(allAudioFiles());
    for (let i = 0; i < ESCALATION_LEVELS.length; i++) {
      for (const f of levelAudioFiles(i)) expect(all.has(f)).toBe(true);
    }
  });
});

describe("the build-mode flag", () => {
  it("the vitest environment is not the demo build", () => {
    expect(isDemoBuild()).toBe(false);
  });
});
