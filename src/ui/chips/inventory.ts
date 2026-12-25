/**
 * The chip inventory — the one ledger of every chip the player owns and where
 * it stands (rack, slot, bet line, winnings, insurance, held). Bankroll sums
 * from this list alone; house pays spawn, house takes burn, all else preserves.
 */
import { breakdown, composeMultiset, sameMoney, sumChips } from "./defs.ts";
import type { PromoId } from "../../core/promos.ts";

/** The kinds of place a chip can stand — the board's zones, one for one. */
export type PlaceKind = "rack" | "slot" | "bet" | "winnings" | "insurance" | "sidebet" | "held" | "shelf" | "collection";

/** Where a chip stands — a kind plus the line or slot it belongs to. */
export interface Place {
  kind: PlaceKind;
  line?: number;
  slot?: number;
}

/** One owned chip: its identity, its denomination, and its place. */
export interface InvChip {
  id: number;
  denom: number;
  place: Place;
  /** a promo identity (S4) — the ability rides the chip; its tier derives from the roster */
  promo?: { id: PromoId };
}

/** The result of breaking one chip: the destroyed record and its exact change. */
export interface BreakEvent {
  destroyed: InvChip;
  added: InvChip[];
}

/** The color-up swap at one place: what left and what replaced it — equal sums. */
export interface NormalizeEvent {
  removed: InvChip[];
  added: InvChip[];
}

/** The rack — the general pool every chip returns to. */
export const RACK: Place = { kind: "rack" };
/** A chip mid-drag — it exists, but belongs to no zone yet. */
export const HELD: Place = { kind: "held" };
/** The insurance hedge's place. */
export const INSURANCE: Place = { kind: "insurance" };

/** The collection fee's place — the house's drafted dollar, waiting for the sweep (E22). */
export const COLLECTION: Place = { kind: "collection" };

/** A saved bet slot's place (1–6). */
export function slotPlace(slot: number): Place {
  return { kind: "slot", slot };
}

/** A betting spot's place for one player line. */
export function betPlace(line: number): Place {
  return { kind: "bet", line };
}

/** A parked payout's place for one player line. */
export function winningsPlace(line: number): Place {
  return { kind: "winnings", line };
}

/** A staked side bet's place (spot 0–1) — the ledger's home for side-bet money. */
export function sideBetPlace(spot: number): Place {
  return { kind: "sidebet", slot: spot };
}

/** A stable string key for a place — the one equality law. */
export function placeKey(p: Place): string {
  if (p.kind === "slot") return `slot:${p.slot ?? 0}`;
  if (p.kind === "bet") return `bet:${p.line ?? 0}`;
  if (p.kind === "winnings") return `winnings:${p.line ?? 0}`;
  return p.kind;
}

/** The one ledger of owned chips — the bankroll's single source of truth. */
export class ChipInventory {
  private chips = new Map<number, InvChip>();
  private seq = 0;

  /** Mint one chip into a place — the house pays, the buy-in seeds, change appears; a promo identity rides the chip (S4). */
  spawn(denom: number, place: Place, promo?: { id: PromoId }): InvChip {
    const chip: InvChip = promo ? { id: ++this.seq, denom, place, promo } : { id: ++this.seq, denom, place };
    this.chips.set(chip.id, chip);
    return chip;
  }

  /** Mint many chips into one place, in order. */
  spawnMany(denoms: readonly number[], place: Place): InvChip[] {
    return denoms.map((d) => this.spawn(d, place));
  }

  /** A chip's promo identity, or undefined for a plain chip. */
  chipPromo(id: number): { id: PromoId } | undefined {
    return this.chips.get(id)?.promo;
  }

  /** TEMP (probe-side): every record's denom and place — the conservation's microscope; ditched at the arc's close. */
  dumpRaw(): { denom: number; place: Place }[] {
    return [...this.chips.values()].map((c) => ({ denom: c.denom, place: c.place }));
  }

  /** The promo-identity chips in existence, every place — the generation cap's own count; a staked or slotted promo still exists (Addendum 163). */
  promoCount(): number {
    let n = 0;
    for (const chip of this.chips.values()) if (chip.promo) n++;
    return n;
  }

  /** Burn one chip out of existence — the house takes it. Returns the record, or undefined for an unknown id. */
  destroy(id: number): InvChip | undefined {
    const chip = this.chips.get(id);
    if (!chip) return undefined;
    this.chips.delete(id);
    return chip;
  }

  /** Every chip standing at one place. */
  chipsAt(place: Place): InvChip[] {
    const key = placeKey(place);
    return [...this.chips.values()].filter((c) => placeKey(c.place) === key);
  }

  /** Move one chip to a place. */
  move(id: number, to: Place): void {
    const chip = this.chips.get(id);
    if (chip) chip.place = to;
  }

  /** Move many chips to one place. */
  moveAll(ids: readonly number[], to: Place): void {
    for (const id of ids) this.move(id, to);
  }

  /** The ledger's full state — the rewind's window-open captures it (the standing-window rework). */
  snapshot(): { chips: InvChip[]; seq: number } {
    return {
      seq: this.seq,
      chips: [...this.chips.values()].map((c) => ({
        ...c,
        place: { ...c.place },
        promo: c.promo ? { ...c.promo } : undefined,
      })),
    };
  }

  /** Restore a snapshot — the ledger rewinds with the table: the window's spawns, burns, and moves all undo (the standing-window rework). */
  restore(s: { chips: InvChip[]; seq: number }): void {
    this.chips = new Map(
      s.chips.map((c) => [c.id, { ...c, place: { ...c.place }, promo: c.promo ? { ...c.promo } : undefined } as InvChip]),
    );
    this.seq = s.seq;
  }

  /** The money standing at one place. */
  totalAt(place: Place): number {
    return sumChips(this.chipsAt(place).map((c) => c.denom));
  }

  /** The player's whole bankroll — every chip everywhere, money at risk included. */
  bankroll(): number {
    return sumChips([...this.chips.values()].map((c) => c.denom));
  }

  /** Derived game-over: the whole bank sits under the table minimum. */
  gameOver(min: number): boolean {
    return this.bankroll() + 1e-9 < min;
  }

  /** The denomination multiset at a place, high to low — persistence and slot laws read this. */
  multisetAt(place: Place): number[] {
    return this.chipsAt(place)
      .map((c) => c.denom)
      .sort((a, b) => b - a);
  }

  /** Break one chip into its exact change at the same place; null when it has no change (the piece). */
  breakChip(id: number): BreakEvent | null {
    const chip = this.chips.get(id);
    if (!chip) return null;
    const change = breakdown(chip.denom, chip.denom);
    if (change.length === 0) return null;
    const destroyed = this.destroy(id) as InvChip;
    const added = this.spawnMany(change, chip.place);
    return { destroyed, added };
  }

  /** Pull an exact denomination multiset from one place to another, composing from smaller chips or breaking larger ones as the pool allows; null (untouched) when genuinely impossible. */
  takeMultiset(target: readonly number[], from: Place, to: Place): InvChip[] | null {
    const plan = composeMultiset(target, this.multisetAt(from));
    if (!plan) return null;
    for (const v of plan.breaks) {
      const chip = this.chipsAt(from).find((c) => sameMoney(c.denom, v));
      if (!chip) return null; // unreachable — the plan came from this place's own multiset
      this.breakChip(chip.id);
    }
    const moved: InvChip[] = [];
    for (const d of plan.picks) {
      const chip = this.chipsAt(from).find((c) => sameMoney(c.denom, d));
      if (!chip) return null; // unreachable — same law
      this.move(chip.id, to);
      moved.push(chip);
    }
    return moved;
  }

  /** Pull a value's minimal breakdown from one place to another — the withdraw law through the one composer. */
  takeValue(amount: number, from: Place, to: Place): InvChip[] | null {
    return this.takeMultiset(breakdown(amount), from, to);
  }

  /** The color-up law at one place: morph to the minimal multiset; null when already minimal or empty. */
  normalize(place: Place): NormalizeEvent | null {
    const here = this.chipsAt(place);
    if (here.length === 0) return null;
    const target = breakdown(sumChips(here.map((c) => c.denom)));
    const current = here.map((c) => c.denom).sort((a, b) => b - a);
    if (target.length === current.length && target.every((v, i) => sameMoney(v, current[i] ?? -1))) return null;
    const removed = here.map((c) => this.destroy(c.id) as InvChip);
    const added = this.spawnMany(target, place);
    return { removed, added };
  }
}

/** What a slot still lacks against its remembered worth — 0 once covered; overage is the player's business. */
export function slotShortfall(memory: readonly number[], physical: readonly number[]): number {
  return Math.max(0, Math.round((sumChips([...memory]) - sumChips([...physical])) * 2) / 2);
}