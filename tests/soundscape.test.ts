/**
 * The soundscape's runtime laws, headless through the injected adapter: the
 * path law, the demo clamp, the lazy-load chain, and the level guards over
 * the escalation tables and the asset keys.
 */
import { describe, expect, it } from "vitest";
import { BlackjackSoundscape } from "../src/ui/soundscape/manager.ts";
import { ESCALATION_LEVELS, levelAssetKeys } from "../src/ui/soundscape/levels.ts";
import { audioPathFor } from "../src/ui/soundscape/assets.ts";
import type { SoundAdapter } from "../src/ui/soundscape/sound-adapter.ts";

/** A minimal sound stub — the channels create, play, and destroy through it. */
const stubSound = () => ({
  duration: 180,
  volume: 1,
  isPlaying: false,
  once: () => {},
  play: () => true,
  stop: () => {},
  destroy: () => {},
});

/** An adapter that never locks and hands out stub sounds — the headless seam. */
const fakeAdapter = (loads: string[][]): SoundAdapter =>
  ({
    locked: false,
    onceUnlocked: (cb: () => void) => cb(),
    create: () => stubSound(),
    setVolume: () => {},
    playOneShot: () => null,
    isWebAudio: true,
  }) as unknown as SoundAdapter;

/** One manager under test with its load recorder — the caller destroys it. */
function makeManager(loads: string[][], levels = ESCALATION_LEVELS) {
  const manager = new BlackjackSoundscape({} as never, ESCALATION_LEVELS[0], {
    levels,
    adapter: fakeAdapter(loads),
    keysFor: (lvl) => levelAssetKeys(lvl),
    ensureAudio: async (keys) => {
      loads.push(keys);
    },
  });
  return manager;
}

/** One macrotask — enough for the load chain's microtasks to settle. */
const settle = (): Promise<void> => new Promise((r) => setTimeout(r, 0));

describe("soundscape path law", () => {
  it("routes music_ keys under audio/music and everything else under audio/ambience, both formats", () => {
    expect(audioPathFor("music_smooth_lovin", "ogg")).toBe("audio/music/music_smooth_lovin.ogg");
    expect(audioPathFor("music_smooth_lovin", "mp3")).toBe("audio/music/music_smooth_lovin.mp3");
    expect(audioPathFor("bed_casino_floor", "ogg")).toBe("audio/ambience/bed_casino_floor.ogg");
    expect(audioPathFor("cheer_short", "mp3")).toBe("audio/ambience/cheer_short.mp3");
  });
});

describe("the demo clamp", () => {
  it("a one-level ladder cannot leave level 1 — setLevel past the end is a warned no-op", async () => {
    const loads: string[][] = [];
    const manager = makeManager(loads, [ESCALATION_LEVELS[0]]);
    expect(manager.levelCount).toBe(1);
    manager.setLevel(3);
    await settle();
    expect(manager.levelIndex).toBe(0);
    expect(loads).toHaveLength(0); // out of range: no load, no transition
    manager.destroy();
  });
});

describe("the lazy-load chain", () => {
  it("start ensures the boot level's ambience set — the head track self-ensures at its own play, never gating on the ambience download (ruled 2026-11-13)", async () => {
    const loads: string[][] = [];
    const manager = makeManager(loads);
    expect(manager.levelCount).toBe(4);
    manager.start();
    await settle();
    const amb = loads.find((b) => b.some((k) => !k.startsWith("music_")));
    expect(amb?.filter((k) => !k.startsWith("music_"))).toEqual(levelAssetKeys(0).filter((k) => !k.startsWith("music_")));
    expect(loads.flat().filter((k) => k.startsWith("music_")).length).toBeGreaterThanOrEqual(1); // the head self-ensured at its own play
    const infos: string[] = [];
    manager.onLevelChange = (info) => infos.push(info.name);
    manager.setLevel(3);
    await settle();
    expect(loads).toContainEqual(levelAssetKeys(3).filter((k) => !k.startsWith("music_"))); // the new level's ambience loads; its tracks defer to their own plays
    expect(manager.levelIndex).toBe(3);
    expect(infos).toHaveLength(1);
    manager.destroy();
  });

  it("an out-of-range setLevel neither loads nor transitions", async () => {
    const loads: string[][] = [];
    const manager = makeManager(loads);
    manager.setLevel(9);
    await settle();
    expect(loads).toHaveLength(0);
    expect(manager.levelIndex).toBe(0);
    manager.destroy();
  });
});

describe("the boot level law", () => {
  it("the manager derives its boot level from the passed room config — a level-2 config boots level 2's keys", async () => {
    const loads: string[][] = [];
    const manager = new BlackjackSoundscape({} as never, ESCALATION_LEVELS[2], {
      levels: ESCALATION_LEVELS,
      adapter: fakeAdapter(loads),
      keysFor: (lvl) => levelAssetKeys(lvl),
      ensureAudio: async (keys) => {
        loads.push(keys);
      },
    });
    expect(manager.levelIndex).toBe(2); // the config IS the level — they can never disagree (ruled 2026-11-07)
    manager.start();
    await settle();
    const amb = loads.find((b) => b.some((k) => !k.startsWith("music_")));
    expect(amb?.filter((k) => !k.startsWith("music_"))).toEqual(levelAssetKeys(2).filter((k) => !k.startsWith("music_"))); // room 2's ambience — the head self-ensures at its own play
    manager.destroy();
  });

  it("a failed lazy load still starts the room — the step runs behind the catch", async () => {
    const tracks: string[] = [];
    const manager = new BlackjackSoundscape({} as never, ESCALATION_LEVELS[1], {
      levels: ESCALATION_LEVELS,
      adapter: fakeAdapter([]),
      keysFor: (lvl) => levelAssetKeys(lvl),
      ensureAudio: async () => {
        throw new Error("the shelf is bare");
      },
    });
    manager.onTrackChange = (key) => tracks.push(key);
    manager.start();
    await settle();
    expect(manager.levelIndex).toBe(1); // the room stands anyway — the engine tolerates missing keys
    expect(tracks).toHaveLength(0); // the failed ensure skips the track (ruled 2026-11-10) — the room runs, silent rather than bricked
    manager.destroy();
  });
});

describe("the soundscape prefs", () => {
  it("round-trip through localStorage and stay failure-tolerant without it", async () => {
    const { localStoragePrefs } = await import("../src/ui/soundscape/prefs.ts");
    const mem = new Map<string, string>();
    const real = globalThis.localStorage;
    globalThis.localStorage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
    } as Storage;
    try {
      const store = localStoragePrefs("numero.soundscape.test");
      store.write({ music: false, ambience: true, categories: { card: false, clink: true }, musicVol: 0.5, ambVol: 0.8 });
      const read = store.read();
      expect(read.music).toBe(false);
      expect(read.categories?.card).toBe(false);
      expect(read.categories?.clink).toBe(true);
      expect(read.musicVol).toBe(0.5);
      expect(read.ambVol).toBe(0.8);
    } finally {
      globalThis.localStorage = real;
    }
    // without storage: reads come back empty, writes no-op — the session just forgets
    const bare = localStoragePrefs("numero.soundscape.test");
    expect(bare.read()).toEqual({});
    bare.write({ music: true });
    expect(bare.read()).toEqual({});
  });

  it("the manager applies a category toggle and samples from the category", async () => {
    const loads: string[][] = [];
    const manager = makeManager(loads);
    const cat = manager.categories[0]; // the quiet room ships six: card, chips, clink, laugh, bar, chatter
    expect(manager.categories).toHaveLength(6);
    expect(manager.isCategoryEnabled(cat)).toBe(true);
    manager.setCategoryEnabled(cat, false);
    expect(manager.isCategoryEnabled(cat)).toBe(false);
    const sample = manager.categorySampleKey(cat);
    expect(sample).toBeTruthy();
    expect(sample!.startsWith(cat + "_")).toBe(true);
    manager.destroy();
  });
});

describe("the soundscape creditables", () => {
  it("covers every referenced asset, music as songs and the rest as sounds", async () => {
    const { soundscapeCreditables } = await import("../src/ui/soundscape/credits.ts");
    const all = soundscapeCreditables();
    expect(all).toHaveLength(68); // one creditable per referenced key (136 files = keys x both formats; moon lounge removed 2026-11-05, smoother move and dreamy jazz removed 2026-11-10)
    const songs = all.filter((c) => c.kind === "song");
    expect(songs.every((c) => c.id.startsWith("song:"))).toBe(true);
    expect(all.every((c) => c.name && c.author && c.license && c.source)).toBe(true);
    // the never-wired candidate stays out — nothing that cannot play can credit
    expect(all.some((c) => c.id.includes("airport_lounge"))).toBe(false);
    const smooth = all.find((c) => c.id === "song:music_smooth_lovin");
    expect(smooth?.author).toContain("Kevin MacLeod");
  });
});

describe("the boot choreography", () => {
  it("music-only start keeps the bed silent until the ambience wakes", async () => {
    const loads: string[][] = [];
    const manager = makeManager(loads);
    manager.start({ music: true, ambience: false });
    await settle();
    expect(manager.bedLayerKeys).toEqual([]); // the beds wait for the ceremony
    manager.setAmbienceEnabled(true);
    await settle();
    expect(manager.bedLayerKeys.length).toBeGreaterThan(0); // the room fades in
    manager.destroy();
  });
});
