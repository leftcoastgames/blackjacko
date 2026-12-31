/**
 * The fx wiring battery — three layers of proof that every wired sound and
 * effect actually fires. Layer one: no effect waits on an event the tap never
 * emits. Layer two: every recipe an effect names exists in the book. Layer
 * three: a real standard-game shoe corpus proves the feed end to end — every
 * live event type arrives, and Tony's ruleset produces the full settle
 * vocabulary it is allowed.
 */
// @vitest-environment jsdom
import { describe, it, expect, beforeAll } from "vitest";
import { readFileSync } from "node:fs";
import { playRound, type RoundEvent } from "../src/core/resolver.ts";
import { blackjackRuleset } from "../src/core/rules.ts";
import type { Strategy, Action } from "../src/core/strategy/view.ts";
import type { FxDef } from "../src/ui/fx/types.ts";
import { SFX_DEFS } from "../src/ui/sfx/recipes.ts";
import { Shoe } from "../src/core/shoe.ts";
import { deriveStream } from "../src/ui/session.ts";
import { SHOE_SALT } from "../src/config.ts";

let ALL_EFFECTS: FxDef[];

beforeAll(async () => {
  // Phaser needs a DOM and a 2D context to finish its import-time probes — the registry test's harness, mirrored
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
  ALL_EFFECTS = (await import("../src/ui/fx/effects/index.ts")).ALL_EFFECTS;
}, 30_000); // the Phaser import probes the canvas — a loaded machine outran the 10s default (the axe trio's budget, 2026-12-29)

/** The event types the tap actually emits — scanned from the source, self-maintaining. */
function tapEventTypes(): Set<string> {
  const src = readFileSync("src/ui/fx/tap.ts", "utf8");
  return new Set([...src.matchAll(/type: "([a-z0-9-]+)"/g)].map((m) => m[1] as string));
}

/** Every recipe id the effects name through sfx.play — scanned across the fx sources. */
function referencedRecipes(): string[] {
  const out: string[] = [];
  const files = [
    "fx/effects/cards.ts",
    "fx/effects/settle.ts",
    "fx/effects/spanish21.ts",
    "fx/effects/chips.ts",
    "fx/effects/tension.ts",
    "fx/effects/promo.ts",
    "fx/effects/sidebets.ts",
    "fx/helpers.ts",
    "fx/director.ts",
    "input/controls.ts",
    "debug/menu.ts",
    "chips/board.ts",
    "chips/riffle.ts",
  ];
  for (const f of files) {
    const src = readFileSync(`src/ui/${f}`, "utf8");
    for (const call of src.matchAll(/sfx\.play\(([^)]*)\)/g)) {
      const arg = call[1] as string;
      out.push(...[...arg.matchAll(/"([a-z0-9-]+)"/g)].map((q) => q[1] as string));
    }
    for (const call of src.matchAll(/uiPlay\?\.\("([a-z0-9-]+)"\)/g)) {
      out.push(call[1] as string);
    }
  }
  return out;
}

describe("layer 1: no effect waits on a dead event", () => {
  it("every wired effect's events are types the tap emits (or manual)", () => {
    const live = tapEventTypes();
    const dead: string[] = [];
    for (const def of ALL_EFFECTS) {
      for (const t of def.events) {
        if (t !== "manual" && !live.has(t)) dead.push(`${def.id} waits on "${t}"`);
      }
    }
    expect(dead).toEqual([]);
  });
});

describe("layer 2: every named recipe exists", () => {
  it("no effect plays a sound the book does not have", () => {
    const known = new Set(SFX_DEFS.map((d) => d.id));
    // comparison operands inside a play expression (dest === "dealer" ? ...) are not recipe names
    const operands = new Set(["dealer", "win", "lose", "hot", "surrender"]);
    const missing = [...new Set(referencedRecipes())].filter((id) => !known.has(id) && !operands.has(id));
    expect(missing).toEqual([]);
    const orphan = SFX_DEFS.map((d) => d.id).filter((id) => !referencedRecipes().includes(id));
    console.log(`[fx-wiring] ${orphan.length} menu-only recipes (live only via the harness's ♪): ${orphan.join(", ")}`);
  });
  it("the menu-only residue is exactly the documented deferred set", () => {
    const refs = new Set(referencedRecipes());
    const orphan = SFX_DEFS.map((d) => d.id).filter((id) => !refs.has(id));
    const unexplained = orphan.filter((id) => !(id in DEFERRED) && !(id in WIRED_INDIRECT));
    expect(unexplained).toEqual([]);
  });
});

/** Recipes wired through a mapping variable — invisible to the literal scan, alive in play. */
const WIRED_INDIRECT: Record<string, string> = {
  "act-hit": "the action-calls map",
  "act-stand": "the action-calls map",
  "act-double-echo": "the action-calls map (the echo over double-impact)",
  "act-surrender": "the action-calls map",
  "sp21-five-card": "the COUNTUP_RECIPE tier map (spanish21.ts)",
  "sp21-six-card": "the COUNTUP_RECIPE tier map (spanish21.ts)",
  "sp21-seven-card": "the COUNTUP_RECIPE tier map (spanish21.ts)",
  "sp21-678-reels": "the machine() sfxId argument (spanish21.ts)",
  "sp21-777-bells": "the machine() sfxId argument (spanish21.ts)",
  "made-17": "the made-hand event's total map (settle.ts)",
  "made-18": "the made-hand event's total map (settle.ts)",
  "made-19": "the made-hand event's total map (settle.ts)",
  "made-20": "the made-hand event's total map (settle.ts)",
  "heat-tier-1": "the heat title's tier lookup (heat.ts)",
  "heat-tier-2": "the heat title's tier lookup (heat.ts)",
  "heat-tier-3": "the heat title's tier lookup (heat.ts)",
  "heat-tier-4": "the heat title's tier lookup (heat.ts)",
};

/** The orphan recipes that stay menu-only until their milestone lands — the report's documented residue. */
const DEFERRED: Record<string, string> = {
  "chip-toss": "the chip board lands with the chips port (pieces 5-7)",
  "chip-topple": "the chip board lands with the chips port (pieces 5-7)",
  "tray-refill": "the chip board lands with the chips port (pieces 5-7)",
  "sp21-unbeatable": "the Spanish 21 lane opens at v0.10.0",
  "sp21-redouble": "the Spanish 21 lane opens at v0.10.0",
  "sp21-rescue": "the Spanish 21 lane opens at v0.10.0",
  "sp21-paytable-zap": "the Spanish 21 lane opens at v0.10.0",
  "sb-buster-creak": "side bets land at v0.5.0",
  "sb-mtd-double": "side bets land at v0.5.0",
  "sb-mtd-miss": "side bets land at v0.5.0",
  "promo-motif-void": "promo chips land at v0.3.0",
  "promo-house-drone": "promo chips land at v0.3.0",
};

/** The corpus strategy: honest hits, always insured, and one scripted split of a hard 20. */
function corpusStrategy(): Strategy {
  const splitOnce = { done: false };
  return {
    insurance: () => true,
    play: (v): Action => {
      if (!splitOnce.done && v.total === 20 && !v.soft && v.canSplit) {
        splitOnce.done = true;
        return "P";
      }
      return v.total >= 17 ? "S" : "H";
    },
  };
}

/** Drive real seeded shoes to the pen, collecting every event kind and settle outcome. */
async function buildCorpus(seeds: number[]): Promise<{ kinds: Set<string>; outcomes: Set<string>; shuffled: boolean; rounds: number }> {
  const rules = blackjackRuleset({ decks: 1, burn: true });
  const c = { kinds: new Set<string>(), outcomes: new Set<string>(), shuffled: false, rounds: 0 };
  for (const seed of seeds) {
    const shoe = new Shoe(rules, deriveStream(seed, SHOE_SALT));
    let guard = 0;
    while (!shoe.needsShuffle() && guard++ < 60) {
      await playRound({
        ruleset: rules,
        shoe,
        strategy: corpusStrategy(),
        betUnits: 1,
        unitDollars: 1,
        events: (e: RoundEvent) => {
          c.kinds.add(e.kind);
          if (e.kind === "line-settled") c.outcomes.add(e.outcome);
        },
      });
      c.rounds++;
    }
    if (shoe.needsShuffle()) c.shuffled = true;
  }
  return c;
}

describe("layer 3: the standard-game feed is alive end to end", () => {
  it("a real multi-shoe corpus reaches every live event type and the full settle vocabulary", async () => {
    const c = await buildCorpus([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    const need = [
      "round-start",
      "burn",
      "card",
      "hole-revealed",
      "decision",
      "line-created",
      "line-settled",
      "round-end",
      "insurance-offered",
      "insurance-taken",
      "insurance-settled",
      "dealer-busted",
      "dealer-blackjack",
      "peek",
      "peek-clean",
      "player-twenty-one",
    ];
    const missing = need.filter((k) => !c.kinds.has(k));
    console.log(`[fx-wiring] corpus: ${c.rounds} rounds; outcomes seen: ${[...c.outcomes].join(", ")}`);
    expect(missing).toEqual([]);
    expect(c.shuffled).toBe(true);
    for (const o of ["win", "lose", "push", "bust", "blackjack"]) {
      expect(c.outcomes.has(o)).toBe(true);
    }
  });
});