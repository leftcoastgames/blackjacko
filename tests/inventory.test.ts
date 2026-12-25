/**
 * The money law battery: the exact-multiset composer and the chip inventory —
 * sums preserved by every player-side op, minting only on house pays, burning
 * only on house takes, and the bankroll derived from the list alone.
 */
import { describe, it, expect } from "vitest";
import { composeMultiset } from "../src/ui/chips/defs.ts";
import {
  ChipInventory,
  RACK,
  HELD,
  INSURANCE,
  betPlace,
  slotPlace,
  winningsPlace,
  placeKey,
  slotShortfall,
} from "../src/ui/chips/inventory.ts";

describe("composeMultiset — the exact composer", () => {
  it("picks exact denominations when the pool holds them", () => {
    const plan = composeMultiset([25, 5], [5, 25, 5, 5]);
    expect(plan).not.toBeNull();
    expect(plan?.picks.sort((a, b) => b - a)).toEqual([25, 5]);
    expect(plan?.breaks).toEqual([]);
  });

  it("breaks the smallest larger chip only when the exact is missing", () => {
    const plan = composeMultiset([25], [100]);
    expect(plan?.breaks).toEqual([100]);
    expect(plan?.picks).toEqual([25]);
  });

  it("composes a larger chip from smaller pool chips — the color-up direction (ruled 2026-11-03: the cage works both directions)", () => {
    const plan = composeMultiset([25], [5, 5, 5, 5, 5]);
    expect(plan).not.toBeNull();
    expect(plan?.breaks).toEqual([]);
    expect(plan?.picks.sort((a, b) => b - a)).toEqual([5, 5, 5, 5, 5]);
  });

  it("refuses a denomination beyond every chip's reach — no $2.50 from a lone dollar, even broken", () => {
    expect(composeMultiset([2.5], [1])).toBeNull();
  });

  it("refuses when the pool cannot cover the target's sum", () => {
    expect(composeMultiset([25, 5], [25])).toBeNull();
  });

  it("composes a full saved slot through breaks and picks", () => {
    const plan = composeMultiset([25, 25, 5], [100, 5]);
    expect(plan?.breaks).toEqual([100]);
    expect(plan?.picks.sort((a, b) => b - a)).toEqual([25, 25, 5]);
  });
});

describe("ChipInventory — places and the derived bankroll", () => {
  it("sums the bankroll from every place, money at risk included", () => {
    const inv = new ChipInventory();
    inv.spawnMany([5, 5, 5], RACK);
    inv.spawnMany([25], betPlace(0));
    inv.spawnMany([2.5], winningsPlace(0));
    inv.spawn(0.5, INSURANCE);
    expect(inv.totalAt(RACK)).toBe(15);
    expect(inv.bankroll()).toBe(43);
  });

  it("moves chips between places without touching the sum", () => {
    const inv = new ChipInventory();
    const chips = inv.spawnMany([5, 5], RACK);
    inv.moveAll(chips.map((c) => c.id), betPlace(0));
    expect(inv.totalAt(RACK)).toBe(0);
    expect(inv.totalAt(betPlace(0))).toBe(10);
    expect(inv.bankroll()).toBe(10);
  });

  it("keys places stably and filters by them", () => {
    expect(placeKey(slotPlace(3))).toBe("slot:3");
    expect(placeKey(betPlace(0))).toBe("bet:0");
    const inv = new ChipInventory();
    inv.spawn(5, slotPlace(1));
    inv.spawn(5, slotPlace(2));
    expect(inv.chipsAt(slotPlace(1))).toHaveLength(1);
    expect(inv.multisetAt(slotPlace(2))).toEqual([5]);
  });

  it("derives game over from the whole bank vs the table minimum", () => {
    const inv = new ChipInventory();
    inv.spawn(0.5, RACK);
    expect(inv.gameOver(1)).toBe(true);
    inv.spawn(0.5, RACK);
    expect(inv.gameOver(1)).toBe(false);
  });

  it("held chips still count — money never vanishes mid-drag", () => {
    const inv = new ChipInventory();
    const chip = inv.spawn(25, RACK);
    inv.move(chip.id, HELD);
    expect(inv.bankroll()).toBe(25);
  });
});

describe("ChipInventory — breaking, composing, color-up", () => {
  it("breaks a chip into exact change at the same place, sum preserved", () => {
    const inv = new ChipInventory();
    const chip = inv.spawn(25, RACK);
    const ev = inv.breakChip(chip.id);
    expect(ev).not.toBeNull();
    expect(ev?.destroyed.denom).toBe(25);
    expect(inv.totalAt(RACK)).toBe(25);
    expect(inv.multisetAt(RACK)).toEqual([5, 5, 5, 5, 5]);
  });

  it("refuses to break the half-dollar piece — it has no change", () => {
    const inv = new ChipInventory();
    const chip = inv.spawn(0.5, RACK);
    expect(inv.breakChip(chip.id)).toBeNull();
    expect(inv.totalAt(RACK)).toBe(0.5);
  });

  it("takeValue pulls the minimal breakdown, breaking bigger chips as needed", () => {
    const inv = new ChipInventory();
    inv.spawnMany([5, 5, 5, 5, 5, 5], RACK);
    const moved = inv.takeValue(15, RACK, betPlace(0));
    expect(moved).not.toBeNull();
    expect(inv.totalAt(betPlace(0))).toBe(15);
    expect(inv.totalAt(RACK)).toBe(15);
  });

  it("takeValue fails whole when the rack cannot cover the amount", () => {
    const inv = new ChipInventory();
    inv.spawnMany([5, 5], RACK);
    const before = inv.multisetAt(RACK);
    expect(inv.takeValue(25, RACK, betPlace(0))).toBeNull();
    expect(inv.multisetAt(RACK)).toEqual(before);
  });

  it("takeMultiset restores a saved slot exactly, breaking as needed", () => {
    const inv = new ChipInventory();
    inv.spawnMany([100, 5, 5], RACK);
    const moved = inv.takeMultiset([25, 25, 5], RACK, slotPlace(4));
    expect(moved).not.toBeNull();
    expect(inv.multisetAt(slotPlace(4))).toEqual([25, 25, 5]);
    expect(inv.totalAt(RACK)).toBe(55);
  });

  it("takeMultiset composes the color-up through the ledger, and fails whole on a genuine miss", () => {
    const inv = new ChipInventory();
    inv.spawnMany([5, 5, 5, 5, 5], RACK);
    const taken = inv.takeMultiset([25], RACK, slotPlace(1));
    expect(taken?.map((c) => c.denom).sort((a, b) => b - a)).toEqual([5, 5, 5, 5, 5]);
    expect(inv.multisetAt(slotPlace(1))).toEqual([5, 5, 5, 5, 5]);
    expect(inv.takeMultiset([100], RACK, slotPlace(1))).toBeNull(); // the sum can't cover
    expect(inv.multisetAt(slotPlace(1))).toEqual([5, 5, 5, 5, 5]);
  });

  it("the slot law: the bet places even when the refill cannot", () => {
    const inv = new ChipInventory();
    const slot = slotPlace(5);
    inv.spawnMany([25, 25], slot);
    inv.spawnMany([5, 5], RACK);
    const chips = inv.chipsAt(slot);
    inv.moveAll(chips.map((c) => c.id), betPlace(0));
    const refill = inv.takeMultiset([25, 25], RACK, slot);
    expect(inv.totalAt(betPlace(0))).toBe(50);
    expect(refill).toBeNull();
    expect(inv.totalAt(slot)).toBe(0);
    expect(inv.bankroll()).toBe(60);
  });

  it("normalize morphs a place to the minimal multiset — the color-up law", () => {
    const inv = new ChipInventory();
    inv.spawnMany([5, 5, 5, 5, 5, 5], RACK);
    const ev = inv.normalize(RACK);
    expect(ev).not.toBeNull();
    expect(ev?.added.map((c) => c.denom)).toEqual([25, 5]);
    expect(inv.totalAt(RACK)).toBe(30);
  });

  it("normalize is a no-op when the place is already minimal", () => {
    const inv = new ChipInventory();
    inv.spawnMany([25, 5], RACK);
    expect(inv.normalize(RACK)).toBeNull();
  });
});

describe("the slot memory law (ruled 2026-10-29): a slot remembers its worth", () => {
  it("a fully drained slot still lacks its whole remembered value", () => {
    expect(slotShortfall([25], [])).toBe(25);
    expect(slotShortfall([10, 5], [])).toBe(15);
  });

  it("a partial drain lacks exactly the difference — the refill pulls only that", () => {
    expect(slotShortfall([25], [5, 5])).toBe(15);
    expect(slotShortfall([25], [25])).toBe(0);
  });

  it("overage is the player's business — the chore never tops down", () => {
    expect(slotShortfall([25], [25, 5, 5])).toBe(0);
    expect(slotShortfall([], [25])).toBe(0);
  });
});

describe("the promo generation cap's count (Addendum 163)", () => {
  it("promoCount reads every place — a staked or slotted promo still exists", () => {
    const inv = new ChipInventory();
    inv.spawn(5, RACK, { id: "hot-hand-1" });
    inv.spawn(5, betPlace(0), { id: "mulligan-1" }); // riding the line — the old count missed it
    inv.spawn(25, slotPlace(1), { id: "insurance-scam-1" }); // parked in a saved slot — invisible too
    inv.spawn(25, slotPlace(2)); // plain — never counted
    expect(inv.promoCount()).toBe(3);
    const gone = inv.spawn(5, HELD, { id: "airbag" });
    expect(inv.promoCount()).toBe(4);
    inv.destroy(gone.id);
    expect(inv.promoCount()).toBe(3); // the burn frees the cap's room
  });
});

describe("the ledger's rewind snapshot (the standing-window rework)", () => {
  it("the snapshot captures the ledger and the restore rewinds it — spawns, burns, and moves all undo", () => {
    const inv = new ChipInventory();
    const a = inv.spawn(25, RACK);
    const b = inv.spawn(5, RACK);
    const snap = inv.snapshot();
    // the window: a payout spawns, a loss burns, a chip moves
    inv.spawn(10, winningsPlace(0));
    inv.move(b.id, betPlace(0));
    inv.destroy(a.id);
    inv.restore(snap);
    expect(inv.totalAt(RACK)).toBe(30); // the burned and moved chips re-live at their anchor places
    expect(inv.chipsAt(betPlace(0))).toHaveLength(0); // the move undid
    expect(inv.chipsAt(winningsPlace(0))).toHaveLength(0); // the payout's spawn undid
  });

  it("the promo identities survive the round-trip — the chip-loss survival's ledger law", () => {
    const inv = new ChipInventory();
    inv.spawn(25, RACK);
    const mull = inv.spawn(5, betPlace(0), { id: "mulligan-1" });
    const snap = inv.snapshot();
    inv.destroy(mull.id); // the loss burned the staked chip
    inv.restore(snap);
    expect(inv.chipPromo(mull.id)?.id).toBe("mulligan-1"); // the chip re-lives with its identity — the survival law
    expect(inv.totalAt(betPlace(0))).toBe(5);
  });
});