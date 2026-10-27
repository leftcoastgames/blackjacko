/**
 * The SFX recipe battery — every sound is unique, categorised, and actually
 * speaks to the engine. A recording fake engine proves each recipe composes
 * at least one primitive; the director routes ids, honors arming, and never
 * throws on the unknown. All headless: no AudioContext is ever opened.
 */
import { describe, it, expect } from "vitest";
import { SFX_DEFS } from "../src/ui/sfx/recipes.ts";
import { SfxDirector } from "../src/ui/sfx/director.ts";
import type { SfxEngine } from "../src/ui/sfx/engine.ts";
import type { SfxCategory } from "../src/ui/fx/types.ts";

const VALID_CATS: SfxCategory[] = [
  "cards", "chips", "actions", "dealer", "resolution", "tension", "spanish21", "sidebets", "promo", "ui",
];

/** A fake engine that records which primitives each recipe touches. */
function recorder(): { engine: SfxEngine; calls: string[] } {
  const calls: string[] = [];
  const note = (name: string): void => {
    calls.push(name);
  };
  return {
    calls,
    engine: {
      tone: () => note("tone"),
      sweep: () => note("sweep"),
      noise: () => note("noise"),
      chime: () => note("chime"),
      thud: () => note("thud"),
      pluck: () => note("pluck"),
      arp: () => note("arp"),
      setVolume: () => note("vol"),
      setMuted: () => note("mute"),
      duckDb: () => note("duck"),
      unduck: () => note("unduck"),
      sweepFilter: () => note("filter"),
      resume: () => note("resume"),
    },
  };
}

describe("the recipe book", () => {
  it("registers every sound with unique ids in known categories", () => {
    const ids = SFX_DEFS.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const d of SFX_DEFS) {
      expect(VALID_CATS).toContain(d.category);
      expect(d.label.length).toBeGreaterThan(0);
      expect(d.desc.length).toBeGreaterThan(0);
      expect(typeof d.play).toBe("function");
    }
  });

  it("composes at least one primitive per recipe", () => {
    for (const d of SFX_DEFS) {
      const rec = recorder();
      expect(() => d.play(rec.engine)).not.toThrow();
      expect(rec.calls.length).toBeGreaterThan(0);
    }
  });

  it("pairs the ids the effects reference — the cross-library contract", () => {
    const ids = new Set(SFX_DEFS.map((d) => d.id));
    const paired = [
      "card-snap", "card-slide", "hole-thunk", "bust-slam", "shoe-chik", "settle-tk",
      "chip-place", "chip-stack-ladder", "chip-riffle", "chip-colorup", "payout-cascade", "loss-rake", "push-bump", "chip-tremble",
      "act-split-zip", "ace-menace", "ten-thud", "dealer-draw-tick", "win-s", "win-m", "win-l",
      "lose-muffled", "blackjack-fanfare", "player-bust-splat", "21-ting", "streak-note",
      "odometer-ticks", "kaching", "all-in-hush", "hush-release", "crowd-hush", "crowd-rush",
      "letterbox-whumm", "heartbeat-tension", "cap-creak", "fuse-fizz",
      "cut-slice", "promo-activate", "promo-motif-mirage", "promo-motif-gold", "promo-win", "promo-loss",
      "promo-crackle", "promo-heartbeat", "promo-shatter", "promo-porcelain",
      "promo-poof", "promo-orbit", "sb-over", "sb-under", "sb-teeter", "sb-pairs-perfect",
      "sb-royal-fanfare", "sb-royal-full", "sb-ladies-flutter", "sb-buster-1", "sb-lucky-well",
      "sb-lucky-777", "sb-213-flush", "sb-213-straight", "sb-213-trips", "sb-213-sf", "sb-213-suited",
      "sb-mtd-echo", "sb-mtd-suited", "sb-busterspanish", "sb-busterspanish-ole",
      // the moments batch: flights, peeks, actions, consequences, the shuffle's voice
      "card-flit", "dealer-flit", "dealer-ack", "peek-hiss", "dealer-exhale", "held-breath",
      "act-hit", "act-stand", "act-double-echo", "act-surrender", "act-insurance", "act-bet-lock",
      "double-impact", "insurance-win", "insurance-lost", "dealer-bj-sting", "dealer-bust-glass",
      "dealer-bust-glass-big", "dealer-bust-triumph", "split-pingpong", "lose-wah", "lowbank-heartbeat",
      "riffle-shuffle", "shuffle-arcs", "shuffle-fwips", "session-tally",
      "ui-press", "ui-hover", "ui-unlock", "ui-menu-open", "ui-menu-close",
    ];
    for (const id of paired) expect(ids.has(id)).toBe(true);
  });
});

describe("the sound director", () => {
  it("routes ids through the injected engine and honors arming", () => {
    const director = new SfxDirector();
    const rec = recorder();
    director.useEngine(rec.engine);
    director.play("card-flit");
    expect(rec.calls.length).toBeGreaterThan(0);
    rec.calls.length = 0;
    director.setEnabled("card-flit", false);
    director.play("card-flit");
    expect(rec.calls.length).toBe(0);
    director.setEnabled("card-flit", true);
    director.play("card-flit");
    expect(rec.calls.length).toBeGreaterThan(0);
  });

  it("swallows unknown ids and mute without complaint", () => {
    const director = new SfxDirector();
    const rec = recorder();
    director.useEngine(rec.engine);
    expect(() => director.play("does-not-exist")).not.toThrow();
    director.setMuted(true);
    rec.calls.length = 0;
    director.play("card-flit");
    expect(rec.calls.filter((c) => c !== "mute" && c !== "vol")).toHaveLength(0);
    director.setMuted(false);
  });
});
