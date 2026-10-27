/**
 * The chip board — the physical money layer: the tray's auto-stacking
 * bankroll, the single-stack betting circle, payouts flying in from top
 * center, losses flying off, the deal-time color-up, and make-change.
 */
import type Phaser from "phaser";
import { CHIPS, TONYS } from "../../config.ts";
import type { TableLayout } from "../../layout/table.ts";
import type { LineOutcome } from "../../core/resolver.ts";
import type { SfxDirectorLike } from "../fx/types.ts";
import { destroy as kitDestroy, image as kitImage } from "../kit.ts";
import { bakeChip, bakeHalf, chipGeom, chipKey, halfGeom, halfKey, type ChipGeom } from "./art.ts";
import { breakdown, breaksEvenly, formatMoney, isPiece, sameMoney, splittable, sumChips } from "./defs.ts";
import { riffleStack } from "./riffle.ts";
import type { Chip, ChipStack, StackZone } from "./stack.ts";
import { ChipStack as Stack, slotRel } from "./stack.ts";
import { ChipDragger, type DragHandle } from "./drag.ts";

/** The board's injected dependencies: scene, live layout, sound, and the announcer. */
export interface ChipBoardDeps {
  scene: Phaser.Scene;
  layout: () => TableLayout;
  sfx: SfxDirectorLike;
  announce: (text: string) => void;
}

/** The debug menu's chip-system surface: triggers and operator dials. */
export interface ChipMenuApi {
  grant(amount: number): void;
  payoutDemo(amount: number): void;
  lossDemo(): void;
  pushDemo(): void;
  colorUpNow(): void;
  riffleDemo(): void;
  rebetDemo(): void;
  sweepTable(): void;
  inputEnabled(): boolean;
  setInputEnabled(v: boolean): void;
  scale(): number;
  setScale(v: number): void;
  riffleEnabled(): boolean;
  setRiffleEnabled(v: boolean): void;
}

/** One board owns every stack; the felt asks it for wagers and settle flights. */
export class ChipBoard implements ChipMenuApi {
  private stacks: ChipStack[] = [];
  private seq = 0;
  private roundLocked = false;
  private inputOn = true;
  private riffleOn = true;
  private lastBet = 0;
  private artScale: number = CHIPS.scale;
  private dragger: ChipDragger | undefined;

  /** Build the board around its dependencies; nothing spawns until seed. */
  constructor(private readonly deps: ChipBoardDeps) {
    this.dragger = new ChipDragger(deps.scene, {
      locked: () => !this.inputOn,
      tryGrab: (x, y) => this.tryGrab(x, y),
      dropDrag: (h, x, y) => this.dropDrag(h, x, y),
      cancelDrag: (h) => this.cancelDrag(h),
      riffleOnWheel: () => this.riffleOn,
      riffle: (s) => void riffleStack({ scene: this.deps.scene, sfx: this.deps.sfx }, s),
      breakAt: (x, y) => this.breakAt(x, y),
    });
  }

  /** The live chip geometry — the one dial every sprite and slot reads. */
  geom(): ChipGeom {
    return chipGeom(this.deps.layout().metrics.cardW, this.artScale);
  }

  /** Seed the buy-in as the house rack: all $5 reds from top center. */
  seed(amount: number): void {
    const fives = Math.max(0, Math.floor(amount / 5));
    for (let i = 0; i < fives; i++) this.spawnTrayChip(5, this.topCenter());
  }

  // --- the money view ---

  /** Every chip currently standing in the tray. */
  private trayStacks(): ChipStack[] {
    return this.stacks.filter((s) => s.zone === "tray");
  }

  /** Every stack riding the betting circle (mains and double dups). */
  private betStacks(): ChipStack[] {
    return this.stacks.filter((s) => s.zone === "bet");
  }

  /** The single stack parked on a line's betting spot, if one stands. */
  private betStack(line: number): ChipStack | undefined {
    return this.betStacks().find((s) => s.line === line);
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

  /** Create one registered chip sprite through the kit door; pieces bake silver. */
  private factory(denom: number): Chip {
    const id = `chip-${++this.seq}`;
    const piece = isPiece(denom);
    if (piece) bakeHalf(this.deps.scene, "heads");
    else bakeChip(this.deps.scene, denom);
    const img = kitImage(this.deps.scene, piece ? halfKey("heads") : chipKey(denom), 0, 0, {
      id,
      sr: piece ? "A fifty-cent piece." : `A ${formatMoney(denom)} chip.`,
    });
    return { img, denom, id, ox: 0, oy: 0 };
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
    return halfGeom(this.deps.layout().metrics.cardW, this.artScale);
  }

  /** Drop a stack object from the board entirely (chips already moved or destroyed). */
  private retire(stack: ChipStack): void {
    this.stacks = this.stacks.filter((s) => s !== stack);
  }

  /** Tween one chip's offsets home inside its stack; resolves on landing. */
  private absorbChip(stack: ChipStack, chip: Chip, delay: number): Promise<void> {
    if (Math.abs(chip.ox) < 0.5 && Math.abs(chip.oy) < 0.5) return Promise.resolve();
    return new Promise((resolve) => {
      this.deps.scene.tweens.add({
        targets: chip,
        ox: 0,
        oy: 0,
        duration: CHIPS.flyMs,
        delay,
        ease: "Cubic.easeOut",
        onUpdate: () => stack.sync(),
        onComplete: () => resolve(),
      });
    });
  }

  /** Move live chips into a stack, animating each from its current sprite position. */
  private absorbInto(target: ChipStack, chips: Chip[], clink = true): Promise<void> {
    const posns = chips.map((c) => ({ x: c.img.x, y: c.img.y }));
    const room = Math.max(0, CHIPS.maxStack - target.count);
    const keep = chips.slice(0, room);
    const spill = chips.slice(room);
    target.addChips(keep);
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
      const sib = this.newStack(target.zone, target.baseX + g.r * 2.2, target.baseY);
      sib.line = target.line;
      sib.slot = -1;
      for (const [i, chip] of spill.entries()) {
        const from = posns[room + i] as { x: number; y: number };
        sib.addChips([chip]);
        chip.ox = from.x - sib.baseX;
        chip.oy = from.y - (sib.baseY + slotRel(i, g));
        jobs.push(this.absorbChip(sib, chip, i * CHIPS.stagger));
      }
      sib.sync();
    }
    target.sync();
    return Promise.all(jobs).then(() => target.sync());
  }

  // --- the tray grid ---

  /** The tray's slot base points: a fixed grid, bottom row first. */
  private traySlots(): { x: number; y: number }[] {
    const l = this.deps.layout();
    const t = l.chipTray;
    const inset = Math.min(t.w, t.h) * CHIPS.tray.insetFrac;
    const bottomPad = l.metrics.textSize * 1.9;
    const cols = CHIPS.tray.cols;
    const rows = 2;
    const cellW = (t.w - inset * 2) / cols;
    const cellH = (t.h - inset - bottomPad) / rows;
    const out: { x: number; y: number }[] = [];
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < cols; col++) {
        out.push({
          x: t.x + inset + cellW * (col + 0.5),
          y: t.y + inset + cellH * (row + 1) - cellH * CHIPS.tray.rowLeadFrac,
        });
      }
    }
    return out;
  }

  /** The first slot with no live stack, else the slot with the shortest pile. */
  private freeSlot(): number {
    const slots = this.traySlots();
    for (let i = 0; i < slots.length; i++) {
      if (!this.trayStacks().some((s) => s.slot === i)) return i;
    }
    let best = 0;
    let bestCount = Number.POSITIVE_INFINITY;
    for (let i = 0; i < slots.length; i++) {
      const count = this.trayStacks().filter((s) => s.slot === i).reduce((acc, s) => acc + s.count, 0);
      if (count < bestCount) {
        best = i;
        bestCount = count;
      }
    }
    return best;
  }

  /** The tray stack whose top chip matches the denomination and has room, else a fresh one in a free slot. */
  private trayTargetFor(denom: number): ChipStack {
    const like = this.trayStacks().find((s) => {
      const top = s.chips[s.chips.length - 1];
      return top !== undefined && sameMoney(top.denom, denom) && s.count < CHIPS.maxStack;
    });
    if (like) return like;
    const slot = this.freeSlot();
    const slots = this.traySlots();
    const p = (slots[Math.min(slot, slots.length - 1)] ?? { x: 0, y: 0 }) as { x: number; y: number };
    const fresh = this.newStack("tray", p.x, p.y);
    fresh.slot = slot;
    return fresh;
  }

  /** Spawn one fresh chip of a denomination, flying in from a point, auto-stacked. */
  private spawnTrayChip(denom: number, from: { x: number; y: number }): void {
    const chip = this.factory(denom);
    chip.img.setPosition(from.x, from.y);
    this.absorbChipIntoTray(chip);
    this.deps.sfx.play("chip-place");
  }

  /** Fold one live chip into the tray: like denominations stack, others slot fresh. */
  private absorbChipIntoTray(chip: Chip): void {
    const target = this.trayTargetFor(chip.denom);
    const pos = { x: chip.img.x, y: chip.img.y };
    target.addChips([chip]);
    const g = this.geom();
    chip.ox = pos.x - target.baseX;
    chip.oy = pos.y - (target.baseY + slotRel(target.count - 1, g));
    target.sync();
    void this.absorbChip(target, chip, 0);
  }

  /** Fold many live chips back into the tray (sweeps, cancels, winnings home). */
  private absorbChipsIntoTray(chips: Chip[]): void {
    for (const chip of chips) this.absorbChipIntoTray(chip);
  }

  /** Re-place the tray: slotted stacks re-seat, free stacks clamp inside the rails. */
  private restackTray(): void {
    const slots = this.traySlots();
    const tray = this.deps.layout().chipTray;
    const g = this.geom();
    for (const stack of this.trayStacks()) {
      if (stack.slot < 0) {
        stack.setBase(
          Math.max(tray.x + g.r, Math.min(tray.x + tray.w - g.r, stack.baseX)),
          Math.max(tray.y + g.r * 0.6, Math.min(tray.y + tray.h - g.r * 0.4, stack.baseY)),
        );
        continue;
      }
      const p = (slots[Math.min(Math.max(stack.slot, 0), slots.length - 1)] ?? { x: stack.baseX, y: stack.baseY }) as {
        x: number;
        y: number;
      };
      stack.setBase(p.x, p.y);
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
  private insuranceAnchor(): { x: number; y: number } {
    const a = this.betAnchor(0);
    const g = this.geom();
    return { x: a.x + g.r * 2.6, y: a.y };
  }

  /** Every hedge stack standing at the insurance anchor. */
  private insuranceStacks(): ChipStack[] {
    return this.stacks.filter((s) => s.zone === "insurance");
  }

  /** The double-down duplicate's home: one stack-width to the circle's left. */
  private doubleAnchor(line: number): { x: number; y: number } {
    const a = this.betAnchor(line);
    const g = this.geom();
    return { x: a.x - g.r * 2.6, y: a.y };
  }

  /** The screen's top-center doorway — payouts arrive, losses leave. */
  private topCenter(): { x: number; y: number } {
    const l = this.deps.layout();
    return { x: l.width / 2, y: -this.geom().h - 30 };
  }

  // --- drag host ---

  /** Attempt a grab at a point: top face takes the top chip, body takes the pile — the bet freezes mid-hand. */
  private tryGrab(px: number, py: number): DragHandle | null {
    const best = this.pickStack(px, py);
    if (!best) return null;
    // mid-hand: the tray and parked winnings fidget freely — the at-risk money freezes
    if (this.roundLocked && best.zone !== "tray" && best.zone !== "winnings") return null;
    const g = this.geom();
    const drag = this.newStack("drag", best.baseX, best.baseY);
    if (best.hitTopFace(px, py) && best.count > 1) {
      const chip = best.takeTop();
      if (!chip) {
        this.retire(drag);
        return null;
      }
      drag.setBase(chip.img.x, chip.img.y - slotRel(0, g));
      drag.addChips([chip]);
    } else {
      drag.addChips(best.takeAll());
      this.retire(best);
    }
    drag.sync();
    return { stack: drag, offX: px - drag.baseX, offY: py - drag.baseY };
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

  /** Right-click: break the picked stack's top chip into its best smaller change. */
  breakAt(px: number, py: number): void {
    const stack = this.pickStack(px, py);
    const top = stack?.chips[stack.chips.length - 1];
    if (!stack || !top) return;
    // mid-hand: the at-risk money freezes — only the rack and parked winnings break
    if (this.roundLocked && stack.zone !== "tray" && stack.zone !== "winnings") return;
    if (!breaksEvenly(top.denom)) {
      this.deps.announce("No change for the pink snapper.");
      return;
    }
    const denom = top.denom;
    const pos = { x: top.img.x, y: top.img.y };
    const taken = stack.takeTop();
    if (!taken) return;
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

  /** Resolve a drop: the bet circle first, then the tray, else fly home. */
  /** Resolve a drop: the click flips a piece, the zones own everything else. */
  dropDrag(handle: DragHandle, px: number, py: number): void {
    const drag = handle.stack;
    const l = this.deps.layout();
    const anchor = this.betAnchor(0);
    const g = this.geom();
    const moved = Math.hypot(px - drag.baseX, py - drag.baseY);
    const top = drag.chips[drag.chips.length - 1];
    // a clicked piece flips in place — heads or tails, nothing moves
    if (moved < 6 && drag.count === 1 && top && isPiece(top.denom)) {
      this.flipPiece(drag);
      return;
    }
    const spot = l.betSpots[0];
    const betHit = spot
      ? px >= anchor.x - spot.w / 2 - g.r &&
        px <= anchor.x + spot.w / 2 + g.r &&
        Math.abs(py - anchor.y) <= spot.h / 2 + g.r * 1.4
      : false;
    if (betHit && this.roundLocked) {
      // the at-risk money freezes mid-hand: a locked bet-area drop clamps to the nearest tray rail
      this.clampToTray(drag, px, py);
      return;
    }
    if (betHit) {
      const bet = this.betStack(0) ?? this.newStack("bet", anchor.x, anchor.y);
      bet.line = 0;
      if (bet.count === 0) bet.setBase(anchor.x, anchor.y);
      const chips = drag.takeAll();
      this.retire(drag);
      void this.absorbInto(bet, chips);
      return;
    }
    const tray = l.chipTray;
    if (px >= tray.x - g.r && px <= tray.x + tray.w + g.r && py >= tray.y && py <= tray.y + tray.h) {
      let target: ChipStack | undefined;
      for (const stack of this.trayStacks()) {
        if (stack !== drag && stack.hitBody(px, py)) {
          target = stack;
          break;
        }
      }
      if (target) {
        const chips = drag.takeAll();
        this.retire(drag);
        void this.absorbInto(target, chips);
        return;
      }
      // a free drop: the held pile stands right where it lands, clamped inside — no slot law
      this.clampToTray(drag, px, py);
      return;
    }
    // out of every zone: the shortest move back — clamp to the nearest tray rail
    this.clampToTray(drag, px, py);
  }

  /** The shortest move back: clamp a held pile to the nearest point inside the tray. */
  private clampToTray(drag: ChipStack, px: number, py: number): void {
    const tray = this.deps.layout().chipTray;
    const g = this.geom();
    drag.slot = -1;
    const cx = Math.max(tray.x + g.r, Math.min(tray.x + tray.w - g.r, px));
    const cy = Math.max(tray.y + g.r * 0.6, Math.min(tray.y + tray.h - g.r * 0.4, py));
    drag.setBase(cx, cy);
    drag.setZone("tray");
    drag.sync();
    this.deps.sfx.play("chip-place");
  }

  /** A clicked piece flips: squash to a line, swap the shade, spring back. */
  private flipPiece(stack: ChipStack): void {
    const chip = stack.chips[0];
    if (!chip) return;
    const heads = chip.img.texture.key === halfKey("heads");
    this.deps.sfx.play("half-flip");
    this.deps.scene.tweens.add({
      targets: chip.img,
      scaleY: chip.img.scaleY * 0.1,
      duration: 130,
      yoyo: true,
      ease: "Sine.easeInOut",
      onYoyo: () => chip.img.setTexture(halfKey(heads ? "tails" : "heads")),
    });
  }

  /** A nowhere-drop: the held chips fold back into the tray's like stacks. */
  private cancelDrag(handle: DragHandle): void {
    const drag = handle.stack;
    const chips = drag.takeAll();
    this.retire(drag);
    this.absorbChipsIntoTray(chips);
  }

  /** Force-release any live drag (the deal button or a lock demands the felt). */
  releaseDrag(): void {
    this.dragger?.cancelActive();
  }

  // --- the deal gate ---

  /** The driver's wager provider: color up, re-bet, and hand back the stake. */
  prepareDeal(): number | null {
    this.releaseDrag();
    for (const stack of this.insuranceStacks()) {
      const chips = stack.takeAll();
      this.retire(stack);
      this.absorbChipsIntoTray(chips);
    }
    for (const stack of this.winningsStacks()) {
      const chips = stack.takeAll();
      this.retire(stack);
      this.absorbChipsIntoTray(chips);
    }
    const main = this.betStack(0);
    for (const stack of this.betStacks()) {
      if (stack === main) continue;
      const chips = stack.takeAll();
      this.retire(stack);
      this.absorbChipsIntoTray(chips);
    }
    if (!main || main.empty) {
      if (this.lastBet > 0) {
        if (this.trayTotal() + 1e-9 >= this.lastBet) {
          this.autoRebet(this.lastBet);
        } else {
          this.deps.announce("Not enough chips to repeat the last bet — place a smaller one.");
          return null;
        }
      } else {
        this.deps.announce("Drag chips into the betting circle, then deal.");
        return null;
      }
    }
    const bet = this.betStack(0);
    if (!bet || bet.empty) return null;
    if (bet.value > TONYS.max) this.trimBetTo(TONYS.max);
    const wager = bet.value;
    if (wager < TONYS.min) {
      this.deps.announce(`Table minimum is ${formatMoney(TONYS.min)}.`);
      return null;
    }
    this.lastBet = wager;
    void this.colorUpBets();
    this.deps.sfx.play("act-bet-lock");
    return wager;
  }

  /** Withdraw the last bet from the tray and stand it on the circle. */
  private autoRebet(amount: number): void {
    const anchor = this.betAnchor(0);
    const bet = this.betStack(0) ?? this.newStack("bet", anchor.x, anchor.y);
    bet.line = 0;
    const chips = this.withdraw(amount);
    if (!chips) return;
    for (const chip of chips) {
      const pos = { x: chip.img.x, y: chip.img.y };
      bet.addChips([chip]);
      chip.ox = pos.x - chip.img.x;
      chip.oy = pos.y - chip.img.y;
    }
    bet.sync();
    for (const [i, chip] of bet.chips.entries()) {
      void this.absorbChip(bet, chip, i * CHIPS.stagger);
      this.deps.scene.time.delayedCall(i * CHIPS.stagger, () => this.deps.sfx.play("chip-place"));
    }
    this.deps.announce(`Same bet — ${formatMoney(amount)}.`);
    this.deps.sfx.play("chip-stack-ladder");
  }

  /** Over the table maximum: the house trims the bet — popped chips fly home, change refills to the max. */
  private trimBetTo(max: number): void {
    const bet = this.betStack(0);
    if (!bet) return;
    const popped: Chip[] = [];
    while (bet.value > max + 1e-9 && bet.count > 0) {
      const chip = bet.takeTop();
      if (!chip) break;
      popped.push(chip);
    }
    this.absorbChipsIntoTray(popped);
    const deficit = Math.round((max - bet.value) * 2) / 2;
    if (deficit > 0) {
      const refill = this.withdraw(deficit);
      for (const chip of refill ?? []) {
        const pos = { x: chip.img.x, y: chip.img.y };
        bet.addChips([chip]);
        chip.ox = pos.x - bet.baseX;
        chip.oy = pos.y - bet.baseY;
      }
      bet.sync();
      for (const [i, chip] of bet.chips.entries()) void this.absorbChip(bet, chip, i * CHIPS.stagger);
    }
    this.deps.announce(`Bet trimmed to the table maximum — ${formatMoney(bet.value)}.`);
    this.deps.sfx.play("chip-place");
  }

  // --- the withdraw solver (with make-change) ---

  /** Pull chips worth exactly the amount from the tray, breaking big chips as needed. */
  private withdraw(amount: number): Chip[] | null {
    if (this.trayTotal() + 1e-9 < amount) return null;
    const collected: Chip[] = [];
    let rest = amount;
    let guard = 0;
    while (rest > 1e-9 && guard++ < 200) {
      const denom = this.largestAffordable(rest);
      if (denom !== null) {
        const chip = this.pullDenom(denom);
        if (chip) {
          collected.push(chip);
          rest = Math.round((rest - denom) * 2) / 2;
          continue;
        }
      }
      const big = this.smallestBreakable(rest);
      if (big === null) break;
      this.breakChip(big);
    }
    if (rest > 1e-9) {
      this.absorbChipsIntoTray(collected);
      return null;
    }
    return collected.sort((a, b) => b.denom - a.denom);
  }

  /** The largest denomination at or under the rest that the tray actually holds. */
  private largestAffordable(rest: number): number | null {
    let best: number | null = null;
    for (const stack of this.trayStacks()) {
      for (const chip of stack.chips) {
        if (chip.denom <= rest + 1e-9 && (best === null || chip.denom > best)) best = chip.denom;
      }
    }
    return best;
  }

  /** The smallest tray denomination strictly over the rest that breaks evenly — the pink never does. */
  private smallestBreakable(rest: number): number | null {
    let best: number | null = null;
    for (const stack of this.trayStacks()) {
      for (const chip of stack.chips) {
        if (chip.denom <= rest + 1e-9) continue;
        if (!breaksEvenly(chip.denom)) continue;
        if (best === null || chip.denom < best) best = chip.denom;
      }
    }
    return best;
  }

  /** Pull one chip of a denomination out of the tray, wherever it stands. */
  private pullDenom(denom: number): Chip | undefined {
    for (const stack of this.trayStacks()) {
      const idx = stack.chips.findIndex((c) => sameMoney(c.denom, denom));
      if (idx < 0) continue;
      const chips = stack.chips.splice(idx, 1);
      stack.sync();
      if (stack.empty) this.retire(stack);
      const chip = chips[0];
      if (!chip) return undefined;
      chip.ox = 0;
      chip.oy = 0;
      return chip;
    }
    return undefined;
  }

  /** Break one big chip into its best change below it, right where it stood. */
  private breakChip(denom: number): void {
    for (const stack of this.trayStacks()) {
      const idx = stack.chips.findIndex((c) => sameMoney(c.denom, denom));
      if (idx < 0) continue;
      const chips = stack.chips.splice(idx, 1);
      const old = chips[0];
      if (old) kitDestroy(this.deps.scene, old.img, old.id);
      const at = { x: stack.baseX, y: stack.baseY + slotRel(idx, this.geom()) };
      for (const v of breakdown(denom, denom)) {
        const chip = this.factory(v);
        chip.img.setPosition(at.x, at.y);
        stack.chips.splice(idx, 0, chip);
      }
      stack.sync();
      this.deps.sfx.play("chip-colorup");
      return;
    }
  }

  // --- the color-up ceremony ---

  /** Morph one stack to its minimal chips: the old dissolve, the new drop in. */
  private colorUpStack(stack: ChipStack): Promise<void> {
    const target = breakdown(stack.value);
    if (sameMultiset(target, stack.chips.map((c) => c.denom)) || stack.empty) {
      return Promise.resolve();
    }
    const scene = this.deps.scene;
    const g = this.geom();
    const old = stack.takeAll();
    for (const [i, chip] of old.entries()) {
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
    stack.sync();
    this.deps.sfx.play("chip-colorup");
    return new Promise((resolve) => scene.time.delayedCall(360 + target.length * 70, () => resolve()));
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

  /** A round begins: the money locks as the cards start flying. */
  beginRound(): void {
    this.roundLocked = true;
  }

  /** The player doubles: the stake duplicates to the circle's left. */
  onDouble(line: number): void {
    const main = this.betStack(line) ?? this.betStack(0);
    if (!main) return;
    this.buildSideStack(main.value, this.doubleAnchor(line), line);
    this.deps.sfx.play("act-double-echo");
  }

  /** The player splits: the new line's stake stands under its own hand. */
  onSplit(line: number): void {
    const main = this.betStack(0);
    const stake = main ? main.value : this.lastBet;
    this.buildSideStack(stake, this.betAnchor(line), line);
    this.deps.sfx.play("act-split-zip");
  }

  /** Withdraw a stake and stand it somewhere, house-filling any shortfall. */
  private buildSideStack(stake: number, anchor: { x: number; y: number }, line: number): void {
    const stack = this.newStack("bet", anchor.x, anchor.y);
    stack.line = line;
    const pulled = this.withdraw(stake);
    const chips = pulled ?? [];
    const shortfall = Math.round((stake - sumChips(chips.map((c) => c.denom))) * 2) / 2;
    if (shortfall > 0) {
      for (const v of breakdown(shortfall)) chips.push(this.factory(v));
    }
    for (const chip of chips) {
      const pos = { x: chip.img.x, y: chip.img.y };
      stack.addChips([chip]);
      chip.ox = pos.x - chip.img.x;
      chip.oy = pos.y - chip.img.y;
    }
    stack.sync();
    for (const [i, chip] of stack.chips.entries()) void this.absorbChip(stack, chip, i * CHIPS.stagger);
  }

  /** One line settles: payout lands, losses fly, pushes breathe. */
  async onSettle(line: number, outcome: LineOutcome, net: number): Promise<void> {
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
      // per-stake payouts at the round's true ratio: a natural pays 1.5× its stake as chips
      const totalStake = sumChips(mains.flatMap((s) => s.chips.map((c) => c.denom)));
      const ratio = net / totalStake;
      for (const s of mains) {
        const amount = Math.round(s.value * ratio * 2) / 2;
        if (amount < 0.5) continue; // sub-piece winnings are the house's dust
        await this.flyInPayoutAt(line, amount);
      }
      this.consolidateHalves(line);
      return;
    }
    if (net < 0) {
      await Promise.all(mains.map((s) => this.flyOffTop(s)));
      for (const s of mains) this.retire(s);
      return;
    }
    this.pushPulse(mains);
  }

  /** The hedge is taken: the half-stake stands to the circle's right (the house fronts a dry tray). */
  onInsuranceTaken(amount: number): void {
    this.releaseDrag();
    const anchor = this.insuranceAnchor();
    const stack = this.newStack("insurance", anchor.x, anchor.y);
    const pulled = this.withdraw(amount);
    for (const chip of pulled ?? []) {
      const pos = { x: chip.img.x, y: chip.img.y };
      stack.addChips([chip]);
      chip.ox = pos.x - chip.img.x;
      chip.oy = pos.y - chip.img.y;
    }
    if (!pulled) for (const v of breakdown(amount)) stack.addTop(v);
    stack.sync();
    for (const [i, chip] of stack.chips.entries()) void this.absorbChip(stack, chip, i * CHIPS.stagger);
    this.deps.sfx.play("chip-place");
  }

  /** The hedge settles: won pays 2:1 beside it, lost flies the hedge away. */
  async onInsurance(won: boolean, payout: number): Promise<void> {
    const hedges = this.insuranceStacks();
    if (!won) {
      await Promise.all(hedges.map((s) => this.flyOffTop(s)));
      for (const s of hedges) this.retire(s);
      return;
    }
    const g = this.geom();
    const hedge = this.insuranceAnchor();
    const anchor = { x: hedge.x + g.r * 2.6, y: hedge.y };
    const stack = this.newStack("insurance", anchor.x, anchor.y);
    const top = this.topCenter();
    const values = breakdown(payout);
    for (const [i, denom] of values.entries()) {
      const chip = this.factory(denom);
      stack.addChips([chip]);
      chip.ox = top.x - anchor.x;
      chip.oy = top.y - i * g.band - (anchor.y + slotRel(i, g));
      void this.absorbChip(stack, chip, i * CHIPS.stagger);
      this.deps.scene.time.delayedCall(i * CHIPS.stagger, () => this.deps.sfx.play("chip-place"));
    }
    stack.sync();
    this.deps.sfx.play("payout-cascade");
    await new Promise<void>((resolve) => this.deps.scene.time.delayedCall(values.length * CHIPS.stagger + CHIPS.flyMs, () => resolve()));
  }

  /** A partial loss: split the pile, the lost half flies, the survivor stays. */
  private async partialLoss(stack: ChipStack, total: number, lost: number): Promise<void> {
    const { kept, lostChips } = splittable(total, lost);
    const baseX = stack.baseX;
    const baseY = stack.baseY;
    stack.destroyAll();
    for (const v of [...kept, ...lostChips]) stack.addTop(v);
    stack.setBase(baseX, baseY);
    this.deps.sfx.play("chip-colorup");
    const gone = stack.takeTopN(lostChips.length);
    const flight = this.newStack("winnings", stack.baseX, stack.baseY);
    flight.line = stack.line;
    flight.addChips(gone);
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
      const dx = chip.img.x - top.x;
      const dy = chip.img.y - top.y;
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
    return Promise.all(jobs).then(() => stack.destroyAll());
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
    if (fromBet) kitDestroy(this.deps.scene, fromBet.img, fromBet.id);
    if (fromWin) kitDestroy(this.deps.scene, fromWin.img, fromWin.id);
    win.addTop(1);
    bet.sync();
    win.sync();
    this.deps.sfx.play("chip-place");
  }

  /** The round ends: the felt reopens for chip fidgeting and re-bets. */
  onRoundEnd(): void {
    this.roundLocked = false;
  }

  /** Re-place every stack after a resize or a hands re-solve. */
  relayout(): void {
    this.restackTray();
    for (const stack of this.betStacks()) {
      const a = this.betAnchor(stack.line);
      stack.setBase(a.x, a.y);
    }
    for (const stack of this.winningsStacks()) {
      const a = this.payoutSlot(stack.line);
      stack.setBase(a.x, a.y);
    }
    for (const stack of this.insuranceStacks()) {
      const a = this.insuranceAnchor();
      stack.setBase(a.x, a.y);
    }
    for (const stack of this.stacks) stack.sync();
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
    const slots = this.traySlots();
    const p = (slots[slots.length - 1] ?? { x: this.betAnchor(0).x, y: this.betAnchor(0).y }) as {
      x: number;
      y: number;
    };
    const stack = this.newStack("free", p.x, p.y);
    const demo = [25, 5, 25, 1, 5, 25, 1, 5];
    for (const v of demo) stack.addTop(v);
    void riffleStack({ scene: this.deps.scene, sfx: this.deps.sfx }, stack).then(() => {
      stack.destroyAll();
      this.retire(stack);
    });
  }

  /** Place the last bet again, exactly as the auto-re-bet would. */
  rebetDemo(): void {
    const bet = this.betStack(0);
    if (this.lastBet > 0 && this.trayTotal() + 1e-9 >= this.lastBet && (bet === undefined || bet.empty)) {
      this.autoRebet(this.lastBet);
    }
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

  /** The chip art scale dial. */
  scale(): number {
    return this.artScale;
  }

  /** Set the chip art scale and re-place every sprite. */
  setScale(v: number): void {
    this.artScale = Math.max(0.5, Math.min(2, v));
    for (const stack of this.stacks) stack.sync();
    this.relayout();
  }

  /** True while the wheel-riffle fidget is switched on. */
  riffleEnabled(): boolean {
    return this.riffleOn;
  }

  /** Toggle the wheel-riffle fidget. */
  setRiffleEnabled(v: boolean): void {
    this.riffleOn = v;
  }

  /** Tear the whole board down (scene shutdown). */
  dispose(): void {
    this.dragger?.dispose();
    for (const stack of this.stacks) stack.destroyAll();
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
