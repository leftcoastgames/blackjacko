/**
 * The two dials' arithmetic (E22, rebalanced E23), folded round by round: the
 * watch's gate and one-time announcement, the gauge's ledger gains and coolers,
 * the Decision's seeded draw and zero-hold return, the chip laws, the session.
 */
import { describe, expect, it } from "vitest";
import { blackjackRuleset } from "../src/core/rules.ts";
import { HEAT_EFFECTS, HEAT_TABLE, HeatSystem, applyHeatRules, type HeatEffectId, type HeatRoundInput } from "../src/core/heat.ts";
import { mulberry32 } from "../src/core/rng.ts";

/** A neutral round; the test overrides what it measures. */
const R = (over: Partial<HeatRoundInput> = {}): HeatRoundInput => ({
  net: 0,
  wager: 1,
  prevWager: 1,
  tcAtBet: 0,
  i18Plays: 0,
  loudTells: 0,
  blunders: 0,
  sideBetPlayed: false,
  camouflage: false,
  touristLost: false,
  ...over,
});

describe("dial 1 — the streak watch", () => {
  it("fires once at the fourth consecutive won round, and refires after a return to normal", () => {
    const h = new HeatSystem();
    expect(h.onRound(R({ net: 1 })).watchFired).toBe(false);
    expect(h.onRound(R({ net: 2 })).watchFired).toBe(false);
    expect(h.onRound(R({ net: 1 })).watchFired).toBe(false);
    const fourth = h.onRound(R({ net: 1 }));
    expect(fourth.watchFired).toBe(true);
    expect(h.watched).toBe(true);
    expect(h.onRound(R({ net: 1 })).watchFired).toBe(false); // once — the meter is already on the table
    h.onSessionEnd();
    h.streak = 3; // a fresh sitting, already hot
    expect(h.onRound(R({ net: 1 })).watchFired).toBe(true);
  });

  it("holds pushes neutral and resets on a loss", () => {
    const h = new HeatSystem();
    h.onRound(R({ net: 1 }));
    h.onRound(R({ net: 1 }));
    h.onRound(R({ net: 1 }));
    h.onRound(R({ net: 0 })); // a push is nothing
    expect(h.streak).toBe(3);
    h.onRound(R({ net: -1 }));
    expect(h.streak).toBe(0);
  });
});

describe("dial 2 — the gains", () => {
  it("reads the count-matched raise at both sizes, win or lose", () => {
    const h = new HeatSystem();
    h.watched = true; // full rate — the multiplier is its own test
    expect(h.onRound(R({ wager: 3, prevWager: 2, tcAtBet: 1, net: -1 })).gained).toBe(HEAT_TABLE.gains.raise); // the bet is the tell, lose or no
    expect(h.onRound(R({ wager: 3, prevWager: 1, tcAtBet: 2, net: -1 })).gained).toBe(HEAT_TABLE.gains.bigRaise);
    expect(h.onRound(R({ wager: 2, prevWager: 1, tcAtBet: 0 })).gained).toBe(0); // a degenerate's raise is not the counter's
  });

  it("accrues silently at half rate before the watch", () => {
    const cold = new HeatSystem();
    expect(cold.onRound(R({ i18Plays: 1 })).gained).toBeCloseTo(HEAT_TABLE.gains.i18Play * HEAT_TABLE.unwatchedGainMult, 10);
    const hot = new HeatSystem();
    hot.watched = true;
    expect(hot.onRound(R({ i18Plays: 1 })).gained).toBe(HEAT_TABLE.gains.i18Play);
  });

  it("prices the accuracy tells — the plain deviation and the loud reads", () => {
    const h = new HeatSystem();
    h.watched = true;
    expect(h.onRound(R({ i18Plays: 1 })).gained).toBe(HEAT_TABLE.gains.i18Play);
    expect(h.onRound(R({ loudTells: 1 })).gained).toBe(HEAT_TABLE.gains.loudTell);
  });

  it("halves gains under a staked Camouflage (the chip law)", () => {
    const h = new HeatSystem();
    h.watched = true;
    expect(h.onRound(R({ i18Plays: 1, camouflage: true })).gained).toBeCloseTo(HEAT_TABLE.gains.i18Play * HEAT_TABLE.camouflageMult, 10);
  });
});

describe("the ledger law (E23) — won rounds while the meter is on", () => {
  it("pays per unit staked while watched, and nothing while the pit looks away", () => {
    const cold = new HeatSystem();
    expect(cold.onRound(R({ net: 1, wager: 5 })).gained).toBe(0); // unwatched wins are not the crime
    const hot = new HeatSystem();
    hot.watched = true;
    expect(hot.onRound(R({ net: 1, wager: 5 })).gained).toBe(HEAT_TABLE.gains.winWhileWatched * 5); // the ledger reads the size
  });

  it("the watch-firing round's own win counts — dial 1 mounts before dial 2 reads", () => {
    const h = new HeatSystem();
    h.onRound(R({ net: 1 }));
    h.onRound(R({ net: 1 }));
    h.onRound(R({ net: 1 }));
    expect(h.onRound(R({ net: 1 })).gained).toBe(HEAT_TABLE.gains.winWhileWatched); // wager 1 — the fourth win pays at full rate
  });

  it("a push earns nothing, and Camouflage halves the ledger like any gain", () => {
    const h = new HeatSystem();
    h.watched = true;
    expect(h.onRound(R({ net: 0, wager: 9 })).gained).toBe(0);
    expect(h.onRound(R({ net: 1, wager: 6, camouflage: true })).gained).toBeCloseTo(HEAT_TABLE.gains.winWhileWatched * 6 * HEAT_TABLE.camouflageMult, 10);
  });
});

describe("dial 2 — the coolers", () => {
  it("prices the leak menu: the side wager, the capped blunder, the anti-correlated lower", () => {
    const h = new HeatSystem();
    const sb = h.onRound(R({ sideBetPlayed: true }));
    expect(sb.cooled).toBe(HEAT_TABLE.coolers.sideBet);
    const bl = h.onRound(R({ blunders: 2 }));
    expect(bl.cooled).toBe(HEAT_TABLE.coolers.blunder); // the first blunder only — a string reads as drunk, not as camouflage (E23)
    const lo = h.onRound(R({ wager: 1, prevWager: 2, tcAtBet: 2 }));
    expect(lo.cooled).toBe(HEAT_TABLE.coolers.betLowered);
  });

  it("cools only on a loss streak — lone losses never do, and the raised bet no longer bleeds extra (E23)", () => {
    const h = new HeatSystem();
    expect(h.onRound(R({ net: -1, wager: 2, prevWager: 1 })).cooled).toBe(0);
    expect(h.onRound(R({ net: -1, wager: 2, prevWager: 1 })).cooled).toBe(0);
    const third = h.onRound(R({ net: -1, wager: 2, prevWager: 1 }));
    expect(third.cooled).toBe(HEAT_TABLE.coolers.lossStreakCool); // the token mercy (E23 slashed it from 3)
    const flat = h.onRound(R({ net: -1, wager: 1, prevWager: 1 }));
    expect(flat.cooled).toBe(HEAT_TABLE.coolers.lossStreakCool);
    h.onRound(R({ net: 1 }));
    expect(h.onRound(R({ net: -1 })).cooled).toBe(0); // the win reset the streak
  });
});

describe("the Decision", () => {
  it("draws the roster's array order under a zero rng — no repeats, re-arming above the midline", () => {
    const h = new HeatSystem(() => 0);
    const max = R({ i18Plays: 20, loudTells: 5 }); // well past the ceiling in one round
    const first = h.onRound(max);
    expect(first.firedEffects.map((e) => e.id)).toEqual(["pamphlet"]); // the unfired roster's head
    expect(h.gauge).toBe(HEAT_TABLE.rearmPercent);
    const gap = HEAT_TABLE.placardCooldownRounds; // the settle law: the lock runs its rounds between fires
    for (let k = 0; k < HEAT_EFFECTS.length - 1; k++) {
      for (let i = 0; i < gap; i++) h.onRound(max);
    }
    expect(h.effects().length).toBe(HEAT_EFFECTS.length); // every placard fired, none twice
    expect(new Set(h.effects()).size).toBe(HEAT_EFFECTS.length); // the no-repeat law
  });

  it("the draw is the seed's — same seed walks the same sequence, off the array order", () => {
    const max = R({ i18Plays: 20, loudTells: 5 });
    const gap = HEAT_TABLE.placardCooldownRounds;
    const walk = (seed: number): HeatEffectId[] => {
      const h = new HeatSystem(mulberry32(seed));
      for (let k = 0; k < HEAT_EFFECTS.length; k++) {
        h.onRound(max);
        for (let i = 0; i < gap; i++) h.onRound(max);
      }
      return [...h.effects()];
    };
    const a = walk(7);
    const b = walk(7);
    expect(a).toEqual(b); // deterministic on the seed
    expect(new Set(a).size).toBe(HEAT_EFFECTS.length); // no repeats under a real stream either
    expect(a).not.toEqual(HEAT_EFFECTS.map((e) => e.id)); // a real stream wanders off the array order (verified at seed 7)
  });

  it("the exhausted roster never re-arms — the dry well keeps the file full (E24)", () => {
    const h = new HeatSystem(() => 0);
    const max = R({ i18Plays: 20, loudTells: 5 });
    const gap = HEAT_TABLE.placardCooldownRounds;
    for (let k = 0; k < HEAT_EFFECTS.length; k++) {
      h.onRound(max);
      for (let i = 0; i < gap; i++) h.onRound(max);
    }
    expect(h.effects().length).toBe(HEAT_EFFECTS.length);
    expect(h.cooldown).toBe(0); // the lock has fully expired — the well is genuinely dry
    const dry = h.onRound(max);
    expect(dry.firedEffects).toEqual([]);
    expect(h.gauge).toBe(HEAT_TABLE.gaugeMax); // the file stays full, honestly (E24's dry-well law)
  });

  it("returns the player to normal after the zero-hold — the minimum run served — and the watch can refire", () => {
    const h = new HeatSystem();
    h.watched = true;
    h.gauge = 5;
    h.onRound(R({ sideBetPlayed: true })); // drained to 0, hold begins
    expect(h.gauge).toBe(0);
    expect(h.onRound(R()).returnedToNormal).toBe(false);
    h.onRound(R({ i18Plays: 1 })); // the gauge climbs — the hold resets
    expect(h.zeroHold).toBe(0);
    for (let i = 0; i < HEAT_TABLE.watchMinimumRounds + 2; i++) h.onRound(R({ blunders: 1 })); // the hold fills long before the run is served
    expect(h.watched).toBe(false); // the run served — the pit looked away
    expect(h.onRound(R({ net: 1 })).watchFired).toBe(false); // one win is not a streak
  });

  it("the watch's minimum run — the return waits out the floor even at gauge zero", () => {
    const h = new HeatSystem();
    h.watched = true;
    h.gauge = 0;
    for (let i = 0; i < HEAT_TABLE.zeroHoldRounds + 2; i++) h.onRound(R()); // the hold is full — the run is not
    expect(h.watched).toBe(true); // the floor holds the pit's eyes
    for (let i = 0; i < HEAT_TABLE.watchMinimumRounds; i++) h.onRound(R());
    expect(h.watched).toBe(false); // the run served — the pit looks away
  });

  it("tears the file up when a staked Tourist loses (the chip law)", () => {
    const h = new HeatSystem();
    h.gauge = 80;
    h.onRound(R({ touristLost: true, i18Plays: 20 }));
    expect(h.gauge).toBeLessThanOrEqual(HEAT_TABLE.gains.i18Play * 20); // the reset lands before the gains
  });
});

describe("the settle law (E24) — the placard cooldown", () => {
  it("no second fire during the lock — the gauge holds at cap, then fires on the expiry round", () => {
    const h = new HeatSystem(() => 0);
    const max = R({ i18Plays: 20, loudTells: 5 });
    expect(h.onRound(max).firedEffects.map((e) => e.id)).toEqual(["pamphlet"]); // the first fire opens the lock
    expect(h.cooldown).toBe(HEAT_TABLE.placardCooldownRounds);
    for (let i = 0; i < HEAT_TABLE.placardCooldownRounds - 1; i++) {
      const r = h.onRound(max);
      expect(r.firedEffects).toEqual([]); // locked — the previous effect settles
      expect(r.gauge).toBe(HEAT_TABLE.gaugeMax); // the file stays full — the cap parks it
      expect(r.cooldownLeft).toBeGreaterThan(0);
    }
    const expiry = h.onRound(max);
    expect(expiry.firedEffects.map((e) => e.id)).toEqual(["california"]); // the lock lifted at the expiry round
    expect(expiry.cooldownLeft).toBe(HEAT_TABLE.placardCooldownRounds);
  });

  it("a drop below the cap during the lock is honest — the gauge sits where it fell", () => {
    const h = new HeatSystem(() => 0);
    h.onRound(R({ i18Plays: 20, loudTells: 5 })); // pamphlet, the lock begins
    const cooled = h.onRound(R({ sideBetPlayed: true })); // the leak drains the full file mid-lock
    expect(cooled.gauge).toBeLessThan(HEAT_TABLE.gaugeMax); // the cap holds nothing — the drop is real
    for (let i = 0; i < HEAT_TABLE.placardCooldownRounds - 2; i++) h.onRound(R({ i18Plays: 20, loudTells: 5 })); // the lock runs out below the cap
    const expiry = h.onRound(R({ i18Plays: 20, loudTells: 5 }));
    expect(expiry.firedEffects.map((e) => e.id)).toEqual(["california"]); // re-maxed while locked — the expiry fire lands anyway
    expect(expiry.gauge).toBe(HEAT_TABLE.rearmPercent);
  });

  it("the session boundary clears the lock with everything else", () => {
    const h = new HeatSystem(() => 0);
    h.onRound(R({ i18Plays: 20, loudTells: 5 }));
    expect(h.cooldown).toBe(HEAT_TABLE.placardCooldownRounds);
    h.onSessionEnd();
    expect(h.cooldown).toBe(0);
    expect(h.onRound(R({ i18Plays: 20, loudTells: 5 })).firedEffects.length).toBe(1); // the fresh sitting climbs from the top immediately
  });
});

describe("the session boundary (ruled 2026-11-12)", () => {
  it("resets the dials and the placards", () => {
    const h = new HeatSystem();
    h.watched = true;
    h.gauge = 90;
    h.onRound(R({ i18Plays: 20 })); // a placard fires
    expect(h.effects().length).toBe(1);
    h.onSessionEnd();
    expect(h.gauge).toBe(HEAT_TABLE.gaugeStart);
    expect(h.watched).toBe(false);
    expect(h.streak).toBe(0);
    expect(h.effects()).toEqual([]);
  });
});

describe("the roster", () => {
  it("holds twelve unique effects in escalating tier order", () => {
    expect(HEAT_EFFECTS).toHaveLength(12);
    expect(new Set(HEAT_EFFECTS.map((e) => e.id)).size).toBe(12);
    const tiers = HEAT_EFFECTS.map((e) => e.tier);
    expect([...tiers].sort((a, b) => a - b)).toEqual(tiers);
    expect(HEAT_EFFECTS.every((e) => e.line.length > 0)).toBe(true); // the marketing law: every placard has its pitch
  });
});

describe("applyHeatRules — the rule-level placards' surgery (E22)", () => {
  it("patches each rule placard onto a copy, never the base", () => {
    const base = blackjackRuleset({ decks: 6 });
    expect(applyHeatRules(base, ["push-22"]).push22).toBe(true);
    expect(base.push22).toBeUndefined(); // the base stands untouched
    const euro = applyHeatRules(base, ["european"]);
    expect(euro.noHoleCard).toBe(true);
    expect(euro.peek).toBe(false); // ENHC never peeks — there is no hole card
    expect(applyHeatRules(base, ["california"]).collectionPerHand).toBe(1);
    expect(applyHeatRules(base, ["renaissance"]).sideBetsSuspended).toBe(true); // the shutter — the side wagers die, insurance exempt
    expect(applyHeatRules(base, ["shill"]).shillBurn).toBe(true);
    expect(applyHeatRules(base, ["eight-deck"]).decks).toBe(8); // the base's 6 + 2
  });

  it("the Machine forces a refill-every-hand CSM at the effective deck count — and nothing active means the base", () => {
    const base = blackjackRuleset({ decks: 6, pen: 0.75 });
    const machine = applyHeatRules(base, ["eight-deck", "machine"]); // the ladder order: the decks grew first
    expect(machine.csm).toEqual({ decks: 8, refillEvery: 1 });
    expect(applyHeatRules(base, [])).toEqual(base); // the identity: no placards, no surgery
    expect(applyHeatRules(base, ["pamphlet", "mandate"])).toEqual(base); // the policy placards are not ruleset fields
  });
});