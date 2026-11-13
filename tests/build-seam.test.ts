/**
 * The build seam's contract: the per-level key walk, the asset layout mapping,
 * and the website set — the website build ships exactly the website ambience's
 * audio files, the local build ships every level's, and the feature registry
 * discriminates the builds.
 */
import { describe, it, expect } from "vitest";
import { ESCALATION_LEVELS, escalationAssetKeys, levelAssetKeys } from "../src/ui/soundscape/levels.ts";
import { allAudioFiles, websiteAudioFiles, levelAudioFiles } from "../src/ui/soundscape/assets.ts";
import { featureEnabled, parseExcluded } from "../src/features.ts";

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

  it("the website set is exactly the website ambience's files", () => {
    expect(websiteAudioFiles()).toEqual(levelAudioFiles(0));
  });

  it("later levels' files sit outside the website set", () => {
    const site = new Set(websiteAudioFiles());
    const last = levelAudioFiles(ESCALATION_LEVELS.length - 1);
    expect(last.some((f) => !site.has(f))).toBe(true);
  });

  it("allAudioFiles covers every level's files", () => {
    const all = new Set(allAudioFiles());
    for (let i = 0; i < ESCALATION_LEVELS.length; i++) {
      for (const f of levelAudioFiles(i)) expect(all.has(f)).toBe(true);
    }
  });
});

describe("the feature registry", () => {
  it("parses the exclude list — commas, whitespace, empty, absent", () => {
    expect(parseExcluded(undefined)).toEqual([]);
    expect(parseExcluded("")).toEqual([]);
    expect(parseExcluded("ladder")).toEqual(["ladder"]);
    expect(parseExcluded(" ladder , studio ")).toEqual(["ladder", "studio"]);
  });

  it("vitest runs the full game — every feature rides by default", () => {
    expect(featureEnabled("ladder")).toBe(true);
    expect(featureEnabled("studio")).toBe(true);
    expect(featureEnabled("debugTab")).toBe(true);
  });
});
