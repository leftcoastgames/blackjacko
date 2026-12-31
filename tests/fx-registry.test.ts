/**
 * The FX registry's integrity battery — every effect definition is unique,
 * documented, categorised, and routed by the director. Phaser needs a DOM to
 * finish its import-time probes, so the suite rides jsdom, stubs the 2D
 * context, and pulls the library through a dynamic import after the patch.
 */
// @vitest-environment jsdom
import { describe, it, expect, beforeAll, vi } from "vitest";
import type Phaser from "phaser";
import type { FxCategory, FxDef } from "../src/ui/fx/types.ts";
import type { TableLayout } from "../src/layout/table.ts";
import type { Deck } from "../src/ui/decks/deck.ts";

const VALID_CATS: FxCategory[] = ["cards", "settle", "chips", "tension", "promo", "sidebets", "heat"];

let ALL_EFFECTS: FxDef[];
let directorCtor: typeof import("../src/ui/fx/director.ts").EffectDirector;
let settleBonus: typeof import("../src/ui/fx/effects/spanish21.ts").settleBonus;

beforeAll(async () => {
  const stub: Record<string, unknown> = {
    getImageData: () => ({ data: [10, 20, 30, 255] }),
    measureText: () => ({ width: 10 }),
    createLinearGradient: () => ({ addColorStop: () => {} }),
    createRadialGradient: () => ({ addColorStop: () => {} }),
  };
  const ctx = new Proxy(stub, {
    get: (t, p) => {
      const k = p as string;
      return k in t ? t[k] : () => undefined;
    },
    set: (t, p, v) => {
      (t as Record<string, unknown>)[p as string] = v;
      return true;
    },
  });
  HTMLCanvasElement.prototype.getContext = (() => ctx) as unknown as typeof HTMLCanvasElement.prototype.getContext;
  const lib = await import("../src/ui/fx/effects/index.ts");
  ALL_EFFECTS = lib.ALL_EFFECTS;
  directorCtor = (await import("../src/ui/fx/director.ts")).EffectDirector;
  settleBonus = (await import("../src/ui/fx/effects/spanish21.ts")).settleBonus;
}, 30_000); // the Phaser import probes the canvas — a loaded machine outran the 10s default (the axe trio's budget, 2026-12-29)

/** One director on stubbed scene deps — construction must stay side-effect free. */
function makeDirector(defs: FxDef[]): InstanceType<typeof directorCtor> {
  const director = new directorCtor({
    scene: {} as unknown as Phaser.Scene,
    layout: () => ({}) as unknown as TableLayout,
    deck: () => ({}) as unknown as Deck,
    lineSprites: () => [],
    dealerSprites: () => [],
    sfx: { play: () => {} },
  });
  for (const d of defs) director.register(d);
  return director;
}

describe("the effect library registry", () => {
  it("registers every definition with unique kebab ids", () => {
    const ids = ALL_EFFECTS.map((d) => d.id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
  });

  it("gives every definition a label, description, and playable closure", () => {
    for (const d of ALL_EFFECTS) {
      expect(d.label.length).toBeGreaterThan(0);
      expect(d.desc.length).toBeGreaterThan(0);
      expect(typeof d.play).toBe("function");
      expect(typeof d.defaultEnabled).toBe("boolean");
      expect(Array.isArray(d.events)).toBe(true);
      expect(d.events.length).toBeGreaterThan(0);
    }
  });

  it("sorts every definition into a known category", () => {
    for (const d of ALL_EFFECTS) expect(VALID_CATS).toContain(d.category);
  });

  it("arms defaults and honors toggles on the live director", () => {
    const director = makeDirector(ALL_EFFECTS);
    for (const d of ALL_EFFECTS) expect(director.isEnabled(d.id)).toBe(d.defaultEnabled);
    director.setEnabled("result-stamp", false);
    expect(director.isEnabled("result-stamp")).toBe(false);
    director.setEnabled("result-stamp", true);
    expect(director.isEnabled("result-stamp")).toBe(true);
  });

  it("routes live events without ever letting one throw the game", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const director = makeDirector(ALL_EFFECTS);
    // the stub scene has no tweens: effects throw inside, the director eats it
    expect(() => director.handle({ type: "settle", line: 0, outcome: "win", dealerBust: false })).not.toThrow();
    expect(() => director.handle({ type: "deal", dest: "player", line: 0, role: "initial", card: 5 })).not.toThrow();
    expect(() => director.handle({ type: "counts", rc: 2, tc: 3, dealt: 10, cutAt: 39 })).not.toThrow();
    warn.mockRestore();
  });

  it("plays on demand regardless of arming — the debug menu's contract", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const director = makeDirector(ALL_EFFECTS);
    director.setEnabled("card-land-snap", false);
    expect(() => director.play("card-land-snap")).not.toThrow();
    expect(director.byId("card-land-snap")?.id).toBe("card-land-snap");
    expect(director.byId("nope")).toBeUndefined();
    expect(() => director.panic()).not.toThrow();
    warn.mockRestore();
  });
});

describe("settleBonus — the bonus celebrations' gate (Z1)", () => {
  const demo = { id: "cards5" as const, suits: "mixed" as const, tier: 1.5 };
  it("a live settle without a bonus celebrates nothing", () => {
    expect(settleBonus({ type: "settle", line: 0, outcome: "win", dealerBust: false }, demo)).toBeUndefined();
    expect(settleBonus({ type: "settle", line: 0, outcome: "lose", dealerBust: false }, demo)).toBeUndefined();
    expect(settleBonus({ type: "deal", dest: "player", line: 0, role: "hit" }, demo)).toBeUndefined();
  });
  it("a live settle passes the bonus that paid through", () => {
    const b = { id: "678" as const, suits: "spades" as const, tier: 3 };
    expect(settleBonus({ type: "settle", line: 0, outcome: "twenty-one", dealerBust: false, bonus: b }, demo)).toEqual(b);
  });
  it("the menu's manual trigger demos", () => {
    expect(settleBonus(undefined, demo)).toEqual(demo);
  });
});

describe("the 21 stars' one-fire law (ruled 2026-10-30)", () => {
  it("player-21-shield subscribes to the draw moment only — settles never re-throw the stars", () => {
    const shield = ALL_EFFECTS.find((e) => e.id === "player-21-shield");
    expect(shield).toBeDefined();
    expect(shield?.events).toEqual(["player-21"]);
  });
});
