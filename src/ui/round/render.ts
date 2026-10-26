/**
 * The live table renderer — the driver's Phaser side (spec E14): hand groups
 * under the stacking law, the dealer's choreography, the HUD fed by the
 * engine, and every animation through the skippable runner.
 */
import Phaser from "phaser";
import type { LineOutcome } from "../../core/resolver.ts";
import type { TableLayout } from "../../layout/table.ts";
import { ANIM, CARD_STACK, CEREMONY, DEBUG, FELT, TONYS } from "../../config.ts";
import { AnimRunner, fade, flash, flip, place, resize } from "../anim.ts";
import type { Deck } from "../decks/deck.ts";
import { backSprite, cardSprite } from "../cardart.ts";
import { deckStack, hiddenSprites, zStep, type StackHandle } from "../cardstack.ts";
import { cutCard, roundRect, text } from "../kit.ts";
import { caption, registerObject } from "../domshell.ts";
import type { RenderPort } from "./driver.ts";

/** Settlement tints: the flash the line's cards pulse through. */
const OUTCOME_TINT: Record<LineOutcome, number> = {
  blackjack: 0xffd700,
  "twenty-one": 0xffd700,
  "super-bonus": 0xffd700,
  win: 0xffffff,
  push: 0xaaaaaa,
  lose: 0xff4444,
  bust: 0xff2222,
  surrender: 0x888888,
  rescue: 0xffffff,
};

/** The center-screen ceremony deck: real card backs at 1:1, box, and run metrics. */
interface CenterDeck {
  sprites: Phaser.GameObjects.Image[];
  x: number;
  y: number;
  w: number;
  h: number;
  step: number;
  n: number;
}

/** The dealt shoe's live rendering: hand groups, dealer row, HUD, stack, marker. */
export class TableRenderer implements RenderPort {
  private runner: AnimRunner;
  private layout: TableLayout;
  private lines = new Map<number, Phaser.GameObjects.Image[]>();
  private up?: Phaser.GameObjects.Image;
  private dealerHits: Phaser.GameObjects.Image[] = [];
  private stack?: StackHandle;
  private dealt = 0;
  private countText?: Phaser.GameObjects.Text;
  private bankrollText?: Phaser.GameObjects.Text;
  private betMarker?: Phaser.GameObjects.Graphics;
  private betLabel?: Phaser.GameObjects.Text;
  private hole?: Phaser.GameObjects.Image;
  private bankroll: number;
  private cutOut = false;
  private revealed = false;
  /** the shoe's back index — one back per shoe, advanced only when the shuffle starts (spec E15) */
  private backIdx = 0;
  /** the end-of-shoe flow owns the table while true */
  private cutActive = false;
  private cutSkipAll = false;
  private cutFloat?: Phaser.GameObjects.Image;
  private cutDebugText?: Phaser.GameObjects.Text;
  private promptSeat?: () => void;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly deck: Deck,
    layout: TableLayout,
    bankroll: number,
    /** the table's true card count — the stack, cut, and exhaustion all derive from it */
    private readonly cards: number,
    /** when a key IS a command, it is not a skip (spec E14's skip law, refined) */
    private readonly isCommand?: (key: string) => boolean,
    /** the a11y bridge for the cut flow's own announcements (spec E8) */
    private readonly announce?: (text: string) => void,
    /** the decoration stream — the cut choreography's arcs, never the shoe's randomness */
    private readonly visualRng: () => number = Math.random,
  ) {
    this.runner = new AnimRunner(() => performance.now());
    this.layout = layout;
    this.bankroll = bankroll;
    scene.events.on(Phaser.Scenes.Events.UPDATE, () => this.runner.update());
    scene.input.on("pointerdown", () => {
      if (this.promptSeat) this.promptSeat();
      else this.runner.skip();
    });
    window.addEventListener("keydown", (e) => {
      if (!this.isCommand?.(e.key)) this.runner.skip();
    });
    this.mount();
  }

  /** Build the standing furniture: the count HUD, the bankroll, the live stack. */
  private mount(): void {
    const l = this.layout;
    this.countText = text(this.scene, l.countHud.x + 8, l.countHud.y + 6, "", {
      id: "count hud",
      sr: "The running and true count, live from the engine.",
      color: FELT.readout,
      size: 16,
    });
    this.bankrollText = text(this.scene, l.bankrollPoint.x, l.bankrollPoint.y, `Bankroll ${this.bankroll}`, {
      id: "bankroll",
      sr: `Bankroll ${this.bankroll} units.`,
      color: FELT.readout,
      size: 15,
    });
    this.bankrollText.setOrigin(0.5, 1);
    this.rebuildStack();
  }

  /** The count-true deck stack: rebuilt at any size change, eroded per deal. */
  private rebuildStack(): void {
    // the escaped cut card survives rebuilds while it waits on the floor (spec E15)
    const escaped = this.cutOut ? this.stack?.cut() : undefined;
    if (this.stack) for (const s of this.stack.sprites) if (s !== escaped) s.destroy();
    const extent = { x: this.layout.shoe.x, y: this.layout.shoe.y, w: this.layout.shoe.w, h: this.layout.shoe.h + this.layout.deckExtra.h };
    this.stack = deckStack(this.scene, this.deck, extent, {
      id: "live deck stack",
      debug: false,
      cell: this.layout.shoe,
      want: { x: 0, y: 0, w: this.layout.metrics.cardW, h: this.layout.metrics.cardH },
      remaining: Math.round(CARD_STACK.pen * this.cards) - this.dealt,
      pen: CARD_STACK.pen,
      max: this.cards,
      perCard: CARD_STACK.deckPx,
      back: this.backIdx,
    });
    // the depth band: the top card rides highest, the whole stack below the live cards (spec E14)
    for (const [i, s] of this.stack.sprites.entries()) s.setDepth(-1 - i * zStep(this.stack.sprites.length));
    // while the real cut card waits on the floor, its in-stack twin stays buried
    if (escaped) this.stack.sprites[this.stack.cutIdx()]?.setVisible(false);
  }

  /** The never-repeat back rule: a fresh shoe never shows the same back twice running (spec E15). */
  private nextBack(): number {
    const n = this.deck.backCount;
    if (n <= 1) return 0;
    return (this.backIdx + 1 + Math.floor(this.visualRng() * (n - 1))) % n;
  }

  /** The shoe stack's position — every card flies from here. */
  private shoePoint(): { x: number; y: number } {
    const s = this.layout.shoe;
    return { x: s.x + s.w / 2, y: s.y + s.h / 2 };
  }

  /** A player card's position: the slot's center, stacked by the alternating-corner law. */
  private playerPoint(line: number, index: number): { x: number; y: number } {
    const slot = this.layout.lineSlots[Math.min(line, this.layout.lineSlots.length - 1)];
    const dx = this.layout.metrics.stackDX;
    const dy = this.layout.metrics.stackDY;
    const x = slot.x + slot.w / 2 - this.layout.metrics.cardW / 2 + (index === 0 ? 0 : (index % 2 === 1 ? -1 : 1) * dx);
    const y = slot.y + slot.h / 2 - this.layout.metrics.cardH / 2 - index * dy;
    return { x, y };
  }

  /** A dealer card's position: the hole holds its seat, the up card shifts left, hits grow right. */
  private dealerPoint(index: number): { x: number; y: number } {
    const d = this.layout.dealer;
    const m = this.layout.metrics;
    const y = d.y + (d.h - m.cardH) / 2;
    const base = d.x + m.cardW / 2; // the hole's seat — it never moves
    if (index === 0) return { x: base, y }; // the hole holds its seat
    if (index === 1) return { x: base - m.cardW - m.dealerGap, y }; // the up card's place, one position left
    const span = d.w + this.layout.countHud.w - m.cardW * 1.5;
    const pitch = Math.min(m.cardW + m.dealerGap, Math.max(0, span) / (index - 1));
    return { x: base + (index - 1) * pitch, y };
  }

  /** Hand the renderer a fresh solve; every later placement uses it. */
  setLayout(l: TableLayout): void {
    this.layout = l;
  }

  /** A round begins: the bet marker shows the fixed unit on the first spot. */
  beginRound(): void {
    const spot = this.layout.betSpots[0];
    this.betMarker?.destroy();
    this.betMarker = roundRect(this.scene, { x: spot.x, y: spot.y, w: spot.w, h: spot.h }, {
      id: "bet marker",
      sr: "One unit bet.",
      color: 0xc8102e,
      radius: spot.w / 2,
    });
    this.betMarker.setDepth(3);
    const label = text(this.scene, spot.x + spot.w / 2, spot.y + spot.h / 2, String(TONYS.betUnits), {
      id: "bet marker label",
      sr: `${TONYS.betUnits} unit.`,
      color: "#ffffff",
      size: Math.max(10, spot.h * 0.4),
    });
    label.setOrigin(0.5, 0.5);
    this.betLabel = label;
  }

  /** Deal one card into its choreographed spot. */
  async dealCard(
    dest: "player" | "dealer",
    line: number,
    role: "initial" | "hit" | "double" | "up" | "hole",
    card: number | undefined,
  ): Promise<void> {
    const from = this.shoePoint();
    const box = { x: from.x, y: from.y, w: this.layout.metrics.cardW, h: this.layout.metrics.cardH };
    if (dest === "player") {
      const list = this.lines.get(line) ?? [];
      const to = this.playerPoint(line, list.length);
      const face = cardSprite(this.scene, this.deck, card ?? 0, box, {
        id: `hand ${line} card ${list.length + 1}`,
        debug: false,
      });
      list.push(face);
      this.lines.set(line, list);
      await place(this.runner, face, from, to, ANIM.place);
      return;
    }
    if (role === "hole") {
      const to = this.dealerPoint(0);
      const back = backSprite(this.scene, this.deck, 0, box, { id: "dealer hole", debug: false });
      this.hole = back;
      await place(this.runner, back, from, to, ANIM.place);
      return;
    }
    if (role === "up") {
      // the up card lands ON the hole, then slides left at the reveal
      const face = cardSprite(this.scene, this.deck, card ?? 0, box, { id: "dealer up", debug: false });
      face.setDepth(2);
      this.up = face;
      await place(this.runner, face, from, this.dealerPoint(0), ANIM.place);
      return;
    }
    const index = 2 + this.dealerHits.length;
    const to = this.dealerPoint(index);
    const face = cardSprite(this.scene, this.deck, card ?? 0, box, {
      id: `dealer card ${index + 1}`,
      debug: false,
    });
    this.dealerHits.push(face);
    await place(this.runner, face, from, to, ANIM.place);
  }

  /** The reveal, in the ruled order: the up card shifts left, then the hole flips in place. */
  async revealHole(card: number): Promise<void> {
    const frame = this.deck.faceFor(card);
    const hole = this.hole;
    if (!hole) return;
    this.revealed = true;
    if (this.up) {
      await place(this.runner, this.up, { x: this.up.x, y: this.up.y }, this.dealerPoint(1), ANIM.place);
    }
    await flip(this.runner, hole, () => {
      hole.setTexture(frame.key);
      hole.setDisplaySize(this.layout.metrics.cardW, this.layout.metrics.cardH);
    }, ANIM.flip);
  }

  /** A split: the band re-solves, the cards resize and re-place. */
  async createLine(): Promise<void> {
    this.relayout();
  }

  /** A line settles: its cards pulse the outcome's tint. */
  async settleLine(line: number, outcome: LineOutcome): Promise<void> {
    const tint = OUTCOME_TINT[outcome];
    const list = this.lines.get(line) ?? [];
    await Promise.all(list.map((img) => flash(this.runner, img, tint, ANIM.flash)));
  }

  /** The round's cards sweep to the discard tray and go out. */
  async endRound(): Promise<void> {
    const d = this.layout.discard;
    const to = { x: d.x + d.w / 2, y: d.y + d.h / 2 };
    const dealerAll = [this.hole, this.up, ...this.dealerHits].filter((x): x is Phaser.GameObjects.Image => Boolean(x));
    const all = [...dealerAll, ...[...this.lines.values()].flat()];
    await Promise.all([
      ...all.map((img) => place(this.runner, img, { x: img.x, y: img.y }, to, ANIM.place)),
      ...all.map((img) => fade(this.runner, img, ANIM.place)),
    ]);
    for (const img of all) img.destroy();
    this.lines.clear();
    this.hole = undefined;
    this.up = undefined;
    this.dealerHits = [];
    this.cutOut = false;
    this.revealed = false;
    this.betMarker?.destroy();
    this.betLabel?.destroy();
    this.betMarker = undefined;
    this.betLabel = undefined;
  }

  /** Counts and shoe state after the latest event — the HUD never recounts; the cut slides at exposure. */
  updateCounts(rc: number, tc: number, dealt: number): void {
    this.dealt = dealt;
    this.countText?.setText(`RC ${rc >= 0 ? "+" : ""}${rc} · TC ${tc >= 0 ? "+" : ""}${tc}`);
    this.stack?.setDealt(dealt);
    if (this.cutOut) this.stack?.cut()?.setVisible(true); // the escaped card outranks erosion
    // the cut card moves the moment erosion exposes it as the deck's top visible sprite (spec E15)
    const hidden = hiddenSprites(dealt, CARD_STACK.group);
    if (!this.cutOut && this.stack && hidden >= this.stack.cutIdx()) {
      this.cutOut = true;
      void this.cutCardOut();
    }
  }

  /** The bankroll readout, live at the chip column's floor. */
  setBankroll(units: number): void {
    this.bankroll = units;
    this.bankrollText?.setText(`Bankroll ${units}`);
  }

  /** The cut card, exposed, slides sideways to the floor of deck extra — it waits there through the last hand (idempotent). */
  async cutCardOut(): Promise<void> {
    const cut = this.stack?.cut();
    const box = this.stack?.cutBox();
    if (!cut || !box) return;
    cut.setAngle(90); // the turn is about the card's own center — it flies sideways, like a cut card
    const e = this.layout.deckExtra;
    const to = { x: e.x + e.w / 2, y: e.y + e.h - box.w / 2 - 4 }; // bottom center, resting on the floor
    cut.setDepth(4);
    await place(this.runner, cut, { x: cut.x, y: cut.y }, to, ANIM.place);
  }

  /** D during the flow: skip everything remaining — the standard half cut applies. */
  requestCutSkip(): void {
    if (!this.cutActive) return;
    this.cutSkipAll = true;
    this.runner.skip();
  }

  /** The end-of-shoe flow (spec E15): the ceremony deck spawns center-screen, shuffles there, takes the cut. */
  async cutFlow(cards: number): Promise<number> {
    this.cutActive = true;
    try {
      this.retireStack();
      this.backIdx = this.nextBack(); // the new shoe's back appears as the shuffle starts — casino two-deck practice
      const deck = this.spawnCenterDeck();
      await this.shuffleWaves(deck);
      if (this.cutSkipAll) {
        this.teardownCenterDeck(deck);
        return this.finishCut(cards);
      }
      this.announce?.("Cut the deck. Arrow keys or the pointer place the red card; click or Enter sets the cut. D deals with a standard cut.");
      caption("Cut the cards.");
      const at = await this.cutPrompt(deck, cards);
      if (this.cutSkipAll) {
        this.teardownCenterDeck(deck);
        return this.finishCut(cards);
      }
      await this.seatCut(deck, at);
      await this.playCut(deck, at);
      this.announce?.(`Cut set. ${cards - at} cards before the shuffle.`);
      return at;
    } finally {
      this.cutActive = false;
      this.cutSkipAll = false;
      this.cutFloat = undefined;
      this.cutDebugText?.destroy();
      this.cutDebugText = undefined;
      this.promptSeat = undefined;
      this.cutOut = false;
      this.dealt = 0;
      this.rebuildStack();
    }
  }

  /** The home stack stands down — the ceremony deck owns the table until the rebuild. */
  private retireStack(): void {
    for (const s of this.stack?.sprites ?? []) s.setVisible(false);
  }

  /** The standard half cut — the skip-all path. */
  private finishCut(cards: number): number {
    this.announce?.("Standard cut. Dealing resumes.");
    return Math.round(cards / 2);
  }

  /** One piece: the ceremony deck's sprites arc out in seeded waves and return, Z reshuffled every return. */
  private async shuffleWaves(deck: CenterDeck): Promise<void> {
    this.announce?.("Shuffling the deck.");
    const sprites = deck.sprites;
    const home = sprites.map((s) => ({ x: s.x, y: s.y }));
    const start = this.runner.skipCount;
    for (let w = 0; w < ANIM.cutShuffle.waves; w++) {
      if (this.cutSkipAll || this.runner.skipCount > start) break;
      await Promise.all(
        sprites.map((s, i) => {
          const side = i % 2 === 0 ? -1 : 1;
          const out = { x: home[i].x + side * deck.w * (1.2 + this.visualRng()), y: home[i].y - deck.h * 0.35 };
          return place(this.runner, s, home[i], out, ANIM.cutShuffle.hop).then(() => {
            s.setDepth(-1 - Math.floor(this.visualRng() * sprites.length) * zStep(sprites.length));
            return place(this.runner, s, out, home[i], ANIM.cutShuffle.hop);
          });
        }),
      );
    }
    // the waves randomize Z mid-shuffle; the deck ends ordered — card 0 (next dealt) renders on top (spec E15)
    for (const [i, s] of sprites.entries()) s.setDepth(-1 - i * zStep(sprites.length));
    if (this.runner.skipCount > start || this.cutSkipAll) {
      for (const [i, s] of sprites.entries()) s.setPosition(home[i].x, home[i].y);
    }
  }

  /** The ceremony deck: the true deck at 1:1 with real backs, center-screen, enlarged — the shuffle and the cut share it (spec E15). */
  private spawnCenterDeck(): CenterDeck {
    const l = this.layout;
    const m = l.metrics;
    const w = m.cardW * CEREMONY.scale;
    const h = m.cardH * CEREMONY.scale;
    const n = this.cards; // one sprite per real card — identifiably a deck
    const step = Math.max(2, (h * CEREMONY.runFrac) / (n - 1));
    const x = l.safe.x + (l.safe.w - w) / 2;
    const y = l.safe.y + (l.safe.h - (h + (n - 1) * step)) / 2;
    const sprites: Phaser.GameObjects.Image[] = [];
    for (let i = 0; i < n; i++) {
      const b = backSprite(this.scene, this.deck, this.backIdx, { x: 0, y: 0, w, h }, {
        id: `ceremony deck card ${i + 1} of ${n}`,
        debug: false,
      });
      b.setPosition(x + w / 2, y + (n - 1 - i) * step + h / 2); // shoe orientation: card 0 — the next card — at the bottom, the pile stacked above it
      b.setDepth(-1 - i * zStep(n));
      sprites.push(b);
    }
    registerObject(`ceremony deck card 1 of ${n}`, "deck", "The shuffled deck, ready for the cut.");
    return { sprites, x, y, w, h, step, n };
  }

  /** The prompt: carry the red card (bottom-center on the pointer); click or Enter sinks it. */
  private cutPrompt(deck: CenterDeck, cards: number): Promise<number> {
    const lo = Math.ceil(cards * 0.1);
    const hi = Math.floor(cards * 0.9);
    let at = Math.min(hi, Math.max(lo, Math.round(cards / 2)));
    const floater = this.spawnCutCard(deck);
    this.moveCut(floater, deck, at);
    return new Promise<number>((resolve) => {
      let done = false;
      const finish = (v: number): void => {
        if (done) return;
        done = true;
        this.promptSeat = undefined;
        window.removeEventListener("keydown", onKey);
        this.scene.input.off("pointermove", onMove);
        resolve(v);
      };
      const onKey = (e: KeyboardEvent): void => {
        if (this.cutSkipAll) return finish(Math.round(cards / 2));
        if (e.key === "ArrowUp") {
          e.preventDefault();
          at = Math.min(hi, at + 1); // moving the cut up takes more cards — shoe orientation
          this.moveCut(floater, deck, at);
          this.announce?.(`Cut position ${at} of ${cards}.`);
        } else if (e.key === "ArrowDown") {
          e.preventDefault();
          at = Math.max(lo, at - 1);
          this.moveCut(floater, deck, at);
          this.announce?.(`Cut position ${at} of ${cards}.`);
        } else if (e.key === "Enter") finish(at);
      };
      const onMove = (p: Phaser.Input.Pointer): void => {
        if (this.cutSkipAll) return;
        // the pointer lives in stripe space: the clicked card is the one whose top edge is under it (spec E15)
        const k = Math.min(deck.n - 1, Math.max(0, Math.round(deck.n - 1 - (p.y - deck.y) / deck.step)));
        at = Math.min(hi, Math.max(lo, k + 1)); // the cut sinks into card k's top edge — in front of everything below it
        floater.setPosition(p.x, p.y - deck.h / 2); // the player carries the card — bottom-center on the pointer
        this.cutDebug(deck, at);
      };
      this.promptSeat = () => finish(at);
      window.addEventListener("keydown", onKey);
      this.scene.input.on("pointermove", onMove);
    });
  }

  /** The red card's floater: a real Image (the baked cut texture) — bottom-center rides the pointer. */
  private spawnCutCard(deck: CenterDeck): Phaser.GameObjects.Image {
    const f = cutCard(this.scene, deck.x, deck.y, deck.w, deck.h, {
      id: "the player's cut card",
      sr: "The cut card — where the shoe stops.",
    });
    f.setDepth(50);
    this.cutFloat = f;
    return f;
  }

  /** The cut boundary's y in the ceremony deck — the front part's cards sit below it (shoe orientation, spec E15). */
  private cutBoundaryY(deck: CenterDeck, at: number): number {
    return deck.y + deck.h / 2 + (deck.n - at - 0.5) * deck.step; // the gap between rows at-1 and at, one step per card
  }

  /** The floating cut card: snapped to the boundary on the deck's center column — the exact spot the seat targets. */
  private moveCut(f: Phaser.GameObjects.Image, deck: CenterDeck, at: number): void {
    f.setPosition(deck.x + deck.w / 2, this.cutBoundaryY(deck, at));
    this.cutDebug(deck, at);
  }

  /** The cut's debug readout — the clicked card, the cut index, the boundary y — behind DEBUG.cut (spec E15). */
  private cutDebug(deck: CenterDeck, at: number): void {
    if (!DEBUG.cut) return;
    if (!this.cutDebugText)
      this.cutDebugText = text(this.scene, deck.x + deck.w / 2 + 12, deck.y, "", {
        id: "cut debug",
        sr: "Debug cut position readout.",
        debug: true,
        size: 13,
        color: "#ffe066",
      });
    this.cutDebugText.setPosition(deck.x + deck.w / 2 + 12, deck.y);
    this.cutDebugText.setText(`k=${at - 1} at=${at} y=${Math.round(this.cutBoundaryY(deck, at))}`);
  }

  /** Seat the floater: it sinks to the boundary — center on the line, interleaved into the deck's depth order. */
  private async seatCut(deck: CenterDeck, at: number): Promise<void> {
    const f = this.cutFloat;
    if (!f) return;
    const boundary = this.cutBoundaryY(deck, at);
    f.setDepth(-1 - (at - 0.5) * zStep(deck.sprites.length)); // inside the deck's order from the first pixel — behind the back section, over the front
    const cx = deck.x + deck.w / 2;
    if (Math.abs(f.x - cx) > 0.5) await place(this.runner, f, { x: f.x, y: f.y }, { x: cx, y: f.y }, ANIM.cutSeq.seat); // square over the gap
    await place(this.runner, f, { x: f.x, y: f.y }, { x: f.x, y: boundary }, ANIM.cutSeq.seat); // straight down
  }

  /** The felt cut, dealt like a dealer (spec E15): aside, up, behind, in line — then the card alone: aside, aligned, in line. */
  private async playCut(deck: CenterDeck, at: number): Promise<void> {
    const front = deck.sprites.slice(0, at); // 1:1 — the cut's sprites, the shoe's bottom at cards
    const f = this.cutFloat;
    // shoe orientation: the front part is dealt last, so it lands in the TOP region — physically underneath
    const frontY = (i: number): number => deck.y + (at - 1 - i) * deck.step + deck.h / 2;
    const back = deck.sprites.slice(at);
    const backY = (j: number): number => deck.y + (deck.n - 1 - j) * deck.step + deck.h / 2;
    const cx = deck.x + deck.w / 2; // every return target is the box's center column — the deck forms dead center (E15)
    const safe = this.layout.safe;
    // the roomier side, the packet's outer edge touching the window edge — capped square to the vertical pull (spec E15)
    const roomR = safe.x + safe.w - 8 - cx - deck.w / 2;
    const roomL = cx - deck.w / 2 - (safe.x + 8);
    const side = roomR >= roomL ? 1 : -1;
    const square = deck.y - safe.y; // the front's vertical travel — the square limit on the horizontal excursion
    const sideX = cx + side * Math.min(side > 0 ? roomR : roomL, Math.max(deck.w, square));
    const backX = cx - side * Math.min(side > 0 ? roomL : roomR, Math.max(deck.w, square)); // the back parts ways on the opposite edge
    const group: Phaser.GameObjects.Image[] = [...front, ...(f ? [f] : [])];
    // (a) symmetric separation: the front packet and the back section part to opposite window edges
    let s0 = this.runner.skipCount;
    await Promise.all([
      ...group.map((s) => place(this.runner, s, { x: s.x, y: s.y }, { x: sideX, y: s.y }, ANIM.cutSeq.part)),
      ...back.map((s) => place(this.runner, s, { x: s.x, y: s.y }, { x: backX, y: s.y }, ANIM.cutSeq.part)),
    ]);
    const apart = (): void => {
      for (const s of group) s.setPosition(sideX, s.y);
      for (const s of back) s.setPosition(backX, s.y);
    };
    if (this.runner.skipCount > s0 || this.cutSkipAll) apart();
    // (b) pull apart: the packet's top touches the window top, the back section's bottom touches the window bottom — fully on screen
    const pulledFrontY = (i: number): number => safe.y + deck.h / 2 + (at - 1 - i) * deck.step;
    const dyBack = safe.y + safe.h - deck.h / 2 - backY(0);
    const pulledCutY = Math.max(safe.y + deck.h / 2, pulledFrontY(at - 1) - deck.h * 0.62);
    s0 = this.runner.skipCount;
    await Promise.all([
      ...front.map((s, i) => place(this.runner, s, { x: s.x, y: s.y }, { x: s.x, y: pulledFrontY(i) }, ANIM.cutSeq.part)),
      ...back.map((s, j) => place(this.runner, s, { x: s.x, y: s.y }, { x: s.x, y: backY(j) + dyBack }, ANIM.cutSeq.part)),
      ...(f ? [place(this.runner, f, { x: f.x, y: f.y }, { x: f.x, y: pulledCutY }, ANIM.cutSeq.part)] : []),
    ]);
    const pulled = (): void => {
      for (const [i, s] of front.entries()) s.setPosition(s.x, pulledFrontY(i));
      for (const [j, s] of back.entries()) s.setPosition(s.x, backY(j) + dyBack);
      f?.setPosition(f.x, pulledCutY);
    };
    if (this.runner.skipCount > s0 || this.cutSkipAll) pulled();
    // (c) the z swap at maximum separation — the packet drops behind while opposite sides, never touching (spec E15)
    for (const [i, s] of group.entries()) s.setDepth(-9 - (i + 1) * zStep(group.length));
    // (b2) both halves return over the deck column at their pulled heights — horizontal only, final z already set
    s0 = this.runner.skipCount;
    await Promise.all([
      ...group.map((s) => place(this.runner, s, { x: s.x, y: s.y }, { x: cx, y: s.y }, ANIM.cutSeq.part)),
      ...back.map((s) => place(this.runner, s, { x: s.x, y: s.y }, { x: cx, y: s.y }, ANIM.cutSeq.part)),
    ]);
    const returned = (): void => {
      for (const s of [...group, ...back]) s.setPosition(cx, s.y);
    };
    if (this.runner.skipCount > s0 || this.cutSkipAll) returned();
    // (d) the exchange: the front descends behind the rising back — vertical only, the deck fusing from both ends
    s0 = this.runner.skipCount;
    await Promise.all([
      ...front.map((s, i) => place(this.runner, s, { x: s.x, y: s.y }, { x: cx, y: frontY(i) }, ANIM.cutSeq.part)),
      ...back.map((s, j) => place(this.runner, s, { x: s.x, y: s.y }, { x: cx, y: backY(j) }, ANIM.cutSeq.part)),
      ...(f ? [place(this.runner, f, { x: f.x, y: f.y }, { x: cx, y: deck.y - deck.h / 2 }, ANIM.cutSeq.part)] : []),
    ]);
    const exchanged = (): void => {
      for (const [i, s] of front.entries()) s.setPosition(cx, frontY(i));
      for (const [j, s] of back.entries()) s.setPosition(cx, backY(j));
      f?.setPosition(cx, deck.y - deck.h / 2);
    };
    if (this.runner.skipCount > s0 || this.cutSkipAll) exchanged();
    // the rotated deck re-bands by its new dealing order — the z IS the canonical band from here on
    for (const [i, s] of front.entries()) s.setDepth(-1 - (deck.n - at + i) * zStep(deck.n));
    for (const [j, s] of back.entries()) s.setDepth(-1 - j * zStep(deck.n));
    if (f) {
      // (d) the cut card slides out to the side a bit — (e) aligns with the cut point — (f) slides in line
      const cutCardAt = Math.round(CARD_STACK.pen * this.cards);
      const penY = deck.y + (deck.n - 1 - cutCardAt) * deck.step + deck.h / 2; // the pen row's center
      f.setDepth(-1 - (cutCardAt - 0.5) * zStep(deck.sprites.length)); // set before any movement — it rides at its final depth, no blip
      s0 = this.runner.skipCount;
      await place(this.runner, f, { x: f.x, y: f.y }, { x: cx + deck.w * 1.25, y: f.y }, ANIM.cutSeq.insert);
      await place(this.runner, f, { x: f.x, y: f.y }, { x: cx + deck.w * 1.25, y: penY }, ANIM.cutSeq.insert);
      await place(this.runner, f, { x: f.x, y: f.y }, { x: cx, y: penY }, ANIM.cutSeq.insert);
      if (this.runner.skipCount > s0 || this.cutSkipAll) f.setPosition(cx, penY);
    }
    // the deck flies home
    s0 = this.runner.skipCount;
    const home = this.shoePoint();
    const foot = { w: this.layout.metrics.cardW, h: this.layout.metrics.cardH };
    const everything: Phaser.GameObjects.Image[] = [...deck.sprites, ...(f ? [f] : [])];
    await Promise.all(
      everything.map((s) =>
        Promise.all([
          place(this.runner, s, { x: s.x, y: s.y }, home, ANIM.cutSeq.ret),
          resize(this.runner, s, { w: s.displayWidth, h: s.displayHeight }, foot, ANIM.cutSeq.ret),
        ]).then(() => s.destroy()),
      ),
    );
    if (this.runner.skipCount > s0 || this.cutSkipAll) for (const s of everything) s.destroy();
  }

  /** Drop the prompt's deck without ceremony (the skip-all path). */
  private teardownCenterDeck(deck: CenterDeck): void {
    for (const s of deck.sprites) s.destroy();
    this.cutFloat?.destroy();
  }

  /** Place one dealer sprite at its choreographed spot for its role index. */
  private setDealer(img: Phaser.GameObjects.Image, index: number): void {
    const p = this.dealerPoint(index);
    img.setPosition(p.x, p.y);
    img.setDisplaySize(this.layout.metrics.cardW, this.layout.metrics.cardH);
  }

  /** Re-place every live sprite from a fresh solve (resize, split). */
  relayout(): void {
    this.rebuildStack();
    this.countText?.setPosition(this.layout.countHud.x + 8, this.layout.countHud.y + 6);
    this.bankrollText?.setPosition(this.layout.bankrollPoint.x, this.layout.bankrollPoint.y);
    for (const [line, list] of this.lines) {
      for (const [i, img] of list.entries()) {
        const p = this.playerPoint(line, i);
        img.setPosition(p.x, p.y);
        img.setDisplaySize(this.layout.metrics.cardW, this.layout.metrics.cardH);
      }
    }
    if (this.hole) this.setDealer(this.hole, 0);
    if (this.up) this.setDealer(this.up, this.revealed ? 1 : 0);
    for (const [k, img] of this.dealerHits.entries()) this.setDealer(img, 2 + k);
  }
}
