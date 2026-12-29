/**
 * The promo law's unit tests: S5's worked consequences, the roster's
 * integrity, and the drop economy's determinism — the chips ride, settle,
 * and conserve exactly as the law promises.
 */
import { describe, expect, it } from "vitest";
import { makeCard } from "../src/core/card.ts";
import {
  DROP_RATES,
  fitScamRiders,
  MAX_HELD_PROMOS,
  PROMOS,
  hotHandBurn,
  hotHandLows,
  isPredictionTarget,
  mulliganUsesFor,
  promoDef,
  promoFor,
  rollPromo,
  rollTier,
  settleModsFor,
} from "../src/core/promos.ts";
import { mulberry32 } from "../src/core/rng.ts";

const chip = (id: Parameters<typeof promoDef>[0], denom = 5) => ({ id, denom });

/** The suit constant for test cards — spades. */
const S = 0;

describe("the promo roster (E6)", () => {
  it("carries all twelve families across seventeen ids", () => {
    const bases = new Set(PROMOS.map((d) => d.base));
    expect(bases.size).toBe(12);
    expect(PROMOS.length).toBe(17);
  });

  it("stamps the heat pair per the 2026-11-11 feel ruling — Camouflage uncommon, Tourist common", () => {
    expect(promoDef("camouflage").tier).toBe("uncommon");
    expect(promoDef("tourist").tier).toBe("common");
  });

  it("carries a describe line on every entry", () => {
    for (const def of PROMOS) expect(def.describe.length).toBeGreaterThan(10);
  });
});

describe("promoFor's rank cap", () => {
  it("a Rare Hot Hand roll lands rank 3", () => {
    expect(promoFor("hot-hand", "rare").id).toBe("hot-hand-3");
  });

  it("a Rare Mulligan roll caps at rank 2", () => {
    expect(promoFor("mulligan", "rare").id).toBe("mulligan-2");
  });

  it("singletons ignore the rolled tier", () => {
    expect(promoFor("airbag", "rare").id).toBe("airbag");
    expect(promoFor("peek", "common").id).toBe("peek");
  });
});

describe("S5's settlement resolver", () => {
  const scam2 = chip("insurance-scam-2");
  const scam1 = chip("insurance-scam-1");
  const scam3 = chip("insurance-scam-3");

  /** The second Ghost chip for the additive-doubling case. */
  const ghost = () => chip("martingales-ghost", 10);

  it("two Scam IIs add to +4 — with the base 2:1 the caller pays 6:1 (S5's worked case)", () => {
    expect(settleModsFor([scam2], [scam2, scam2], false).insuranceOddsBonus).toBe(4);
  });

  it("Scam I + Scam III add to +4 — the same 6:1 (S5's worked case)", () => {
    expect(settleModsFor([scam1, scam3], [scam1, scam3], false).insuranceOddsBonus).toBe(4);
  });

  it("Scam is a field effect — staked on any line it counts once", () => {
    expect(settleModsFor([], [scam1], false).insuranceOddsBonus).toBe(1);
  });

  it("Ghost doubles only its own line, and only after a lost hand", () => {
    expect(settleModsFor([ghost()], [ghost()], true).lineWinBonus).toBe(1);
    expect(settleModsFor([ghost()], [ghost()], false).lineWinBonus).toBe(0);
    expect(settleModsFor([], [ghost()], true).lineWinBonus).toBe(0);
  });

  it("two Ghosts add — the line's next win pays triple (S5: never multiply)", () => {
    expect(settleModsFor([ghost(), ghost()], [ghost(), ghost()], true).lineWinBonus).toBe(2);
  });

  it("Push Power is a field effect — staked anywhere a push converts", () => {
    expect(settleModsFor([], [chip("push-power")], false).pushWins).toBe(true);
    expect(settleModsFor([], [], false).pushWins).toBe(false);
  });

  it("two Airbags on one line count twice — both eaten on a loss (S5's worked case)", () => {
    const both = [chip("airbag"), chip("airbag")];
    expect(settleModsFor(both, both, false).airbags).toBe(2);
  });

  it("an Airbag on another line never shields this one", () => {
    expect(settleModsFor([], [chip("airbag")], false).airbags).toBe(0);
  });

  it("Perfect Prediction contributes nothing to settlement — a deal-time state effect", () => {
    const pp = chip("perfect-prediction");
    expect(settleModsFor([pp], [pp, pp], true)).toEqual({ insuranceOddsBonus: 0, lineWinBonus: 0, pushWins: false, airbags: 0 });
  });
});

describe("the stake-time effects", () => {
  it("Hot Hand II + Hot Hand I burn 8 lows (S5's worked case)", () => {
    expect(hotHandLows([chip("hot-hand-2"), chip("hot-hand-1")])).toBe(8);
  });

  it("Mulligan II + Mulligan I grant 3 uses", () => {
    expect(mulliganUsesFor([chip("mulligan-2"), chip("mulligan-1")])).toBe(3);
  });

  it("the burn takes the lowest-tagged cards first, ties earliest, order preserved", () => {
    const window = [
      makeCard(9, S), // ten — tag −1
      makeCard(1, S), // deuce — tag +1
      makeCard(4, S), // five — tag +1 (earlier than the seven)
      makeCard(6, S), // seven — tag +1
      makeCard(7, S), // eight — tag 0
      makeCard(0, S), // ace — tag −1
    ];
    const { burned, kept } = hotHandBurn(window, 2);
    expect(burned).toEqual([window[1], window[2]]);
    expect(kept).toEqual([window[0], window[3], window[4], window[5]]);
  });

  it("the burn never touches non-lows, even when asked for more", () => {
    const window = [makeCard(9, S), makeCard(0, S), makeCard(7, S)];
    const { burned, kept } = hotHandBurn(window, 8);
    expect(burned).toEqual([]);
    expect(kept).toEqual(window);
  });
});

describe("Perfect Prediction's swap class", () => {
  it("any 10-value card is a target; a nine is not", () => {
    expect(isPredictionTarget(makeCard(9, S), false)).toBe(true);
    expect(isPredictionTarget(makeCard(11, S), false)).toBe(true);
    expect(isPredictionTarget(makeCard(8, S), false)).toBe(false);
  });

  it("Spanish narrows the class to the face cards", () => {
    expect(isPredictionTarget(makeCard(9, S), true)).toBe(false);
    expect(isPredictionTarget(makeCard(10, S), true)).toBe(true);
    expect(isPredictionTarget(makeCard(12, S), true)).toBe(true);
  });
});

describe("the drop economy", () => {
  it("carries the ruled rates (E21)", () => {
    expect(DROP_RATES.main).toBeCloseTo(0.125);
    expect(DROP_RATES.side).toBeCloseTo(0.25);
    expect(MAX_HELD_PROMOS).toBe(6);
  });

  it("rolls land inside the roster, deterministically for a seed", () => {
    const rng = mulberry32(7);
    const ids = new Set(PROMOS.map((d) => d.id));
    for (let i = 0; i < 500; i++) expect(ids.has(rollPromo(rng).id)).toBe(true);
  });

  it("the tier roll walks S4's ~70/25/5 (the stamps the battery owns are a separate axis)", () => {
    const rng = mulberry32(11);
    const counts = { common: 0, uncommon: 0, rare: 0 };
    for (let i = 0; i < 10000; i++) counts[rollTier(rng)]++;
    expect(counts.common / 10000).toBeGreaterThan(0.65);
    expect(counts.common / 10000).toBeLessThan(0.75);
    expect(counts.uncommon / 10000).toBeGreaterThan(0.2);
    expect(counts.uncommon / 10000).toBeLessThan(0.3);
    expect(counts.rare).toBeGreaterThan(300);
    expect(counts.rare).toBeLessThan(700);
  });
});

describe("fitScamRiders — the hedge's multi-scam fit (2026-11-13)", () => {
  it("seats both scams when both faces fit — the additive stack, felt-side", () => {
    expect(fitScamRiders(10, [chip("insurance-scam-1", 5), chip("insurance-scam-1", 5)])).toEqual([
      chip("insurance-scam-1", 5),
      chip("insurance-scam-1", 5),
    ]);
  });

  it("greedy: the largest face seats first; equal faces break toward the higher odds bonus", () => {
    expect(fitScamRiders(7, [chip("insurance-scam-1", 5), chip("insurance-scam-2", 5)])).toEqual([chip("insurance-scam-2", 5)]);
  });

  it("a face that no longer seats stays held — the oversized rider's value stays zero", () => {
    expect(fitScamRiders(2, [chip("insurance-scam-3", 25)])).toEqual([]);
  });

  it("both ride a halves-awkward hedge — $5 and $2.50 seat $12.50 together", () => {
    expect(fitScamRiders(12.5, [chip("insurance-scam-1", 5), chip("insurance-scam-3", 2.5)])).toEqual([
      chip("insurance-scam-1", 5),
      chip("insurance-scam-3", 2.5),
    ]);
  });

  it("ignores everything that is not an Insurance Scam", () => {
    expect(fitScamRiders(25, [chip("martingales-ghost", 25), chip("airbag", 25)])).toEqual([]);
  });
});
