/**
 * The chip board — the physical money layer: the tray's auto-stacking
 * bankroll, the single-stack betting circle, payouts flying in from top
 * center, losses flying off, the deal-time color-up, and make-change.
 */
import type Phaser from "phaser";
import { CHIPS } from "../../config.ts";
import { insuranceLineY, type Rect, type TableLayout } from "../../layout/table.ts";
import type { LineOutcome, PromoLedger } from "../../core/resolver.ts";
import type { SideBetId } from "../../core/sidebets.ts";
import type { Sp21Bonus } from "../../core/hand.ts";
import type { SfxDirectorLike } from "../fx/types.ts";
import { destroy as kitDestroy, graphics, image as kitImage, rect, text, circle } from "../kit.ts";
import { findFreeSpot, planTrim, promoRailSeats, rackCapacity, resolveLanding, type RackArea, type Reservation, type ShelfSeat } from "./placement.ts";
import { registerObject, hapticTick, anyModalOpen } from "../domshell.ts";
import { wagerPlacedPhrase, wagerSlotSavedPhrase, wagerMakeChangePhrase } from "../announcements.ts";
import { bakeChip, bakeHalf, chipGeomOfR, chipKey, halfGeomOfR, halfKey, pxChipKey, pxHalfKey, type ChipGeom } from "./art.ts";
import { breakdown, breaksEvenly, closestDenom, composeMultiset, formatMoney, isPiece, LADDER, payoutClones, safeShape, sameMoney, sumChips } from "./defs.ts";
import { ChipInventory, COLLECTION, HELD, INSURANCE, RACK, betPlace, sideBetPlace, slotPlace, winningsPlace, type InvChip, type Place } from "./inventory.ts";
import { promoDef, DROP_RATES, fitScamRiders, mintGuaranteeFor, OVERFLOW_LINE, FRAME_EM_LINE, type PromoChip, type PromoDef, type PromoId } from "../../core/promos.ts";
import { riffleStack } from "./riffle.ts";
import type { Chip, ChipStack, StackZone } from "./stack.ts";
import { ChipStack as Stack, slotRel } from "./stack.ts";
import { ChipDragger, type DragHandle } from "./drag.ts";

/** The saved slots' storage key — the six multisets persist between sessions. */
const SLOT_STORE_KEY = "numero.chips.slots";
/** The dead persistence key: a stale `numero.promos` from the earlier save is removed once at boot (ruled 2026-11-07 — promos are session state). */
const PROMO_STORE_KEY = "numero.promos";

/** The click-vs-drag threshold in px — a finger jittering under Android's 8dp
 *  touch slop is a tap, not a drag (T3); 10 covers the slop and the shake. */
const CLICK_SLOP = 10;

/** Where the wager builder opens from — the circle, a named empty slot, or an ear's clean tap. */
export type WagerPrompt = { kind: "bet" } | { kind: "slot"; slot: number } | { kind: "side"; spot: 0 | 1 };

/** The board's injected dependencies: scene, live layout, sound, the announcer, the table's live stakes, and the wager builder's door. */
export interface ChipBoardDeps {
  scene: Phaser.Scene;
  layout: () => TableLayout;
  sfx: SfxDirectorLike;
  announce: (text: string) => void;
  /** the table's live stakes — the gate, the trim, and the captions read them at every use */
  stakes: () => { min: number; max: number; sideMin: number; sideMax: number };
  /** the configured side bets, in ear order — the outline and the doors only speak for painted spots (nit 11, 2026-12-22) */
  activeSideBets?: () => SideBetId[];
  /** the no-drag door: the felt opens the wager builder when the circle or an empty slot asks for it (WCAG 2.5.7) */
  onWagerPrompt?: (mode: WagerPrompt) => void;
  /** a promo lands on the circle — Hot Hand's burn and the felt's effects fire here (S4's (L), optional) */
  onPromoStaked?: (chips: PromoChip[]) => void;
  /** the destruction warning's ask — the yes/no machinery on the insurance bindings (ruled 2026-11-07, optional) */
  askConfirm?: (question: string) => Promise<boolean>;
  /** the promo tooltip — the felt's DOM popup follows the hovered chip (optional) */
  promoTip?: (text: string | undefined, x?: number, y?: number) => void;
  /** the bet-too-low stamp — the deal gate's mute-proof refusal at the circle; with a point and a word, the refusal family stamps over the ear instead (optional; the felt wires the fx fire) */
  onBetTooLow?: (at?: { x: number; y: number }, word?: string) => void;
  /** the drop economy's gate (E21) — the felt owns the seeded stream and the toggle; absent means no rolls anywhere */
  resolveDrop?: (rate: number, held: number) => { chip: PromoDef | null; declined: boolean };
  /** true while the active deck is pixel — the chips follow it (ruled 2026-11-04) */
  pixelChips?: () => boolean;
}

/** The debug menu's chip-system surface: triggers and operator dials. */
export interface ChipMenuApi {
  grant(amount: number): void;
  payoutDemo(amount: number): void;
  lossDemo(): void;
  pushDemo(): void;
  colorUpNow(): void;
  riffleDemo(): void;
  sweepTable(): void;
  /** the rack sorts to its canonical arrangement — the operator's button (the chips rewrite, 2026-12-22) */
  sortRack(): void;
  clearSlots(): void;
  /** mint a $1 copy of a promo chip onto the shelf — the debug tab's testing tool (bypasses the held cap, ruled 2026-11-07) */
  spawnPromoCopy(id: PromoId): void;
  inputEnabled(): boolean;
  setInputEnabled(v: boolean): void;
  riffleEnabled(): boolean;
  setRiffleEnabled(v: boolean): void;
}

/** The felt's full chip state — the rewind's window-open captures it, the rewound restores it (the standing-window rework). */
export interface BoardState {
  inv: { chips: InvChip[]; seq: number };
  stacks: {
    zone: StackZone;
    line: number | undefined;
    /** the saved-slot number on a bay stack, the tray slot index otherwise — the board's lookups and relayout key on it */
    slot: number;
    /** the tray placeholder's remembered denomination — an emptied rack stack keeps its cell for its own kind (ruled 2026-11-03) */
    homeDenom: number | undefined;
    baseX: number;
    baseY: number;
    chips: { invId: number; denom: number; promo?: { id: PromoId } }[];
  }[];
}

/** One board owns every stack; the felt asks it for wagers and settle flights. */
export class ChipBoard implements ChipMenuApi {
  private stacks: ChipStack[] = [];
  private seq = 0;
  private readonly inv = new ChipInventory();
  private roundLocked = false;
  private inputOn = true;
  private riffleOn = true;
  /** one flip at a time — a mid-tween click waits for the spring back */
  /** the stacks currently mid-flight — one flight per stack; clicks on a flying coin resolve as drops */
  private flippingStacks = new Set<ChipStack>();
  /** the bays' painted furniture: wells, number labels, value labels */
  private bayFurniture: { obj: Phaser.GameObjects.Rectangle | Phaser.GameObjects.Text; id: string }[] = [];
  /** the betting circles' painted rings */
  private spotFurniture: { obj: Phaser.GameObjects.Image; id: string }[] = [];
  /** the collection spot's bear icon — tracked apart so its visibility survives re-solves (Addendum 163) */
  private collectionBear: Phaser.GameObjects.Image | undefined;
  /** the bear's visibility latch — the icon hangs only while the California placard does */
  private collectionOn = false;
  /** the ceremony's input lock: true while a cut flow owns the table — chip gestures stand down (ruled 2026-11-23) */
  private ceremonyOn = false;
  private dragger: ChipDragger | undefined;

  /** Build the board around its dependencies; nothing spawns until seed. */
  constructor(private readonly deps: ChipBoardDeps) {
    // the mouse leaving the canvas kills the hover — no glow survives a pointer that's gone (ruled 2026-11-13)
    deps.scene.input.on("gameout", () => {
      this.hoverAt = undefined;
      this.clearGlow();
    });
    this.dragger = new ChipDragger(deps.scene, {
      locked: () => !this.inputOn || this.ceremonyOn,
      tryGrab: (x, y) => this.tryGrab(x, y),
      hover: (x, y) => this.hover(x, y),
      tapAt: (x, y) => this.tapAt(x, y),
      dropDrag: (h, x, y) => this.dropDrag(h, x, y),
      cancelDrag: (h) => this.cancelDrag(h),
      riffleOnWheel: () => this.riffleOn,
      riffle: (s) => void riffleStack({ scene: this.deps.scene, sfx: this.deps.sfx }, s),
      breakAt: (x, y) => this.breakAt(x, y),
    });
    this.paintBays();
    this.paintSpots();
  }

  /** The live chip geometry — the chip dial's own radius from the solve, immune to the card dial (ruled 2026-11-03). */
  geom(): ChipGeom {
    return chipGeomOfR(this.deps.layout().metrics.chipR);
  }

  /** Rack-money observers — the play bar's legality reads the rack live. */
  private rackWatchers: (() => void)[] = [];

  /** What each saved slot is supposed to hold — player edits rewrite it, drains and refills don't. */
  private slotMemory: number[][] = [[], [], [], [], [], []];

  /** One slot's content changed by hand (or by normalization): the memory becomes the bay's physical truth. */
  private rememberSlot(n: number): void {
    const stack = this.slotStack(n);
    this.slotMemory[n - 1] = stack && !stack.empty ? stack.chips.map((c) => c.denom).sort((a, b) => b - a) : [];
    this.saveSlots();
  }

  /** The quiet chore: a drained slot restages toward its remembered worth when the rack can cover it. */
  private tryRefillSlots(): void {
    if (this.refilling) return;
    this.refilling = true;
    try {
      for (let n = 1; n <= CHIPS.slots.cols * CHIPS.slots.rows; n++) {
        const memory = this.slotMemory[n - 1] ?? [];
        const want = sumChips(memory);
        if (want <= 0) continue;
        const have = this.slotStack(n)?.value ?? 0; // the bay's physical worth, not a lagging ledger
        if (have + 1e-9 >= want) continue;
        // the pull composes the delta; the color-up restores the player's saved shape, not the minimal one
        if (this.exchangeIntoSlot(n, breakdown(want - have))) {
          this.deps.announce(`Slot ${n} restages from the rack.`);
          break; // one restage per rack change — the next change continues the chore
        }
      }
    } finally {
      this.refilling = false;
    }
  }

  /** Re-entrancy guard for the refill chore (its own flights fire rack changes). */
  private refilling = false;

  /** The exchange lock: a cage exchange is in flight — the refill chore waits for it (the boot law's original guard, restored 2026-11-05: the chore must never interleave with an in-flight exchange). */
  private exchangeDepth = 0;

  /** The exchange lock: while a cage exchange is in flight, the refill chore is blind to its pulls. */
  /** The bays the last double/split drafted from — their own restage beat (ruled 2026-11-03). */
  private draftedBays = new Set<number>();

  /** The double/split's own restage: a bay that funded the stake refills immediately — color-down the rack, color the bay to the saved shape — when the rack can cover it (ruled 2026-11-03). */
  private restageDraftedBays(): void {
    const bays = [...this.draftedBays];
    this.draftedBays.clear();
    for (const n of bays) {
      const memory = this.slotMemory[n - 1] ?? [];
      const want = sumChips(memory);
      if (want <= 0) continue;
      const have = this.slotStack(n)?.value ?? 0;
      if (have + 1e-9 >= want) continue;
      if (this.exchangeIntoSlot(n, breakdown(want - have))) {
        this.deps.announce(`Slot ${n} restages from the rack.`);
      }
    }
  }

  /** Watch for rack-money changes; returns the unsubscribe function. */
  onRackChange(cb: () => void): () => void {
    this.rackWatchers.push(cb);
    return () => {
      this.rackWatchers = this.rackWatchers.filter((f) => f !== cb);
    };
  }

  /** The rack moved — tell the play bar so its funds legality re-reads live. The rack's law: chaos accumulates; no rack change moves value on its own (ruled 2026-11-03). */
  private notifyRack(): void {
    for (const cb of this.rackWatchers) cb();
    if (this.exchangeDepth === 0) this.tryRefillSlots(); // the quiet chore: a recovered rack restages the drained bays — never mid-exchange (ruled 2026-11-05)
  }

  /** The boot rain: the buy-in denominates by the /40 law — the chip closest to a fortieth of the buy-in anchors it, remainder smaller (ruled 2026-11-07); **exactly four promo chips ride every buy-in** (ruled 2026-11-10). The rain spawns in the sort's own denomination-descending order, so the founding lands the organized magazine (nit 13, 2026-12-22). */
  seed(amount: number): void {
    const comps = breakdown(amount, closestDenom(amount / 40) + 0.5).sort((a, b) => b - a);
    let promos = Math.min(4, comps.length);
    for (const denom of comps) {
      const promo = promos > 0 ? this.rollDropDef() : null;
      if (promo) promos--;
      this.spawnTrayChip(denom, this.topCenter(), promo);
    }
  }

  /** One forced promo def — the guaranteed mint's roll (the family and tier roll normally); null when drops are disabled at this table. */
  private rollDropDef(): PromoDef | null {
    const gate = this.deps.resolveDrop?.(1, this.inv.promoCount()); // the cap counts every owned promo, all places (Addendum 163)
    return gate?.chip ?? null;
  }

  /** The boot ceremony: the stale promo key dies (session state, never saved), the saved slots restage (the amounts' cage fill), then the buy-in rain — every buy-in is fresh (ruled 2026-11-07). */
  boot(bankroll: number): void {
    try {
      localStorage.removeItem(PROMO_STORE_KEY);
    } catch {
      // absent — nothing to clean
    }
    this.loadSlots();
    this.seed(bankroll);
  }

  // --- the promo shelf (S4): one-chip stacks riding the saved-bet bays' tops, never stacked with plain chips ---

  /** The shelf's one-chip stacks, in held order. */
  private shelfStacks(): ChipStack[] {
    return this.stacks.filter((s) => s.zone === "shelf" && !s.empty);
  }

  /** The held promos for the builder's line: the chip's token, identity, tier, face, and law — shelf and parked, one entry per chip (E6, ruled 2026-11-10). */
  heldPromos(): { token: number; id: string; name: string; tier: string; denom: number; describe: string }[] {
    return this.heldPromoStacks().flatMap((stack) =>
      stack.chips
        .map((chip) => ({ chip, def: this.chipPromo(chip) }))
        .filter((entry): entry is { chip: Chip; def: PromoDef } => entry.def !== undefined)
        .map(({ chip, def }) => ({
          token: chip.invId,
          id: def.id,
          name: def.name,
          tier: def.tier,
          denom: chip.denom,
          describe: def.describe,
        })),
    );
  }

  /** The shelf band's seats — the promo rail's left-side magazine: the band between the count HUD and the credit roll's territory, seats filling top-down (the 2026-12-22 ruling; the bays' top band this supersedes lives in git). */
  private shelfSeats(): ShelfSeat[] {
    const g = this.geom();
    const seats = promoRailSeats(this.promoRailBand(), g.r, this.shelfStacks().length);
    return seats.map((s) => ({ x: s.x, y: s.y, top: s.y - g.r - g.band - g.h / 2 }));
  }

  /** The promo rail's band: the left rail between the count HUD's floor and the credit roll's topmost line — the transient credit overlap is accepted (the credits out-depth every chip). */
  private promoRailBand(): { x: number; y: number; w: number; h: number } {
    const l = this.deps.layout();
    const g = this.geom();
    const size = l.metrics.textSize;
    const top = l.countHud.y + l.countHud.h + g.r * 0.5;
    const bottom = l.controls.y - size * 0.5 - 4 * size * 1.3 - g.r * 0.5;
    return { x: l.safe.x, y: top, w: g.r * 6, h: Math.max(g.r * 2, bottom - top) };
  }

  /** Seat the shelf: the promos ride the left rail's magazine, one chip per seat — never inside the rack band (the 2026-12-22 ruling). */
  private placeShelf(): void {
    const seats = this.shelfSeats();
    this.shelfStacks().forEach((stack, i) => {
      const seat = seats[i];
      if (!seat) return;
      stack.setBase(seat.x, seat.y);
    });
    for (const stack of this.shelfStacks()) stack.sync();
  }

  /** The crown law: a minted promo rides its payout stack's top seat, aura up, whatever its face (ruled 2026-11-10). */
  private crownPromos(stack: ChipStack): void {
    if (!stack.chips.some((c) => this.chipPromo(c))) return;
    stack.chips = [...stack.chips.filter((c) => !this.chipPromo(c)), ...stack.chips.filter((c) => this.chipPromo(c))];
  }

  /** The shelf's next open seat: the rail seats for the shelf's own count plus the arriving chip — parked promos never inflate the index, so a real arrival never falls back to top center (nit 24, 2026-12-22: the old held-count index overshot whenever a promo was parked and the flight aimed at the screen's top). */
  private nextShelfSeat(): { x: number; y: number } {
    const g = this.geom();
    const seats = promoRailSeats(this.promoRailBand(), g.r, this.shelfStacks().length + 1);
    return seats[this.shelfStacks().length] ?? this.topCenter();
  }

  /** The crown's promos fly home, one after another — spliced out whole so the sweep walks the plain remainder on the same beat (the flight is the highlight, ruled 2026-11-10; the beat is the sweep's, 2026-12-23). */
  private flyPromosHome(stack: ChipStack): void {
    const promos = stack.chips.filter((c) => this.chipPromo(c));
    if (promos.length === 0) return;
    stack.chips = stack.chips.filter((c) => !this.chipPromo(c));
    stack.sync();
    void (async () => {
      for (const chip of promos) {
        const seat = this.nextShelfSeat();
        await new Promise<void>((resolve) => {
          this.deps.scene.tweens.add({
            targets: chip.img,
            x: seat.x,
            y: seat.y,
            duration: CHIPS.flyMs,
            ease: "Cubic.easeInOut",
            onComplete: () => resolve(),
          });
        });
        this.deps.sfx.play("chip-place");
        this.addToShelf([chip]); // the seat re-syncs — the shelf's held count grows (E6)
      }
    })();
  }

  /** A drag comes home: the promos to the shelf, the plain to the rack — a refusal never strands money (ruled 2026-11-10). */
  private homeDrag(drag: ChipStack): void {
    const chips = drag.takeAll();
    this.retire(drag);
    const promos = chips.filter((c) => !!this.chipPromo(c));
    const plain = chips.filter((c) => !this.chipPromo(c));
    if (promos.length > 0) this.addToShelf(promos);
    for (const c of plain) this.absorbChipIntoTray(c);
  }

  /** Promos come home: one-chip shelf stacks, the place moves, the memory saves (S4). */
  private addToShelf(chips: Chip[]): void {
    for (const chip of chips) {
      this.inv.move(chip.invId, { kind: "shelf" });
      const stack = this.newStack("shelf", 0, 0);
      stack.addChips([chip]);
      this.syncStack(stack);
    }
    this.placeShelf();
    this.notifyRack(); // the rack's money changed — the play bar's legality follows
  }

  /** Every staked promo, per line in stake order plus the table's field — the driver's door reads it at round start (S5). */
  stakedPromos(): { lines: PromoChip[][]; field: PromoChip[]; lostLastHand: boolean } {
    const lines: PromoChip[][] = [];
    const field: PromoChip[] = [];
    for (const stack of this.betStacks()) {
      const line = stack.line ?? 0;
      lines[line] = lines[line] ?? [];
      for (const chip of stack.chips) {
        const def = this.chipPromo(chip);
        if (!def) continue;
        lines[line]!.push({ denom: chip.denom, id: def.id });
        field.push({ denom: chip.denom, id: def.id });
      }
    }
    // the scam rider's law (ruled 2026-11-10): only a scam PHYSICALLY IN the hedge rides the odds — unfitted scams grant nothing
    for (const stack of this.insuranceStacks()) {
      for (const chip of stack.chips) {
        const def = this.chipPromo(chip);
        if (def?.base === "insurance-scam") field.push({ denom: chip.denom, id: def.id });
      }
    }
    return { lines, field, lostLastHand: this.lastMainLost };
  }

  /** Ghost's trigger — the previous round's main line lost (session memory, E6a). */
  private lastMainLost = false;
  /** the frame-'em reminder's consecutive-hands counter (S4) */
  private frameCount = 0;
  /** the round's stake latch — a promo stood on the circle when the cards started (the frame-'em read, ruled 2026-11-10) */
  private stakedThisRound = false;

  /** TEMP (probe-side): the shelf chips' anchors and names — the drag probe aims by them; ditched at the arc's close. */
  shelfPositions(): { x: number; y: number; name: string; denom: number }[] {
    return this.shelfStacks().map((s) => {
      const chip = s.chips[s.chips.length - 1];
      const def = this.chipPromo(chip);
      return { x: s.baseX, y: s.baseY, name: def?.name ?? "", denom: chip.denom };
    });
  }

  /** TEMP (probe-side): the collection spot's census — stacks, ledger chips, and live chip sprites in the bear's neighborhood; the ghost law reads sprites ≡ chips. Ditched at the arc's close. */
  collectionCensus(): { stacks: number; chips: number; sprites: number; value: number } {
    const stacks = this.stacks.filter((s) => s.zone === "collection");
    const c = this.deps.layout().collection;
    const inZone = (img: Phaser.GameObjects.Image): boolean =>
      img.active &&
      (img.texture?.key ?? "").startsWith("bjchip") &&
      Math.abs(img.x - (c.x + c.w / 2)) < c.w * 1.5 &&
      Math.abs(img.y - (c.y + c.h / 2)) < c.h * 1.5;
    const sprites = (this.deps.scene.children.list as Phaser.GameObjects.Image[]).filter(inZone).length;
    return { stacks: stacks.length, chips: stacks.reduce((n, s) => n + s.chips.length, 0), sprites, value: stacks.reduce((n, s) => n + s.value, 0) };
  }

  /** TEMP (probe-side): the inventory's census by place — the conservation's microscope; ditched at the arc's close. */
  invDump(): { place: string; chips: number; value: number; byDenom: Record<string, number> }[] {
    const groups = new Map<string, { chips: number; value: number; byDenom: Record<string, number> }>();
    for (const chip of this.invDumpRaw()) {
      const key = `${chip.place.kind}${chip.place.line !== undefined ? ":" + chip.place.line : ""}${chip.place.slot !== undefined ? ":" + chip.place.slot : ""}`;
      const g = groups.get(key) ?? { chips: 0, value: 0, byDenom: {} };
      g.chips++;
      g.value += chip.denom;
      const dk = String(chip.denom);
      g.byDenom[dk] = (g.byDenom[dk] ?? 0) + 1;
      groups.set(key, g);
    }
    return [...groups.entries()].map(([place, g]) => ({ place, ...g }));
  }

  /** TEMP (probe-side): the raw records for the census — the inventory is the truth, never the sprites. */
  private invDumpRaw(): { denom: number; place: Place }[] {
    return this.inv.dumpRaw();
  }


  // --- the money view ---

  /** Every chip currently standing in the tray. */
  private trayStacks(): ChipStack[] {
    return this.stacks.filter((s) => s.zone === "tray");
  }

  /** The tray stacks' base points — the e2e namespace's read-only view for layout assertions. */
  trayFootprints(): { x: number; y: number }[] {
    return this.trayStacks().map((s) => ({ x: s.baseX, y: s.baseY }));
  }

  /** Every stack riding the betting circle (mains and double dups). */
  private betStacks(): ChipStack[] {
    return this.stacks.filter((s) => s.zone === "bet");
  }

  /** The single stack parked on a line's betting spot, if one stands. */
  private betStack(line: number): ChipStack | undefined {
    return this.betStacks().find((s) => s.line === line);
  }

  /** The collection circle's stack, when a fee stands drafted (E22). */
  private collectionStack(): ChipStack | undefined {
    return this.stacks.find((s) => s.zone === "collection");
  }

  /** Every winnings stack waiting beside its line's bet. */
  private winningsStacks(): ChipStack[] {
    return this.stacks.filter((s) => s.zone === "winnings");
  }

  /** The tray's total money. */
  trayTotal(): number {
    return sumChips(this.trayStacks().flatMap((s) => s.chips.map((c) => c.denom)));
  }

  /** The money standing on the table — bets plus parked winnings. */
  tableTotal(): number {
    return sumChips([...this.betStacks(), ...this.winningsStacks()].flatMap((s) => s.chips.map((c) => c.denom)));
  }

  // --- stack plumbing ---

  /** The mint law (ruled 2026-11-10): one roll per bet, max one promo per bet. */
  private mintPromo: PromoDef | null = null;

  /** Arm the current mint's budget: one roll (or the guaranteed hit) — the first mint chip consumes it, the overflow declines with the house's line. */
  private beginMint(rate: number, forcePromo = false): void {
    const gate = this.deps.resolveDrop?.(forcePromo ? 1 : rate, this.inv.promoCount()); // the cap counts every owned promo, all places (Addendum 163)
    if (gate?.chip && !gate.declined) {
      this.mintPromo = gate.chip;
      return;
    }
    if (gate?.declined) this.deps.announce(OVERFLOW_LINE);
    this.mintPromo = null;
  }

  /** The armed mint's chip factory: the budgeted promo def lands on the first chip, the rest plain. */
  private factoryWithDrop(denom: number): Chip {
    if (this.mintPromo) {
      const def = this.mintPromo;
      this.mintPromo = null;
      return this.dropChip(denom, def);
    }
    return this.factory(denom);
  }

  /** Create one registered chip sprite through the kit door; the ledger mints its twin; pieces bake silver; a pixel deck routes to the pixel pngs; a promo identity rides with its tier aura. */
  private factory(denom: number, promo?: { id: PromoId }): Chip {
    const rec = this.inv.spawn(denom, HELD, promo);
    return this.spriteChip(denom, promo, rec.id);
  }

  /** Rehydrate one chip sprite for an existing ledger record — the rewind's restore mints sprites, never records (the standing-window rework). */
  private spriteChip(denom: number, promo: { id: PromoId } | undefined, invId: number): Chip {
    const id = `chip-${++this.seq}`;
    const piece = isPiece(denom);
    const px = this.deps.pixelChips?.() ?? false;
    if (piece) {
      if (!px) bakeHalf(this.deps.scene, "heads"); // the pixel halves preload under their px keys
    } else if (!px) {
      bakeChip(this.deps.scene, denom);
    }
    const key = piece ? (px ? pxHalfKey("heads") : halfKey("heads")) : (px ? pxChipKey(denom) : chipKey(denom));
    const img = kitImage(this.deps.scene, key, 0, 0, {
      id,
      sr: piece ? "A fifty-cent piece." : `A ${formatMoney(denom)} chip.`,
    });
    if (promo) this.applyTierAura(img, promo.id);
    return { img, denom, id, invId, ox: 0, oy: 0 };
  }

  /** The felt's full chip state — the rewind's window-open captures it, the rewound restores it (the standing-window rework). */
  snapshotState(): BoardState {
    return {
      inv: this.inv.snapshot(),
      stacks: this.stacks.map((s) => ({
        zone: s.zone,
        line: s.line,
        slot: s.slot,
        homeDenom: s.homeDenom,
        baseX: s.baseX,
        baseY: s.baseY,
        chips: s.chips.map((c) => ({ invId: c.invId, denom: c.denom, promo: this.inv.chipPromo(c.invId) })),
      })),
    };
  }

  /** Rewind the felt to a snapshot — the window's spawns, burns, and moves all undo; the sprites rehydrate from the restored ledger (the standing-window rework). */
  rewindTo(snap: BoardState): void {
    for (const stack of this.stacks) stack.destroyAll(); // the sprites die — the ledger's restore re-lives the records
    this.stacks = [];
    this.inv.restore(snap.inv);
    for (const rec of snap.stacks) {
      const stack = this.newStack(rec.zone, rec.baseX, rec.baseY);
      stack.line = rec.line ?? -1; // the board's own unset-line convention (the felt's probes read it)
      stack.slot = rec.slot; // the bay's number rides the snapshot — without it every bay relayouts onto slot 1 (fixed 2026-12-29)
      stack.homeDenom = rec.homeDenom; // a rack placeholder keeps its cell for its own kind (ruled 2026-11-03)
      stack.addChips(rec.chips.map((rc) => this.spriteChip(rc.denom, rc.promo, rc.invId)));
      stack.sync();
    }
    for (let n = 1; n <= CHIPS.slots.cols * CHIPS.slots.rows; n++) this.refreshBay(n); // the bays' spoken truth follows the restore
  }

  /** The promo identity of a chip — the inventory record is the truth. */
  private chipPromo(chip: Chip): PromoDef | undefined {
    const rec = this.inv.chipPromo(chip.invId);
    return rec ? promoDef(rec.id) : undefined;
  }

  /** The tier aura: a slowly rotating circle of spikes behind a promo chip — copper/silver/gold by rarity, unmistakably alive (ruled 2026-11-07). */
  private applyTierAura(img: Phaser.GameObjects.Image, id: PromoId): void {
    const tier = promoDef(id).tier;
    const color = tier === "common" ? 0xd2691e : tier === "uncommon" ? 0xdcdcdc : 0xffd700;
    const seq = ++this.seq;
    const aura = graphics(this.deps.scene, { id: `promo-aura-${seq}`, sr: "A promo chip's rarity glow.", debug: false });
    const SPIKES = 12;
    let phase = 0;
    const draw = (): void => {
      const rOuter = img.displayWidth * 0.72;
      const rInner = rOuter * 0.78;
      phase += 0.0009; // ~one rotation per 7 seconds at 60fps — slow, felt-visible, never a strobe
      aura.clear();
      aura.fillStyle(color, 0.55);
      aura.lineStyle(1.5, 0x101008, 0.9); // the dark edge keeps every tier legible against the felt
      for (let k = 0; k < SPIKES; k++) {
        const a = phase + (k / SPIKES) * Math.PI * 2;
        const half = Math.PI / SPIKES / 2;
        aura.beginPath();
        aura.moveTo(img.x + Math.cos(a - half) * rInner, img.y + Math.sin(a - half) * rInner);
        aura.lineTo(img.x + Math.cos(a) * rOuter, img.y + Math.sin(a) * rOuter);
        aura.lineTo(img.x + Math.cos(a + half) * rInner, img.y + Math.sin(a + half) * rInner);
        aura.closePath();
        aura.fillPath();
        aura.strokePath();
      }
      aura.setDepth(img.depth - 0.1);
    };
    draw();
    this.deps.scene.events.on("update", draw); // redraw every frame — the aura rides its chip through every re-seat, its spikes always turning
    img.once("destroy", () => {
      this.deps.scene.events.off("update", draw);
      aura.destroy();
    });
  }

  /** Re-skin every live chip to the active chip mode — the universal switch the deck adoption calls. The re-skin is a rebuild with the bake gate re-fired (a chip minted in the other mode has no baked texture yet), because setTexture glitched on staged chips (ruled 2026-11-05). */
  refreshChipArt(): void {
    const px = this.deps.pixelChips?.() ?? false;
    for (const stack of this.stacks) {
      for (const chip of stack.chips) {
        const piece = isPiece(chip.denom);
        if (piece) {
          if (!px) bakeHalf(this.deps.scene, "heads"); // the pixel halves preload under their px keys
        } else if (!px) {
          bakeChip(this.deps.scene, chip.denom); // the bake gate — the operator's bay-6 $25 was minted pixel-side and never vector-baked (ruled 2026-11-05)
        }
        const key = piece ? (px ? pxHalfKey("heads") : halfKey("heads")) : (px ? pxChipKey(chip.denom) : chipKey(chip.denom));
        if (chip.img.texture.key === key) continue;
        // rebuild, never setTexture: the old image dies, the new one carries the live state — the chip's
        // browsed-map entry (chip-<seq>) already exists and survives untouched
        const img = chip.img;
        const fresh = kitImage(this.deps.scene, key, img.x, img.y, {}); // the kit law; registration survives untouched
        fresh.setDisplaySize(img.displayWidth, img.displayHeight);
        fresh.setOrigin(img.originX, img.originY);
        fresh.setDepth(img.depth);
        fresh.setAngle(img.angle);
        fresh.setVisible(img.visible);
        fresh.setName(img.name);
        img.destroy();
        chip.img = fresh;
        const promo = this.chipPromo(chip); // the aura rides the chip's identity, not one image's lifetime — the re-skin's rebuild killed the old glow's listener, so the tier aura re-applies to the fresh art (ruled 2026-11-12)
        if (promo) this.applyTierAura(fresh, promo.id);
      }
      stack.reseat();
    }
  }

  /** Build an empty stack in a zone at a base point. */
  private newStack(zone: StackZone, x: number, y: number): ChipStack {
    const stack = new Stack({
      scene: this.deps.scene,
      geom: () => this.geom(),
      pieceGeom: () => this.halfGeom(),
      factory: (d) => this.factory(d),
    });
    stack.setBase(x, y);
    stack.setZone(zone);
    this.stacks.push(stack);
    return stack;
  }

  /** The half-dollar piece's live geometry — its own dial, smaller and slimmer. */
  private halfGeom(): ChipGeom {
    return halfGeomOfR(this.deps.layout().metrics.chipR * (CHIPS.halfRFrac / CHIPS.rFrac));
  }

  /** Drop a stack object from the board entirely (chips already moved or destroyed). */
  private retire(stack: ChipStack): void {
    this.stacks = this.stacks.filter((s) => s !== stack);
  }

  /** The derived bankroll — every chip everywhere, money at risk included. */
  bankroll(): number {
    return this.inv.bankroll();
  }

  /** The table's live stakes — the felt injects them; the gate and the captions read them fresh. */
  private stakes(): { min: number; max: number; sideMin: number; sideMax: number } {
    return this.deps.stakes();
  }

  /** The funds gate the strategy legs against: doubles, splits, and the hedge draw on the rack AND the saved slots. */
  funds(): { double(): boolean; split(): boolean; insurance(): boolean } {
    // every read is physical — stack models are current; the ledger can lag a flight
    const available = (): number =>
      [...this.moneyStacks(), ...this.slotStacks()].reduce((sum, s) => sum + this.plainValue(s), 0);
    const stake = (): number =>
      sumChips(this.betStacks().filter((s) => s.line === 0).flatMap((s) => s.chips.map((c) => c.denom))); // the line's whole wager — the double's dup stacks count (ruled 2026-11-05)
    return {
      double: () => available() + 1e-9 >= stake(),
      split: () => available() + 1e-9 >= stake(),
      insurance: () => available() + 1e-9 >= stake() / 2,
    };
  }

  /** TEMP (probe-side): the funds gate's live numbers — available and the line's stake; ditched at the arc's close. */
  fundsDebug(): { available: number; stake: number; double: boolean; stacks: { line: number; zone: string; denoms: number[] }[]; dropMints: number } {
    const available = (): number =>
      [...this.moneyStacks(), ...this.slotStacks()].reduce((sum, s) => sum + this.plainValue(s), 0);
    const stake = (): number =>
      sumChips(this.betStacks().filter((s) => s.line === 0).flatMap((s) => s.chips.map((c) => c.denom)));
    return {
      available: available(),
      stake: stake(),
      double: available() + 1e-9 >= stake(),
      stacks: this.betStacks().map((s) => ({ line: s.line ?? -1, zone: s.zone, denoms: s.chips.map((c) => c.denom) })),
      dropMints: this.dropMintCount,
    };
  }

  /** TEMP (probe-side): the drop mints' counter — ditched at the arc's close. */
  private dropMintCount = 0;

  /** The inventory place a stack stands at — zones map one for one. */
  private placeOf(stack: ChipStack): Place {
    if (stack.zone === "tray") return RACK;
    if (stack.zone === "free") return RACK; // a parked coin lies where it lies — still spendable rack money
    if (stack.zone === "slot") return slotPlace(stack.slot);
    if (stack.zone === "bet") return betPlace(stack.line);
    if (stack.zone === "winnings") return winningsPlace(stack.line);
    if (stack.zone === "sidebet") return sideBetPlace(stack.line ?? 0);
    if (stack.zone === "insurance") return INSURANCE;
    if (stack.zone === "collection") return COLLECTION;
    if (stack.zone === "shelf") return { kind: "shelf" }; // the promo shelf — counted money, hand-moved only (S4)
    return HELD;
  }

  /** The glue law: after any stack mutation, the ledger's places follow the physical stacks. */
  private syncStack(stack: ChipStack): void {
    if (stack.zone === "tray" && stack.chips.length > 0) stack.homeDenom = stack.chips[stack.chips.length - 1].denom;
    this.inv.moveAll(stack.chips.map((c) => c.invId), this.placeOf(stack));
    if (stack.zone === "slot") {
      this.refreshBay(stack.slot);
      this.saveSlots();
    }
  }

  /** Burn every chip in a stack out of the ledger, then destroy the sprites. */
  private burnStack(stack: ChipStack): void {
    for (const chip of stack.chips) this.inv.destroy(chip.invId);
    stack.destroyAll();
  }

  /** Tween one chip's offsets home inside its stack; re-seats on landing; resolves when settled. */
  private absorbChip(stack: ChipStack, chip: Chip, delay: number): Promise<void> {
    if (Math.abs(chip.ox) < 0.5 && Math.abs(chip.oy) < 0.5) return Promise.resolve();
    this.settling.add(stack); // the stack refuses grabs until its last chip lands
    return new Promise((resolve) => {
      this.deps.scene.tweens.add({
        targets: chip,
        ox: 0,
        oy: 0,
        duration: CHIPS.flyMs,
        delay,
        ease: "Cubic.easeOut",
        onUpdate: () => stack.sync(),
        onComplete: () => {
          this.settling.delete(stack);
          stack.reseat(); // the composition changed — the pile re-seats, smallest on top
          resolve();
        },
      });
    });
  }

  /** Stacks with chips still mid-flight — grabs against them are refused, not raced. */
  private settling = new Set<ChipStack>();
  /** The bays' in-flight restage ceremonies — a slot press on a mid-restage bay chains onto its settle instead of flying the half-colored fill (ruled 2026-11-13). */
  private baySettling = new Map<number, Promise<unknown>>();

  /** Move live chips into a stack, animating each from its current sprite position; `seat` finalizes a bet-zone target's base first, so the flight lands at its final seat. */
  private absorbInto(target: ChipStack, chips: Chip[], clink = true, seat = false): Promise<void> {
    const posns = chips.map((c) => ({ x: c.img.x, y: c.img.y }));
    const room = Math.max(0, CHIPS.maxStack - target.count);
    const keep = chips.slice(0, room);
    const spill = chips.slice(room);
    target.addChips(keep);
    this.syncStack(target); // the glue law at every mutation — the ledger never lags the model
    if (seat) this.seatBet(target); // the seat-before-flight law: the base finalizes before the offsets compute, so the tween's destination IS the final seat (ruled 2026-11-13)
    const g = this.geom();
    const jobs: Promise<void>[] = [];
    for (const [i, chip] of keep.entries()) {
      const slotIdx = target.chips.indexOf(chip);
      const from = posns[i] as { x: number; y: number };
      chip.ox = from.x - target.baseX;
      chip.oy = from.y - (target.baseY + slotRel(slotIdx, g));
      jobs.push(this.absorbChip(target, chip, i * CHIPS.stagger));
      if (clink) this.deps.scene.time.delayedCall(i * CHIPS.stagger, () => this.deps.sfx.play("chip-place"));
    }
    if (spill.length > 0) {
      // a bay holds one stack — its overflow goes home to the rack instead of founding a sibling
      const spot = this.freeSpotBeside(target);
      const sib = this.newStack(target.zone === "slot" ? "tray" : target.zone, spot.x, spot.y);
      sib.line = target.line;
      sib.slot = -1;
      for (const [i, chip] of spill.entries()) {
        const from = posns[room + i] as { x: number; y: number };
        sib.addChips([chip]);
        chip.ox = from.x - sib.baseX;
        chip.oy = from.y - (sib.baseY + slotRel(i, g));
        jobs.push(this.absorbChip(sib, chip, i * CHIPS.stagger));
      }
      this.syncStack(sib);
      sib.sync();
    }
    this.syncStack(target);
    target.sync();
    return Promise.all(jobs).then(() => target.sync());
  }

  // --- the tray's ground ---

  /** The tray's solver inputs: its rect and the keep-out line — the bay band's floor (the promo rail left the tray's ceiling: the 2026-12-22 ruling). */
  private trayArea(): { area: RackArea; keepOutBelow: number } {
    const t = this.deps.layout().chipTray;
    const bays = this.slotBays();
    const bayTop = bays.length > 0 ? Math.min(...bays.map((b) => b.y)) : t.y + t.h;
    return {
      area: { x: t.x, y: t.y, w: t.w, h: t.h },
      keepOutBelow: bayTop,
    };
  }

  /** Every footprint standing in the tray — the solver's reservation set. Placeholders hold their ground; `exclude`'s own cell stays taken so a re-solve never re-places onto it. */
  private trayReservations(exclude?: ChipStack): Reservation[] {
    const t = this.deps.layout().chipTray;
    const g = this.geom();
    const out: Reservation[] = [];
    for (const s of this.stacks) {
      if (s === exclude || s.zone === "drag" || s.zone === "slot") continue;
      if (s.empty && s.zone !== "tray") continue;
      const inTray =
        s.baseX >= t.x && s.baseX <= t.x + t.w && s.baseY >= t.y && s.baseY <= t.y + t.h;
      if (inTray) out.push({ x: s.baseX, y: s.baseY, r: g.r });
    }
    if (exclude) out.push({ x: exclude.baseX, y: exclude.baseY, r: g.r });
    return out;
  }

  /** The tightest free ground in the tray, or the nearest free ground to `near`, or null when the rack stands full. */
  private findTraySpot(exclude?: ChipStack, near?: { x: number; y: number }, scan?: "row" | "column"): { x: number; y: number } | null {
    const { area, keepOutBelow } = this.trayArea();
    return findFreeSpot(area, this.trayReservations(exclude), this.geom().r, { keepOutBelow, near, scan });
  }

  /** The first clear ground for a spill pile — the solver's tightest free spot, never overlapping. */
  private freeSpotBeside(from: ChipStack): { x: number; y: number } {
    return this.findTraySpot(from) ?? { x: from.baseX + this.geom().r * 2.6, y: from.baseY };
  }

  /** Where each denomination's stack stands — the homecoming law: chips return to their own ground, even after their stack retired (ruled 2026-11-03). */
  private trayHomes = new Map<number, { x: number; y: number }>();

  /** The tray stack whose top chip matches the denomination and has room — a partial stack first, then the denomination's empty placeholder, then its remembered cell, then the tightest free ground. */
  private trayTargetFor(denom: number): ChipStack {
    const like = this.trayStacks().find((s) => {
      const top = s.chips[s.chips.length - 1];
      return top !== undefined && sameMoney(top.denom, denom) && s.count < CHIPS.maxStack;
    });
    if (like) {
      this.trayHomes.set(denom, { x: like.baseX, y: like.baseY });
      return like;
    }
    // the homecoming law, tier one: an emptied rack stack stands as its denomination's placeholder — refill it in place
    const placeholder = this.trayStacks().find((s) => s.count === 0 && s.homeDenom === denom);
    if (placeholder) return placeholder;
    const t = this.deps.layout().chipTray;
    const g = this.geom();
    const reserved = this.trayReservations();
    // the homecoming law, tier two: the denomination's remembered cell, if the ground is still clear
    const home = this.trayHomes.get(denom);
    if (
      home &&
      home.x >= t.x + g.r &&
      home.x <= t.x + t.w - g.r &&
      home.y >= t.y + g.r * 0.6 &&
      home.y <= t.y + t.h - g.r * 0.4 &&
      reserved.every((s) => Math.hypot(s.x - home.x, s.y - home.y) >= g.r * 2.15)
    ) {
      const stack = this.newStack("tray", home.x, home.y);
      stack.homeDenom = denom;
      return stack;
    }
    const spot = this.findTraySpot(undefined, undefined, "column"); // founding reads column-major — the magazine fills down before it widens (ruled 2026-11-23)
    // a full rack lands its last stack mid-tray — the rails' clamp law takes it from there
    const p = spot ?? { x: t.x + t.w / 2, y: t.y + g.r };
    this.trayHomes.set(denom, p); // the founding cell is the home
    const stack = this.newStack("tray", p.x, p.y);
    stack.homeDenom = denom;
    return stack;
  }

  /** Spawn one fresh chip of a denomination, flying in from a point, auto-stacked; a promo def mints the gift chip. */
  private spawnTrayChip(denom: number, from: { x: number; y: number }, promo?: PromoDef | null): void {
    const chip = promo ? this.dropChip(denom, promo) : this.factory(denom);
    chip.img.setPosition(from.x, from.y);
    this.absorbChipIntoTray(chip);
    this.deps.sfx.play("chip-place");
  }

  /** The gift chip's factory: the promo face on a plain-denom body, announced at the slide. */
  private dropChip(denom: number, def: PromoDef): Chip {
    this.dropMintCount++;
    const chip = this.factory(denom, { id: def.id });
    this.deps.announce(`The dealer slides you a ${def.name} — a ${formatMoney(denom)} chip with a gift inside.`);
    return chip;
  }

  /** Fold one live chip into the tray: like denominations stack, others slot fresh. */
  private absorbChipIntoTray(chip: Chip): void {
    if (this.chipPromo(chip)) {
      this.addToShelf([chip]); // a promo never joins a plain stack — it comes home to the shelf (ruled 2026-11-07)
      return;
    }
    const target = this.trayTargetFor(chip.denom);
    const pos = { x: chip.img.x, y: chip.img.y };
    target.addChips([chip]);
    const g = this.geom();
    chip.ox = pos.x - target.baseX;
    chip.oy = pos.y - (target.baseY + slotRel(target.count - 1, g));
    this.syncStack(target);
    target.sync();
    void this.absorbChip(target, chip, 0);
    this.notifyRack();
  }

  /** Fold many live chips back into the tray (sweeps, cancels, winnings home). */
  private absorbChipsIntoTray(chips: Chip[]): void {
    for (const chip of chips) this.absorbChipIntoTray(chip);
  }

  /** The stationary rack: clamp every stack inside the rails and move nothing else — chips move only when the player moves them (ruled 2026-11-03). */
  private restackTray(): void {
    const t = this.deps.layout().chipTray;
    const g = this.geom();
    // the re-solve law (ruled 2026-11-23): a resize re-solves every standing footprint for
    // clearance — nearest-first so each stack moves the minimum — where the old clamp left
    // overlapped piles at shrunken aspects
    const stacks = [...this.trayStacks()].sort((a, b) => a.baseY - b.baseY || a.baseX - b.baseX);
    for (const stack of stacks) {
      const near = { x: stack.baseX, y: stack.baseY };
      const spot = this.findTraySpot(stack, near) ?? { x: stack.baseX, y: stack.baseY };
      const x = Math.max(t.x + g.r, Math.min(t.x + t.w - g.r, spot.x));
      const y = Math.max(t.y + g.r * 0.6, Math.min(t.y + t.h - g.r * 0.4, spot.y));
      if (x !== stack.baseX || y !== stack.baseY) stack.setBase(x, y);
      if (stack.homeDenom !== undefined) this.trayHomes.set(stack.homeDenom, { x: stack.baseX, y: stack.baseY });
    }
  }

  /** The parked piles' rails: a free stack keeps its exact base — clamped into the safe rect only when a resize pushed it off the felt (ruled 2026-11-23). */
  private rehomeFree(): void {
    const l = this.deps.layout();
    const g = this.geom();
    for (const stack of this.stacks) {
      if (stack.zone !== "free" || stack.empty) continue;
      const x = Math.max(l.safe.x + g.r, Math.min(l.safe.x + l.safe.w - g.r, stack.baseX));
      const y = Math.max(l.safe.y + g.r, Math.min(l.safe.y + l.safe.h - g.r, stack.baseY));
      if (x !== stack.baseX || y !== stack.baseY) stack.setBase(x, y);
    }
  }

  // --- the anchors ---

  /** The betting circle's center for one line — the stack base anchor. */
  private betAnchor(line: number): { x: number; y: number } {
    const l = this.deps.layout();
    const spots = l.betSpots;
    const spot = spots[Math.min(line, spots.length - 1)] ?? spots[0];
    if (!spot) return { x: l.player.x + l.player.w / 2, y: l.player.y + l.player.h };
    return { x: spot.x + spot.w / 2, y: spot.y + spot.h / 2 };
  }

  /** The left-side parking slot for the next payout: walk left from the anchor, skipping occupied ground. */
  private payoutSlot(line: number): { x: number; y: number } {
    const a = this.betAnchor(line);
    const g = this.geom();
    const step = g.r * 2.6;
    const occupied = (x: number): boolean =>
      this.stacks.some((s) => s.zone !== "drag" && !s.empty && Math.abs(s.baseX - x) < g.r * 1.2);
    let x = a.x - step;
    let guard = 0;
    while (guard++ < 24 && occupied(x)) x -= step;
    return { x, y: a.y };
  }

  /** The insurance hedge's home: one stack-width to the circle's right. */
  /** The hedge's home: on the insurance line's curve, above the hand it insures. */
  private insuranceAnchor(): { x: number; y: number } {
    const l = this.deps.layout();
    const slot = l.lineSlots[0];
    const x = slot ? slot.x + slot.w / 2 : l.insuranceLine.x + l.insuranceLine.w / 2;
    return { x, y: insuranceLineY(l.insuranceLine, x) };
  }

  /** Every hedge stack standing at the insurance anchor. */
  private insuranceStacks(): ChipStack[] {
    return this.stacks.filter((s) => s.zone === "insurance");
  }

  /** The round's umbrella state: an insurance win nets the main out — it never flies (ruled 2026-11-10). */
  private insuredWon = false;
  /** Even money paid flat at stake time — the natural's settle nets to main-home (ruled 2026-11-10). */
  private evenMoneyPaid = false;

  /** The screen's top-center doorway — payouts arrive, losses leave. */
  private topCenter(): { x: number; y: number } {
    const l = this.deps.layout();
    return { x: l.width / 2, y: -this.geom().h - 30 };
  }

  // --- drag host ---

  /** The double-click window: a second stack hit nearby inside 400ms is a color-up, not a grab. */
  private lastClick?: { x: number; y: number; t: number };
  /** doubles per line this round — the wager block's width driver (ruled 2026-10-30) */
  private lineDoubles = new Map<number, number>();
  /** the chip ceremonies' serialization chain — the stake paths await it before they touch money (the $300 law) */
  private ceremony: Promise<void> = Promise.resolve();
  /** the live white glow copies — one per chip of the hovered target, directly beneath its original (ruled 2026-10-30) */
  private glowCopies: Phaser.GameObjects.Image[] = [];
  /** the glow's current target: stack, mode (chip/pile), and chip count (ruled 2026-10-30) */
  private glowTarget?: { stack: ChipStack; mode: "chip" | "pile"; len: number };
  /** the static hover outline: one Graphics, born on hover, destroyed on leave (nit 9, 2026-12-22) */
  private staticOutline?: Phaser.GameObjects.Graphics;
  private staticOutlineId?: string;
  /** the mouse's live position — the only hover source (touch never glows); the frame tick reads it (ruled 2026-11-13) */
  private hoverAt?: { x: number; y: number };

  /** Resolve a grab at a world point into a held stack, or null — pure: the tap's context actions live in tapAt (ruled 2026-11-03). */
  private tryGrab(px: number, py: number): DragHandle | null {
    const picked = this.pickStack(px, py);
    if (!picked) return null;
    // mid-hand: the tray, the bays, parked winnings, and loose coins fidget freely — the at-risk money freezes
    if (!this.grabbableZone(picked.zone)) return null;
    // a settling stack refuses the grab: its chips are mid-flight home, and a tap mid-sort
    // must never freeze one in the air (the mobile law, 2026-11-03)
    if (this.settling.has(picked)) return null;
    hapticTick(); // the grab's tick — the hand knows the pile is held
    const drag = this.newStack("drag", picked.baseX, picked.baseY);
    if (picked.hitTopFace(px, py) && picked.count > 1) {
      const chip = picked.takeTop();
      if (!chip) {
        this.retire(drag);
        return null;
      }
      const g = this.geom();
      drag.setBase(chip.img.x, chip.img.y - slotRel(0, g));
      drag.addChips([chip]);
    } else {
      drag.addChips(picked.takeAll());
      this.retire(picked);
    }
    this.syncStack(drag);
    this.syncStack(picked);
    drag.sync();
    return {
      stack: drag,
      offX: px - drag.baseX,
      offY: py - drag.baseY,
      downX: px,
      downY: py,
      originX: drag.baseX,
      originY: drag.baseY,
    };
  }

  /** The tap law: a quick tap acts — a bay or its stack bets the saved slot, a rack stack riffles, a lone piece flips, a bare circle opens the builder; a double-tap colors a rack stack up (ruled 2026-11-03). */
  tapAt(px: number, py: number): void {
    const picked = this.pickStack(px, py);
    if (this.roundLocked) {
      // the mid-hand law (ruled 2026-11-10): the rack's color-up stays live while the cards play — every other tap stands down
      if (!picked || (picked.zone !== "tray" && picked.zone !== "free") || picked.count < 2 || this.settling.has(picked)) return;
      const now = performance.now();
      const dbl =
        this.lastClick !== undefined &&
        now - this.lastClick.t < 400 &&
        Math.hypot(px - this.lastClick.x, py - this.lastClick.y) <= this.geom().r;
      this.lastClick = { x: px, y: py, t: now };
      if (!dbl) return;
      this.clearGlow();
      void this.colorUpStack(picked);
      return;
    }
    if (picked) {
      if (!this.grabbableZone(picked.zone)) return;
      if (this.settling.has(picked)) return;
      const now = performance.now();
      const dbl =
        this.lastClick !== undefined &&
        now - this.lastClick.t < 400 &&
        Math.hypot(px - this.lastClick.x, py - this.lastClick.y) <= this.geom().r;
      this.lastClick = { x: px, y: py, t: now };
      if (dbl && picked.zone === "tray" && picked.count >= 2) {
        this.clearGlow(); // the color-up swaps the chips — the old silhouettes die with them (ruled 2026-10-30)
        void this.colorUpStack(picked); // the frame tick rebuilds the glow over the new denominations (ruled 2026-11-13)
        return;
      }
      if (picked.zone === "slot") {
        this.betFromSlot(picked.slot); // a tap on the bay bets the saved slot
        return;
      }
      if ((picked.zone === "tray" || picked.zone === "free") && picked.count >= 2) {
        void riffleStack({ scene: this.deps.scene, sfx: this.deps.sfx }, picked); // a tap riffles the stack
        return;
      }
      const top = picked.chips[picked.chips.length - 1];
      if (top && isPiece(top.denom) && picked.count === 1) {
        this.flipPiece(picked, picked.baseX, picked.baseY); // a lone piece taps to its flip
      }
      return;
    }
    const bay = this.bayAt(px, py);
    if (bay !== undefined) {
      this.betFromSlot(bay);
      return;
    }
    const tapped = this.stakeTargetAt(px, py);
    if (tapped !== undefined) {
      // the no-drag door: a clean tap builds with buttons — the circle and the ears share it (WCAG 2.5.7)
      if (tapped === "bet") this.deps.announce("The betting circle — opening the bet builder.");
      else this.deps.announce(`The ${tapped === 0 ? "left" : "right"} side spot — opening the bet builder.`);
      this.deps.onWagerPrompt?.(tapped === "bet" ? { kind: "bet" } : { kind: "side", spot: tapped });
    }
  }

  /** The stack under a point, nearest-center first — the one grab and break share. */
  private pickStack(px: number, py: number): ChipStack | undefined {
    let best: ChipStack | undefined;
    let bestDist = Number.POSITIVE_INFINITY;
    for (const stack of this.stacks) {
      if (stack.zone === "drag" || stack.empty) continue;
      if (!stack.hitBody(px, py)) continue;
      const b = stack.bounds();
      const d = Math.hypot(px - (b.x + b.w / 2), py - (b.y + b.h / 2));
      if (d < bestDist) {
        best = stack;
        bestDist = d;
      }
    }
    return best;
  }

  /** True when a chip stack sits under the point — the cut flow's press discriminator. */
  hitTest(px: number, py: number): boolean {
    return this.pickStack(px, py) !== undefined;
  }

  /** Right-click: break the picked stack's top chip into its best smaller change. */
  breakAt(px: number, py: number): void {
    const stack = this.pickStack(px, py);
    const top = stack?.chips[stack.chips.length - 1];
    if (!stack || !top) return;
    // mid-hand: the at-risk money freezes — only the rack, the bays, parked winnings, and loose coins break
    if (this.roundLocked && stack.zone !== "tray" && stack.zone !== "slot" && stack.zone !== "winnings" && stack.zone !== "free") return;
    if (!breaksEvenly(top.denom)) {
      this.deps.announce("No change for the half-dollar piece.");
      return;
    }
    const denom = top.denom;
    const pos = { x: top.img.x, y: top.img.y };
    const taken = stack.takeTop();
    if (!taken) return;
    if (stack.zone === "slot" && stack.slot !== undefined) this.rememberSlot(stack.slot); // a hand-broken bay — memory follows
    this.inv.destroy(taken.invId);
    kitDestroy(this.deps.scene, taken.img, taken.id);
    const fresh: Chip[] = [];
    for (const v of breakdown(denom, denom)) {
      const chip = this.factory(v);
      chip.img.setPosition(pos.x, pos.y - fresh.length * this.geom().band);
      fresh.push(chip);
    }
    void this.absorbInto(stack, fresh);
    this.deps.sfx.play("chip-colorup");
  }

  /** The stake target under a point: the main circle or an ear, nearest-center wins — one law for the tap door, the drop, and the freeze (ruled 2026-11-07). */
  private stakeTargetAt(px: number, py: number): "bet" | 0 | 1 | undefined {
    const l = this.deps.layout();
    const g = this.geom();
    const candidates: { target: "bet" | 0 | 1; spot: { x: number; y: number; w: number; h: number } | undefined }[] = [
      { target: "bet", spot: l.betSpots[0] },
      { target: 0, spot: l.sideBetSpots[0] },
      { target: 1, spot: l.sideBetSpots[1] },
    ];
    let best: { target: "bet" | 0 | 1; d: number } | undefined;
    for (const { target, spot } of candidates) {
      if (!spot) continue;
      const cx = spot.x + spot.w / 2;
      const cy = spot.y + spot.h / 2;
      const d = Math.hypot(px - cx, py - cy);
      if (d <= spot.w / 2 + g.r && d < (best?.d ?? Number.POSITIVE_INFINITY)) best = { target, d };
    }
    return best?.target;
  }

  /** Resolve a drop: the click flips a piece, the zones own everything else. */
  dropDrag(handle: DragHandle, px: number, py: number): void {
    const drag = handle.stack;
    const l = this.deps.layout();
    const g = this.geom();
    hapticTick(); // the drop's tick — the hand knows the pile landed
    // pulling from a bay is a player-authored drain — its memory becomes the post-grab truth
    const originBay = this.bayAt(handle.originX, handle.originY);
    if (originBay !== undefined) this.rememberSlot(originBay);
    // the click law: pointer travel from the press separates a click from a drag —
    // the stack's base chases the pointer, so the base distance can never do this job
    const moved = Math.hypot(px - handle.downX, py - handle.downY);
    const top = drag.chips[drag.chips.length - 1];
    // a clicked piece flips in place — it rises, spins, and lands where chance puts it
    if (moved < CLICK_SLOP && drag.count === 1 && top && isPiece(top.denom) && !this.flippingStacks.has(drag)) {
      drag.setBase(handle.originX, handle.originY);
      this.flipPiece(drag, handle.originX, handle.originY);
      return;
    }
    // a mid-flight click resolves as a normal drop — the second coin is never stranded
    // the stake targets share one drop law: additive, the full flight law, frozen to the
    // tray rail when the round locks — the main circle and the ears are identical (ruled 2026-11-07)
    const dragHasPromo = drag.chips.some((c) => !!this.chipPromo(c)); // promos stake the main circle only, by hand (ruled 2026-11-07)
    const target = this.stakeTargetAt(px, py);
    if (target !== undefined) {
      if (target !== "bet" && dragHasPromo) {
        this.deps.announce("Promos stake the main circle — the side spots take plain chips.");
        this.homeDrag(drag);
        return;
      }
      if (this.roundLocked) {
        this.clampToTray(drag, px, py);
        return;
      }
      const anchor = target === "bet" ? this.betAnchor(0) : this.sideBetAnchor(target);
      const stack =
        target === "bet"
          ? this.betStack(0) ?? this.newStack("bet", anchor.x, anchor.y)
          : this.sideBetStacks().find((s) => s.line === target) ?? this.newStack("sidebet", anchor.x, anchor.y);
      stack.line = target === "bet" ? 0 : target;
      if (stack.count === 0) stack.setBase(anchor.x, anchor.y);
      const chips = drag.takeAll();
      this.retire(drag);
      // the drop's snap law (ruled 2026-11-13): a drag never flies — the release IS the landing; the pile seats at its final slots the same frame
      for (const chip of chips) {
        chip.ox = 0;
        chip.oy = 0;
      }
      stack.addChips(chips); // the sort law re-seats smallest-on-top
      this.syncStack(stack);
      this.seatBet(stack);
      stack.sync();
      this.deps.sfx.play("chip-place");
      const staked = chips.filter((c) => this.chipPromo(c)).map((c) => ({ denom: c.denom, id: this.chipPromo(c)!.id }));
      if (staked.length > 0) this.deps.onPromoStaked?.(staked); // S4's (L): the trigger fires the moment the stake lands
      void this.colorUpStack(stack); // the color-up still rides after the snap (no-op when the shape is already minimal)
      if (target !== "bet") this.deps.announce(`${formatMoney(stack.value)} to the ${target === 0 ? "left" : "right"} side spot.`);
      return;
    }
    const bay = this.bayAt(px, py);
    // staging is rack-family furniture: it follows the same freedoms as the tray, any time
    if (bay !== undefined) {
      if (dragHasPromo) {
        // promos never ride saved slots — the shelf (or a park) is their seat (ruled 2026-11-07)
        this.deps.announce("Promos never ride saved slots — drag a promo onto the circle to stake it.");
        this.clampToTray(drag, px, py);
        return;
      }
      const a = this.slotAnchor(bay);
      const home = this.slotStack(bay) ?? this.newStack("slot", a.x, a.y);
      home.slot = bay;
      if (home.count === 0) home.setBase(a.x, a.y);
      const chips = drag.takeAll();
      this.retire(drag);
      void this.absorbInto(home, chips);
      this.rememberSlot(bay); // a player-authored staging — the memory becomes the bay's truth
      return;
    }
    // the landing law (the chips rewrite, 2026-12-22): one law for the tray column and the bare felt —
    // a drop within reach of a same-family stack merges (the generous on-top radius), a drop on open
    // ground parks exactly where it landed, clamped only to stay on the felt. The mixed-park law holds:
    // a player-made merge is legal — promo chips stack by denomination like any other.
    const family = this.stacks
      .filter((s) => s !== drag && (s.zone === "tray" || s.zone === "free") && !s.empty)
      .map((s) => ({ key: s, x: s.baseX, y: s.baseY, r: g.r }));
    const landing = resolveLanding({ point: { x: px, y: py }, heldR: g.r, candidates: family, clamp: l.safe });
    if (landing.kind === "merge") {
      const chips = drag.takeAll();
      this.retire(drag);
      void this.absorbInto(landing.target, chips);
      return;
    }
    this.parkFree(drag, px, py);
  }

  /** The felt's park: the pile stands exactly where it landed — free rack money, clamped only to stay on the felt (ruled 2026-11-23). */
  private parkFree(drag: ChipStack, px: number, py: number): void {
    const l = this.deps.layout();
    const g = this.geom();
    drag.slot = -1;
    const x = Math.max(l.safe.x + g.r, Math.min(l.safe.x + l.safe.w - g.r, px));
    const y = Math.max(l.safe.y + g.r, Math.min(l.safe.y + l.safe.h - g.r, py));
    drag.setBase(x, y);
    drag.setZone("free");
    drag.reseat(); // the zone adoption is a composition event — the pile re-seats
    this.syncStack(drag);
    drag.sync();
    this.deps.sfx.play("chip-place");
  }

  /** The shortest move back: park a held pile in the tray, solver-aware — the nearest clear cell to the drop, the raw rail clamp as fallback (ruled 2026-11-23). */
  private clampToTray(drag: ChipStack, px: number, py: number): void {
    const tray = this.deps.layout().chipTray;
    const g = this.geom();
    drag.slot = -1;
    const spot = this.findTraySpot(drag, { x: px, y: py }); // the held pile is a drag-zone stack — never its own reservation
    const cx = Math.max(tray.x + g.r, Math.min(tray.x + tray.w - g.r, spot?.x ?? px));
    const cy = Math.max(tray.y + g.r * 0.6, Math.min(tray.y + tray.h - g.r * 0.4, spot?.y ?? py));
    drag.setBase(cx, cy);
    drag.setZone("tray");
    drag.reseat(); // the zone adoption is a composition event — the pile re-seats
    this.syncStack(drag);
    drag.sync();
    this.deps.sfx.play("chip-place");
  }

  /** The flipped coin goes home: its origin bay if the grab started in one, the rack otherwise. */
  private flipPiece(stack: ChipStack, originX: number, originY: number): void {
    this.clearGlow(); // the flipped coin's glow vanishes the instant it flips (ruled 2026-10-30)
    const chip = stack.chips[0];
    if (!chip || this.flippingStacks.has(stack)) return;
    const landHeads = Math.random() < 0.5; // a real flip — the result is chance, never the opposite of the start
    const far = landHeads ? "heads" : "tails";
    const px = this.deps.pixelChips?.() ?? false;
    // both sides bake before the swap — a missing texture once killed the flip forever; pixel decks preload theirs
    if (!px) {
      bakeHalf(this.deps.scene, "heads");
      bakeHalf(this.deps.scene, "tails");
    }
    const g = this.geom();
    const apex = g.r * (5 + Math.random() * 2.5); // the rise: five to seven and a half chip radii
    const dev = (Math.random() - 0.5) * g.r * 1.6; // the landing drift: up to four fifths of a radius either way
    const spins = (Math.random() < 0.5 ? -1 : 1) * 360 * (2 + Math.floor(Math.random() * 2)); // constant spin, either way round
    const flight = 620 + Math.random() * 160;
    const img = chip.img;
    const restScaleY = img.scaleY;
    const restDepth = img.depth;
    img.setDepth(CHIPS.flipDepth); // the flipping coin rides the top band — the old 60 was a fossil from the negative-depth chip era (ruled 2026-11-12)
    this.flippingStacks.add(stack);
    this.deps.sfx.play("half-flip");
    // altitude: quad-out rise, the yoyo's reverse is the accelerating fall — a gravity parabola
    this.deps.scene.tweens.add({
      targets: img,
      y: img.y - apex,
      duration: flight / 2,
      yoyo: true,
      ease: "Quad.easeOut",
      onYoyo: () => img.setTexture(px ? pxHalfKey(far) : halfKey(far)),
    });
    // spin: constant through rise and fall
    this.deps.scene.tweens.add({ targets: img, angle: spins, duration: flight, ease: "Linear" });
    // drift: the coin lands slightly off its slot, and that is where it rests
    this.deps.scene.tweens.add({ targets: img, x: img.x + dev, duration: flight, ease: "Linear" });
    // tumble: edge-on at the apex, full circle on landing
    this.deps.scene.tweens.add({
      targets: img,
      scaleY: restScaleY * 0.3,
      duration: flight / 2,
      yoyo: true,
      ease: "Sine.easeInOut",
      onComplete: () => {
        // the model catches up: the drift is the coin's new resting offset — it parks where it lies
        img.setDepth(restDepth); // back to its band the instant it lands
        chip.ox = dev;
        chip.oy = 0;
        stack.setZone("free");
        stack.sync();
        this.flippingStacks.delete(stack);
      },
    });
  }

  /** The forced release: held chips fold back into the tray's like stacks — money goes home, never vanishes (captioned). Promos return to the shelf, never stacked with plain. */
  private cancelDrag(handle: DragHandle): void {
    const drag = handle.stack;
    const chips = drag.takeAll();
    this.retire(drag);
    const promos = chips.filter((c) => !!this.chipPromo(c));
    const plain = chips.filter((c) => !this.chipPromo(c));
    if (promos.length > 0) this.addToShelf(promos);
    this.absorbChipsIntoTray(plain);
    this.deps.announce(promos.length > 0 ? "Held chips went home — the promos to their shelf, the rest to the rack." : "Held chips went home to the rack.");
  }

  /** Force-release any live drag (the deal button or a lock demands the felt). */
  releaseDrag(): void {
    this.dragger?.cancelActive();
  }

  // --- the deal gate ---

  /** The driver's wager provider: the derived game-over gate, color up, and hand back the stake. */
  prepareDeal(): number | null {
    if (this.inv.gameOver(this.stakes().min)) {
      this.deps.announce("Your bank is under the table minimum — you have busted. Retry level? Yes or No.");
      return null;
    }
    this.releaseDrag();
    const main = this.betStack(0);
    for (const stack of this.betStacks()) {
      if (stack === main) continue;
      const chips = stack.takeAll();
      this.retire(stack);
      this.absorbChipsIntoTray(chips);
    }
    if (!main || main.empty) {
      // the no-drag door: the bet builds with buttons, never a drag requirement (WCAG 2.5.7)
      this.deps.announce("The circle is empty — opening the bet builder.");
      this.deps.onWagerPrompt?.({ kind: "bet" });
      return null;
    }
    if (main.value > this.stakes().max) this.trimBetTo(this.stakes().max);
    const wager = main.value;
    if (wager < this.stakes().min) {
      this.deps.announce(`Table minimum is ${formatMoney(this.stakes().min)}.`);
      this.deps.onBetTooLow?.(); // the mute-proof refusal — the BET TOO LOW stamp at the circle (ruled 2026-11-13)
      return null;
    }
    // the side stakes law (ruled 2026-11-13): the Deal press is the ears' enforcement door — the spot accepts, the gate refuses
    for (const i of [0, 1] as const) {
      const value = this.sideBetValue(i);
      if (value <= 0) continue;
      const stakes = this.stakes();
      if (value < stakes.sideMin - 1e-9 || value > stakes.sideMax + 1e-9) {
        this.deps.announce(`Side bets run ${formatMoney(stakes.sideMin)} to ${formatMoney(stakes.sideMax)} at this table.`);
        this.deps.onBetTooLow?.(this.sideBetAnchor(i), value < stakes.sideMin ? "BET TOO LOW" : "BET TOO HIGH");
        return null;
      }
    }
    void this.colorUpBets();
    void this.colorUpSlots();
    // the deal-gate barrier (ruled 2026-11-10): the color-ups hold the exchange lock — the slot refills compose from the SETTLED rack, never a mid-flight one
    this.exchangeDepth += 1;
    Promise.all([this.colorUpBets(), this.colorUpSlots()]).then(() => {
      this.exchangeDepth -= 1;
      this.notifyRack();
    });
    this.deps.sfx.play("act-bet-lock");
    return wager;
  }

  /** The slots show what will end up in play: every staged slot morphs to its minimal form at the deal gate. */
  private colorUpSlots(): void {
    for (const stack of this.slotStacks()) {
      if (stack.empty) continue;
      void this.colorUpStack(stack);
    }
  }

  /** Over the table maximum: the house trims the bet — plain chips walk home first, every promo stays in play, and the change recomposes the table max around them (nit 25, 2026-12-22; the old top-pop ate the crowning promos first and sidelined them where the refill couldn't reach). */
  private trimBetTo(max: number): void {
    const bet = this.betStack(0);
    if (!bet) return;
    const plan = planTrim(bet.chips.map((c) => ({ denom: c.denom, promo: !!this.chipPromo(c) })), max);
    const popped: Chip[] = [];
    for (const walked of plan.walk) {
      let idx = -1; // the topmost match — the walk reads the pile top-down, per denom
      for (let i = bet.chips.length - 1; i >= 0; i--) {
        if (bet.chips[i]?.denom === walked) {
          idx = i;
          break;
        }
      }
      if (idx < 0) continue;
      popped.push(...bet.chips.splice(idx, 1));
    }
    bet.sync();
    this.absorbChipsIntoTray(popped); // plain to the rack, promos to the shelf — each chip's own homecoming
    const walkedValue = sumChips(plan.walk);
    if (plan.deficit > 0) {
      const refill = this.withdraw(plan.deficit) ?? this.withdraw(Math.min(plan.deficit, walkedValue)); // the walk just went home — the rack can recompose it
      for (const chip of refill ?? []) {
        const pos = { x: chip.img.x, y: chip.img.y };
        bet.addChips([chip]);
        chip.ox = pos.x - bet.baseX;
        chip.oy = pos.y - bet.baseY;
      }
      this.syncStack(bet);
      bet.sync();
      for (const [i, chip] of bet.chips.entries()) void this.absorbChip(bet, chip, i * CHIPS.stagger);
      if (!refill) this.deps.announce(`The rack couldn't make the full maximum — ${formatMoney(bet.value)} stands.`);
    }
    this.deps.announce(`Bet trimmed to the table maximum — ${formatMoney(bet.value)}.`);
    this.deps.sfx.play("chip-place");
  }

  // --- the withdraw solver (with make-change) ---

  /** Pull chips worth exactly the amount — the rack first, then the saved slots fund the shortfall (the auto-draft law). */
  private withdraw(amount: number): Chip[] | null {
    const rack = this.withdrawRack(amount);
    if (rack) return rack;
    const staged = this.slotStacks().reduce((sum, s) => sum + s.value, 0);
    if (staged < amount - 1e-9) return null;
    // the auto-draft: compose across the rack and the bays together (physical, not lagging), breaking as ordered — promo chips never join the pool (ruled 2026-11-10)
    const combined = this.moneyStacks().flatMap((s) => s.chips.filter((c) => !this.chipPromo(c)).map((c) => c.denom));
    for (const s of this.slotStacks()) combined.push(...s.chips.map((c) => c.denom));
    const plan = composeMultiset(breakdown(amount), combined);
    if (!plan) return null;
    for (const v of plan.breaks) {
      const big = this.findSpendable(v);
      if (!big) return null; // unreachable — the plan came from this pool
      this.breakSpendable(big);
    }
    const collected: Chip[] = [];
    for (const d of plan.picks) {
      const chip = this.pullDenom(d) ?? this.pullSlotDenom(d);
      if (!chip) return null; // unreachable — same law
      collected.push(chip);
    }
    return collected.sort((a, b) => b.denom - a.denom);
  }

  /** The rack-only solver — the first leg of the auto-draft. */
  private withdrawRack(amount: number): Chip[] | null {
    // the composer reads the physical rack — stack models are current; the ledger can lag a flight — promo chips never join the pool (ruled 2026-11-10)
    const rack = this.moneyStacks().flatMap((s) => s.chips.filter((c) => !this.chipPromo(c)).map((c) => c.denom));
    const plan = composeMultiset(breakdown(amount), rack);
    if (!plan) return null;
    for (const v of plan.breaks) {
      const chip = this.findSpendable(v);
      if (!chip) return null; // unreachable — the plan came from this pool
      this.breakSpendable(chip); // the break lands wherever the chip stands (ruled 2026-11-03)
    }
    const collected: Chip[] = [];
    for (const d of plan.picks) {
      const chip = this.pullDenom(d);
      if (!chip) return null; // unreachable — the plan came from this rack
      collected.push(chip);
    }
    return collected.sort((a, b) => b.denom - a.denom);
  }

  /** A spendable chip of the denomination — tray, parked pile, or bay. */
  private findSpendable(denom: number): Chip | undefined {
    for (const stack of this.moneyStacks()) {
      const chip = stack.chips.find((c) => !this.chipPromo(c) && sameMoney(c.denom, denom));
      if (chip) return chip;
    }
    return undefined;
  }

  /** Break one spendable chip into its change right where it stood — tray, parked pile, or bay. */
  private breakSpendable(big: Chip): void {
    if (this.chipPromo(big)) return; // a promo never breaks — its face moves only by the cage's doors (ruled 2026-11-10)
    for (const stack of this.moneyStacks()) {
      const idx = stack.chips.findIndex((c) => c === big);
      if (idx < 0) continue;
      stack.chips.splice(idx, 1);
      this.inv.destroy(big.invId);
      kitDestroy(this.deps.scene, big.img, big.id);
      const at = { x: stack.baseX, y: stack.baseY + slotRel(idx, this.geom()) };
      for (const v of breakdown(big.denom, big.denom)) {
        const chip = this.factory(v);
        chip.img.setPosition(at.x, at.y);
        stack.chips.splice(idx, 0, chip);
      }
      stack.reseat(); // the pile sorts itself — lowest on top, right where the break landed
      this.syncStack(stack);
      this.deps.sfx.play("chip-colorup");
      this.notifyRack();
      return;
    }
  }

  /** Pull one chip of a denomination out of a saved bay — the ledger marks it held. */
  private pullSlotDenom(denom: number): Chip | undefined {
    for (const stack of this.slotStacks()) {
      const idx = stack.chips.findIndex((c) => sameMoney(c.denom, denom));
      if (idx < 0) continue;
      const chips = stack.chips.splice(idx, 1);
      stack.sync();
      if (stack.empty && stack.zone !== "tray") this.retire(stack); // an emptied bay's stack object dies; the memory carries its shape
      if (stack.slot !== undefined) this.draftedBays.add(stack.slot); // the double/split's restage beat books the drafted bay
      const chip = chips[0];
      if (!chip) return undefined;
      chip.ox = 0;
      chip.oy = 0;
      this.inv.move(chip.invId, HELD);
      this.notifyRack();
      return chip;
    }
    return undefined;
  }

  /** Pull one chip of a denomination out of the rack's spendable stacks — the ledger marks it held. */
  private pullDenom(denom: number): Chip | undefined {
    for (const stack of this.moneyStacks()) {
      const idx = stack.chips.findIndex((c) => !this.chipPromo(c) && sameMoney(c.denom, denom));
      if (idx < 0) continue;
      const chips = stack.chips.splice(idx, 1);
      stack.sync();
      if (stack.empty && stack.zone !== "tray") this.retire(stack); // an emptied rack stack stands as its denomination's placeholder (ruled 2026-11-03)
      const chip = chips[0];
      if (!chip) return undefined;
      chip.ox = 0;
      chip.oy = 0;
      this.inv.move(chip.invId, HELD);
      this.notifyRack();
      return chip;
    }
    return undefined;
  }

  /** Break one big rack chip into its best change below it, right where it stood — ledger and sprites together. */
  // --- the color-up ceremony ---

  /** Morph one stack to its minimal chips: the old dissolve, the new drop in. */
  private colorUpStack(stack: ChipStack, saved?: readonly number[]): Promise<void> {
    const promoValue = stack.chips.filter((c) => this.chipPromo(c)).reduce((sum, c) => sum + c.denom, 0);
    const target = safeShape(saved, stack.value - promoValue); // the promos keep their faces — the plain colors around them (E6b: the ability rides the chip)
    const plainDenoms = stack.chips.filter((c) => !this.chipPromo(c)).map((c) => c.denom);
    if (sameMultiset(target, plainDenoms)) {
      // the plain portion is already minimal — nothing recomposes, promos or not (the churn's source fix, ruled 2026-11-10)
      if (stack.zone === "slot" && stack.slot !== undefined) this.rememberSlot(stack.slot); // the memory settles to the shape it reached
      return Promise.resolve();
    }
    const scene = this.deps.scene;
    const g = this.geom();
    const old = stack.takeAll(); // everything leaves the stack — the promos re-seat after the mint (the ghost-chip law, Addendum 137)
    const plain = old.filter((c) => !this.chipPromo(c));
    const promos = old.filter((c) => this.chipPromo(c));
    for (const [i, chip] of plain.entries()) {
      this.inv.destroy(chip.invId);
      const homeY = stack.baseY + slotRel(i, g);
      scene.tweens.add({
        targets: chip,
        oy: -30 - i * 3,
        duration: 220,
        delay: i * 24,
        ease: "Quad.easeIn",
        onUpdate: () => chip.img.setPosition(stack.baseX + chip.ox, homeY + chip.oy),
        onComplete: () => kitDestroy(scene, chip.img, chip.id),
      });
    }
    for (const [i, denom] of target.entries()) {
      const chip = this.factory(denom);
      stack.addChips([chip]);
      chip.oy = -(g.r * 3 + i * g.band * 1.6);
      chip.ox = (i % 2 === 0 ? 1 : -1) * g.r * 0.3;
      void this.absorbChip(stack, chip, 120 + i * 70);
      scene.time.delayedCall(120 + i * 70, () => this.deps.sfx.play("chip-place"));
    }
    for (const [i, chip] of promos.entries()) {
      stack.addChips([chip]); // the promos keep their faces and their identity — seated beside the mint
      const pos = { x: chip.img.x, y: chip.img.y };
      chip.ox = pos.x - stack.baseX - i * g.r * 0.5;
      chip.oy = pos.y - stack.baseY - g.r * 1.2 - i * 4;
      void this.absorbChip(stack, chip, 150 + i * 40);
    }
    this.syncStack(stack);
    stack.sync();
    this.deps.sfx.play("chip-colorup");
    return new Promise((resolve) => scene.time.delayedCall(360 + (target.length + promos.length) * 70, () => resolve()));
  }

  /** The universal rule: every stack the player owns converts to its highest value. */
  colorUpTable(): Promise<void> {
    const jobs = [...this.betStacks(), ...this.trayStacks()].map((s) => this.colorUpStack(s));
    return Promise.all(jobs).then(() => this.restackTray());
  }

  /** The deal-time rule: only the chips riding the bet color up — the rack keeps its shape. */
  private colorUpBets(): Promise<void> {
    return Promise.all(this.betStacks().map((s): Promise<void> => this.colorUpStack(s))).then(() => undefined);
  }

  // --- the round flow (the port's calls land here) ---

  /** The resumed round's money lock — the restored stake stands under the round lock, with none of beginRound's sweep and no tape tick (the standing-window rework, 2026-12-29). */
  lockForResumedRound(): void {
    this.roundLocked = true;
  }

  /** A round begins: the money locks as the cards start flying — and the whole felt walks home at this beat: the paid money and the split bets hold through the bet door, never earlier (nit 23, 2026-12-22 — the round-end sweep that flew winnings home the instant a hand settled is gone; all winnings wait for the next hand's start). */
  beginRound(): void {
    this.roundLocked = true;
    this.lineDoubles.clear();
    for (let line = 0; line < 4; line++) this.consolidateHalves(line); // the half-pairing runs at the next hand's start (ruled 2026-10-30)
    // the board clears at the next hand's START — the paid money and the split bets hold through the bet door (ruled 2026-10-30)
    this.sweepFelt(false);
    for (const stack of this.sideBetStacks()) {
      this.flyPromosHome(stack); // a won pay's promos fly to the shelf — the sweep's beat, parity with the winnings (2026-12-23)
      const chips = stack.takeAll(); // the settled side stakes walk home with the rest of the clear (parity with the winnings, nit 23)
      this.retire(stack);
      this.absorbChipsIntoTray(chips);
    }
    this.stakedThisRound = this.stakedPromos().field.some((p) => promoDef(p.id).base !== "insurance-scam"); // the frame-'em latch — a held scam rides the odds but never counts as staking (ruled 2026-11-10)
    this.insuredWon = false;
    this.evenMoneyPaid = false;
  }

  /** The felt's sweeps: insurance, winnings, and the bet blocks fly home — the winnings' promos to the shelf, the rest to the tray; beginRound's clear and the tap's reclaim share one law. */
  private sweepFelt(includeMain: boolean): void {
    const main = this.betStack(0);
    for (const stack of this.insuranceStacks()) {
      const chips = stack.takeAll();
      this.retire(stack);
      this.absorbChipsIntoTray(chips);
    }
    for (const stack of this.winningsStacks()) {
      this.flyPromosHome(stack); // the crown's promos fly to the shelf — the highlight rides the sweep's beat (ruled 2026-11-10; the beat moved from the settle, 2026-12-23)
      const chips = stack.takeAll(); // the plain remainder walks to the tray — one beat, two homes
      this.retire(stack);
      this.absorbChipsIntoTray(chips);
    }
    for (const stack of this.betStacks()) {
      if (!includeMain && stack === main) continue;
      const chips = stack.takeAll();
      this.retire(stack);
      this.absorbChipsIntoTray(chips);
    }
  }

  /** The bankroll tap's reclaim: everything on the felt flies home — never mid-hand, the at-risk stakes stay (ruled 2026-10-30). */
  reclaimFelt(): void {
    if (this.roundLocked) return;
    for (let line = 0; line < 4; line++) this.consolidateHalves(line); // halves pair into wholes before the flight — the tray has no half slot (ruled 2026-10-30)
    this.sweepFelt(true);
    for (const stack of this.sideBetStacks()) {
      const chips = stack.takeAll(); // the unplayed side stakes fly home with the rest of the reclaim (ruled 2026-11-06)
      this.retire(stack);
      this.absorbChipsIntoTray(chips);
    }
    this.restackTray(); // the tray lands consistent on the first tap (ruled 2026-10-30)
  }

  /** The grab law's zone test: the ante never moves by hand; mid-hand only the fidget money moves; between hands everything else does (the hover mirrors it). */
  private grabbableZone(zone: StackZone): boolean {
    if (zone === "collection") return false; // the mandatory fee is the house's pending take — never fidget money (Addendum 163)
    if (!this.roundLocked) return true;
    return zone === "tray" || zone === "slot" || zone === "winnings" || zone === "free";
  }

  /** The pointer's live report: the mouse plants the hover point, a touch clears it — touch never glows (ruled 2026-11-13). The highlight itself moves in the frame tick. */
  hover(px: number, py: number): void {
    if (this.deps.scene.input.activePointer.wasTouch) {
      this.hoverAt = undefined;
      if (this.glowTarget !== undefined) this.clearGlow();
      this.deps.promoTip?.(undefined);
      return;
    }
    this.hoverAt = { x: px, y: py };
  }

  /** The frame tick: highlight exactly what's under the mouse, live — flights, reseats, and relayouts are followed every frame (ruled 2026-11-13). */
  hoverTick(): void {
    if (anyModalOpen()) {
      if (this.glowTarget !== undefined || this.hoverAt !== undefined) {
        this.hoverAt = undefined;
        this.clearGlow();
        this.deps.promoTip?.(undefined);
      }
      this.updateStaticOutline(undefined);
      return;
    }
    if (this.hoverAt === undefined) {
      if (this.glowTarget !== undefined) this.clearGlow();
      this.updateStaticOutline(undefined);
      return;
    }
    const { x, y } = this.hoverAt;
    const picked = this.pickStack(x, y);
    const top = picked?.chips[picked.chips.length - 1];
    const face = !!picked && !!top && picked.hitTopFace(x, y) && picked.count > 1;
    const target = picked && this.grabbableZone(picked.zone) && top
      ? { stack: picked, mode: (face ? "chip" : "pile") as "chip" | "pile", len: face ? 1 : picked.chips.length }
      : undefined;
    const same = this.glowTarget && target && this.glowTarget.stack === target.stack && this.glowTarget.mode === target.mode && this.glowTarget.len === target.len;
    if (!target || !same) this.clearGlow();
    if (target) {
      if (!same) this.buildGlow(target);
      this.glowTarget = target;
      this.followGlow(); // the live law — the copies re-place at their chips' positions, scale, and depth every frame
      this.deps.scene.input.setDefaultCursor("pointer");
      this.updateStaticOutline(undefined); // a chip wears the glow — the static outline stands down
    } else {
      this.deps.scene.input.setDefaultCursor("default");
      this.updateStaticOutline(this.staticTargetAt(x, y)); // no chip under the mouse — the felt's clickables wear the outline (nit 9, 2026-12-22)
    }
    // the promo tooltip rides the same tick — the hovered chip's law speaks (ruled 2026-11-07)
    const hoverTop = picked?.chips[picked.chips.length - 1];
    const hoverDef = hoverTop ? this.chipPromo(hoverTop) : undefined;
    this.deps.promoTip?.(hoverDef ? `${hoverDef.name} (${hoverDef.tier}) — ${hoverDef.describe}` : undefined, x, y);
  }

  /** The glow follows: every copy re-places at its chip's live position, scale, and depth (ruled 2026-11-13). */
  private followGlow(): void {
    if (!this.glowTarget) return;
    const chips = this.glowTarget.mode === "chip" ? [this.glowTarget.stack.chips[this.glowTarget.stack.chips.length - 1]] : this.glowTarget.stack.chips;
    for (const [i, chip] of chips.entries()) {
      const copy = this.glowCopies[i];
      if (!copy || !chip) continue;
      copy.setPosition(chip.img.x, chip.img.y);
      copy.setScale(chip.img.scaleX * 1.08, chip.img.scaleY * 1.08);
      copy.setDepth(chip.img.depth - 0.001);
    }
  }

  /** Destroy every live glow copy — no glow survives a left target (ruled 2026-10-30). */
  private clearGlow(): void {
    for (const img of this.glowCopies) img.destroy();
    this.glowCopies = [];
    this.glowTarget = undefined;
    this.deps.scene.input.setDefaultCursor("default");
  }

  /** The glow: white duplicates of the target's chips, each directly beneath its original, slightly larger (ruled 2026-10-30). */
  private buildGlow(target: { stack: ChipStack; mode: "chip" | "pile"; len: number }): void {
    for (const img of this.glowCopies) img.destroy();
    this.glowCopies = [];
    const chips = target.mode === "chip" ? [target.stack.chips[target.stack.chips.length - 1]] : target.stack.chips;
    for (const chip of chips) {
      if (!chip) continue;
      const copy = kitImage(this.deps.scene, this.whiteKeyFor(chip.img.texture.key), chip.img.x, chip.img.y, { id: "chip-hover-glow", sr: "A white glow under the hovered chip." });
      copy.setScale(chip.img.scaleX * 1.08, chip.img.scaleY * 1.08);
      copy.setDepth(chip.img.depth - 0.001); // directly beneath its original — between it and whatever sits below (ruled 2026-10-30)
      this.glowCopies.push(copy);
    }
  }

  /** The pointer's static target: the stake circles and the saved-slot bays — the outline's geometry (nit 9, 2026-12-22). The ears gate to the painted (configured) spots — an unpainted ear never outlines (nit 11, 2026-12-22). */
  private staticTargetAt(x: number, y: number): { id: string; rect: Rect; round: boolean } | undefined {
    const stake = this.stakeTargetAt(x, y);
    if (stake !== undefined) {
      const l = this.deps.layout();
      if (stake === "bet") {
        const spot = l.betSpots[0];
        if (spot) return { id: "stake-bet", rect: spot, round: true };
      } else {
        const painted = this.deps.activeSideBets?.().length ?? l.sideBetSpots.length;
        const spot = stake < painted ? l.sideBetSpots[stake] : undefined;
        if (spot) return { id: `stake-${stake}`, rect: spot, round: true };
      }
    }
    const bay = this.bayAt(x, y);
    if (bay !== undefined) {
      const rect = this.slotBays()[bay - 1]; // bayAt speaks the slots' one-based numbers — the array is zero-based (nit 16's off-by-one, 2026-12-22)
      if (rect) return { id: `bay-${bay}`, rect, round: false };
    }
    return undefined;
  }

  /** The static outline: one kit Graphics, stroked at the target's rect — born on hover, destroyed the frame the pointer leaves (the aggressive cleanup, nit 9). */
  private updateStaticOutline(t: { id: string; rect: Rect; round: boolean } | undefined): void {
    if (!t) {
      this.staticOutline?.destroy();
      this.staticOutline = undefined;
      this.staticOutlineId = undefined;
      return;
    }
    if (this.staticOutlineId === t.id && this.staticOutline) {
      this.staticOutline.clear();
      this.strokeStatic(this.staticOutline, t);
      return;
    }
    this.staticOutline?.destroy();
    this.staticOutline = graphics(this.deps.scene, { id: `hover outline ${t.id}`, sr: t.round ? "A highlight around the bet spot." : "A highlight around the saved-bet slot." });
    this.staticOutline.setDepth(-5.5); // just under the chips — the pre-sitting-law order preserved (an unset Graphics rides depth 0, above every chip since the bands moved; nit 20, 2026-12-22)
    this.staticOutlineId = t.id;
    this.strokeStatic(this.staticOutline, t);
  }

  /** The outline's stroke: gold, two pixels, ellipse for the circles and rounded rect for the bays. */
  private strokeStatic(g: Phaser.GameObjects.Graphics, t: { id: string; rect: Rect; round: boolean }): void {
    g.lineStyle(2, 0xffd700, 0.9);
    const cx = t.rect.x + t.rect.w / 2;
    const cy = t.rect.y + t.rect.h / 2;
    if (t.round) g.strokeEllipse(cx, cy, t.rect.w + 10, t.rect.h + 10);
    else g.strokeRoundedRect(t.rect.x - 4, t.rect.y - 4, t.rect.w + 8, t.rect.h + 8, 6);
  }

  /** The chip texture's pure-white silhouette — baked once per texture, composited source-in (ruled 2026-10-30). */
  private whiteKeyFor(key: string): string {
    const wk = `white-${key}`;
    if (!this.deps.scene.textures.exists(wk)) {
      const src = this.deps.scene.textures.get(key).getSourceImage() as HTMLImageElement | HTMLCanvasElement;
      const w = "width" in src ? src.width : 64;
      const h = "height" in src ? src.height : 64;
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d")!;
      ctx.drawImage(src as CanvasImageSource, 0, 0);
      ctx.globalCompositeOperation = "source-in";
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, w, h);
      this.deps.scene.textures.addCanvas(wk, canvas);
    }
    return wk;
  }

  /** The player doubles: the wager's clones arrive left of the block — one new stack per prior stack's worth (ruled 2026-10-30). */
  /** Fund a stake: the plain auto-draft first; then whole promos summing exactly; then one covering promo — with the destruction warning (ruled 2026-11-07). */
  private async fundStake(need: number): Promise<Chip[] | null> {
    const plain = this.withdraw(need) ?? this.pullValueLoose(need);
    if (plain && plain.length > 0) return plain;
    const shelf = this.heldPromoStacks().flatMap((s) => s.chips); // the held law: parked promos fund exactly like shelf ones (ruled 2026-11-10)
    const exact = this.exactPromoSubset(shelf, need);
    if (exact && exact.length > 0) {
      const taken = this.takeShelfChips(exact);
      const names = taken.map((c) => this.chipPromo(c)?.name ?? "").filter(Boolean).join(" and ");
      this.deps.announce(`The bet takes your ${names} to cover.`);
      return taken;
    }
    const covering = shelf.find((c) => c.denom + 1e-9 >= need);
    if (covering) {
      const def = this.chipPromo(covering);
      const ok = (await this.deps.askConfirm?.(`Making this bet requires destroying your ${def?.name ?? "promo"} chip, continue?`)) ?? false;
      if (!ok) return null;
      this.sacrificeShelfPromo(covering); // the promo dies into change — the warning was the price
      return this.withdraw(need) ?? this.pullValueLoose(need);
    }
    return null;
  }

  /** The smallest whole-promo subset summing exactly to the need — the cap keeps the search tiny. */
  private exactPromoSubset(chips: Chip[], need: number): Chip[] | null {
    const n = chips.length;
    if (n === 0 || n > 12) return null;
    for (let mask = 1; mask < (1 << n); mask++) {
      let sum = 0;
      const picked: Chip[] = [];
      for (let i = 0; i < n; i++) {
        if (mask & (1 << i)) {
          sum += chips[i]!.denom;
          picked.push(chips[i] as Chip);
        }
      }
      if (Math.abs(sum - need) < 1e-9) return picked;
    }
    return null;
  }

  /** Lift held promo chips off their seats: the emptied stacks retire, the chips move to the caller's hands (ruled 2026-11-10 — the held pool, shelf and parked). */
  private takeShelfChips(chips: Chip[]): Chip[] {
    for (const chip of chips) {
      const stack = this.heldPromoStacks().find((s) => s.chips.includes(chip));
      if (stack) {
        stack.chips.splice(stack.chips.indexOf(chip), 1);
        stack.sync();
        if (stack.empty && stack.zone !== "tray") this.retire(stack); // the emptied seat dies — a mixed park stands
      }
    }
    return chips;
  }

  /** The confirmed sacrifice: one shelf promo dies into plain change at its face — the change lands in the rack (ruled 2026-11-07). */
  private sacrificeShelfPromo(chip: Chip): void {
    this.takeShelfChips([chip]); // the shelf stack retires — nothing dangles
    this.inv.destroy(chip.invId);
    kitDestroy(this.deps.scene, chip.img, chip.id);
    for (const v of breakdown(chip.denom, chip.denom)) this.absorbChipIntoTray(this.factory(v)); // the face becomes plain money
    this.deps.sfx.play("chip-colorup");
    this.notifyRack();
  }

  /** The player doubles: the added stake funds through the cage — the last resort is the shelf (ruled 2026-11-07). */
  /** The double's chip ceremony: the clone mint joins the board's ceremony chain — the driver proceeds at the card's landing while the chips mint behind it (the double's ding law, 2026-12-22); the chain serializes against the stake paths, so no ceremony ever lands a stray chip on the next stake (the $300 law, ruled 2026-11-13). */
  onDouble(line: number): void {
    void (this.ceremony = this.ceremony
      .then(() => this.runDoubleCeremony(line))
      .catch(() => {
        /* a failed ceremony never poisons the chain — the next one proceeds */
      }));
  }

  /** The clone ceremony's body: the double's clones mint, the block re-lays, the bay restages, the echo plays. */
  private async runDoubleCeremony(line: number): Promise<void> {
    const main = this.betStack(line) ?? this.betStack(0);
    if (!main) return;
    const doubles = (this.lineDoubles.get(line) ?? 0) + 1;
    this.lineDoubles.set(line, doubles);
    const added = main.value * 2 ** (doubles - 1);
    const drafted = this.inv.totalAt(RACK) + 1e-9 < added;
    await Promise.all(this.mintClones(main, added, line)); // the clone ceremony completes before the hand proceeds — a late chain landed a stray chip on the next stake (ruled 2026-11-13)
    this.layoutWagerBlock(line);
    this.restageDraftedBays(); // a bay that funded the double restages at once (ruled 2026-11-03)
    if (drafted) this.deps.announce("The saved slot funds the double.");
    this.deps.sfx.play("act-double-echo");
  }

  /** The player splits: the new line's stake stands under its own hand, colored to the main's composition. */
  onSplit(line: number): void {
    const main = this.betStack(0);
    if (!main) return;
    const drafted = this.inv.totalAt(RACK) + 1e-9 < main.value;
    this.buildSideStack(main.value, this.betAnchor(line), line, true, main.chips.map((c) => c.denom));
    this.restageDraftedBays(); // a bay that funded the split restages at once (ruled 2026-11-03)
    if (drafted) this.deps.announce("The saved slot funds the split.");
    this.deps.sfx.play("act-split-zip");
  }

  /** Withdraw a stake and stand it — `seat` re-seats the pile on its line's circle (splits); doubles keep the side anchor. `shape` colors the stake to the donor's composition (ruled 2026-11-05). */
  private async buildSideStack(stake: number, anchor: { x: number; y: number }, line: number, seat: boolean, shape?: readonly number[]): Promise<void> {
    const stack = this.newStack("bet", anchor.x, anchor.y);
    stack.line = line;
    const pulled = (await this.fundStake(stake)) ?? [];
    for (const chip of pulled) {
      const pos = { x: chip.img.x, y: chip.img.y };
      stack.addChips([chip]);
      chip.ox = pos.x - chip.img.x;
      chip.oy = pos.y - chip.img.y;
    }
    this.syncStack(stack);
    if (seat) this.seatBet(stack);
    stack.sync();
    const jobs = stack.chips.map((chip, i) => this.absorbChip(stack, chip, i * CHIPS.stagger));
    void Promise.all(jobs).then(() => this.colorUpStack(stack, shape)); // the pulled value burns and mints the shape — never a loose pile (ruled 2026-11-05)
  }

  /** Mint the double's clones: `added` worth of stake, each stack colored to the bet's exact composition — the cage's fill-then-color law (ruled 2026-10-30; the exchange landed 2026-11-05). */
  private mintClones(donor: ChipStack, added: number, line: number): Promise<void>[] {
    const unit = donor.chips.map((c) => c.denom);
    const units = Math.max(1, Math.round(added / sumChips(unit)));
    // the seat-before-flight law (ruled 2026-11-13): the clones are born empty and placed on the wager
    // grid before any chip is pulled — the flights' destination is the final seat, never the birth corner
    const clones: ChipStack[] = [];
    for (let u = 0; u < units; u++) {
      const stack = this.newStack("bet", 0, 0);
      stack.line = line;
      clones.push(stack);
    }
    this.layoutWagerBlock(line);
    const jobs: Promise<void>[] = [];
    for (const stack of clones) {
      const worth = sumChips(unit);
      const pulled = this.withdraw(worth) ?? this.pullValueLoose(worth) ?? [];
      for (const chip of pulled) {
        const pos = { x: chip.img.x, y: chip.img.y };
        stack.addChips([chip]);
        chip.ox = pos.x - chip.img.x;
        chip.oy = pos.y - chip.img.y;
      }
      this.syncStack(stack);
      this.layoutWagerBlock(line); // the real heights land — the seat law places each pile before its flight
      stack.sync();
      // the clone's color ceremony joins the double's choreography — a fired-and-forgotten chain
      // interleaved the NEXT commit's stake window and landed a stray chip on the line (the $300 repro)
      jobs.push(Promise.all(stack.chips.map((chip, i) => this.absorbChip(stack, chip, i * CHIPS.stagger))).then(() => this.colorUpStack(stack, unit)));
    }
    return jobs;
  }

  /** The wager block's grid: the original bet anchored at the circle — never moving — and the doubles filling leftward in rows (ruled 2026-10-30). */
  private layoutWagerBlock(line: number): void {
    const mains = this.betStacks().filter((s) => s.line === line);
    if (mains.length === 0) return;
    const a = this.betAnchor(line);
    const g = this.geom();
    const pitch = g.r * 2; // sides touching: one chip diameter between stack centers
    const rows = mains.length > 2 ? 2 : 1;
    mains.forEach((s, i) => {
      s.baseX = a.x - Math.floor(i / rows) * pitch;
      s.baseY = a.y + this.seatLift(s.count) - (i % rows) * pitch; // the pile's visual midpoint at the spot (nit 22, 2026-12-22)
      s.sync();
    });
  }

  /** The payout mirror's geometry for one line — the same block law at mint time and at every relayout (ruled 2026-10-30). */
  private layoutPayoutBlock(line: number): void {
    const mains = this.betStacks().filter((s) => s.line === line);
    const wins = this.winningsStacks().filter((s) => s.line === line);
    if (wins.length === 0) return;
    const a = this.betAnchor(line);
    const g = this.geom();
    const pitch = g.r * 2; // sides touching
    const rows = mains.length > 2 ? 2 : 1;
    const cols = Math.ceil(Math.max(1, mains.length) / rows);
    wins.forEach((s, i) => {
      s.setBase(a.x - (cols + Math.floor(i / rows)) * pitch, a.y + this.seatLift(s.count) - (i % rows) * pitch); // the payout block rides the same centered law (nit 22, 2026-12-22)
      s.sync();
    });
  }

  /** The payout mirror: ⌊ratio⌋ clones of each wager stack — identical composition — plus the composed fraction; the double pays two stacks, a Ghost-doubled win pays its block twice (ruled 2026-11-10). */
  private payoutMirror(line: number, mains: ChipStack[], net: number, forcePromo = false): Promise<void> {
    const g = this.geom();
    const pitch = g.r * 2;
    const a = this.betAnchor(line);
    const rows = mains.length > 2 ? 2 : 1;
    const cols = Math.ceil(mains.length / rows);
    const totalStake = sumChips(mains.flatMap((s) => s.chips.map((c) => c.denom)));
    const ratio = net / Math.max(1e-9, totalStake);
    this.beginMint(DROP_RATES.main, forcePromo); // one promo per bet — a bonus-pay mint skips the roll (ruled 2026-11-10)
    this.deps.sfx.play("payout-cascade");
    const jobs: Promise<void>[] = [];
    mains.forEach((s, i) => {
      const full = Math.floor(ratio);
      const fracValue = s.value * (ratio - full);
      const per = payoutClones(ratio, s.value, CHIPS.payoutCloneMax);
      if (per <= 0) return; // sub-piece winnings are the house's dust
      if (full > CHIPS.payoutCloneMax && i === 0) this.deps.announce("The payout clamps — the wager block read empty."); // the degenerate-stake tell (the push-22 freeze)
      const denoms = s.chips.map((c) => c.denom); // the wager block's composition — every clone copies it
      const top = this.topCenter();
      for (let k = 0; k < per; k++) {
        const idx = i * per + k;
        const col = cols + Math.floor(idx / rows);
        const row = idx % rows;
        const target = k < full ? denoms : breakdown(fracValue); // the clones copy the bet; the fraction composes (ruled 2026-10-30)
        const x = a.x - col * pitch;
        const y = a.y + this.seatLift(target.length) - row * pitch; // the minted pile rides the centered law (nit 22, 2026-12-22)
        const stack = this.newStack("winnings", x, y);
        stack.line = line;
        for (const [ci, denom] of target.entries()) {
          const chip = this.factoryWithDrop(denom); // the payout mint rolls the main drop rate (E21)
          stack.addChips([chip]);
          chip.ox = top.x - x;
          chip.oy = top.y - ci * g.band - (y + slotRel(ci, g));
          jobs.push(this.absorbChip(stack, chip, ci * CHIPS.stagger));
          this.deps.scene.time.delayedCall(ci * CHIPS.stagger, () => this.deps.sfx.play("chip-place"));
        }
        this.syncStack(stack);
        this.crownPromos(stack); // the crown law — a rolled promo rides the payout's top (ruled 2026-11-10)
        stack.sync();
      }
    });
    this.layoutPayoutBlock(line); // one payout-block law — the mint and every relayout share it (ruled 2026-10-30)
    return Promise.all(jobs).then(() => undefined); // the crowned promos ride the winnings' walk — the settle-time flight is gone (2026-12-23: one sweep, two homes)
  }

  /** One line settles: payout lands, losses fly, pushes breathe. */
  async onSettle(line: number, outcome: LineOutcome, net: number, promo?: PromoLedger, bonus?: Sp21Bonus): Promise<void> {
    const bonusPay = mintGuaranteeFor(outcome, bonus); // the guarantee: blackjacks and bonus pays land a promo — a plain draw-to-21 rolls like any win (ruled 2026-11-21)
    if (line === 0) this.lastMainLost = outcome === "lose" || outcome === "bust"; // Ghost's trigger — the main line's memory (E6a)
    const mains = this.betStacks().filter((s) => s.line === line);
    if (mains.length === 0) return;
    if (outcome === "surrender" || outcome === "rescue") {
      const main = mains[0] as ChipStack;
      const dup = mains[mains.length - 1] as ChipStack;
      if (outcome === "rescue" && dup !== main) {
        const chips = dup.takeAll();
        this.retire(dup);
        await this.absorbInto(main, chips, false);
      }
      const total = sumChips(mains.flatMap((s) => s.chips.map((c) => c.denom)));
      await this.partialLoss(main, total, Math.abs(net));
      return;
    }
    if (net > 0) {
      if (this.evenMoneyPaid && line === 0) return; // even money: the flat pay landed at stake time — the main rides home with the sweep (ruled 2026-11-10)
      // the payout mirrors the wager block: same stacks, same makeup, block for block (ruled 2026-10-30)
      // the half-pairing waits for the next hand — nothing moves after settlement (ruled 2026-10-30)
      return this.payoutMirror(line, mains, net, bonusPay);
    }
    if (net < 0) {
      if (this.insuredWon && line === 0) return; // the umbrella holds: the main stays — the round-end sweep walks it home (ruled 2026-11-10)
      if (promo?.airbagTaken.length) {
        // the Airbag shields the line: the taken chips fly to the house, the line's rest walks home (E6)
        const takenSet = new Set(promo.airbagTaken);
        for (const s of mains) {
          const bags = s.chips.filter((c) => {
            const def = this.chipPromo(c);
            return def?.base === "airbag" && takenSet.has(c.denom);
          });
          const rest = s.chips.filter((c) => !bags.includes(c));
          const bagStack = this.newStack("bet", s.baseX, s.baseY);
          bagStack.line = s.line;
          const walked = s.takeAll();
          this.retire(s);
          bagStack.addChips(walked.filter((c) => bags.includes(c)));
          this.syncStack(bagStack);
          await this.flyOffTop(bagStack); // the house takes the bag — and only the bag (E6)
          this.retire(bagStack);
          for (const c of rest) this.absorbChipIntoTray(c); // the plain walks home — promos peel to the shelf inside
        }
        return;
      }
      await Promise.all(mains.map((s) => this.flyOffTop(s)));
      for (const s of mains) this.retire(s); // the loss takes them — promos included (S4: at risk)
      return;
    }
    this.pushPulse(mains);
  }

  /** The hedge's riders: every held scam whose face seats (core's greedy fit), resolved back to their real chips (ruled 2026-11-13). */
  private fittingScamChips(amount: number): Chip[] {
    const held = this.heldPromoStacks()
      .flatMap((stack) => stack.chips)
      .map((chip) => ({ chip, def: this.chipPromo(chip) }))
      .filter((entry): entry is { chip: Chip; def: PromoDef } => entry.def?.base === "insurance-scam");
    const seats = fitScamRiders(amount, held.map((entry) => ({ denom: entry.chip.denom, id: entry.def.id })));
    const pool = [...held];
    const seated: Chip[] = [];
    for (const seat of seats) {
      const at = pool.findIndex((entry) => entry.chip.denom === seat.denom && entry.def.id === seat.id);
      const found = pool[at];
      if (!found) continue;
      pool.splice(at, 1);
      seated.push(found.chip);
    }
    return seated;
  }

  /** The hedge is taken (or even money pays flat): the half-stake stands to the circle's right, the scam riders seat their crowns, the funds gate covered; even money instead pays flat — one clone of the main block lands beside it and no hedge ever stands (ruled 2026-11-10). */
  async onInsuranceTaken(amount: number, evenMoney?: boolean): Promise<void> {
    this.releaseDrag();
    if (evenMoney) {
      this.evenMoneyPaid = true;
      const mains = this.betStacks().filter((s) => s.line === 0);
      const denoms = (mains[0]?.chips ?? []).map((c) => c.denom);
      if (denoms.length === 0) return; // no main to mirror — nothing to pay
      const g = this.geom();
      const a = this.betAnchor(0);
      const seat = { x: a.x + Math.max(1, mains.length) * g.r * 2, y: a.y }; // beside the main block, sides touching
      const stack = this.newStack("winnings", seat.x, seat.y);
      const top = this.topCenter();
      this.beginMint(DROP_RATES.main); // even money is the umbrella's only mint — the drops roll (ruled 2026-11-10)
      for (const [i, denom] of denoms.entries()) {
        const chip = this.factoryWithDrop(denom); // even money is the umbrella's only mint — the drops roll (ruled 2026-11-10)
        stack.addChips([chip]);
        chip.ox = top.x - seat.x;
        chip.oy = top.y - i * g.band - (seat.y + slotRel(i, g));
      }
      const jobs = stack.chips.map((chip, i) => this.absorbChip(stack, chip, i * CHIPS.stagger));
      this.deps.sfx.play("chip-place");
      this.syncStack(stack);
      this.crownPromos(stack); // the crown law — a rolled promo rides the pay's top (ruled 2026-11-10)
      stack.sync();
      await Promise.all(jobs); // the mint lands — the promos hold for the sweep's beat (2026-12-23)
      this.deps.announce("Even money — paid one to one.");
      return;
    }
    const drafted = this.inv.totalAt(RACK) + 1e-9 < amount;
    const anchor = this.insuranceAnchor();
    const stack = this.newStack("insurance", anchor.x, anchor.y);
    // the fit law (ruled 2026-11-13): every held scam whose face seats moves in as a REAL chip — the faces count toward the hedge and their effects stack additively (S5); the plain pull covers only the remainder
    const scams = this.fittingScamChips(amount);
    const remainder = Math.round((amount - scams.reduce((sum, c) => sum + c.denom, 0)) * 2) / 2;
    if (drafted) this.deps.announce("The saved slot funds the hedge.");
    for (const scam of scams) {
      const home = this.heldPromoStacks().find((s) => s.chips.includes(scam));
      if (home) {
        const at = home.chips.indexOf(scam);
        home.chips.splice(at, 1);
        home.sync();
        if (home.empty && home.zone !== "tray") this.retire(home); // the emptied seat dies — the pullDenom law
      }
      const pos = { x: scam.img.x, y: scam.img.y };
      stack.addChips([scam]);
      scam.ox = pos.x - stack.baseX;
      scam.oy = pos.y - stack.baseY;
    }
    const pulled = remainder > 0 ? (await this.fundStake(remainder)) ?? [] : [];
    for (const chip of pulled) {
      const pos = { x: chip.img.x, y: chip.img.y };
      stack.addChips([chip]);
      chip.ox = pos.x - chip.img.x;
      chip.oy = pos.y - chip.img.y;
    }
    this.syncStack(stack);
    stack.sync();
    const jobs = stack.chips.map((chip, i) => this.absorbChip(stack, chip, i * CHIPS.stagger));
    this.deps.sfx.play("chip-place");
    void Promise.all(jobs).then(() => this.colorUpStack(stack)); // the hedge colors to its minimal shape (ruled 2026-11-05)
  }

  /** The hedge settles: a win slides it beside the main bet — the main staying IS the 2:1 — with the Scam's bonus stacks minting left of its landing; a loss arcs to the house and falls (ruled 2026-11-10). */
  async onInsurance(won: boolean, payout: number): Promise<void> {
    const hedges = this.insuranceStacks();
    const hedgeValue = sumChips(hedges.flatMap((s) => s.chips.map((c) => c.denom)));
    if (won) this.insuredWon = true; // the net-out's flag: an insured main never flies this round
    if (!won || hedgeValue <= 0) {
      if (hedges.length === 0) return; // even money: the flat pay already landed at stake time
      // the clean peek's paced loss: the hedge arcs to the house, rests, then falls
      const l = this.deps.layout();
      const house = { x: l.dealer.x + l.dealer.w / 2, y: l.dealer.y + l.dealer.h / 2 };
      await Promise.all(
        hedges.flatMap((s) =>
          s.chips.map((c) => new Promise<void>((resolve) => {
            this.deps.scene.tweens.add({ targets: c.img, x: house.x, y: house.y, duration: 750, ease: "Cubic.easeInOut", onComplete: () => resolve() });
          })),
        ),
      );
      await new Promise<void>((resolve) => this.deps.scene.time.delayedCall(420, resolve)); // the rest beat — the loss reads
      await Promise.all(hedges.map((s) => this.flyOffTop(s)));
      for (const s of hedges) this.retire(s);
      return;
    }
    // the umbrella holds: the Scam's bonus stacks mint first, left of where the hedge will land
    const g = this.geom();
    const pitch = g.r * 2; // sides touching — the block law (ruled 2026-10-30)
    const a = this.betAnchor(0);
    const bonus = Math.max(0, Math.round(payout / hedgeValue) - 2); // the odds' extra stacks over the base 2:1 — a no-scam win mints nothing (ruled 2026-11-10)
    const denoms = (hedges[0]?.chips ?? []).map((c) => c.denom);
    const top = this.topCenter();
    this.beginMint(DROP_RATES.main); // the scam's pay rolls the main rate — one promo per stack (ruled 2026-11-10)
    this.deps.sfx.play("payout-cascade");
    const jobs: Promise<void>[] = [];
    let step = 0;
    for (let j = 0; j < bonus; j++) {
      const anchor = { x: a.x - (2 + j) * pitch, y: a.y }; // the bonus stacks cascade in beyond the hedge's winnings seat
      const stack = this.newStack("winnings", anchor.x, anchor.y);
      for (const [i, denom] of denoms.entries()) {
        const chip = this.factoryWithDrop(denom); // the scam's pay rolls the main rate (E21)
        stack.addChips([chip]);
        chip.ox = top.x - anchor.x;
        chip.oy = top.y - i * g.band - (anchor.y + slotRel(i, g));
        jobs.push(this.absorbChip(stack, chip, step * CHIPS.stagger));
        this.deps.scene.time.delayedCall(step * CHIPS.stagger, () => this.deps.sfx.play("chip-place"));
        step++;
      }
      this.syncStack(stack);
      this.crownPromos(stack); // the crown law — a rolled promo rides the bonus's top (ruled 2026-11-10)
      stack.sync();
    }
    await Promise.all(jobs);
    // the hedge walks down INTO the winnings seat — the slot a payout mirror would claim — one beat, then it is a won bet
    const seats = hedges.map((s, i) => ({ x: a.x - pitch - i * pitch, y: a.y }));
    await Promise.all(
      hedges.flatMap((s, i) => {
        const dx = seats[i]!.x - s.baseX;
        const dy = seats[i]!.y - s.baseY;
        return s.chips.map((c) => new Promise<void>((resolve) => {
          this.deps.scene.tweens.add({ targets: c.img, x: c.img.x + dx, y: c.img.y + dy, duration: 650, ease: "Cubic.easeInOut", onComplete: () => resolve() });
        }));
      }),
    );
    hedges.forEach((s, i) => {
      s.setBase(seats[i]!.x, seats[i]!.y);
      s.zone = "winnings"; // the staged win: the hedge holds through the bet door like any payout (ruled 2026-11-10)
      this.syncStack(s);
      s.sync();
    });
  }

  /** The side-bet spot's center for the i-th staked bet — the solver's zone, one home. */
  private sideBetAnchor(i: number): { x: number; y: number } {
    const l = this.deps.layout();
    const spots = l.sideBetSpots;
    const spot = spots[Math.min(Math.max(i, 0), spots.length - 1)];
    if (!spot) return this.betAnchor(0);
    return { x: spot.x + spot.w / 2, y: spot.y + spot.h / 2 };
  }

  /** Every stack standing on the side-bet spots (stakes and parked payouts). */
  private sideBetStacks(): ChipStack[] {
    return this.stacks.filter((s) => s.zone === "sidebet");
  }

  /** The standing stakes' recap truth — the circle's total, its promo chip names, each ear's stake (the round-start recap and the workflow's confirmation read this). */
  standingStake(): { main: number; mainPromos: string[]; sides: number[] } {
    const bets = this.betStacks();
    const mainPromos = [...new Set(bets.flatMap((s) => s.chips.map((c) => this.chipPromo(c)?.name)).filter((n): n is string => n !== undefined))];
    const sides = [0, 1].map((i) => this.sideBetStacks().filter((s) => s.line === i).reduce((a, s) => a + s.value, 0));
    return { main: sumChips(bets.flatMap((s) => s.chips.map((c) => c.denom))), mainPromos, sides };
  }

  /** A side bet stakes: the replace law — whatever stands on the ear flies home first, then the cage fills the spot fresh and colors it minimal (parity with the main bet's slot press; ruled 2026-11-06). False on a refusal — the refusals speak here. */
  onSideBetStake(i: number, amount: number): boolean {
    if (this.roundLocked) return false; // the stakes are idle-time moves — the at-risk money freezes
    if (amount <= 0) return false;
    if (this.baySettling.size > 0) {
      // the builder's cage fill drafts from the bays too — it defers to any in-flight restage and re-runs honest (ruled 2026-11-13)
      Promise.all([...this.baySettling.values()]).then(() => this.onSideBetStake(i, amount));
      return true;
    }
    // the stakes gate lives at the Deal press now (ruled 2026-11-13) — the spot accepts, the gate refuses
    this.releaseDrag();
    for (const stack of this.sideBetStacks().filter((s) => s.line === i)) {
      const chips = stack.takeAll(); // the standing stake returns home before the new one lands
      this.retire(stack);
      this.absorbChipsIntoTray(chips);
    }
    const pulled = this.withdraw(amount);
    if (!pulled) {
      this.deps.announce("The rack can't compose that side bet — restage around the change.");
      return false;
    }
    const anchor = this.sideBetAnchor(i);
    const stack = this.sideBetStacks().find((s) => s.line === i) ?? this.newStack("sidebet", anchor.x, anchor.y);
    stack.line = i;
    if (stack.count === 0) stack.setBase(anchor.x, anchor.y);
    this.deps.announce(`${formatMoney(amount)} to the ${i === 0 ? "left" : "right"} side spot.`);
    this.deps.sfx.play("chip-stack-ladder");
    void this.absorbInto(stack, pulled, true, true).then(() => this.colorUpStack(stack)); // the flight lands seated — fly in, color (the seat-before-flight law, ruled 2026-11-13)
    return true;
  }

  /** The staked value standing on side spot i (0–1) — the door reads it at round start. */
  sideBetValue(i: number): number {
    return this.sideBetStacks().filter((s) => s.line === i).reduce((sum, s) => sum + s.value, 0);
  }

  /** A side bet settles: the loss flies the stake to the house; the win mints the profit beside the standing stake (the round-end sweep carries both home). */
  async onSideBetSettle(i: number, won: boolean, profit: number): Promise<void> {
    const stakes = this.sideBetStacks().filter((s) => s.line === i);
    if (!won) {
      await Promise.all(stakes.map((s) => this.flyOffTop(s)));
      for (const s of stakes) this.retire(s);
      return;
    }
    const a = this.sideBetAnchor(i);
    const g = this.geom();
    const anchor = { x: a.x + g.r * 2.2, y: a.y };
    const stack = this.newStack("sidebet", anchor.x, anchor.y);
    stack.line = i;
    const top = this.topCenter();
    const values = breakdown(profit);
    this.beginMint(DROP_RATES.side); // one promo per side bet — the siren's price (ruled 2026-11-10)
    for (const [k, denom] of values.entries()) {
      const chip = this.factoryWithDrop(denom); // the side-bet payout rolls the side rate — the siren's price (E21)
      stack.addChips([chip]);
      chip.ox = top.x - anchor.x;
      chip.oy = top.y - k * g.band - (anchor.y + slotRel(k, g));
      void this.absorbChip(stack, chip, k * CHIPS.stagger);
      this.deps.scene.time.delayedCall(k * CHIPS.stagger, () => this.deps.sfx.play("chip-place"));
    }
    this.syncStack(stack);
    this.crownPromos(stack); // the crown law — a rolled promo rides the payout's top (ruled 2026-11-10)
    stack.sync();
    this.deps.sfx.play("payout-cascade");
    await new Promise<void>((resolve) => this.deps.scene.time.delayedCall(values.length * CHIPS.stagger + CHIPS.flyMs, () => resolve())); // the mint's cascade lands before the ear hears "settled" (ruled 2026-11-07); the promos hold for the sweep's beat (2026-12-23)
  }

  /** A partial loss: split the pile by value — as many promos as the kept half fits survive, the plain covers the rest, the overflow promos ride the loss (ruled 2026-11-13). */
  private async partialLoss(stack: ChipStack, total: number, lost: number): Promise<void> {
    const old = stack.takeAll(); // nothing burns — the real chips split by identity, the promos keep their faces
    const promos = old.filter((c) => this.chipPromo(c)).sort((a, b) => a.denom - b.denom); // smallest faces first — the most promos survive
    const plain = old.filter((c) => !this.chipPromo(c));
    let cap = Math.round((total - lost) * 2) / 2; // the kept half's face budget for the promos
    const keptPromos: Chip[] = [];
    const lostPromos: Chip[] = [];
    for (const chip of promos) {
      if (chip.denom <= cap + 1e-9) {
        keptPromos.push(chip);
        cap = Math.round((cap - chip.denom) * 2) / 2;
      } else {
        lostPromos.push(chip);
      }
    }
    const plainLostValue = Math.max(0, Math.round((lost - sumChips(lostPromos.map((c) => c.denom))) * 2) / 2);
    const lostShape = breakdown(plainLostValue);
    const keptShape = breakdown(Math.max(0, Math.round((total - lost - sumChips(keptPromos.map((c) => c.denom))) * 2) / 2));
    // the old plain dissolves — its value re-mints as the two halves' shapes (the mint's law)
    const g = this.geom();
    for (const [i, chip] of plain.entries()) {
      this.inv.destroy(chip.invId);
      const homeY = stack.baseY + slotRel(i, g);
      this.deps.scene.tweens.add({
        targets: chip,
        oy: -30 - i * 3,
        duration: 220,
        delay: i * 24,
        ease: "Quad.easeIn",
        onUpdate: () => chip.img.setPosition(stack.baseX + chip.ox, homeY + chip.oy),
        onComplete: () => kitDestroy(this.deps.scene, chip.img, chip.id),
      });
    }
    // the kept half mints, the surviving promos seat beside it
    for (const [i, denom] of keptShape.entries()) {
      const chip = this.factory(denom);
      stack.addChips([chip]);
      chip.oy = -(g.r * 3 + i * g.band * 1.6);
      chip.ox = (i % 2 === 0 ? 1 : -1) * g.r * 0.3;
      void this.absorbChip(stack, chip, 120 + i * 70);
      this.deps.scene.time.delayedCall(120 + i * 70, () => this.deps.sfx.play("chip-place"));
    }
    for (const [i, chip] of keptPromos.entries()) {
      stack.addChips([chip]); // the promos keep their faces and their identity (the round law)
      const pos = { x: chip.img.x, y: chip.img.y };
      chip.ox = pos.x - stack.baseX + (i % 2 === 0 ? 1 : -1) * g.r * 0.3;
      chip.oy = pos.y - stack.baseY - g.r * 1.2 - i * 4;
      void this.absorbChip(stack, chip, 150 + i * 40);
    }
    this.syncStack(stack);
    stack.sync();
    this.deps.sfx.play("chip-colorup");
    // the lost half: the overflow promos and the plain's lost shape fly to the house
    const flight = this.newStack("winnings", stack.baseX, stack.baseY);
    flight.line = stack.line;
    flight.addChips([...lostPromos, ...lostShape.map((d) => this.factory(d))]);
    this.syncStack(flight);
    await this.flyOffTop(flight);
    this.retire(flight);
  }

  /** The dealer pays: minimal chips fly in from top center, parking in walked free slots. */
  private flyInPayout(line: number, amount: number): Promise<void> {
    return this.flyInPayoutAt(line, amount);
  }

  /** The dealer pays at a walked slot: piles over the stack cap split into siblings. */
  private flyInPayoutAt(line: number, amount: number): Promise<void> {
    const values = breakdown(amount);
    const top = this.topCenter();
    const g = this.geom();
    const jobs: Promise<void>[] = [];
    for (let start = 0; start < values.length; start += CHIPS.maxStack) {
      const anchor = this.payoutSlot(line);
      const chunk = values.slice(start, start + CHIPS.maxStack) as number[];
      const stack = this.newStack("winnings", anchor.x, anchor.y);
      stack.line = line;
      for (const [i, denom] of chunk.entries()) {
        const chip = this.factory(denom);
        stack.addChips([chip]);
        chip.ox = top.x - anchor.x;
        chip.oy = top.y - i * g.band - (anchor.y + slotRel(i, g));
        jobs.push(this.absorbChip(stack, chip, i * CHIPS.stagger));
        this.deps.scene.time.delayedCall(i * CHIPS.stagger, () => this.deps.sfx.play("chip-place"));
      }
      this.syncStack(stack);
      stack.sync();
    }
    this.deps.sfx.play("payout-cascade");
    return Promise.all(jobs).then(() => undefined);
  }

  /** The house takes it: the pile flies off toward top center, staggered from the top. */
  private flyOffTop(stack: ChipStack): Promise<void> {
    const top = this.topCenter();
    const l = this.deps.layout();
    this.deps.sfx.play("loss-rake");
    const chips = [...stack.chips].reverse();
    const jobs = chips.map((chip, i) => {
      const dx = top.x - chip.img.x; // toward the pit — the deltas aim at the exit, not away from it (ruled 2026-11-10)
      const dy = top.y - chip.img.y;
      const len = Math.max(1, Math.hypot(dx, dy));
      const homeY = chip.img.y;
      return new Promise<void>((resolve) => {
        this.deps.scene.tweens.add({
          targets: chip,
          ox: (dx / len) * (l.height + 400),
          oy: (dy / len) * (l.height + 400),
          duration: CHIPS.flyMs,
          delay: i * 40,
          ease: "Cubic.easeIn",
          onUpdate: () => chip.img.setPosition(stack.baseX + chip.ox, homeY + chip.oy),
        });
        this.deps.scene.time.delayedCall(i * 40 + CHIPS.flyMs + 30, () => resolve());
      });
    });
    return Promise.all(jobs).then(() => this.burnStack(stack));
  }

  /** A push breathes: every line stack squishes once and settles. */
  private pushPulse(stacks: ChipStack[]): void {
    this.deps.sfx.play("push-bump");
    for (const stack of stacks) {
      for (const chip of stack.chips) {
        this.deps.scene.tweens.add({
          targets: chip.img,
          scaleX: chip.img.scaleX * 0.92,
          duration: 90,
          yoyo: true,
          ease: "Quad.easeOut",
        });
      }
    }
  }

  /** Halves pair up: one on the bet and one in the winnings become a dollar on the winnings. */
  private consolidateHalves(line: number): void {
    const mains = this.betStacks().filter((s) => s.line === line);
    const wins = this.winningsStacks().filter((s) => s.line === line);
    const topIsPiece = (s: ChipStack): boolean => {
      const t = s.chips[s.chips.length - 1];
      return Boolean(t && isPiece(t.denom));
    };
    const bet = mains.find(topIsPiece);
    const win = wins.find(topIsPiece);
    if (!bet || !win) return;
    const fromBet = bet.takeTop();
    const fromWin = win.takeTop();
    if (fromBet) {
      this.inv.destroy(fromBet.invId);
      kitDestroy(this.deps.scene, fromBet.img, fromBet.id);
    }
    if (fromWin) {
      this.inv.destroy(fromWin.invId);
      kitDestroy(this.deps.scene, fromWin.img, fromWin.id);
    }
    win.addTop(1);
    this.syncStack(bet);
    this.syncStack(win);
    bet.sync();
    win.sync();
    this.deps.sfx.play("chip-place");
  }

  /** The hand is over: the felt reopens — and the money STAYS where it stands: the winnings, the sides, and the bet blocks all wait for the next hand's start (nit 23, 2026-12-22; the round-end sweep that flew them home immediately is gone — a won double's pay sits beside its bet until the player deals again). */
  onRoundEnd(): void {
    this.roundLocked = false;
    // the frame-'em reminder (S4): five consecutive hands holding promos but staking none — spoken once, the count restarts
    const holding = this.heldPromoStacks().length > 0; // the held law: shelf and parked both count (ruled 2026-11-07)
    const staked = this.stakedThisRound; // the latch — a losing line's stacks are already gone at round end (ruled 2026-11-10)
    if (holding && !staked) this.frameCount++;
    else this.frameCount = 0;
    if (this.frameCount >= 5) {
      this.frameCount = 0;
      this.deps.announce(FRAME_EM_LINE);
    }
  }

  /** Re-place every stack after a resize or a hands re-solve. */
  relayout(): void {
    this.restackTray();
    this.rehomeFree(); // parked piles keep their exact base — clamped only when a resize pushed them off the felt (ruled 2026-11-23)
    this.repaintBays();
    this.repaintSpots();
    this.updateStaticOutline(undefined); // the aggressive cleanup: a relayout invalidates every outline — the next tick rebuilds it
    for (const stack of this.slotStacks()) {
      const a = this.slotAnchor(stack.slot);
      stack.setBase(a.x, a.y);
    }
    for (const line of Array.from(new Set(this.betStacks().map((s) => s.line)))) this.layoutWagerBlock(line); // the block law, not per-stack re-seats
    for (const line of Array.from(new Set(this.winningsStacks().map((s) => s.line)))) this.layoutPayoutBlock(line); // winnings re-lay where they landed
    for (const stack of this.insuranceStacks()) {
      const a = this.insuranceAnchor();
      stack.setBase(a.x, a.y);
    }
    for (const stack of this.stacks) stack.sync();
  }

  // --- the saved bet slots ---

  /** The six saved-slot bays: a 2×3 grid reserved at the chip tray's floor — fit-aware, always on the felt. */
  private slotBays(): { x: number; y: number; w: number; h: number }[] {
    const t = this.deps.layout().chipTray;
    const g = this.geom();
    const gap = g.r * CHIPS.slots.gap;
    const cols = CHIPS.slots.cols;
    const rows = CHIPS.slots.rows;
    // fit-aware: the configured bay width, shrunk when the tray can't hold the grid at full size
    const avail = t.w - (cols - 1) * gap - g.r; // a half-radius rail margin per side
    const bw = Math.min(g.r * CHIPS.slots.bayW, Math.max(g.r * 1.4, avail / cols));
    const scale = bw / (g.r * CHIPS.slots.bayW);
    const bh = g.r * CHIPS.slots.bayH * scale;
    const gridW = cols * bw + (cols - 1) * gap;
    const gridH = rows * bh + (rows - 1) * gap;
    const x0 = t.x + (t.w - gridW) / 2;
    const y0 = t.y + t.h - gridH - (g.r * CHIPS.slots.floorPad + this.deps.layout().metrics.textSize * CHIPS.slots.floorText);
    const out: { x: number; y: number; w: number; h: number }[] = [];
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        out.push({ x: x0 + col * (bw + gap), y: y0 + row * (bh + gap), w: bw, h: bh });
      }
    }
    return out;
  }

  /** One bay's rect by slot number (1-based, row-major from the top). */
  private slotBay(n: number): { x: number; y: number; w: number; h: number } {
    const bays = this.slotBays();
    return (bays[Math.min(Math.max(n, 1), bays.length) - 1] ?? bays[0]) as { x: number; y: number; w: number; h: number };
  }

  /** The saved slot number under a point, or undefined. */
  private bayAt(px: number, py: number): number | undefined {
    for (const [i, b] of this.slotBays().entries()) {
      if (px >= b.x && px <= b.x + b.w && py >= b.y && py <= b.y + b.h) return i + 1;
    }
    return undefined;
  }

  /** The stack standing in one saved slot, if any. */
  private slotStack(n: number): ChipStack | undefined {
    return this.stacks.find((s) => s.zone === "slot" && s.slot === n);
  }

  /** Every saved-slot stack. */
  private slotStacks(): ChipStack[] {
    return this.stacks.filter((s) => s.zone === "slot");
  }

  /** The slot stack's base anchor: near the bay's floor, so the pile rises inside the well. */
  private slotAnchor(n: number): { x: number; y: number } {
    const b = this.slotBay(n);
    return { x: b.x + b.w / 2, y: b.y + b.h - this.geom().r * 0.3 };
  }

  /** Press a saved slot: the standing bet flies home, the slot takes the circle, the slot restages. */
  betFromSlot(n: number): void {
    if (this.roundLocked) return;
    const slot = this.slotStack(n);
    if (!slot || slot.empty) {
      // the empty bay's no-drag door: the slot builds with buttons, never a drag requirement (WCAG 2.5.7)
      this.deps.announce(`Bet slot ${n} is empty — opening the bet builder.`);
      this.deps.onWagerPrompt?.({ kind: "slot", slot: n });
      return;
    }
    const multiset = this.inv.multisetAt(slotPlace(n));
    const value = slot.value;
    const pending = this.baySettling.get(n);
    if (pending) {
      pending.then(() => this.betFromSlot(n)); // the press is honored the beat after the bay's restage settles (ruled 2026-11-13)
      return;
    }
    // set semantics for every line: all standing bet money returns to the rack first —
    // a won double's side stack must never swallow the new wager
    for (const stack of this.betStacks()) {
      const chips = stack.takeAll();
      this.retire(stack);
      this.absorbChipsIntoTray(chips);
    }
    const anchor = this.betAnchor(0);
    const bet = this.betStack(0) ?? this.newStack("bet", anchor.x, anchor.y);
    bet.line = 0;
    if (bet.count === 0) bet.setBase(anchor.x, anchor.y);
    const chips = slot.takeAll();
    this.retire(slot);
    void this.absorbInto(bet, chips, true, true); // the seat-before-flight law — the slot's chips land at their final seats (ruled 2026-11-13)
    // the refill is a cage exchange: the rack lends the value loosely and the bay
    // colors it up to the saved shape — and if the rack can't cover it now, the
    // memory remembers and the quiet chore restages when the rack recovers
    if (!this.exchangeIntoSlot(n, multiset)) {
      this.deps.announce(`Slot ${n} will restage when the rack can cover it.`);
    }
    this.deps.announce(`Slot ${n} — ${formatMoney(value)} to the circle.`);
    this.deps.sfx.play("chip-stack-ladder");
  }

  /** Press a saved slot onto a side spot: the standing stake flies home, the slot's chips take the ear, the slot restages — betFromSlot aimed at the ear (ruled 2026-11-07). */
  sideBetFromSlot(i: 0 | 1, n: number): void {
    if (this.roundLocked) return;
    const slot = this.slotStack(n);
    if (!slot || slot.empty) {
      // the empty bay's no-drag door — the ear chord opens the slot builder like the circle's does (ruled 2026-11-13)
      this.deps.announce(`Bet slot ${n} is empty — opening the bet builder.`);
      this.deps.onWagerPrompt?.({ kind: "slot", slot: n });
      return;
    }
    const multiset = this.inv.multisetAt(slotPlace(n));
    const value = slot.value;
    const pending = this.baySettling.get(n);
    if (pending) {
      pending.then(() => this.sideBetFromSlot(i, n)); // the press is honored the beat after the bay's restage settles (ruled 2026-11-13)
      return;
    }
    // the side stakes law (ruled 2026-11-13): the spot accepts, the Deal press is the enforcement door
    // the replace law: whatever stands on the ear flies home before the slot takes it
    for (const stack of this.sideBetStacks().filter((s) => s.line === i)) {
      const chips = stack.takeAll();
      this.retire(stack);
      this.absorbChipsIntoTray(chips);
    }
    const anchor = this.sideBetAnchor(i);
    const stake = this.sideBetStacks().find((s) => s.line === i) ?? this.newStack("sidebet", anchor.x, anchor.y);
    stake.line = i;
    if (stake.count === 0) stake.setBase(anchor.x, anchor.y);
    const chips = slot.takeAll();
    this.retire(slot);
    void this.absorbInto(stake, chips, true, true); // the slot's composition lands true, seated — no color-up, same as the circle (ruled 2026-11-13)
    // the refill is the cage exchange, identical to the circle's: the bay colors back to the saved shape
    if (!this.exchangeIntoSlot(n, multiset)) {
      this.deps.announce(`Slot ${n} will restage when the rack can cover it.`);
    }
    this.deps.announce(`Slot ${n} — ${formatMoney(value)} to the ${i === 0 ? "left" : "right"} side spot.`);
    this.deps.sfx.play("chip-stack-ladder");
  }

  /** Persist the six saved slots' remembered **amounts** — the saved state is the value, never the composition (ruled 2026-11-07); safe where storage is absent. */
  private saveSlots(): void {
    try {
      localStorage.setItem(SLOT_STORE_KEY, JSON.stringify(this.slotMemory.map((m) => sumChips(m))));
    } catch {
      // storage absent — the slots live for the session only
    }
  }

  /** The bankroll button: count the slots, count the stacks, assign each stack to a slot — overlap impossible by construction. */
  sortRack(): void {
    // the chips: every loose chip — rack stacks plus parked free coins — denomination-descending;
    // promos gather home to the shelf first (never grouped with plain — the shelf law)
    const chips: Chip[] = [];
    for (const stack of [...this.trayStacks(), ...this.stacks.filter((s) => s.zone === "free")]) {
      if (this.stackHasPromo(stack)) {
        // the mixed-park law: the promos gather home, the plain sorts on with the rest (ruled 2026-11-10)
        const walked = stack.takeAll();
        this.retire(stack);
        const promos = walked.filter((c) => !!this.chipPromo(c));
        if (promos.length > 0) this.addToShelf(promos);
        chips.push(...walked.filter((c) => !this.chipPromo(c)));
        continue;
      }
      chips.push(...stack.takeAll());
      this.retire(stack);
    }
    chips.sort((a, b) => b.denom - a.denom);
    // the stacks: denomination groups, chunked at the 20 cap
    const stacks: Chip[][] = [];
    for (const chip of chips) {
      const last = stacks[stacks.length - 1];
      if (last && last.length < CHIPS.maxStack && last[0].denom === chip.denom) last.push(chip);
      else stacks.push([chip]);
    }
    // the overflow law (ruled 2026-11-10): when the groups outnumber the rack's cells, the smallest
    // near-denomination stacks co-mingle — nearest ladder step first, smallest total first — until
    // the count fits, so no stack ever overlaps the bays, the shelf, or its brothers
    const { area: trayRect, keepOutBelow } = this.trayArea();
    const capacity = rackCapacity(trayRect, this.geom().r, { keepOutBelow });
    const denomRank = (d: number): number => {
      const idx = LADDER.indexOf(d);
      return idx < 0 ? LADDER.length : idx;
    };
    while (stacks.length > capacity && stacks.length > 1) {
      let best = -1;
      let bestOther = -1;
      let bestStep = Number.POSITIVE_INFINITY;
      let bestTotal = Number.POSITIVE_INFINITY;
      for (let i = 0; i < stacks.length; i++) {
        for (let j = i + 1; j < stacks.length; j++) {
          const step = Math.abs(denomRank(stacks[i]![0]!.denom) - denomRank(stacks[j]![0]!.denom));
          const total = stacks[i]!.length + stacks[j]!.length;
          if (step < bestStep || (step === bestStep && total < bestTotal)) {
            bestStep = step;
            bestTotal = total;
            best = stacks[i]!.length <= stacks[j]!.length ? i : j;
            bestOther = best === i ? j : i;
          }
        }
      }
      if (best < 0 || bestOther < 0) break; // one stack left — it fits by definition
      const keep = stacks[bestOther] as Chip[];
      keep.push(...(stacks[best] as Chip[]));
      keep.sort((a, b) => b.denom - a.denom);
      stacks.splice(Math.max(best, bestOther), 1);
      stacks.splice(Math.min(best, bestOther), 1);
    }
    // the placement: each denomination group claims the tightest free ground in order —
    // the scan reads column-major (the tight-rack law, ruled 2026-11-23): stacks fill a
    // column top-to-bottom, then the next, so the sorted rack takes the fewest columns
    for (const group of stacks) {
      const spot = this.findTraySpot(undefined, undefined, "column");
      const t = this.deps.layout().chipTray;
      const g = this.geom();
      const p = spot ?? { x: t.x + t.w / 2, y: t.y + g.r };
      this.trayHomes.set(group[0].denom, p); // the organized cell is the denomination's home
      const target = this.newStack("tray", p.x, p.y);
      void this.absorbInto(target, group);
    }
    // the organize beat is the restage beat: drained bays take their value back here,
    // by the player's own hand — never as a side effect of a hand settling (ruled 2026-11-03)
    this.tryRefillSlots();
    this.placeShelf(); // the shelf re-seats over the bays after every sort (the promo law)
    this.deps.announce("The rack sorts.");
    this.deps.sfx.play("chip-colorup");
  }

  // --- the wager builder's board surface (the no-drag law, WCAG 2.5.7) ---

  /** The spendable pool the builder stages against: the rack's chips plus the saved slots' — the funds gate's own pool, physical and current. */
  wagerPool(): number[] {
    const pool = this.moneyStacks().flatMap((s) => s.chips.filter((c) => !this.chipPromo(c)).map((c) => c.denom));
    for (const s of this.slotStacks()) pool.push(...s.chips.map((c) => c.denom));
    return pool;
  }

  /** California Rules (E22): the mandatory fee drafts from the rack onto the bear — idempotent while an ante stands, and the pile self-heals to exactly one fee chip: a stalled round once grew it into an unmovable tower (the collection's one-chip law, 2026-12-22). */
  draftCollection(fee: number): boolean {
    const standing = this.collectionStack();
    if (standing && !standing.empty) {
      if (standing.chips.length === 1 && Math.abs((standing.chips[0] as Chip).denom - fee) < 1e-9) return true; // the ante already hangs — the house never double-drafts
      // the ghost law: the ante is exactly one fee chip — the excess walks home and the keep (if any) stays
      const chips = standing.takeAll();
      const keep = chips.find((c) => Math.abs(c.denom - fee) < 1e-9);
      this.absorbChipsIntoTray(chips.filter((c) => c !== keep));
      if (!keep) {
        this.retire(standing); // nothing keepable — the stack dies and the draft re-pulls fresh below
      } else {
        standing.addChips([keep]);
        this.syncStack(standing);
        standing.sync();
        return true;
      }
    }
    const spot = this.deps.layout().collection;
    const stack = standing ?? this.newStack("collection", spot.x + spot.w / 2, spot.y + spot.h / 2);
    const pulled = this.withdraw(fee) ?? this.pullValueLoose(fee) ?? [];
    const got = sumChips(pulled.map((c) => c.denom));
    if (got + 1e-9 < fee) {
      // the rack ran dry mid-fee — the house comps the remainder; the bust gate owns the deeper truth
      this.absorbChipsIntoTray(pulled);
      if (stack.empty) this.retire(stack); // a dry comp never leaves a ghost stack squatting on the bear
      return false;
    }
    void this.absorbInto(stack, pulled, true, true);
    return true;
  }

  /** California Rules (E22): the house takes the standing ante at Deal — the bet-loss machinery: the chips lerp to the pit, the burn clears ledger and sprites, the board forgets the stack (Addendum 163). */
  sweepCollection(): void {
    const stack = this.collectionStack();
    if (!stack) return;
    void this.flyOffTop(stack).then(() => this.retire(stack));
  }

  /** California Rules (E22): the bear's visibility — the icon hangs only while the placard does (Addendum 163). */
  setCollectionSpot(on: boolean): void {
    this.collectionOn = on;
    this.collectionBear?.setVisible(on);
  }

  /** California Rules (E22): the sitting dies with an un-swept ante — it returns to the rack, the player's money again (Addendum 163). */
  clearCollection(): void {
    const stack = this.collectionStack();
    if (!stack || stack.empty) return;
    const chips = stack.takeAll();
    this.retire(stack);
    this.absorbChipsIntoTray(chips);
  }

  /** One saved slot's standing value (0 when empty) — the builder's labels read it. */
  slotValue(n: number): number {
    return this.slotStack(n)?.value ?? 0;
  }

  /** Place a staged wager: standing bets go home first (set semantics), then the cage fills the circle in tranches — fill, compact, fill — and mints the staged shape. The ride-along tokens are the chips' inventory ids (ruled 2026-11-10). */
  async placeWager(target: readonly number[], promoTokens?: readonly number[]): Promise<boolean> {
    await this.ceremony; // the stake never races a pending ceremony (the $300 law)
    if (this.roundLocked) return false;
    const value = sumChips([...target]);
    // the diff-staging law (ruled 2026-11-10): when the new stake contains the standing one —
    // same plain denoms plus more, same staked promos — the standing bet never unstakes; only the additions fly
    const standing = this.betStacks();
    const standingPlain = standing.flatMap((s) => s.chips.filter((c) => !this.chipPromo(c)).map((c) => c.denom));
    const standingPromos = standing.flatMap((s) => s.chips.filter((c) => this.chipPromo(c)).map((c) => c.invId));
    const containsAll = (hay: readonly number[], needle: readonly number[]): boolean => {
      const pool = [...hay];
      for (const n of needle) {
        const i = pool.indexOf(n);
        if (i < 0) return false;
        pool.splice(i, 1);
      }
      return true;
    };
    const tokens = [...(promoTokens ?? [])];
    const lineWager = Math.round(sumChips(standing.filter((s) => s.line === 0).flatMap((s) => s.chips.map((c) => c.denom))) * 2) / 2;
    // the diff law is additive-only — a reduction re-shapes, so it takes the set path (everything home, restake fresh)
    const contains =
      standing.length > 0 && value >= lineWager - 1e-9 && containsAll(target, standingPlain) && containsAll(tokens, standingPromos);
    const newTokens = contains ? tokens.filter((id) => !standingPromos.includes(id)) : tokens;
    // the ride-along promos: the builder's picked chips stake with the plain — their faces join the standing bet
    const riding: { stack: ChipStack; chip: Chip; def: PromoDef }[] = [];
    for (const token of newTokens) {
      const stack = this.heldPromoStacks().find((s) => s.chips.some((c) => c.invId === token));
      const chip = stack?.chips.find((c) => c.invId === token);
      const def = chip ? this.chipPromo(chip) : undefined;
      if (stack && chip && def) riding.push({ stack, chip, def });
    }
    if (value <= 0 && riding.length === 0) return false;
    if (contains) {
      // the standing stake persists: the plain addition pulls atomically before anything moves.
      // the baseline is the LINE'S WHOLE WAGER — the double's dup stacks count (ruled 2026-11-05) —
      // a same-bet replay against a dup-stack parley measures 0 and moves nothing (the churn law)
      const addition = Math.round((value - lineWager) * 2) / 2;
      if (addition > 0) {
        const pulled = this.withdraw(addition) ?? this.pullValueLoose(addition) ?? [];
        if (sumChips(pulled.map((c) => c.denom)) + 1e-9 < addition) {
          this.absorbChipsIntoTray(pulled);
          this.deps.announce("The cage can't cover that addition — the standing bet stands.");
          return false;
        }
        const bet0 = this.betStack(0);
        if (bet0) await this.absorbInto(bet0, pulled, true, true); // the seat-before-flight law — the addition lands seated (ruled 2026-11-13)
      }
    } else {
      // set semantics: all standing bet money returns to the rack first (betFromSlot's law)
      for (const stack of standing) {
        const chips = stack.takeAll();
        this.retire(stack);
        this.absorbChipsIntoTray(chips);
      }
    }
    const anchor = this.betAnchor(0);
    const bet = this.betStack(0) ?? this.newStack("bet", anchor.x, anchor.y);
    bet.line = 0;
    if (bet.count === 0) bet.setBase(anchor.x, anchor.y);
    // the multi-step color-up (ruled 2026-11-07) — the saved-slot fill's law on the circle:
    // the bay caps at maxStack chips, so the cage fills a tranche, compacts through the
    // mint, and fills again until the value lands — never a spill, never a short stake.
    // the baseline is the LINE'S WHOLE WAGER — the dup stacks count (ruled 2026-11-05) —
    // measuring the first stack alone re-topped a dup-stack parley and over-staked $300 on a $200 ask
    let have = lineWager;
    let guard = 0;
    while (have + 1e-9 < value && guard++ < 40) {
      const tranche = this.withdraw(value - have) ?? this.pullValueLoose(value - have) ?? [];
      if (sumChips(tranche.map((c) => c.denom)) <= 1e-9) break; // the rack genuinely can't cover more
      for (let i = 0; i < tranche.length; ) {
        const room = CHIPS.maxStack - bet.count;
        if (room <= 0) {
          await this.colorUpStack(bet); // compact: the mint frees the circle for the next tranche
          continue;
        }
        const slice = tranche.slice(i, i + room);
        i += slice.length;
        await this.absorbInto(bet, slice, true, true); // the seat-before-flight law — every tranche lands seated (ruled 2026-11-13)
        have = bet.value;
        if (have + 1e-9 >= value) break;
        if (bet.count >= CHIPS.maxStack) await this.colorUpStack(bet);
      }
    }
    if (have + 1e-9 < value) {
      this.absorbChipsIntoTray(bet.takeAll());
      this.retire(bet);
      this.deps.announce("The cage can't cover that from the rack — color up and try again.");
      return false;
    }
    // the ride-along lands after the plain: each promo leaves its seat and joins the standing bet — a mixed park surrenders one chip and stands (ruled 2026-11-10)
    const staked: PromoChip[] = [];
    for (const ride of riding) {
      const idx = ride.stack.chips.findIndex((c) => c.invId === ride.chip.invId);
      if (idx < 0) continue; // unreachable — the token came from this scan
      const removed = ride.stack.chips.splice(idx, 1);
      const chip = removed[0] as Chip;
      ride.stack.sync();
      if (ride.stack.empty && ride.stack.zone !== "tray") this.retire(ride.stack); // the emptied seat dies — the pullDenom law
      chip.ox = 0;
      chip.oy = (bet.chips.length) * 3;
      bet.chips.push(chip);
      bet.sync();
      staked.push({ id: ride.def.id, denom: chip.denom });
    }
    if (staked.length > 0) this.deps.onPromoStaked?.(staked); // S4's (L): the trigger fires the moment the stake lands
    await this.seatBet(bet);
    if (!contains) void this.colorUpStack(bet, target); // the placed value mints the staged shape — the diff path's composition is already right, and a riding promo makes the recompose pure churn (ruled 2026-11-10)
    const ridePhrase = staked.length > 0 ? ` Your ${riding.map((r) => r.def.name).join(", ")} rides the bet.` : "";
    const lineStake = Math.round(sumChips(this.betStacks().filter((s) => s.line === 0).flatMap((s) => s.chips.map((c) => c.denom))) * 2) / 2;
    this.deps.announce(wagerPlacedPhrase(lineStake) + ridePhrase); // the line's whole wager — the dup stacks count (ruled 2026-11-05)
    this.deps.sfx.play("chip-stack-ladder");
    hapticTick(18);
    return true;
  }

  /** Stage a player-authored composition into saved slot n — the memory rewrites first and the exchange lock holds through the whole rewrite: the old bay goes home, then the cage fills the bay in tranches (fill, compact through the mint, fill again) and mints the authored shape. The lock is the fix (2026-12-29): the old bay's homecoming fired rack changes, the refill chore still read the old memory and pulled the old value straight back while the fill added the new — the slot grew by the sum (the clearSlots fault family). */
  async stageIntoSlot(n: number, target: readonly number[]): Promise<boolean> {
    await this.ceremony; // the stake never races a pending ceremony (the $300 law)
    if (this.roundLocked) return false;
    const value = sumChips([...target]);
    if (value <= 0) return false;
    // the stage's own fill window joins the settle ledger — a rapid slot press chains onto it (ruled 2026-11-13)
    const settle = (async (): Promise<boolean> => {
      const before = this.slotMemory[n - 1] ?? [];
      this.slotMemory[n - 1] = [...target].sort((a, b) => b - a); // the edit lands first — a chore that ever runs targets the new value
      this.exchangeDepth += 1;
      let ok = false;
      try {
        ok = await this.fillSlotLocked(n, target, value);
      } finally {
        this.exchangeDepth -= 1;
        if (!ok) this.slotMemory[n - 1] = before; // a refused save leaves the memory as it stood — the chore restages the old bay once the lock lifts
        this.notifyRack();
      }
      return ok;
    })();
    this.baySettling.set(n, settle.finally(() => this.baySettling.delete(n)));
    return settle;
  }

  /** The slot rewrite's body, run under the exchange lock: the old bay rejoins the pool, the cage fills the bay to the value in tranches, and the authored shape mints. */
  private async fillSlotLocked(n: number, target: readonly number[], value: number): Promise<boolean> {
    // the old bay's chips rejoin the pool before the fill — a rebuild is a rewrite
    const old = this.slotStack(n);
    if (old && !old.empty) {
      const chips = old.takeAll();
      this.retire(old);
      this.absorbChipsIntoTray(chips);
    }
    const a = this.slotAnchor(n);
    const home = this.slotStack(n) ?? this.newStack("slot", a.x, a.y);
    home.slot = n;
    if (home.count === 0) home.setBase(a.x, a.y);
    // the multi-step color-up: a bay holds maxStack chips, so the cage fills a tranche, compacts it through the mint, and fills again until the value lands — a $500 saved bet fills from a $5 rack in cage passes, never a spill (ruled 2026-11-07)
    let have = home.value;
    let guard = 0;
    while (have + 1e-9 < value && guard++ < 40) {
      const tranche = this.withdraw(value - have) ?? this.pullValueLoose(value - have) ?? [];
      if (sumChips(tranche.map((c) => c.denom)) <= 1e-9) break; // the rack genuinely can't cover more
      for (let i = 0; i < tranche.length; ) {
        const room = CHIPS.maxStack - home.count;
        if (room <= 0) {
          await this.colorUpStack(home); // compact: the mint frees the bay for the next tranche
          continue;
        }
        const slice = tranche.slice(i, i + room);
        i += slice.length;
        await this.absorbInto(home, slice);
        have = home.value;
        if (have + 1e-9 >= value) break;
        if (home.count >= CHIPS.maxStack) await this.colorUpStack(home);
      }
    }
    if (have + 1e-9 < value) {
      this.absorbChipsIntoTray(home.takeAll());
      this.retire(home);
      this.deps.announce("The cage can't cover that from the rack — color up and try again.");
      return false;
    }
    this.deps.announce(wagerSlotSavedPhrase(n, value));
    this.deps.sfx.play("chip-stack-ladder");
    hapticTick(18);
    await this.colorUpStack(home, target);
    this.rememberSlot(n);
    return true;
  }

  /** The rack tools' make-change: break the largest breakable chip in the spendable rack, right where it stood. */
  breakLargestRackChip(): boolean {
    let best: Chip | undefined;
    for (const stack of this.moneyStacks()) {
      for (const chip of stack.chips) {
        if (!breaksEvenly(chip.denom)) continue;
        if (!best || chip.denom > best.denom) best = chip;
      }
    }
    if (!best) return false;
    this.breakSpendable(best);
    this.deps.announce(wagerMakeChangePhrase(best.denom));
    return true;
  }

  /** True when the whole bank sits under the table minimum — the session-bust gate. */
  isBust(): boolean {
    return this.inv.gameOver(this.stakes().min);
  }

  /** The retry: everything burns, the buy-in rains again, the saved slots restage from the fresh rack — the memory and settings survive. */
  retrySession(bankroll: number, min?: number): void {
    this.releaseDrag();
    this.roundLocked = false;
    this.lineDoubles.clear();
    for (const stack of [...this.stacks]) this.burnStack(stack);
    this.stacks = [];
    // the saved slots survive by memory: loadSlots restages them from the fresh rack, exactly like boot
    this.seed(bankroll); // the /40 law — the anchor rides the buy-in, not the stakes (ruled 2026-11-07)
    this.loadSlots();
    this.restackTray();
    this.notifyRack();
  }

  /** Fill one saved slot by cage exchange: pull the delta loosely, fly it to the bay, color the bay to `shape` (the player's saved multiset when the chore calls). Holds the exchange lock — the chore may not interleave. */
  private exchangeIntoSlot(n: number, multiset: number[]): boolean {
    const value = sumChips(multiset);
    if (value <= 0) return false;
    this.exchangeDepth += 1; // the lock: every pull's notifyRack sees an in-flight exchange and defers the chore (restored 2026-11-05)
    try {
      const pulled = this.pullValueLoose(value);
      if (!pulled) return false;
      const a = this.slotAnchor(n);
      const home = this.slotStack(n) ?? this.newStack("slot", a.x, a.y);
      home.slot = n;
      if (home.count === 0) home.setBase(a.x, a.y);
      // the minimal morph, never the remembered shape: the amounts save, compositions never — a transient suboptimal fill must not latch into the memory (ruled 2026-11-10)
      // the settle ledger: a slot press inside the restage window chains onto this promise instead of flying the half-colored fill (ruled 2026-11-13)
      const settle = this.absorbInto(home, pulled)
        .then(() => this.colorUpStack(home))
        .catch(() => undefined) // a failed ceremony never bricks the bay — the ledger clears regardless
        .finally(() => this.baySettling.delete(n));
      this.baySettling.set(n, settle);
      return true;
    } finally {
      this.exchangeDepth -= 1;
    }
  }

  /** Restore saved slots from storage: the **amounts** are the persisted truth (ruled 2026-11-07 — the composition never saves); each slot restages by the cage's minimal composition. The old multiset format migrates (an array sums). */
  loadSlots(): void {
    let states: unknown;
    try {
      const raw = localStorage.getItem(SLOT_STORE_KEY);
      if (raw === null) return;
      states = JSON.parse(raw);
    } catch {
      return;
    }
    if (!Array.isArray(states)) return;
    let waiting = 0; // the boot's restage spray consolidates — one line, not one per slot (ruled 2026-11-13)
    for (const [i, state] of states.entries()) {
      const n = i + 1;
      // the migration: the old format saved multisets — the amount is their sum; the new format saves numbers
      const amount = typeof state === "number" && Number.isFinite(state) ? state : Array.isArray(state) ? sumChips(state as number[]) : 0;
      if (amount <= 0) {
        this.slotMemory[n - 1] = [];
        continue;
      }
      this.slotMemory[n - 1] = breakdown(amount); // the in-session memory: the minimal composition, the restage chore's truth
      if (!this.exchangeIntoSlot(n, breakdown(amount))) waiting += 1;
    }
    if (waiting > 0) this.deps.announce(`${waiting} saved ${waiting === 1 ? "slot" : "slots"} will restage when the rack can cover ${waiting === 1 ? "it" : "them"}.`);
  }

  /** The rack's spendable stacks: the tray, parked piles, and the winnings waiting for the next hand — mixed stacks included; the drafters skip the promo chips (ruled 2026-11-10). The winnings joined when the sweep moved to the deal press (nit 23): between hands that money is spendable by the builder, not just by hand. */
  private moneyStacks(): ChipStack[] {
    return [...this.trayStacks(), ...this.stacks.filter((s) => s.zone === "free" || s.zone === "winnings")];
  }

  /** The stack's spendable value — the promo faces stay out of the funds math (ruled 2026-11-10). */
  private plainValue(stack: ChipStack): number {
    return sumChips(stack.chips.filter((c) => !this.chipPromo(c)).map((c) => c.denom));
  }

  /** True when a stack carries any promo chip — the never-stacked, never-drafted law's one predicate. */
  private stackHasPromo(stack: ChipStack): boolean {
    return stack.chips.some((c) => !!this.chipPromo(c));
  }

  /** Every held promo stack: the shelf plus promos parked in the tray — the cap's count, the persistence, and the builder's line all read this. */
  private heldPromoStacks(): ChipStack[] {
    return [...this.shelfStacks(), ...[...this.trayStacks(), ...this.stacks.filter((s) => s.zone === "free")].filter((s) => this.stackHasPromo(s))];
  }

  /** Pull rack chips summing to the amount, any denominations, breaking big chips as needed — the cage-exchange pull. */
  private pullValueLoose(amount: number): Chip[] | null {
    let rest = Math.round(amount * 2) / 2;
    let guard = 0;
    const collected: Chip[] = [];
    while (rest > 1e-9 && guard++ < 200) {
      const denom = this.largestRackChipAtMost(rest);
      if (denom !== null) {
        const chip = this.pullDenom(denom);
        if (!chip) break; // unreachable — the scan just found it
        collected.push(chip);
        rest = Math.round((rest - chip.denom) * 2) / 2; // the decrement this loop forgot once
        continue;
      }
      const big = this.smallestRackChipOver(rest);
      if (big === null) break;
      const chip = this.findSpendable(big);
      if (!chip) break; // unreachable — the scan just found it
      this.breakSpendable(chip); // the break lands wherever the chip stands — tray, parked pile, or bay (ruled 2026-11-03)
    }
    if (rest > 1e-9) {
      this.absorbChipsIntoTray(collected);
      return null;
    }
    return collected;
  }

  /** The largest rack chip denomination at or under the rest. */
  private largestRackChipAtMost(rest: number): number | null {
    let best: number | null = null;
    for (const stack of this.moneyStacks()) {
      for (const chip of stack.chips) {
        if (this.chipPromo(chip)) continue; // promo faces never draft (ruled 2026-11-10)
        if (chip.denom <= rest + 1e-9 && (best === null || chip.denom > best)) best = chip.denom;
      }
    }
    return best;
  }

  /** The smallest rack chip denomination strictly over the rest that breaks evenly. */
  private smallestRackChipOver(rest: number): number | null {
    let best: number | null = null;
    for (const stack of this.moneyStacks()) {
      for (const chip of stack.chips) {
        if (this.chipPromo(chip)) continue; // promo faces never break (ruled 2026-11-10)
        if (chip.denom <= rest + 1e-9) continue;
        if (!breaksEvenly(chip.denom)) continue;
        if (best === null || chip.denom < best) best = chip.denom;
      }
    }
    return best;
  }

  /** The operator's reset: every saved slot empties, its chips go home, storage clears. */
  clearSlots(): void {
    // the memory dies first: the homeward flights fire the refill chore, and a live
    // memory would pull the value straight back into the bays the player just cleared
    this.slotMemory = [[], [], [], [], [], []];
    try {
      localStorage.removeItem(SLOT_STORE_KEY);
    } catch {
      // absent — nothing to clear
    }
    this.saveSlots();
    for (const stack of this.slotStacks()) {
      const chips = stack.takeAll();
      this.retire(stack);
      this.absorbChipsIntoTray(chips);
    }
  }

  /** The debug tab's testing tool: mint a $1 copy of any promo onto the shelf — the cap is bypassed on purpose (ruled 2026-11-07). */
  spawnPromoCopy(id: PromoId): void {
    const def = promoDef(id);
    const chip = this.factory(1, { id });
    this.addToShelf([chip]);
    this.deps.announce(`A $1 ${def.name} joins the shelf — testing copy.`);
  }

  /** Paint the six bays: outlined wells with their number and staged value. */
  private paintBays(): void {
    const size = Math.max(9, this.deps.layout().metrics.textSize);
    for (const [i, b] of this.slotBays().entries()) {
      const n = i + 1;
      const id = `bet slot ${n}`;
      const well = rect(this.deps.scene, b, {
        id,
        sr: this.baySr(n),
        color: 0x000000,
        alpha: 0.16,
        outlined: true,
      });
      well.setDepth(-18); // felt furniture — under the chips: an unset depth is 0, which the sitting law puts ABOVE every chip, and the translucent well made staged chips read see-through (nit 20, 2026-12-22)
      this.bayFurniture.push({ obj: well, id });
      const key = text(this.deps.scene, b.x + 4, b.y + 2, String(n), {
        id: `${id} key`,
        sr: `Saved bet slot ${n} — press ${n} to bet it.`,
        color: "#e8f5ee",
        size,
      });
      key.setOrigin(0, 0);
      key.setDepth(-17); // the key rides the print band, under the chips (nit 20, 2026-12-22)
      this.bayFurniture.push({ obj: key, id: `${id} key` });
    }
  }

  /** Repaint the bays from a fresh solve (boot, resize, re-flow). */
  private repaintBays(): void {
    for (const f of this.bayFurniture) kitDestroy(this.deps.scene, f.obj, f.id);
    this.bayFurniture = [];
    this.paintBays();
  }

  /** One bay's screen-reader description — the value speaks, it no longer prints. */
  private baySr(n: number): string {
    const stack = this.slotStack(n);
    return stack && !stack.empty
      ? `Saved bet slot ${n}: ${formatMoney(stack.value)}. Press ${n} to bet it.`
      : `Saved bet slot ${n}: empty. Press ${n} to build it with buttons, or drag chips in.`;
  }

  /** Refresh one bay's SR text after a mutation. */
  private refreshBay(n: number): void {
    registerObject(`bet slot ${n}`, "status", this.baySr(n));
  }

  /** Paint the betting circles and the collection bear: one ring per line spot, the bear as the fee spot's icon (Addendum 163). */
  private paintSpots(): void {
    for (const [i, s] of this.deps.layout().betSpots.entries()) {
      const id = `bet circle ${i + 1}`;
      const ring = circle(this.deps.scene, s.x + s.w / 2, s.y + s.h / 2, s.w / 2, {
        id,
        sr: `Betting circle ${i + 1}. Tap it, press D, or drag chips here to build a bet.`,
        stroke: 0xe8f5ee,
        strokeWidth: 2,
      });
      ring.setDepth(-14); // felt furniture — under the cards and chips, over the felt (ruled 2c.4)
      this.spotFurniture.push({ obj: ring, id });
    }
    const c = this.deps.layout().collection;
    const cid = "collection bear";
    const bear = kitImage(this.deps.scene, "bear-ca", c.x + c.w / 2, c.y + c.h / 2, {
      id: cid,
      sr: "The California bear. Under California Rules the house collects its table fee here — the ante hangs on the bear.",
    });
    bear.setDisplaySize(c.w * 1.5, c.w * 0.75); // the 2:1 silhouette rides wider than its cell — the spot reads at chip scale
    bear.setDepth(-14); // felt furniture, the bet circles' law
    bear.visible = this.collectionOn;
    this.collectionBear = bear;
    this.spotFurniture.push({ obj: bear, id: cid });
  }

  /** Repaint the rings from a fresh solve. */
  private repaintSpots(): void {
    for (const f of this.spotFurniture) kitDestroy(this.deps.scene, f.obj, f.id);
    this.spotFurniture = [];
    this.collectionBear = undefined;
    this.paintSpots();
  }

  /** The pile's visual midpoint rides its spot's center: the base sinks by the face's own rise plus half the pile's band stack — one chip lands its face dead center, a tall pile straddles (nit 22, 2026-12-22; the bottom-chip-at-center ruling superseded — the piles read high). */
  private seatLift(count: number): number {
    const g = this.geom();
    return g.r + (g.band * (count + 1)) / 2;
  }

  /** Seat a stack: the pile's visual midpoint sits at its anchor's center — bets at the circle, side stakes at their ear, the ante on the bear (nit 22, 2026-12-22). */
  private seatBet(stack: ChipStack): void {
    if (stack.zone === "collection") {
      const c = this.deps.layout().collection;
      stack.setBase(c.x + c.w / 2, c.y + c.h / 2 + this.seatLift(stack.count));
      return;
    }
    const a = stack.zone === "sidebet" ? this.sideBetAnchor(stack.line) : this.betAnchor(stack.line);
    stack.setBase(a.x, a.y + this.seatLift(stack.count));
  }

  // --- the debug menu surface ---

  /** Grant fresh money: minimal chips rain into the tray from top center. */
  grant(amount: number): void {
    const top = this.topCenter();
    for (const [i, v] of breakdown(amount).entries()) {
      this.deps.scene.time.delayedCall(i * CHIPS.stagger, () => this.spawnTrayChip(v, top));
    }
    this.deps.sfx.play("tray-refill");
  }

  /** Fire an isolated payout of any amount beside the circle. */
  payoutDemo(amount: number): void {
    void this.flyInPayout(0, amount);
  }

  /** Fire an isolated loss: a demo pile sails off top center. */
  lossDemo(): void {
    const a = this.betAnchor(0);
    const stack = this.newStack("winnings", a.x, a.y);
    for (const v of breakdown(25)) stack.addTop(v);
    void this.flyOffTop(stack).then(() => this.retire(stack));
  }

  /** Fire an isolated push breath on whatever stands on the circle. */
  pushDemo(): void {
    this.pushPulse(this.betStacks().filter((s) => s.line === 0));
  }

  /** Run the universal color-up right now, between hands. */
  colorUpNow(): void {
    void this.colorUpTable();
  }

  /** Riffle a demo pile in the tray — eight chips, then it vanishes. */
  riffleDemo(): void {
    const p = this.findTraySpot() ?? this.betAnchor(0);
    const stack = this.newStack("free", p.x, p.y);
    const demo = [25, 5, 25, 1, 5, 25, 1, 5];
    for (const v of demo) stack.addTop(v);
    void riffleStack({ scene: this.deps.scene, sfx: this.deps.sfx }, stack).then(() => {
      this.burnStack(stack);
      this.retire(stack);
    });
  }

  /** Sweep every table stack back into the tray — the operator's broom. */
  sweepTable(): void {
    for (const stack of [...this.betStacks(), ...this.winningsStacks(), ...this.insuranceStacks()]) {
      const chips = stack.takeAll();
      this.retire(stack);
      this.absorbChipsIntoTray(chips);
    }
  }

  /** True while chip interaction is switched on. */
  inputEnabled(): boolean {
    return this.inputOn;
  }

  /** Toggle chip interaction — the FX reviewer's silence mode. */
  setInputEnabled(v: boolean): void {
    this.inputOn = v;
    if (!v) this.releaseDrag();
  }

  /** The ceremony's lock: while a cut flow runs, chip taps, grabs, hover, and the wheel all stand down (ruled 2026-11-23). */
  setCeremonyLock(v: boolean): void {
    this.ceremonyOn = v;
    if (v) this.releaseDrag();
  }

  /** Toggle the wheel-riffle fidget. */
  setRiffleEnabled(v: boolean): void {
    this.riffleOn = v;
  }

  /** True while the wheel-riffle fidget is switched on. */
  riffleEnabled(): boolean {
    return this.riffleOn;
  }

  /** Tear the whole board down (scene shutdown). */
  dispose(): void {
    this.dragger?.dispose();
    for (const f of this.bayFurniture) kitDestroy(this.deps.scene, f.obj, f.id);
    this.bayFurniture = [];
    for (const f of this.spotFurniture) kitDestroy(this.deps.scene, f.obj, f.id);
    this.spotFurniture = [];
    this.collectionBear = undefined;
    for (const stack of this.stacks) this.burnStack(stack);
    this.stacks = [];
  }
}

/** True when two denomination lists carry the same multiset of values. */
function sameMultiset(a: number[], b: number[]): boolean {
  if (a.length !== b.length) return false;
  const sa = [...a].sort((x, y) => x - y);
  const sb = [...b].sort((x, y) => x - y);
  return sa.every((v, i) => sameMoney(v, sb[i] ?? -1));
}
