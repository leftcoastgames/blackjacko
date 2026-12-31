/**
 * The live table renderer — the driver's Phaser side (spec E14): hand groups
 * under the stacking law, the dealer's choreography, the HUD fed by the
 * engine, and every animation through the skippable runner.
 */
import Phaser from "phaser";
import type { LineOutcome, RoundEvent } from "../../core/resolver.ts";
import type { Action } from "../../core/strategy/view.ts";
import { dealerPitch, insuranceLineY, type Rect, type TableLayout } from "../../layout/table.ts";
import { ANIM, CARD, CARD_STACK, CEREMONY, DEBUG, FELT, HEAT_METER } from "../../config.ts";
import { formatMoney } from "../chips/defs.ts";
import { AnimRunner, curveTo, delay, easeInOutSine, easeOutQuad, flash, flip, place, resize, shouldSkip } from "../anim.ts";
import type { Deck } from "../decks/deck.ts";
import { backSprite, cardSprite, fitIn } from "../cardart.ts";
import { ceremonyGroup, ceremonyStep, deckStack, hiddenSprites, isShoeStyle, shoeStack, zStep, type StackHandle } from "../cardstack.ts";
import { cutCard, circle, curtain, destroy, graphics, image, interactive, rect, text } from "../kit.ts";
import { SIDE_BETS, paytableFor, type SideBetId } from "../../core/sidebets.ts";
import { caption, registerObject, feltKeysMuted, anyModalOpen } from "../domshell.ts";
import { type TableModel, emptyTable, modelBeginRound, modelDeal, modelReveal, modelUnreveal, modelSplit, modelSweep, rewindDiscardModel, restoreModel } from "./table-model.ts";
import { sparkTexture } from "../fx/textures.ts";
import type { RenderPort } from "./driver.ts";

/** The settlement tints: the flash the line's cards pulse through. */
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
  /** the rising-shoe wrapper — set while the sprites ride the shuffler's container (ruled 2026-10-30) */
  container?: Phaser.GameObjects.Container;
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
  /** the ledger — the renderer's own copy of the table model, mutated at every sprite site; the census holds it against the sprites and the driver's truth */
  private ledger: TableModel = emptyTable();
  private up?: Phaser.GameObjects.Image;
  private dealerHits: Phaser.GameObjects.Image[] = [];
  private stack?: StackHandle;
  /** the shoe stack is currently on the table — a resize repositions it, and nothing else may conjure it */
  private stackStanding = false;
  private dealt = 0;
  /** the table's deck count — deck-stack vs shoe-row derives from it (ruled 2026-10-29) */
  private decks = 1;
  /** the CSM marker — the conveyor replaces the depleting row when the table is a machine (ruled 2026-11-07) */
  private csm = false;
  /** the conveyor's card sprites: the left card is top-Z, the trail runs off the right edge (ruled 2026-11-07) */
  private conveyor: Phaser.GameObjects.Image[] = [];
  /** the conveyor's shift chain — shifts serialize with each other but never block the deal beat (ruled 2026-11-07) */
  private csmChain: Promise<void> = Promise.resolve();
  private countText?: Phaser.GameObjects.Text;
  private bankrollText?: Phaser.GameObjects.Text;
  /** the heat meter (E22): the track along the pit's top and the Graphics-drawn fill — hidden until the watch mounts them */
  private heatTrack?: Phaser.GameObjects.Rectangle;
  private heatFillGfx?: Phaser.GameObjects.Graphics;
  private heatShown = false;
  /** the last gauge the dials reported — the watch mounts the meter already filled to it */
  private heatGaugeValue = 50;
  /** the width fraction the fill last drew — the tween's start */
  private heatFillValue = 50;
  /** the settle law's acting pulse (E24) — the pinned-full meter breathes while the lock holds */
  private heatCoolPulse?: Phaser.Tweens.Tween;
  /** the rack-sort tap — the feltscene bridges it to the chip board */
  private bankrollCb?: () => void;

  /** The bankroll readout doubles as the rack-sort button — the board answers the tap. */
  onBankrollTap(cb: () => void): void {
    this.bankrollCb = cb;
  }
  private hole?: Phaser.GameObjects.Image;
  private bankroll: number;
  private cutOut = false;
  /** the escaped cut card itself — tracked apart from the stack so no rebuild can orphan it (spec E15) */
  private cutFloor?: Phaser.GameObjects.Image;
  /** the shoe's cut index — the driver's truth, one home for the surfacing threshold and the drawn mark */
  private cutAt = 0;
  private revealed = false;
  /** the shoe's back index — one back per shoe, advanced only when the shuffle starts (spec E15) */
  private backIdx = 0;
  /** the end-of-shoe flow owns the table while true */
  private cutActive = false;
  private cutSkipAll = false;
  private cutFloat?: Phaser.GameObjects.Image;
  /** the insurance line's drawn arc and its word — drawn on offer, faded after resolution (ruled 2026-10-30) */
  private insuranceLineArt?: Phaser.GameObjects.Graphics;
  private insuranceLineText?: Phaser.GameObjects.Text;
  private insuranceLinePhase: "hidden" | "shown" = "hidden";
  /** true once the hedge is taken — the line's lifetime rides the bet (the operator's law, 2026-12-22) */
  private insuranceHeld = false;
  private cutDebugText?: Phaser.GameObjects.Text;
  /** the cut prompt is live — presses belong to it; the release seats (2.5.2) */
  private cutPromptLive = false;
  /** the discard pile: settled cards, face down, count-true (spec E15) */
  private discards: Phaser.GameObjects.Image[] = [];
  /** the physical cards in the tray — one painted sprite per four (ruled 2026-11-07) */
  private discardCount = 0;
  /** the ceremony deck's post-shuffle order: slot → sprite; row truth after the waterfall (spec E15) */
  private ceremonyOrder?: number[];
  /** the ceremony's cards-per-sprite — the screen-reactive compression ruling (2026-10-29) */
  private ceremonyGroup = 1;
  /** the live hand count — the split's re-solve input (spec E15) */
  private handCount = 1;
  /** the standing bet spot's caption — the ring itself is the chip board's painted circle */
  private betSpotText?: Phaser.GameObjects.Text;
  /** the active side-bet spots: circle, label, pay print, title, and border box per staked bet — all tracked so a rebuild leaks nothing (erratum E21) */
  private sideBetUi: { circle: Phaser.GameObjects.Image; label: Phaser.GameObjects.Text; bet: SideBetId; pay: Phaser.GameObjects.Text; title: Phaser.GameObjects.Text; box: Phaser.GameObjects.Rectangle }[] = [];
  /** the felt's side-bet config — which bets carry spots this table */
  private sideBetConfig: SideBetId[] = [];
  /** the pay-table tap door — the felt's rules window opens for the tapped bet (ruled 2026-11-13) */
  onPayTableTap?: (bet: SideBetId) => void;
  /** the pamphlet tap door — the house's myths window opens for the tapped pamphlet (E22) */
  onPamphletTap?: () => void;
  /** the pamphlet (E22/E24): the folded packet parked over the count HUD while its effect hangs */
  private pamphletShadow?: Phaser.GameObjects.Rectangle;
  private pamphletCover?: Phaser.GameObjects.Rectangle;
  private pamphletCreaseL?: Phaser.GameObjects.Rectangle;
  private pamphletCreaseR?: Phaser.GameObjects.Rectangle;
  private pamphletText?: Phaser.GameObjects.Text;
  /** the ceremony's click curtain: standing while a cut flow runs, it swallows every object-level pointer (ruled 2026-11-23) */
  private ceremonyCurtain?: Phaser.GameObjects.Zone;

  constructor(
    private readonly scene: Phaser.Scene,
    private deck: Deck,
    layout: TableLayout,
    bankroll: number,
    /** the table's true card count — the stack, cut, and exhaustion all derive from it */
    private cards: number,
    /** when a key IS a command, it is not a skip (spec E14's skip law, refined) */
    private readonly isCommand?: (key: string) => boolean,
    /** the a11y bridge for the cut flow's own announcements (spec E8) */
    private readonly announce?: (text: string, opts?: { speaker?: string; important?: boolean }) => void,
    /** the decoration stream — the cut choreography's arcs, never the shoe's randomness */
    private readonly visualRng: () => number = Math.random,
    /** the hands-aware re-solve: a split runs the felt's full reflow path (spec E15) */
    private readonly resolve?: (hands: number) => void,
    /** true when a press lands on a chip — the cut never seats on a chip gesture */
    private readonly chipHit?: (x: number, y: number) => boolean,
    /** the ceremony's edges: the felt locks chip input while a cut flow owns the table (ruled 2026-11-23) */
    private readonly onCeremony?: (active: boolean) => void,
  ) {
    this.runner = new AnimRunner(() => performance.now());
    this.layout = layout;
    this.bankroll = bankroll;
    this.cutAt = Math.round(CARD_STACK.pen * cards); // the mount default — the driver's first tick brings the shoe's truth
    scene.events.on(Phaser.Scenes.Events.UPDATE, () => {
      this.runner.update();
      this.processFeltHover(); // the felt's clickables wear the hover outline (nit 9, 2026-12-22)
    });
    scene.input.on("pointerdown", (p: Phaser.Input.Pointer) => {
      if (this.chipHit?.(p.x, p.y)) return; // a chip gesture: neither seat the cut nor skip a beat
      if (this.cutPromptLive) return; // the prompt owns this press — the release seats it (WCAG 2.5.2)
      this.runner.skip();
    });
    let commandAt = Number.NEGATIVE_INFINITY; // any command press blacks out skips for the grace — the first beat must show (ruled 2026-10-30)
    // capture phase: judge command-ness before the controls' listener fires the command and flips the bar to busy
    window.addEventListener("keydown", (e) => {
      if (feltKeysMuted(e)) return; // the menu mutes the felt's keys (ruled 2026-10-30)
      if (this.isCommand?.(e.key)) {
        commandAt = performance.now();
        return; // a command press is never a skip
      }
      if (shouldSkip(commandAt, performance.now(), ANIM.commandGrace)) this.runner.skip();
    }, true);
    this.mount();
  }

  /** Adopt a resolved deck: the swap ceremony calls this before rebuilding any art. */
  setDeck(deck: Deck): void {
    this.deck = deck;
  }

  /** Build the standing furniture: the count HUD, the bankroll, the live stack. */
  private mount(): void {
    const l = this.layout;
    // the universal table-text style: white fill, black stroke — meta-UI rides at depth 100 (ruled 2c.4)
    const meta = { stroke: "#000000", strokeWidth: 3 } as const;
    this.countText = text(this.scene, l.countHud.x + 8, l.countHud.y + 6, "RC\n+0\nTC\n+0", {
      id: "count hud",
      sr: "The running and true count, live from the engine.",
      color: FELT.readout,
      size: l.metrics.textSize,
      ...meta,
    });
    this.countText.setDepth(100);
    this.bankrollText = text(this.scene, l.bankrollPoint.x, l.bankrollPoint.y, `Bankroll ${formatMoney(this.bankroll)}`, {
      id: "bankroll",
      sr: `Bankroll ${formatMoney(this.bankroll)} units.`,
      color: FELT.readout,
      size: l.metrics.textSize,
      ...meta,
    });
    // the readout doubles as the rack-sort button — the board answers the tap
    interactive(this.bankrollText);
    this.bankrollText.on("pointerdown", () => this.bankrollCb?.());
    // anchored at the felt border on the chip column's side — long numbers grow inward, never off the felt
    this.bankrollText.setOrigin(l.axisFlip ? 0 : 1, 1);
    this.bankrollText.setDepth(100);
    // the standing bet spot's caption: centered in the chip-hugging circle the chip board paints (ruled 2c.1)
    const bc = this.betCircle();
    this.betSpotText = text(this.scene, bc.x, bc.y, "BET", {
      id: "bet label",
      sr: "Bet.",
      color: "#ffffff",
      size: Math.max(9, bc.r * 0.8),
      align: "center",
      ...meta,
    });
    this.betSpotText.setOrigin(0.5);
    this.betSpotText.setDepth(-19);
    // the heat meter (E22): a slim fill bar along the pit's top — hidden until the watch mounts it,
    // already filled to the silent accrual (the reveal's horror, rendered); the number never shows.
    // the fill draws through Graphics — Shapes cache their geometry, so width tweens are silent no-ops
    const mt = { x: l.pit.x + 4, y: l.pit.y + 2, w: Math.max(40, l.pit.w - 8), h: HEAT_METER.height };
    this.heatTrack = rect(this.scene, mt, { id: "heat meter", sr: "The pit's heat meter — it fills while the pit boss watches.", color: HEAT_METER.track, alpha: HEAT_METER.trackAlpha });
    this.heatTrack.setDepth(100).setVisible(false);
    this.heatFillGfx = graphics(this.scene, { id: "heat meter fill", sr: "" }); // TEMP (probe-side): the live truth reads through __numero.heatMeter — ditched at the arc's close
    this.heatFillGfx.setDepth(101).setVisible(false);
  }

  /** The heat meter's paint (E22): the fill redraws at the live width — Shapes cache their geometry, so the bar draws through Graphics. */
  private paintHeatMeter(gauge: number): void {
    const track = this.heatTrack;
    const fill = this.heatFillGfx;
    if (!track || !fill) return;
    const w = Math.max(0, Math.min(100, gauge)) / 100 * track.width;
    fill.clear();
    if (w > 0) {
      fill.fillStyle(HEAT_METER.fill, HEAT_METER.fillAlpha);
      fill.fillRect(track.x, track.y, w, HEAT_METER.height);
    }
  }

  /** TEMP (probe-side, E22): the meter's live truth — the console reads it when a flash hunts; ditched at the arc's close. */
  heatMeterState(): object {
    return {
      shown: this.heatShown,
      gauge: this.heatGaugeValue,
      fill: this.heatFillValue,
      trackVisible: this.heatTrack?.visible ?? null,
      fillVisible: this.heatFillGfx?.visible ?? null,
      trackAlpha: this.heatTrack?.alpha ?? null,
      fillAlpha: this.heatFillGfx?.alpha ?? null,
      trackW: this.heatTrack?.width ?? null,
    };
  }

  /** Heat (E22): the watch fires — the meter mounts already filled to the silent accrual. */
  async heatWatched(): Promise<void> {
    const track = this.heatTrack;
    const fill = this.heatFillGfx;
    if (!track || !fill || this.heatShown) return;
    this.heatShown = true;
    this.heatFillValue = this.heatGaugeValue;
    this.paintHeatMeter(this.heatGaugeValue); // the file was open the whole time — it shows at its true level
    track.setVisible(true).setAlpha(0);
    fill.setVisible(true).setAlpha(0);
    this.scene.tweens.add({ targets: [track, fill], alpha: 1, duration: 600, ease: "Sine.easeOut" }); // the one-way settle-in — a yoyo here faded the meter straight back out (the quarter-second flash, ruled 2026-11-21)
    this.scene.tweens.add({ targets: [track, fill], y: "+=2", duration: 300, ease: "Sine.easeOut", yoyo: true }); // the mount's micro-drop, on its own tween
  }

  /** Heat (E22, E24): the gauge's live value after each round — the fill tweens, filling and draining visibly; the settle law's lock pins the fill full with a slow pulse. */
  heatGauge(gauge: number, watched: boolean, cooling = false): void {
    this.heatGaugeValue = gauge;
    if (this.heatShown && watched && gauge !== this.heatFillValue) {
      const proxy = { v: this.heatFillValue };
      this.scene.tweens.add({ targets: proxy, v: gauge, duration: 450, ease: "Sine.easeOut", onUpdate: () => this.paintHeatMeter(proxy.v) });
      this.heatFillValue = gauge;
    }
    const fill = this.heatFillGfx;
    if (!fill) return;
    if (cooling && !this.heatCoolPulse) {
      this.heatCoolPulse = this.scene.tweens.add({ targets: fill, alpha: { from: 1, to: 0.55 }, duration: 700, yoyo: true, repeat: -1, ease: "Sine.easeInOut" }); // the pit is acting — the pinned-full meter breathes
    } else if (!cooling && this.heatCoolPulse) {
      this.heatCoolPulse.stop();
      this.heatCoolPulse = undefined;
      fill.setAlpha(1);
    }
  }

  /** Heat (E22): the zero-hold completed — the meter fades down with the pit's un-watch. */
  async heatReturned(): Promise<void> {
    const track = this.heatTrack;
    const fill = this.heatFillGfx;
    if (!track || !fill || !this.heatShown) return;
    this.heatShown = false;
    this.scene.tweens.add({
      targets: [track, fill],
      alpha: 0,
      duration: 800,
      ease: "Sine.easeIn",
      onComplete: () => {
        track.setVisible(false);
        fill.setVisible(false);
        track.setAlpha(1);
        fill.setAlpha(1);
      },
    });
  }

  /** Heat (E22): the session boundary — the meter hides instantly; the sitting died clean. */
  heatSessionEnd(): void {
    const track = this.heatTrack;
    const fill = this.heatFillGfx;
    if (!track || !fill) return;
    this.heatShown = false;
    this.scene.tweens.killTweensOf([track, fill]);
    track.setVisible(false).setAlpha(1);
    fill.setVisible(false).setAlpha(1);
  }

  /** The pamphlet (E22/E24): the folded packet parked over the count HUD while its effect hangs — tap the cover for the house's tips. */
  setPamphlet(up: boolean): void {
    if (up) {
      if (!this.pamphletCover) this.buildPamphlet(false); // the hang's arrival — the paper settles in
      this.countText?.setVisible(false); // the HUD is covered (E22): the paper is the felt's truth now
    } else {
      this.destroyPamphlet();
      this.countText?.setVisible(true);
    }
  }

  /** Build the folded packet once: shadow, cover, the folds' wrap shading, and the cover's printed title. */
  private buildPamphlet(instant: boolean): void {
    const box = this.layout.countHud;
    const panelW = box.h * 0.73; // one brochure panel, shrunk by a third (E24)
    const panelH = panelW * (8.5 / 3.667); // the panel stands at the letter's full height (E24's trifold law)
    const x = box.x + (box.w - panelW) / 2; // centered over the count cell
    const y = box.y; // top-anchored at the cell's top — the letter stands down toward the dealer band
    const ts = this.layout.metrics.textSize;
    this.pamphletShadow = rect(this.scene, { x: x + 4, y: y + 5, w: panelW, h: panelH }, { id: "pamphlet shadow", sr: "The pamphlet's shadow on the felt.", color: 0x1a1208 });
    this.pamphletShadow.setDepth(-11).setAlpha(instant ? 0.3 : 0);
    this.pamphletCover = rect(this.scene, { x, y, w: panelW, h: panelH }, { id: "pamphlet cover", sr: "A folded house pamphlet covers the count display. Tap it to read the house's tips.", color: 0xf3ead6 });
    this.pamphletCover.setDepth(-10).setAlpha(instant ? 1 : 0);
    this.pamphletCreaseL = rect(this.scene, { x: x + 3, y: y + 6, w: 4, h: panelH - 12 }, { id: "pamphlet fold left", sr: "The pamphlet's left fold shading.", color: 0xd9c8a4 });
    this.pamphletCreaseL.setDepth(-9.9).setAlpha(instant ? 1 : 0);
    this.pamphletCreaseR = rect(this.scene, { x: x + panelW - 7, y: y + 6, w: 4, h: panelH - 12 }, { id: "pamphlet fold right", sr: "The pamphlet's right fold shading.", color: 0xd9c8a4 });
    this.pamphletCreaseR.setDepth(-9.9).setAlpha(instant ? 1 : 0);
    this.pamphletText = text(this.scene, x + panelW / 2, y + panelH * 0.28, "PLAY\nSMART", { id: "pamphlet label", color: "#8a1c1c", size: Math.max(12, Math.floor(ts * 1.2)), align: "center" });
    this.pamphletText.setOrigin(0.5, 0.5);
    this.pamphletText.setDepth(-9.8).setAlpha(instant ? 1 : 0);
    interactive(this.pamphletCover);
    this.pamphletCover.on("pointerup", () => this.onPamphletTap?.());
    if (!instant) {
      const parts = [this.pamphletShadow, this.pamphletCover, this.pamphletCreaseL, this.pamphletCreaseR, this.pamphletText];
      const finalAlpha = [0.3, 1, 1, 1, 1];
      parts.forEach((p, i) => {
        p.setAlpha(0);
        p.y -= 10;
        this.scene.tweens.add({ targets: p, alpha: finalAlpha[i], y: "+=10", duration: 380, delay: i * 40, ease: "Quad.easeOut" }); // the paper settles in, part by part
      });
    }
  }

  /** Re-seat the packet at the fresh solve — an instant rebuild, no tween, no flicker (E24). */
  placePamphlet(): void {
    if (!this.pamphletCover) return;
    this.destroyPamphlet();
    this.buildPamphlet(true);
  }

  /** Tear the packet down — the count HUD's truth returns. */
  private destroyPamphlet(): void {
    if (this.pamphletShadow) destroy(this.scene, this.pamphletShadow, "pamphlet shadow");
    if (this.pamphletCover) destroy(this.scene, this.pamphletCover, "pamphlet cover");
    if (this.pamphletCreaseL) destroy(this.scene, this.pamphletCreaseL, "pamphlet fold left");
    if (this.pamphletCreaseR) destroy(this.scene, this.pamphletCreaseR, "pamphlet fold right");
    if (this.pamphletText) destroy(this.scene, this.pamphletText, "pamphlet label");
    this.pamphletShadow = undefined;
    this.pamphletCover = undefined;
    this.pamphletCreaseL = undefined;
    this.pamphletCreaseR = undefined;
    this.pamphletText = undefined;
  }

  /** The insurance line's paint: `frac` of the arc drawn, `letters` of the word typed in — white, no fill (ruled 2026-10-30). */
  private paintInsuranceLine(frac = 1, letters = 9): void {
    const line = this.layout.insuranceLine;
    if (!this.insuranceLineArt) {
      this.insuranceLineArt = graphics(this.scene, {
        id: "insurance line",
        sr: "The insurance line — hedges stand on the curve above the hand they insure.",
      });
      this.insuranceLineArt.setDepth(-16);
      this.insuranceLineText = text(this.scene, 0, 0, "", {
        id: "insurance line label",
        sr: "Insurance.",
        color: "#ffffff",
        size: 12,
        align: "center",
        stroke: "#000000",
        strokeWidth: 3,
      });
      this.insuranceLineText.setOrigin(0.5, 0.5);
      this.insuranceLineText.setDepth(-15);
    }
    this.insuranceLineArt.setVisible(true);
    this.insuranceLineArt.setAlpha(1);
    this.insuranceLineText?.setVisible(true);
    this.insuranceLineText?.setAlpha(1);
    const g = this.insuranceLineArt;
    g.clear();
    g.lineStyle(Math.max(2, line.h * 0.21), 0xffffff, 0.95); // white, no fill — thin enough that the felt reads beneath (ruled 2026-10-30)
    g.beginPath();
    // the sag is the layout's own parabola, sampled — the chips stand on exactly this curve
    const steps = 24;
    const drawn = Math.max(1, Math.round(steps * Math.min(1, frac)));
    for (let k = 0; k <= drawn; k++) {
      const x = line.x + (line.w * k) / steps;
      const y = insuranceLineY(line, x);
      if (k === 0) g.moveTo(x, y);
      else g.lineTo(x, y);
    }
    g.strokePath();
    this.insuranceLineText?.setPosition(line.x + line.w / 2, line.y + line.h);
    this.insuranceLineText?.setFontSize(Math.max(10, line.h * 0.34)); // the letters fit inside the bar
    this.insuranceLineText?.setText(letters <= 0 ? "" : "INSURANCE".slice(0, Math.min(9, letters)));
  }

  /** The count-true stack: a deck under the shoe cell, or — past three decks — a shoe row in the pit (ruled 2026-10-29). */
  private rebuildStack(): void {
    if (this.csm) {
      this.buildConveyor(); // the CSM's conveyor replaces the depleting row — no cut card, no erosion (ruled 2026-11-07)
      return;
    }
    this.stackStanding = true; // a build is a standing shoe
    // the escaped cut card survives rebuilds while it waits on the floor (spec E15)
    if (this.stack) for (const s of this.stack.sprites) if (s !== this.cutFloor) s.destroy();
    const base = {
      debug: false,
      cell: this.layout.shoe,
      want: { x: 0, y: 0, w: this.layout.metrics.cardW, h: this.layout.metrics.cardH },
      remaining: this.cutAt - this.dealt,
      pen: this.cutAt / this.cards,
      max: this.cards,
      back: this.backIdx,
    };
    this.stack = isShoeStyle(this.decks)
      ? shoeStack(
          this.scene,
          this.deck,
          this.shoeExtent(),
          { ...base, id: "live shoe stack", perCard: CARD_STACK.shoePx },
          this.layout.axisFlip ? "right" : "left",
        )
      : deckStack(
          this.scene,
          this.deck,
          { x: this.layout.shoe.x, y: this.layout.shoe.y, w: this.layout.shoe.w, h: this.layout.shoe.h + this.layout.deckExtra.h },
          { ...base, id: "live deck stack", perCard: CARD_STACK.deckPx },
        );
    // the depth band: the top card rides highest, the whole stack under the chips' band (spec E14; the sitting law, 2026-12-22)
    for (const [i, s] of this.stack.sprites.entries()) s.setDepth(-6.5 - i * zStep(this.stack.sprites.length));
    this.applyCutGate(this.dealt); // the gate rides the live dealt count — a rebuild matches the live stack (spec E15)
    this.applyPsychic(); // the rebuild's fresh sprites — the face re-asserts on the new mouth (ruled 2026-11-10)
  }

  /** The shoe row's bleed extent: the shoe cell through the pit — it runs toward the pit, never the discard (ruled 2026-10-29). */
  private shoeExtent(): Rect {
    const l = this.layout;
    const x = l.axisFlip ? l.shoe.x : l.pit.x;
    const right = l.axisFlip ? l.pit.x + l.pit.w : l.shoe.x + l.shoe.w;
    return { x, y: l.shoe.y, w: right - x, h: l.shoe.h };
  }

  /** The in-stack cut card's visibility law: a buried sliver until erosion reaches it, hidden until its deal beat, shown once escaped (spec E15). */
  private applyCutGate(dealt: number): void {
    const stack = this.stack;
    if (!stack) return;
    const cut = stack.cut();
    if (!cut) return;
    const buried = hiddenSprites(dealt, CARD_STACK.group) < stack.cutIdx();
    cut.setVisible(buried || (this.cutOut && cut === this.cutFloor));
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

  /** The CSM marker: the conveyor replaces the depleting row — the felt sets it before any build (ruled 2026-11-07). */
  setCsm(on: boolean): void {
    this.csm = on;
  }

  /** The conveyor's slot pitch — cards ride nearly on top of each other, a small gap only, like the shoe row (ruled 2026-11-07). */
  private csmSlot(): number {
    return this.layout.metrics.cardW * 0.12;
  }

  /** The CSM's conveyor: a reversed mini shoe at the shoe cell — exactly eight cards, the left card rides top-Z, the trail sinks right (ruled 2026-11-07). */
  private buildConveyor(): void {
    this.conveyor.forEach((s) => s.destroy());
    this.conveyor = [];
    this.stackStanding = true; // the conveyor stands — a resize repositions it, never conjures one (ruled 2026-11-07)
    const cell = this.layout.shoe;
    const m = this.layout.metrics;
    const slot = this.csmSlot();
    const n = 8;
    for (let i = 0; i < n; i++) {
      const b = backSprite(
        this.scene,
        this.deck,
        this.backIdx, // the machine never gets a new shoe — one deck back, for the machine's whole life (ruled 2026-11-07)
        { x: cell.x + m.cardW / 2 + i * slot, y: cell.y + cell.h / 2, w: m.cardW, h: m.cardH },
        { id: `csm conveyor ${i + 1} of ${n}`, debug: false },
      );
      b.setDepth(-8 - i * 0.01); // the conveyor's furniture band — above the felt prints, under the chips (the sitting law, 2026-12-22)
      this.conveyor.push(b);
    }
    this.applyPsychic(); // the conveyor rebuilt — the face re-asserts on the take end (ruled 2026-11-10)
  }

  /** The CSM session's opening: the conveyor slides in from the right edge — no cut card, nothing to cut (ruled 2026-11-07). */
  async csmIntro(): Promise<void> {
    this.buildConveyor();
    const slot = this.csmSlot();
    const s0 = this.runner.skipCount;
    const targets = this.conveyor.map((s) => s.x);
    const edge = this.layout.safe.x + this.layout.safe.w + this.layout.metrics.cardW * 2;
    this.conveyor.forEach((s, i) => s.setX(edge + i * slot));
    await Promise.all(
      this.conveyor.map((s, i) => place(this.runner, s, { x: edge + i * slot, y: s.y }, { x: targets[i], y: s.y }, ANIM.cutSeq.ret)),
    );
    if (this.runner.skipCount > s0) this.conveyor.forEach((s, i) => s.setX(targets[i]));
  }

  /** The conveyor's public door: queue one shift on the chain — beside the dealt card's flight, never a beat of its own (ruled 2026-11-07). */
  queueCsmShift(): void {
    // fire-and-forget by law: the conveyor's slide runs beside the dealt card's flight — CSM hands keep shoe speed (ruled 2026-11-07)
    this.csmChain = this.csmChain.then(() => this.csmShift()).catch(() => undefined);
  }

  /** One shift: the taken card's sprite goes with the deal, the row slides a slot left, a fresh back feeds from the screen edge — always exactly eight. */
  private async csmShift(): Promise<void> {
    if (this.conveyor.length === 0) return;
    const slot = this.csmSlot();
    const s0 = this.runner.skipCount;
    const taken = this.conveyor.shift() as Phaser.GameObjects.Image; // the taken card's sprite — the dealt card flies from this spot
    taken.destroy();
    const moves = this.conveyor.map((s) => ({ s, from: s.x }));
    const last = this.conveyor[this.conveyor.length - 1];
    const edge = this.layout.safe.x + this.layout.safe.w + this.layout.metrics.cardW;
    const fresh = backSprite(
      this.scene,
      this.deck,
      this.backIdx, // the machine's one back — the feed never changes it (ruled 2026-11-07)
      { x: edge, y: last.y, w: this.layout.metrics.cardW, h: this.layout.metrics.cardH },
      { id: "csm conveyor feed", debug: false },
    );
    fresh.setDepth(-8 - this.conveyor.length * 0.01); // the feed's slot at the trail's end — the left rides highest (the sitting law, 2026-12-22)
    this.conveyor.push(fresh);
    await Promise.all([
      ...moves.map(({ s, from }) => place(this.runner, s, { x: from, y: s.y }, { x: from - slot, y: s.y }, ANIM.cutSeq.ret)),
      place(this.runner, fresh, { x: edge, y: last.y }, { x: last.x, y: last.y }, ANIM.cutSeq.ret),
    ]);
    this.conveyor.forEach((s, i) => s.setDepth(-8 - i * 0.01)); // the band renormalizes after the slide — the left rides highest (the sitting law, 2026-12-22)
    if (this.runner.skipCount > s0) fresh.setX(last.x);
    this.applyPsychic(); // the shift moved the take end — the face re-asserts on the new mouth (ruled 2026-11-10)
  }

  /** The refill: the discard pile flies directly right at its own height — across the pit, over the conveyor, off the screen — the machine takes its cards back (ruled 2026-11-07). */
  async csmRefill(): Promise<void> {
    if (this.discards.length === 0) return;
    const pile = [...this.discards];
    this.discards = [];
    this.discardCount = 0;
    const edge = this.layout.safe.x + this.layout.safe.w + this.layout.metrics.cardW * 2;
    const s0 = this.runner.skipCount;
    pile.forEach((img) => img.setDepth(30)); // the return rides above everything while it flies
    await Promise.all(
      pile.map((img) => place(this.runner, img, { x: img.x, y: img.y }, { x: edge, y: img.y }, ANIM.cutSeq.ret).then(() => img.destroy())),
    );
    if (this.runner.skipCount > s0) for (const img of pile) img.destroy();
  }

  /** The live hand count — the felt's re-solve input for splits and resizes. */
  get activeHands(): number {
    return this.handCount;
  }

  /** The live sprites of one player line, oldest first — the effects window in. */
  lineSprites(line: number): Phaser.GameObjects.Image[] {
    return [...(this.lines.get(line) ?? [])];
  }

  /** The dealer's live sprites: hole, up, then hits — the effects window in. */
  dealerSprites(): Phaser.GameObjects.Image[] {
    return [this.hole, this.up, ...this.dealerHits].filter((x): x is Phaser.GameObjects.Image => Boolean(x));
  }

  /** The bet circle: the solver's chip-hugging spot on line zero — the stack's anchor and the cards' rest (ruled 2c.1). */
  private betCircle(): { x: number; y: number; r: number } {
    const spot = this.layout.betSpots[0];
    if (spot) return { x: spot.x + spot.w / 2, y: spot.y + spot.h / 2, r: spot.w / 2 };
    const p = this.layout.player;
    return { x: p.x + p.w / 2, y: p.y + p.h, r: this.layout.metrics.cardW * 0.25 };
  }

  /** The circle's top — the first card's bottom edge rests here (ruled 2c.1). */
  private circleTop(): number {
    return this.betCircle().y - this.betCircle().r;
  }

  /** A player card's position: the slot's column, the stack rising from the circle's top. */
  private playerPoint(line: number, index: number): { x: number; y: number } {
    const spot = this.layout.betSpots[Math.min(line, this.layout.betSpots.length - 1)];
    const dx = this.layout.metrics.stackDX * this.deck.stackDX;
    const dy = this.layout.metrics.stackDY * this.deck.stackDY;
    const x = spot.x + spot.w / 2 + (index === 0 ? 0 : (index % 2 === 1 ? -1 : 1) * dx); // the card's stack centers on its bet circle — the circle and the cards move as one (ruled 2026-11-07)
    // the landing line always clears the side-bet ears: the anchor is the higher of the circle's top and the ears' top
    // (a small gap below the ear rings), so the first card's bottom never touches a circle (ruled 2026-11-07)
    const earTop = this.layout.sideBetSpots[0]?.y ?? Number.POSITIVE_INFINITY;
    const anchor = Math.min(this.circleTop(), earTop - this.layout.metrics.textSize * 0.4);
    const y = anchor - this.layout.metrics.cardH * CARD.restFrac - this.layout.metrics.cardH / 2 - index * dy;
    return { x, y };
  }

  /** Every card's resting point for a line of `count` cards, with the hand-lift law (ruled 2026-11-04): when a card descends past the first card's landing line, the whole hand lifts by the overshoot — the pile grows upward from the first card's resting spot, relative positions preserved. */
  private linePoints(line: number, count: number): { x: number; y: number }[] {
    const pts: { x: number; y: number }[] = [];
    for (let i = 0; i < count; i++) pts.push(this.playerPoint(line, i));
    const first = pts[0] as { x: number; y: number };
    const box = { x: 0, y: 0, w: this.layout.metrics.cardW, h: this.layout.metrics.cardH };
    const r = fitIn(box, this.deck.aspect);
    const floor = first.y + r.h / 2; // the first card's landing line — its bottom edge
    let lowest = floor;
    for (const p of pts) lowest = Math.max(lowest, p.y + r.h / 2);
    const over = lowest - floor;
    if (over > 0) for (const p of pts) p.y -= over;
    return pts;
  }

  /** A dealer card's position: the hole holds its seat, the up card shifts left, hits grow right. */
  private dealerPoint(index: number): { x: number; y: number } {
    const d = this.layout.dealer;
    const m = this.layout.metrics;
    const y = d.y; // the cards center on the dealer/pit border — the border law experiment (ruled 2026-11-07; reverts to the 2c.2 ceiling law)
    const base = d.x + m.cardW / 2; // the hole's seat — it never moves
    if (index === 0) return { x: base, y }; // the hole holds its seat
    if (index === 1) return { x: base - m.cardW - m.dealerGap, y }; // the up card's place, one position left
    const span = d.w + this.layout.countHud.w - m.cardW * 1.5;
    // one pitch for the whole row, solved from the live count — never the card's own index (ruled 2c.7, refined)
    const pitch = dealerPitch(this.dealerHits.length, span, m.cardW, m.dealerGap);
    return { x: base + (index - 1) * pitch, y };
  }

  /** Hand the renderer a fresh solve; every later placement uses it. */
  setLayout(l: TableLayout): void {
    this.layout = l;
  }

  /** A round begins: the bet is on the standing spot — nothing to draw (spec E15). */
  /** The table's side-bet config: which spots carry which bets — circles and labels redrawn. */
  setSideBets(bets: readonly SideBetId[]): void {
    this.sideBetConfig = [...bets];
    this.rebuildSideSpots();
  }

  /** Draw the active side-bet spots: an outlined circle and its short label at the solver's zones. */
  private rebuildSideSpots(): void {
    this.sideBetUi.forEach((s, i) => {
      destroy(this.scene, s.circle, `side bet spot ${i + 1}`); // the exact registry keys — the un-indexed ids leaked every rebuild (fixed 2026-11-13)
      destroy(this.scene, s.label, `side bet label ${i + 1}`);
      destroy(this.scene, s.pay, `side bet pay table ${i + 1}`);
      destroy(this.scene, s.title, `side bet pay title ${i + 1}`); // the untracked title leaked a stale print on every rebuild (the double-draw, fixed 2026-11-13)
      destroy(this.scene, s.box, `side bet pay box ${i + 1}`); // the untracked box leaked a stale border on every rebuild (the double-draw, fixed 2026-11-13)
    });
    this.sideBetUi = [];
    const l = this.layout;
    const meta = { stroke: "#000000", strokeWidth: 3 } as const;
    this.sideBetConfig.forEach((bet, i) => {
      const spot = l.sideBetSpots[Math.min(i, l.sideBetSpots.length - 1)];
      if (!spot) return;
      const def = SIDE_BETS[bet];
      const circleImg = circle(this.scene, spot.x + spot.w / 2, spot.y + spot.h / 2, spot.w / 2, {
        id: `side bet spot ${i + 1}`,
        sr: `The ${def.name} side bet spot.`,
        stroke: 0xffd700,
        strokeWidth: 2,
      });
      circleImg.setDepth(-20); // the tap door lives on the board's tapAt now — identical discrimination to the main circle (ruled 2026-11-07)
      // the label sits INSIDE the circle like the main spot's BET text, width-fit to the ring
      const label = text(this.scene, spot.x + spot.w / 2, spot.y + spot.h / 2, def.short, {
        id: `side bet label ${i + 1}`,
        sr: `${def.name}.`,
        color: "#ffffff",
        size: Math.max(8, Math.round(Math.min(spot.h * 0.28, (spot.w * 0.9) / (def.short.length * 0.62)))),
        align: "center",
        ...meta,
      });
      label.setOrigin(0.5, 0.5);
      label.setDepth(-19);
      // the felt-print pay tables: bordered boxes in the Spanish print's format — centered title, two-column
      // rows on the monospace grid (`short` tiers), side by side under the stakes, one shared width (ruled 2026-11-07)
      const table = paytableFor(bet);
      const ratio = (p: number): string => `${p}:1`;
      const size = Math.max(9, Math.round(l.metrics.textSize * 0.62));
      const pad = 5;
      const titleH = size * 1.25;
      const gap = l.metrics.textSize * 0.4;
      const left = i === 0;
      const colW = Math.max(...table.map((r) => r.short.length));
      const bodyStr = table.map((r) => `${r.short.padEnd(colW, " ")} — ${ratio(r.pays)}`).join("\n");
      const body = text(this.scene, 0, 0, bodyStr, {
        id: `side bet pay table ${i + 1}`,
        sr: `${def.name} pay table: ${table.map((r) => `${r.tier} pays ${ratio(r.pays)}`).join(", ")}.`,
        color: "#d8d4c0",
        size,
        ...meta,
      });
      body.setOrigin(0, 0);
      body.setDepth(-21);
      const boxW = body.width + pad * 2;
      const boxH = body.height + pad * 2 + titleH;
      const boxX = left ? l.pit.x + l.pit.w / 2 - gap - boxW : l.pit.x + l.pit.w / 2 + gap;
      const boxY = l.stakesPoint.y + gap;
      body.setPosition(boxX + pad, boxY + pad + titleH);
      const title = text(this.scene, boxX + boxW / 2, boxY + pad * 0.6, def.name.toUpperCase(), {
        id: `side bet pay title ${i + 1}`,
        sr: `${def.name} pay table.`,
        color: "#d8d4c0",
        size,
        align: "center",
        ...meta,
      });
      title.setOrigin(0.5, 0);
      title.setDepth(-21);
      const box = rect(this.scene, { x: boxX, y: boxY, w: boxW, h: boxH }, {
        id: `side bet pay box ${i + 1}`,
        sr: `The ${def.name} pay table — press for how the bet works.`,
        color: 0xd8d4c0,
        alpha: 0,
        outlined: true,
      });
      box.setDepth(-20);
      interactive(box); // the pay-table tap door — the rules window opens for this bet (ruled 2026-11-13)
      box.on("pointerup", () => this.onPayTableTap?.(bet));
      this.sideBetUi.push({ circle: circleImg, label, bet, pay: body, title, box });
    });
  }

  /** A staked side bet resolves: its spot's circle flashes gold or red (the money moves at the board). */
  async sideBetSettled(spot: number, _bet: SideBetId, _tier: string, won: boolean, _net: number): Promise<void> {
    const ui = this.sideBetUi[Math.min(Math.max(spot, 0), this.sideBetUi.length - 1)];
    if (!ui) return;
    await flash(this.runner, ui.circle, won ? 0xffd700 : 0xff4444, ANIM.flash);
  }

  /** The ear's spoken stake — the label's registry line carries the standing value (ruled 2026-11-06). */
  sideStakeSpoken(spot: number, value: number): void {
    const i = Math.min(Math.max(spot, 0), this.sideBetUi.length - 1);
    const ui = this.sideBetUi[i];
    if (!ui) return;
    registerObject(`side bet label ${i + 1}`, "text", `${SIDE_BETS[ui.bet].name} side bet spot${value > 0 ? `, ${formatMoney(value)} staked` : ""}.`);
  }

  /** A round begins: the offer line's backstop fades, the spots stand from their own config. */
  beginRound(): void {
    this.ledger = modelBeginRound(this.ledger); // the table un-sweeps — the new hand's lanes open (the census, 2026-12-29)
    this.hideInsuranceLine(); // a declined offer never resolves — the round boundary is the backstop (ruled 2026-10-30)
  }

  /** The acting hand rides top: the dealer's band lifts over the player's while the dealer deals, the player's lifts on their cards (ruled 2026-11-07). */
  private raiseHands(dest: "player" | "dealer"): void {
    for (const [, list] of this.lines) list.forEach((img, i) => img.setDepth(dest === "player" ? 12 + i : 4 + i));
    const dealer = [this.hole, this.up, ...this.dealerHits].filter((img): img is Phaser.GameObjects.Image => Boolean(img));
    dealer.forEach((img, i) => img.setDepth(dest === "dealer" ? 12 + i : 2 + i)); // hole lowest, up over it, hits above — within the band
  }

  /** Deal one card into its choreographed spot — the acting side's band rides top (ruled 2026-11-07). */
  async dealCard(
    dest: "player" | "dealer",
    line: number,
    role: "initial" | "hit" | "double" | "up" | "hole",
    card: number | undefined,
  ): Promise<void> {
    this.ledger = modelDeal(this.ledger, dest, line, role, card ?? -1);
    const from = this.shoePoint();
    const box = { x: from.x, y: from.y, w: this.layout.metrics.cardW, h: this.layout.metrics.cardH };
    if (dest === "player") {
      const list = this.lines.get(line) ?? [];
      const pts = this.linePoints(line, list.length + 1);
      const to = pts[list.length] as { x: number; y: number };
      // the hand-lift: the standing cards re-seat to their lifted points in the same beat (ruled 2026-11-04)
      list.forEach((img, i) => {
        const p = pts[i] as { x: number; y: number };
        img.setPosition(p.x, p.y);
      });
      const face = cardSprite(this.scene, this.deck, card ?? 0, box, {
        id: `hand ${line} card ${list.length + 1}`,
        debug: false,
      });
      list.push(face);
      this.lines.set(line, list);
      this.raiseHands("player"); // the player's hand rides top while they act (ruled 2026-11-07)
      await place(this.runner, face, from, to, ANIM.place);
      return;
    }
    if (role === "hole") {
      const to = this.dealerPoint(0);
      // the hole wears the shoe's one back — never the deck's default index (spec E15)
      const back = backSprite(this.scene, this.deck, this.backIdx, box, { id: "dealer hole", debug: false });
      this.hole = back;
      this.holeBackKey = back.texture.key; // the un-reveal's restore — the rewind flips the hole back down (the standing-window rework)
      this.raiseHands("dealer"); // the dealer is dealing — their band rides top
      await place(this.runner, back, from, to, ANIM.place);
      return;
    }
    if (role === "up") {
      // the up card lands ON the hole, then slides left at the reveal
      const face = cardSprite(this.scene, this.deck, card ?? 0, box, { id: "dealer up", debug: false });
      this.up = face;
      this.raiseHands("dealer");
      await place(this.runner, face, from, this.dealerPoint(0), ANIM.place);
      return;
    }
    const index = 2 + this.dealerHits.length;
    const face = cardSprite(this.scene, this.deck, card ?? 0, box, {
      id: `dealer card ${index + 1}`,
      debug: false,
    });
    this.dealerHits.push(face); // the arrival counts before its target solves — one count, one pitch
    this.raiseHands("dealer"); // the dealer's draws ride top while they complete the hand (ruled 2026-11-07)
    const to = this.dealerPoint(index);
    // the hand squares up: earlier cards slide to their compressed slots as the new card lands (ruled 2c.7)
    const reseat = this.dealerHits.slice(0, -1).map((img, i) =>
      place(this.runner, img, { x: img.x, y: img.y }, this.dealerPoint(2 + i), ANIM.shuffle.pull),
    );
    await Promise.all([...reseat, place(this.runner, face, from, to, ANIM.place)]);
  }

  /** The reveal, in the ruled order: the up card shifts left, then the hole flips in place — the dealer's band rides top through it (ruled 2026-11-07); once per round, the insured path's early call owns it (ruled 2026-11-10). */
  async revealHole(card: number): Promise<void> {
    if (this.revealed) return;
    const frame = this.deck.faceFor(card);
    const hole = this.hole;
    if (!hole) return;
    this.ledger = modelReveal(this.ledger, card);
    if (this.holePeeked) {
      // Peeked knowledge settles: the face already shows, the ring fades, the lift unwinds (E6b)
      this.settlePeekedHole();
      this.revealed = true;
      if (this.up) {
        await place(this.runner, this.up, { x: this.up.x, y: this.up.y }, this.dealerPoint(1), ANIM.place);
      }
      return;
    }
    this.revealed = true;
    this.raiseHands("dealer");
    if (this.up) {
      await place(this.runner, this.up, { x: this.up.x, y: this.up.y }, this.dealerPoint(1), ANIM.place);
    }
    // the flip restores the card's own fit, captured before the flip — it writes the scale the anim re-captures, and the box never re-stretches it (ruled 2026-11-04)
    const w = hole.displayWidth;
    const h = hole.displayHeight;
    await flip(this.runner, hole, () => {
      hole.setTexture(frame.key);
      hole.setDisplaySize(w, h);
    }, ANIM.flip);
  }

  /** The peek ring: a thin gold circle behind the hole while Peek holds it (E6b). */
  private peekRing?: Phaser.GameObjects.Graphics;
  /** the hole's identity while Peek holds it — the reveal absorbs (E6b) */
  private holePeeked = false;
  /** the hole's back frame — captured at the deal; the rewind's un-reveal restores it (the standing-window rework) */
  private holeBackKey?: string;

  /** The rewind's un-reveal: the hole flips back down — the count's knowledge stays, the table forgets (the standing-window rework). */
  unrevealHole(): void {
    if (!this.hole) return;
    this.revealed = false;
    this.ledger = modelUnreveal(this.ledger);
    if (this.holeBackKey) this.hole.setTexture(this.holeBackKey);
  }

  /** The rewind's discard flights: the window's cards return to the tray, newest first — the manifest reversed (the standing-window rework). */
  async rewindDiscard(events: readonly RoundEvent[]): Promise<void> {
    this.ledger = rewindDiscardModel(this.ledger, events);
    const cardEvents = events.filter((e): e is Extract<RoundEvent, { kind: "card" }> => e.kind === "card");
    for (const e of [...cardEvents].reverse()) {
      if (e.to === "player") {
        const sprite = this.lines.get(e.line)?.pop();
        if (sprite) await this.rewindFlyHome(sprite);
      } else if (e.role === "hole" && e.card !== undefined) {
        const sprite = this.hole;
        this.hole = undefined;
        if (sprite) await this.rewindFlyHome(sprite);
      } else if (e.to === "dealer") {
        const sprite = this.dealerHits.pop();
        if (sprite) await this.rewindFlyHome(sprite);
      }
    }
  }

  /** One rewind flight: the card flips face-down and flies to the discard home, arriving like every sweep (the standing-window rework). */
  private async rewindFlyHome(img: Phaser.GameObjects.Image): Promise<void> {
    this.scene.tweens.killTweensOf(img);
    img.setAlpha(1);
    img.setAngle(0);
    img.clearTint();
    img.setVisible(true); // the settle effects end invisible — the flight restores them (ruled 2026-11-05)
    const backKey = this.deck.backFor(this.backIdx).key;
    const w = img.displayWidth;
    const h = img.displayHeight;
    await Promise.all([
      place(this.runner, img, { x: img.x, y: img.y }, this.discardHome(), ANIM.place),
      flip(this.runner, img, () => {
        img.setTexture(backKey);
        img.setDisplaySize(w, h);
      }, ANIM.flip),
    ]);
    this.arriveDiscard(img);
  }

  /** The rewind's restore: the felt's lanes and dealer row reconcile to the anchor's table — surplus sprites fly home, deficits return from the tray face up, the split's moved card walks back to its lane, and a swept table re-seats wholly from the tray (the standing-window rework). */
  async rewindRestore(table: TableModel): Promise<void> {
    const from = this.discardHome();
    const box = { x: from.x, y: from.y, w: this.layout.metrics.cardW, h: this.layout.metrics.cardH };
    const backKey = this.deck.backFor(this.backIdx).key;
    this.ledger = restoreModel(this.ledger, table); // the ledger takes the anchor wholesale — the sprites reconcile to it below
    const flights: Promise<void>[] = [];
    let fromTray = 0;
    // a tray-born deficit flies face up; a kept sprite re-seats from wherever it stands — the split's moved card walks lanes, never the tray
    const flyFaceUp = async (img: Phaser.GameObjects.Image, to: { x: number; y: number }, faceKey: string): Promise<void> => {
      const w = img.displayWidth;
      const h = img.displayHeight;
      img.setTexture(backKey);
      img.setDisplaySize(w, h);
      await Promise.all([
        place(this.runner, img, { x: img.x, y: img.y }, to, ANIM.place),
        flip(this.runner, img, () => {
          img.setTexture(faceKey);
          img.setDisplaySize(w, h);
        }, ANIM.flip),
      ]);
    };
    const playerPool: Phaser.GameObjects.Image[] = [];
    for (const lane of [...this.lines.keys()].sort((x, y) => x - y)) playerPool.push(...(this.lines.get(lane) ?? []));
    this.lines.clear();
    this.handCount = Math.max(1, table.lines.length);
    this.resolve?.(this.handCount); // a split's band re-solves before the seats are read
    for (const [li, cards] of table.lines.entries()) {
      const pts = this.linePoints(li, cards.length);
      const list: Phaser.GameObjects.Image[] = [];
      cards.forEach((card, j) => {
        const to = pts[j] as { x: number; y: number };
        const kept = playerPool.shift();
        if (kept) {
          list.push(kept);
          flights.push(place(this.runner, kept, { x: kept.x, y: kept.y }, to, ANIM.place)); // the kept sprite re-seats — a lane walk needs no flip
          return;
        }
        const face = cardSprite(this.scene, this.deck, card, box, { id: `hand ${li} card ${j + 1}`, debug: false });
        list.push(face);
        fromTray += 1;
        flights.push(flyFaceUp(face, to, this.deck.faceFor(card).key));
      });
      this.lines.set(li, list);
    }
    for (const orphan of playerPool) flights.push(this.rewindFlyHome(orphan)); // a sprite the anchor does not hold belongs to the window — home
    this.revealed = false; // the replay re-reveals — the hole lies face down at the anchor
    this.holePeeked = false;
    if (table.up >= 0) {
      if (!this.up) {
        const face = cardSprite(this.scene, this.deck, table.up, box, { id: "dealer up", debug: false });
        this.up = face;
        fromTray += 1;
        flights.push(flyFaceUp(face, this.dealerPoint(0), this.deck.faceFor(table.up).key));
      } else {
        flights.push(place(this.runner, this.up, { x: this.up.x, y: this.up.y }, this.dealerPoint(0), ANIM.place));
      }
    } else if (this.up) {
      flights.push(this.rewindFlyHome(this.up));
      this.up = undefined;
    }
    if (table.holeDealt) {
      if (!this.hole) {
        const back = backSprite(this.scene, this.deck, this.backIdx, box, { id: "dealer hole", debug: false });
        this.hole = back;
        this.holeBackKey = back.texture.key; // a later un-reveal or relayout reads the shoe's own back
        fromTray += 1;
        flights.push(place(this.runner, back, { x: back.x, y: back.y }, this.dealerPoint(0), ANIM.place));
      }
    } else if (this.hole) {
      flights.push(this.rewindFlyHome(this.hole));
      this.hole = undefined;
    }
    while (this.dealerHits.length > table.hits.length) flights.push(this.rewindFlyHome(this.dealerHits.pop() as Phaser.GameObjects.Image));
    for (const [k, card] of table.hits.entries()) {
      if (k < this.dealerHits.length) {
        const img = this.dealerHits[k] as Phaser.GameObjects.Image;
        flights.push(place(this.runner, img, { x: img.x, y: img.y }, this.dealerPoint(2 + k), ANIM.place));
        continue;
      }
      const face = cardSprite(this.scene, this.deck, card, box, { id: `dealer card ${3 + k}`, debug: false });
      this.dealerHits.push(face);
      fromTray += 1;
      flights.push(flyFaceUp(face, this.dealerPoint(2 + k), this.deck.faceFor(card).key));
    }
    if (fromTray > 0) this.leaveDiscards(fromTray); // the tray gives the swept cards back — its count stays the physical truth (E15)
    this.raiseHands("player"); // the player re-decides — their band rides top
    await Promise.all(flights);
  }

  /** The felt's census: the ledger's table beside what the sprites actually show — lane counts, the dealer's row, the hole's face, and the band — with the disagreements spelled out. */
  census(): { ledger: TableModel; sprites: { lanes: number[]; dealerHits: number; holeAlive: boolean; holeExposed: boolean; handCount: number }; diffs: string[] } {
    const sprites = {
      lanes: [...this.lines.keys()].sort((x, y) => x - y).map((k) => this.lines.get(k)?.length ?? 0),
      dealerHits: this.dealerHits.length,
      holeAlive: this.hole !== undefined,
      holeExposed: this.revealed,
      handCount: this.handCount,
    };
    const diffs: string[] = [];
    const laneKeys = new Set([...this.lines.keys(), ...this.ledger.lines.keys()]);
    for (const k of laneKeys) {
      const shown = this.lines.get(k)?.length ?? 0;
      const held = this.ledger.lines[k]?.length ?? 0;
      if (shown !== held) diffs.push(`lane ${k}: ${shown} sprites for ${held} cards`);
    }
    if (sprites.dealerHits !== this.ledger.hits.length) diffs.push(`dealer: ${sprites.dealerHits} hit sprites for ${this.ledger.hits.length} cards`);
    if (sprites.holeAlive !== this.ledger.holeDealt) diffs.push(`hole: ${sprites.holeAlive ? "alive" : "gone"} against ${this.ledger.holeDealt ? "dealt" : "undealt"}`);
    if (sprites.holeExposed !== this.ledger.holeExposed) diffs.push(`holeExposed: ${sprites.holeExposed} ≠ ${this.ledger.holeExposed}`);
    if (sprites.handCount !== this.ledger.handCount) diffs.push(`handCount: ${sprites.handCount} ≠ ${this.ledger.handCount}`);
    return { ledger: this.ledger, sprites, diffs };
  }

  /** The tray's inverse: k cards leave the pile — the one-sprite-per-four law recomputes, the count stays physical (E15). */
  private leaveDiscards(k: number): void {
    this.discardCount = Math.max(0, this.discardCount - k);
    while (this.discards.length > Math.ceil(this.discardCount / 4)) destroy(this.scene, this.discards.pop() as Phaser.GameObjects.Image, "discard");
    this.reseatDiscards();
  }

  /** Psychic's preview card: the shoe's next card, live while staked (E6b) */
  /** the preview's face sprite: parked at the deck's mouth or the conveyor's left slot, destroyed on clear */
  /** Psychic's sighted card — the transform's state; the draw-top wears the face until the sight moves (ruled 2026-11-10). */
  private psychicCard?: number;
  /** the sprite currently wearing the face, and the back frame it traded for it */
  private psychicHost?: Phaser.GameObjects.Image;
  private psychicBack?: string;

  /** TEMP (probe-side): the deck stack's sprite census — visible flags and texture keys; ditched at the arc's close. */
  stackSpritesCensus(): { i: number; visible: boolean; tex: string; depth: number }[] {
    return (this.stack?.sprites ?? []).map((s, i) => ({ i, visible: s.visible, tex: s.frame?.name ?? "", depth: s.depth }));
  }

  /** TEMP (probe-side): the hole sprite's live transform; ditched at the arc's close. */
  holeAlive(): { alive: boolean; x?: number; y?: number; visible?: boolean; depth?: number; tex?: string } {
    return this.hole
      ? { alive: this.hole.active, x: Math.round(this.hole.x), y: Math.round(this.hole.y), visible: this.hole.visible, depth: this.hole.depth, tex: this.hole.texture.key }
      : { alive: false };
  }

  /** TEMP (probe-side): the draw-top's live texture — the transform's evidence; ditched at the arc's close. */
  psychicCensus(): { alive: boolean; tex: string; depth: number } | null {
    const host = this.drawTop();
    return host ? { alive: host.active, tex: host.texture.key, depth: host.depth } : null;
  }

  /** TEMP (probe-side): the pay-table boxes' bets and full rects (centers for the e2e aims, size for the rules bump); ditched at the arc's close. */
  payTableRects(): { bet: SideBetId; x: number; y: number; w: number; h: number }[] {
    return this.sideBetUi.map((ui) => ({
      bet: ui.bet,
      x: Math.round(ui.box.x + ui.box.width / 2),
      y: Math.round(ui.box.y + ui.box.height / 2),
      w: Math.round(ui.box.width),
      h: Math.round(ui.box.height),
    }));
  }

  /** The peek's seat offset: the player's second-card law (playerPoint index 1) mirrored across the table — +dx across, one dy up. */
  private peekOffset(): { dx: number; dy: number } {
    return { dx: this.layout.metrics.stackDX * this.deck.stackDX, dy: -this.layout.metrics.stackDY * this.deck.stackDY };
  }

  /** Peek (E6): the hole shows its face under a gold ring, seated exactly where the player's second card sits, mirrored — knowledge, not the reveal. */
  peekHole(card: number): void {
    const hole = this.hole;
    if (!hole || this.holePeeked) return;
    this.holePeeked = true;
    const frame = this.deck.faceFor(card);
    const w = hole.displayWidth;
    const h = hole.displayHeight;
    hole.setTexture(frame.key);
    hole.setDisplaySize(w, h);
    const off = this.peekOffset(); // the mirrored two-card seat — the face clears the up card by the house's own offsets, every deck
    hole.setPosition(hole.x + off.dx, hole.y + off.dy);
    this.paintPeekRing();
    this.raiseHands("dealer");
  }

  /** The peek ring: a fresh stroke around the hole's live seat — a rebuild, never a reposition (the geometry is baked). */
  private paintPeekRing(): void {
    const hole = this.hole;
    if (!hole) return;
    if (this.peekRing) destroy(this.scene, this.peekRing, "peek ring");
    const aura = graphics(this.scene, { id: "peek ring", sr: "The dealer's hole card is visible.", debug: false });
    aura.lineStyle(2, 0xffd700, 0.9);
    aura.strokeCircle(hole.x, hole.y, hole.displayWidth * 0.62);
    aura.setDepth(hole.depth - 0.1);
    this.peekRing = aura;
  }

  /** The true reveal: the ring fades, the card settles — the knowledge was already counted (E6b). */
  settlePeekedHole(): void {
    const hole = this.hole;
    if (!hole || !this.holePeeked) return;
    if (this.peekRing) destroy(this.scene, this.peekRing, "peek ring");
    this.peekRing = undefined;
    const off = this.peekOffset(); // the mirrored seat unwinds — the card sits back in the dealer's row
    hole.setPosition(hole.x - off.dx, hole.y - off.dy);
    this.holePeeked = false;
  }

  /** The sprite the next card draws from — the conveyor's take end on a machine, the stack's mouth otherwise (ruled 2026-11-10). */
  private drawTop(): Phaser.GameObjects.Image | null {
    if (this.csm) return (this.conveyor[0] as Phaser.GameObjects.Image | undefined) ?? null;
    return this.stack?.topSprite() ?? null;
  }

  /** Psychic (E6): the shoe's next card IS the draw-top — whatever sprite is being drawn from wears the face (ruled 2026-11-10). */
  psychicPreview(card: number): void {
    this.psychicCard = card;
    this.applyPsychic(true); // a new sighted card repaints the mouth NOW — the same-host guard never eats a sight (ruled 2026-11-13)
  }

  /** The transform, re-asserted at every structural change — the host wears the face, the trade is remembered (ruled 2026-11-10); `force` repaints the live mouth on a fresh sight. */
  private applyPsychic(force = false): void {
    if (this.psychicCard === undefined) return;
    if (this.psychicHost && !this.psychicHost.active) this.psychicHost = undefined; // a shifted or rebuilt host died holding the face
    const host = this.drawTop();
    if (!host) return;
    if (host === this.stack?.cut()) return; // the cut card never wears a face — the reshuffle is coming
    const changed = host !== this.psychicHost;
    if (changed) {
      if (this.psychicHost && this.psychicBack) this.psychicHost.setTexture(this.psychicBack); // the old host takes its back again
      this.psychicBack = host.texture.key;
      this.psychicHost = host;
    }
    const frame = this.deck.faceFor(this.psychicCard);
    const w = host.displayWidth;
    const h = host.displayHeight;
    host.setTexture(frame.key);
    host.setDisplaySize(w, h);
  }

  /** The preview clears — the back frame returns to the host (ruled 2026-11-10). */
  clearPsychic(): void {
    this.psychicCard = undefined;
    if (this.psychicHost && this.psychicHost.active && this.psychicBack) this.psychicHost.setTexture(this.psychicBack);
    this.psychicHost = undefined;
    this.psychicBack = undefined;
  }

  /** Mulligan's seat: left of the hand's cardCount-th card — or its right when the left exits the felt (ruled 2026-11-10; the anchor reads the engine's count, 2026-12-23 — the live sprite list races the queue's drain and the button hopped). */
  mulliganSeat(line: number, btnW: number, cardCount?: number): { x: number; y: number } | undefined {
    const count = Math.max(1, cardCount ?? (this.lines.get(line) ?? []).length);
    const pts = this.linePoints(line, count);
    const last = pts[count - 1] as { x: number; y: number } | undefined;
    if (!last) return undefined;
    const box = { x: 0, y: 0, w: this.layout.metrics.cardW, h: this.layout.metrics.cardH };
    const r = fitIn(box, this.deck.aspect);
    const left = last.x - r.w / 2 - 12 - btnW / 2;
    if (left - btnW / 2 >= this.layout.safe.x) return { x: left, y: last.y };
    return { x: last.x + r.w / 2 + 12 + btnW / 2, y: last.y };
  }

  /** Mulligan's discard: the line's last card flies face-up to the tray — seen and counted (E6). */
  /** The promo settlement pulse: a floating line over the stack — the ledger's effects read at a glance (E6). */
  promoPulse(line: number, message: string): void {
    const anchor = this.playerPoint(line, 0);
    const id = `promo pulse ${line} ${Date.now()}`;
    const label = text(this.scene, anchor.x, anchor.y - this.layout.metrics.cardH, message, {
      id,
      color: "#ffd700",
      size: Math.max(14, Math.round(this.layout.metrics.textSize * 1.1)),
    });
    label.setOrigin(0.5, 0.5);
    label.setDepth(60);
    this.scene.tweens.add({
      targets: label,
      y: anchor.y - this.layout.metrics.cardH - this.layout.metrics.textSize * 1.6,
      alpha: 0,
      duration: 1600,
      ease: "Quad.easeOut",
      onComplete: () => destroy(this.scene, label, id),
    });
  }

  /** The burn's visible flight: n card backs leave the shoe for the tray — the composition change made flesh (E6). */
  async burnCards(n: number): Promise<void> {
    for (let i = 0; i < n; i++) await this.burnCard();
  }

  /** A split: the band re-solves at the live hand count, the moved card changes lanes, the cards resize and re-place. */
  async createLine(hands: number, line: number, from: number): Promise<void> {
    this.handCount = Math.max(this.handCount, hands);
    this.ledger = modelSplit(this.ledger, line, from);
    const src = this.lines.get(from);
    const moved = src?.pop();
    if (moved && src) {
      const lane = this.lines.get(line) ?? [];
      lane.push(moved);
      this.lines.set(line, lane);
    }
    this.resolve?.(this.handCount);
    this.relayout();
  }

  /** A line settles: its cards pulse the outcome's tint — bust skips the pulse, stains red on the spot, and the fall carries the flash (the one-beat bust, 2026-12-23). */
  async settleLine(line: number, outcome: LineOutcome): Promise<void> {
    const tint = OUTCOME_TINT[outcome];
    const list = this.lines.get(line) ?? [];
    if (outcome === "bust") {
      for (const img of list) img.setTint(tint); // no awaited pulse — the scatter flings these same sprites, already red
      return;
    }
    await Promise.all(list.map((img) => flash(this.runner, img, tint, ANIM.flash)));
  }

  /** The discard tray's stack anchor: bottom-center of the tray, resting on the floor — the base card always fits onto the felt (ruled 2026-11-07). */
  private discardHome(): { x: number; y: number } {
    const d = this.layout.discard;
    const fit = fitIn({ x: 0, y: 0, w: this.layout.metrics.cardW, h: this.layout.metrics.cardH }, this.deck.aspect);
    // the floor anchor at the tray's bottom; when the card outgrows the band, the clamp keeps its body on the felt —
    // the stacked sprites above may overflow freely (the count visual, ruled 2026-11-07)
    const y = Math.max(d.y + d.h - fit.h / 2 - 4, this.layout.safe.y + fit.h / 2 + 2);
    return { x: d.x + d.w / 2, y };
  }

  /** The tray's stack law: one sprite per four cards, the deck's own step — the bottom card on the floor, the newest in front (ruled 2026-11-07). */
  private reseatDiscards(): void {
    const d = this.layout.discard;
    const home = this.discardHome();
    const step = Math.min(CARD_STACK.deckPx, Math.max(0.5, (d.h - this.layout.metrics.cardH - 8) / Math.max(1, this.discards.length)));
    this.discards.forEach((img, k) => {
      img.setPosition(home.x, home.y - k * step);
      img.setDepth(-8 + k * 0.002); // the newest in front — a real deck's law; the pile rides the conveyor's furniture band (2026-12-22)
    });
    registerObject("discard pile", "pile", `Discards: ${this.discardCount} cards.`);
  }

  /** A card's sprite arrives in the tray: every fourth joins the stack — the rest were the flight (ruled 2026-11-07). */
  private arriveDiscard(img: Phaser.GameObjects.Image): void {
    this.discardCount += 1;
    if (this.discardCount % 4 === 1) this.discards.push(img);
    else img.destroy();
    this.reseatDiscards();
  }

  /** A burned card: a back flies from the shoe to the pile, face down, never seen (E15). */
  async burnCard(): Promise<void> {
    const from = this.shoePoint();
    const m = this.layout.metrics;
    const back = backSprite(this.scene, this.deck, this.backIdx, { x: from.x, y: from.y, w: m.cardW, h: m.cardH }, {
      id: `burned card ${this.discards.length + 1}`,
      debug: false,
    });
    back.setDepth(-8.05);
    await place(this.runner, back, from, this.discardHome(), ANIM.place);
    this.arriveDiscard(back);
  }

  /** The insurance line's backstop: hidden and reset (ruled 2026-10-30). */
  private hideInsuranceLine(): void {
    this.insuranceLinePhase = "hidden";
    this.insuranceHeld = false;
    this.insuranceLineArt?.setVisible(false);
    this.insuranceLineText?.setVisible(false);
    this.insuranceLineArt?.setAlpha(1);
    this.insuranceLineText?.setAlpha(1);
  }

  /** The round's cards sweep to the tray, flipping face-down in flight — the pile stacks, count-true (E15). */
  async endRound(): Promise<void> {
    this.ledger = modelSweep(this.ledger);
    const dealerAll = [this.hole, this.up, ...this.dealerHits].filter((x): x is Phaser.GameObjects.Image => Boolean(x));
    const all = [...dealerAll, ...[...this.lines.values()].flat()];
    // the FX layer's settle tweens die here — a swept card flies clean: no lingering tween, alpha, angle, or tint (the ghost-card law)
    for (const img of all) {
      this.scene.tweens.killTweensOf(img);
      img.setAlpha(1);
      img.setAngle(0);
      img.clearTint();
      img.setVisible(true); // the settle effects end invisible — the sweep restores them (ruled 2026-11-05)
    }
    const backKey = this.deck.backFor(this.backIdx).key;
    await Promise.all(
      all.map((img) => {
        // the flip restores the card's own fit, captured before the flip — the box never re-stretches it (ruled 2026-11-04)
        const w = img.displayWidth;
        const h = img.displayHeight;
        return Promise.all([
          place(this.runner, img, { x: img.x, y: img.y }, this.discardHome(), ANIM.place),
          flip(this.runner, img, () => {
            img.setTexture(backKey);
            img.setDisplaySize(w, h);
          }, ANIM.flip),
        ]);
      }),
    );
    for (const img of all) this.arriveDiscard(img);
    this.lines.clear();
    this.hole = undefined;
    this.holePeeked = false;
    if (this.peekRing) destroy(this.scene, this.peekRing, "peek ring"); // the kit destroy drops the ring's registry line (the raw destroy leaked it, fixed 2026-11-13)
    this.peekRing = undefined;
    this.clearPsychic();
    this.up = undefined;
    this.dealerHits = [];
    this.revealed = false;
    this.handCount = 1; // the lanes died with the sweep — the band re-unifies for the next round
    this.resolve?.(1);
  }

  /** The pre-shuffle merge: the discards fly behind the undealt pile and join it — one deck again (E15). */
  private async mergeDiscards(): Promise<void> {
    const home = this.shoePoint();
    await Promise.all(
      this.discards.map((img, i) => {
        img.setDepth(CEREMONY.depth - 1 - i * 0.02); // the gather rides the ceremony's top band — over the felt, behind the pile (ruled 2026-11-23)
        return place(this.runner, img, { x: img.x, y: img.y }, home, ANIM.place).then(() => img.destroy());
      }),
    );
    this.discards = [];
    this.discardCount = 0;
  }

  /** Counts and shoe state after the latest event — the shoe's truth lands here (ruled 2c.9), the HUD never recounts. */
  updateCounts(rc: number, tc: number, dealt: number, cutAt: number): void {
    this.cutAt = cutAt;
    this.dealt = dealt;
    this.countText?.setText(`RC\n${rc >= 0 ? "+" : ""}${rc}\nTC\n${tc >= 0 ? "+" : ""}${tc}`);
    this.stack?.setDealt(dealt);
    this.applyCutGate(dealt); // the red card reads as the top card only at its own deal beat (spec E15)
    this.applyPsychic(); // the erosion moved the mouth — the face re-asserts on the new draw-top (ruled 2026-11-10)
    // the cut card exits when the dealer draws it — the exact surfacing, the sim's own threshold (spec E15)
    if (!this.cutOut && this.stack && dealt >= this.cutAt) {
      this.cutOut = true;
      void this.cutCardOut();
    }
  }

  /** The frame's hover point, fed by the felt's update — the outlines' anchor. */
  private feltHover?: { x: number; y: number };
  /** the felt's static outline: one Graphics over the rules print or a pay table (nit 9, 2026-12-22) */
  private feltOutline?: Phaser.GameObjects.Graphics;
  private feltOutlineId?: string;
  /** the felt's own hover targets — the prints the feltscene owns (the rules text, nit 12, 2026-12-22) */
  feltHoverTargets?: () => { id: string; r: Rect }[];

  /** The felt's hover feed: the pointer's world position, forwarded from the scene's own update. */
  hoverAt(x: number, y: number): void {
    this.feltHover = { x, y };
  }

  /** The felt's clickable outlines: the table rules and the side-bet pay tables — outline only, aggressive cleanup (nit 9, 2026-12-22). */
  private processFeltHover(): void {
    const p = this.feltHover;
    if (anyModalOpen() || !p) {
      this.clearFeltOutline();
      return;
    }
    const targets: { id: string; r: Rect }[] = [
      ...this.feltHoverTargets?.() ?? [],
      { id: "bankroll", r: this.bankrollTextBounds() },
      ...this.payTableRects().map((b) => ({ id: `pay-${b.bet}`, r: { x: b.x - b.w / 2, y: b.y - b.h / 2, w: b.w, h: b.h } })),
    ];
    const hit = targets.find((t) => p.x >= t.r.x && p.x <= t.r.x + t.r.w && p.y >= t.r.y && p.y <= t.r.y + t.r.h);
    if (!hit) {
      this.clearFeltOutline();
      return;
    }
    if (this.feltOutlineId !== hit.id || !this.feltOutline) {
      this.feltOutline?.destroy();
      this.feltOutline = graphics(this.scene, { id: `felt outline ${hit.id}`, sr: "A highlight around the clicked print.", debug: false });
      this.feltOutlineId = hit.id;
    }
    this.feltOutline.clear();
    this.feltOutline.lineStyle(2, 0xffd700, 0.9);
    this.feltOutline.strokeRoundedRect(hit.r.x - 4, hit.r.y - 4, hit.r.w + 8, hit.r.h + 8, 6);
  }

  /** The outline's aggressive cleanup: gone the frame the pointer leaves, a modal opens, or the hover feed goes quiet. */
  private clearFeltOutline(): void {
    this.feltOutline?.destroy();
    this.feltOutline = undefined;
    this.feltOutlineId = undefined;
  }

  /** The bankroll readout's bounds — the rack-sort button's hover target (nit 14, 2026-12-22). */
  private bankrollTextBounds(): Rect {
    const b = this.bankrollText?.getBounds();
    return b ? { x: b.x, y: b.y, w: b.width, h: b.height } : this.layout.bankrollPoint ? { x: this.layout.bankrollPoint.x - 60, y: this.layout.bankrollPoint.y - 14, w: 120, h: 28 } : { x: 0, y: 0, w: 0, h: 0 };
  }

  /** The insurance resolved: the line fades out (ruled 2026-10-30). */
  insuranceSettled(_won: boolean, _payout: number): void {
    void (async () => {
      for (const a of [0.75, 0.5, 0.25]) {
        this.insuranceLineArt?.setAlpha(a);
        this.insuranceLineText?.setAlpha(a);
        await delay(this.runner, 90);
      }
      this.hideInsuranceLine();
    })();
  }

  /** The hedge declined: the line dies at the answer — it lived only for the offer (the operator's law, 2026-12-22). */
  insuranceDeclined(): void {
    if (this.insuranceLinePhase !== "shown") return;
    this.insuranceSettled(false, 0); // the same fade — a loss-shaped exit without the settle stamp
  }

  /** The dealer breaks: recorded nowhere on the base felt — the settle stamps carry the exact bust. */
  dealerBusted(_total: number): void {}

  /** A drawn 21: the base felt stays quiet — the FX tap owns the moment. */
  /** The draw-to-21 moment: resolves when the hit card's flight lands — the stars anchor to the landing (the timing law, 2026-12-22). */
  playerTwentyOne(_line: number): Promise<void> {
    return this.runner.whenIdle();
  }

  /** Dealer blackjack: the base felt stays quiet — the FX tap owns the consequence. */
  /** The dealer turns a natural: the reveal lives here for every hand — the A slides aside and the hole flips before the money moves (ruled 2026-11-10). */
  async dealerBlackjack(card?: number): Promise<void> {
    if (card !== undefined) await this.revealHole(card);
  }

  /** The peek-read: both dealer cards rise to the reader glass, hold, and settle back — the peek's own choreography (ruled 2026-11-10). */
  async peek(): Promise<void> {
    const cards = [this.up, this.hole].filter((c): c is Phaser.GameObjects.Image => !!c);
    if (cards.length === 0) return;
    await Promise.all(cards.map((img) => place(this.runner, img, { x: img.x, y: img.y }, { x: img.x, y: img.y - 10 }, 140)));
    await delay(this.runner, 190); // the read beat — the dealer looks
    if (this.insuranceLinePhase === "shown" && !this.insuranceHeld) this.insuranceDeclined(); // a declined line dies the moment the dealer peeks (the operator's law, 2026-12-22)
    await Promise.all(cards.map((img) => place(this.runner, img, { x: img.x, y: img.y }, { x: img.x, y: img.y + 10 }, 140)));
  }

  /** The peek is clean: the base felt stays quiet — the FX tap owns the exhale. */
  peekClean(): void {
    if (this.insuranceLinePhase === "shown" && !this.insuranceHeld) this.insuranceDeclined(); // the same death at the clean-peek exhale
  }

  /** The insurance question is up: the line snaps on fast, then INSURANCE arrives with a sparkle (ruled 2026-10-30). */
  insuranceOffered(): void {
    this.insuranceLinePhase = "shown";
    void (async () => {
      await this.runner.add(240, (k) => this.paintInsuranceLine(k, 0), easeInOutSine); // the line draws itself, twice the old speed
      if (this.insuranceLinePhase !== "shown") return; // resolved mid-draw — the fade owns the exit
      this.paintInsuranceLine(1, 9);
      this.sparkleInsurance();
    })();
  }

  /** The word's arrival: a quick scale-up and a run of gold sparks along its width (ruled 2026-10-30). */
  private sparkleInsurance(): void {
    const line = this.layout.insuranceLine;
    const t = this.insuranceLineText;
    if (t) {
      t.setScale(0.6);
      void this.runner.add(180, (k) => t.setScale(0.6 + 0.4 * k), easeOutQuad);
    }
    const tex = sparkTexture(this.scene);
    const n = 7;
    for (let i = 0; i < n; i++) {
      const x = line.x + line.w * (0.3 + (0.4 * i) / (n - 1));
      const y = line.y + line.h;
      const s = image(this.scene, tex, x, y, { id: `insurance spark ${i + 1}`, sr: "An insurance spark." });
      s.setDepth(-15);
      s.setTint(0xffd700);
      s.setScale(0.3);
      void delay(this.runner, i * 45)
        .then(() => this.runner.add(260, (k) => {
          s.setAlpha(1 - k);
          s.setScale(0.3 + k * 1.1);
          s.setAngle(k * 90);
        }))
        .then(() => s.destroy());
    }
  }

  /** The player's decision: the base felt stays quiet — the FX tap owns the call. */
  decision(_action: Action): void {}

  /** The insurance taken: the line lives exactly as long as the bet does (the operator's law, 2026-12-22). */
  insuranceTaken(_amount: number): void {
    this.insuranceHeld = true;
  }

  /** The bankroll readout, live at the chip column's floor. */
  setBankroll(units: number): void {
    this.bankroll = units;
    this.bankrollText?.setText(`Bankroll ${formatMoney(units)}`);
    // the registry's entry refreshes with the paint — the SR layer never goes stale (S3, 4.1.2)
    registerObject("bankroll", "text", `Bankroll ${formatMoney(units)} units.`);
  }

  /** The cut card, surfaced at its beat, slides sideways to the floor of deck extra — it waits there through the last hand (idempotent). */
  async cutCardOut(): Promise<void> {
    const cut = this.stack?.cut();
    const box = this.stack?.cutBox();
    if (!cut || !box) return;
    this.cutFloor = cut; // one home for the floor card — rebuilds preserve it, the gather beat destroys it (spec E15)
    cut.setVisible(true); // the gate kept it buried until the beat — show and slide are one motion (spec E15)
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

  /** The ceremony's click curtain: an invisible full-window zone at the top band — no felt handler hears a click under the ritual (ruled 2026-11-23). */
  private spawnCurtain(): Phaser.GameObjects.Zone {
    const z = curtain(this.scene, { x: 0, y: 0, w: this.layout.width, h: this.layout.height }, "ceremony curtain");
    z.setDepth(CEREMONY.curtainDepth);
    return z;
  }

  /** The a11y speed dial: the runner's clock scales (1 is max, 0.01 the crawl). */
  setSpeed(v: number): void {
    this.runner.timeScale = v;
  }

  /** The table switched deck sizes: re-derive the cut marker, the deck/shoe form, and rebuild the count-true stack. */
  /** The shoe's form and stack: build=false carries the data only (the boot fact) — the sprites paint at the ceremony's close (ruled 2026-11-05). */
  setCards(n: number, decks: number, build = true): void {
    this.cards = n;
    this.decks = decks;
    this.cutAt = Math.round(CARD_STACK.pen * n);
    this.dealt = 0;
    if (build && !this.csm) this.rebuildStack(); // at a CSM the conveyor stands — the round's close never resets it (ruled 2026-11-07)
  }

  /** The mid-hand reconstruction ritual: the same ceremony, staged for the rebuilt count. */
  async reconstructFlow(cards: number): Promise<number> {
    return this.cutFlow(cards);
  }

  /** The end-of-shoe flow (spec E15): decks shuffle center-screen; shoes come out of the shuffler (ruled 2026-10-29). */
  async cutFlow(cards: number): Promise<number> {
    this.cutActive = true;
    this.onCeremony?.(true); // the felt locks chip input — the ceremony owns the table (ruled 2026-11-23)
    this.ceremonyCurtain?.destroy();
    this.ceremonyCurtain = this.spawnCurtain(); // the curtain swallows every object-level click under the ritual (ruled 2026-11-23)
    try {
      if (isShoeStyle(this.decks)) return await this.asmFlow(cards);
      await this.mergeDiscards(); // the discards land behind the undealt pile — one deck again (E15)
      this.retireStack();
      // the floor card goes with the shoe it belonged to — off the table before the ceremony (ruled 2c.10)
      this.cutFloor?.destroy();
      this.cutFloor = undefined;
      this.backIdx = this.nextBack(); // the new shoe's back appears as the shuffle starts — casino two-deck practice
      this.ceremonyGroup = ceremonyGroup(this.cards, this.layout.metrics.cardH * CEREMONY.scale, this.layout.safe.h - CEREMONY.marginPx, CEREMONY.minStep, CEREMONY.runFrac);
      const deck = this.spawnCenterDeck(this.stackStanding); // the deck is born where a shoe stands — mid-session at the shoe, at boot at center, never a ghost at the top (ruled 2026-11-05)
      deck.sprites.forEach((s, i) => s.setDepth(CEREMONY.depth - i * 0.01)); // the ceremony rides the top band — above every hand and chip, under the mid-flip coin (ruled 2026-11-23)
      await this.growToCenter(deck);
      await this.shuffleRitual(deck);
      if (this.cutSkipAll) {
        this.teardownCenterDeck(deck);
        return this.finishCut(cards);
      }
      this.announce?.(
        "Cut the deck. Arrow keys or the pointer place the red card; tap, click, or Enter sets the cut. D deals with a standard cut.",
        { important: true },
      );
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
      this.ceremonyOrder = undefined;
      this.cutPromptLive = false;
      this.cutOut = false;
      this.dealt = 0;
      this.cutFloor?.destroy(); // the safety net: no exit path leaves the floor card behind (spec E15)
      this.cutFloor = undefined;
      this.ceremonyCurtain?.destroy(); // the curtain stands down with the ceremony — the felt hears clicks again (ruled 2026-11-23)
      this.ceremonyCurtain = undefined;
      this.onCeremony?.(false);
      this.rebuildStack();
    }
  }

  /** The Spanish 21 intro (once per session, before the cut): the 52-card grid, the red tens fall, the title, the collect (ruled 2026-10-30). */
  async spanishIntro(): Promise<void> {
    const safe = this.layout.safe;
    const cols = 13;
    const rows = 4;
    const cellW = Math.min((safe.w * 0.92) / cols, (safe.h * 0.62) / rows / 1.4);
    const cellH = cellW * 1.4;
    const x0 = safe.x + (safe.w - cols * cellW) / 2 + cellW / 2;
    const y0 = safe.y + (safe.h - rows * cellH) / 2 + cellH / 2;
    const imgs: Phaser.GameObjects.Image[] = [];
    const tens: { img: Phaser.GameObjects.Image; col: number }[] = [];
    for (let rank = 0; rank < 13; rank++) {
      for (let suit = 0; suit < 4; suit++) {
        const img = cardSprite(this.scene, this.deck, rank * 4 + suit, { x: 0, y: 0, w: cellW, h: cellH }, {
          id: `sp21 intro card r${rank} s${suit}`,
          debug: false,
        });
        img.setPosition(x0 + rank * cellW, y0 + suit * cellH);
        img.setDepth(250); // the intro plays over every live layer — chips, meta UI, FX (ruled 2026-10-30)
        imgs.push(img);
        if (rank === 9) tens.push({ img, col: rank });
      }
    }
    let title: Phaser.GameObjects.Text | undefined;
    try {
      this.announce?.("Spanish 21: watch the tens leave the deck.", { important: true });
      await delay(this.runner, 900);
      // the tens turn red and fall off the bottom — the Spanish deck has none
      for (const [i, t] of tens.entries()) {
        t.img.setTint(0xff3333);
        const from = { x: t.img.x, y: t.img.y };
        const to = { x: from.x + (t.col - 6) * 6, y: safe.y + safe.h + cellH * 2 };
        delay(this.runner, i * 90)
          .then(() => place(this.runner, t.img, from, to, 700))
          .then(() => t.img.setAngle((this.visualRng() - 0.5) * 40));
      }
      await delay(this.runner, 1100);
      title = text(this.scene, safe.x + safe.w / 2, safe.y + safe.h / 2, "SPANISH 21", {
        id: "sp21 intro title",
        sr: "Spanish 21.",
        color: "#ffd700",
        size: Math.max(28, safe.h * 0.1),
        align: "center",
        stroke: "#000000",
        strokeWidth: 6,
      });
      title.setOrigin(0.5, 0.5);
      title.setDepth(260);
      await delay(this.runner, 700);
      // the 48 collect into a center stack — the shoe the player is about to cut
      const cx = safe.x + safe.w / 2;
      const cy = safe.y + safe.h / 2;
      const stay = imgs.filter((img) => !tens.some((t) => t.img === img));
      const s0 = this.runner.skipCount;
      await Promise.all(
        stay.map((img, i) =>
          delay(this.runner, i * 18).then(() =>
            place(this.runner, img, { x: img.x, y: img.y }, { x: cx, y: cy + (i % 12) * 2 }, ANIM.cutSeq.part),
          ),
        ),
      );
      if (this.runner.skipCount > s0 || this.cutSkipAll) for (const img of stay) img.setPosition(cx, cy);
      await delay(this.runner, 500);
    } finally {
      for (const img of imgs) img.destroy();
      title?.destroy();
    }
  }

  /** The shoe-table ceremony (ruled 2026-10-29): the new shoe rises from the shuffler, the discards go in, then the cut. */
  private async asmFlow(cards: number): Promise<number> {
    this.announce?.("The shuffler presents a fresh shoe.", { important: true });
    // the floor card goes with the shoe it belonged to — off the table before the ceremony (ruled 2c.10)
    this.cutFloor?.destroy();
    this.cutFloor = undefined;
    this.backIdx = this.nextBack(); // the new shoe's back appears as it rises from the machine (spec E15)
    this.ceremonyGroup = ceremonyGroup(cards, this.layout.metrics.cardH * CEREMONY.scale, this.layout.safe.h - CEREMONY.marginPx, CEREMONY.minStep, CEREMONY.runFrac);
    const deck = this.spawnAsmShoe(cards);
    // (1) the spent shoe and the discards go into the machine before the fresh shoe comes out (ruled 2026-10-30)
    this.announce?.("The spent shoe and the discards go into the shuffler.");
    await this.spentExitTop();
    if (this.cutSkipAll) {
      this.teardownCenterDeck(deck);
      return this.finishCut(cards);
    }
    // (2) the emergence, one clock: the shoe climbs in P1 formation — top card highest — while every card's
    // target lerps to the flipped cut column, slowly at first, then speeding up as it rises (ruled 2026-10-30)
    const colX = deck.x + deck.w / 2;
    const p1y = (i: number): number => deck.y + deck.h / 2 + i * deck.step; // P1: top card (highest Z) at the top
    const p2y = (i: number): number => deck.y + deck.h / 2 + (deck.n - 1 - i) * deck.step; // P2: the cut column
    const offY = deck.h + (deck.n - 1) * deck.step + 40; // the whole formation spawns below the screen
    await this.runner.add(ANIM.asm.rise, (k) => {
      const f = k * k; // the flip starts slow — the shoe emerges into P1, then inverts as it climbs
      const s = easeInOutSine(k);
      for (const [i, sp] of deck.sprites.entries()) {
        const t = p1y(i) + (p2y(i) - p1y(i)) * f;
        sp.setPosition(colX, p1y(i) + offY * (1 - s) + (t - p1y(i)) * s);
      }
    }, easeInOutSine);
    if (this.cutSkipAll) {
      this.teardownCenterDeck(deck);
      return this.finishCut(cards);
    }
    this.announce?.(
      "Cut the shoe. Arrow keys or the pointer place the red card; click or Enter sets the cut. D deals with a standard cut.",
      { important: true },
    );
    caption("Cut the shoe.");
    const at = await this.cutPrompt(deck, cards);
    if (this.cutSkipAll) {
      this.teardownCenterDeck(deck);
      return this.finishCut(cards);
    }
    await this.seatCut(deck, at);
    await this.playCut(deck, at, "hold"); // the ASM close is the fan — the sprites stay live for it (ruled 2026-10-30)
    this.announce?.(`Cut set. ${cards - at} cards before the shuffle.`);
    this.rebuildStack(); // the true standing row, built now — the fan lands on its exact spots (ruled 2026-10-30)
    this.retireStack(); // it stands down hidden; the fan flies onto its spots, then it steps back in
    await this.fanHome(deck); // every card chases a moving midpoint into the resting shoe (ruled 2026-10-30)
    return at;
  }

  /** The fresh shoe: one sprite per group with the shoe's one back, spawned loose in P1 formation below the screen (ruled 2026-10-30). */
  private spawnAsmShoe(n: number): CenterDeck {
    const rows = Math.ceil(n / this.ceremonyGroup);
    const g = this.ceremonyGeom(rows);
    const off = g.h + (rows - 1) * g.step + 40; // the whole formation below the screen
    const sprites: Phaser.GameObjects.Image[] = [];
    for (let i = 0; i < rows; i++) {
      const b = backSprite(this.scene, this.deck, this.backIdx, { x: 0, y: 0, w: g.w, h: g.h }, {
        id: `asm shoe card ${i + 1} of ${rows}`,
        debug: false,
      });
      b.setPosition(g.x + g.w / 2, g.y + g.h / 2 + i * g.step + off); // P1: top card (highest Z) at the top, the tail below
      b.setDepth(CEREMONY.depth - i * zStep(rows)); // the top band — the shoe climbs over every chip and felt element (ruled 2026-11-23)
      sprites.push(b);
    }
    return { sprites, x: g.x, y: g.y, w: g.w, h: g.h, step: g.step, n: rows };
  }

  /** The ceremony's close: one clock — every card chases a moving midpoint, above its start and left of its row spot, depths untouched (ruled 2026-11-05). */
  private async fanHome(deck: CenterDeck): Promise<void> {
    const m = this.layout.metrics;
    const spots = deck.sprites.map((sp) => {
      const s = { x: sp.x, y: sp.y }; // the start: the cut column spot
      return { sp, s };
    });
    // the row landing: the real standing row's exact built spots — top-Z cards rightward, evenly covering the span
    const rowSpots = (this.stack?.sprites ?? []).map((s) => ({ x: s.x, y: s.y }));
    const byZ = [...deck.sprites].sort((a, b) => b.depth - a.depth); // top card (least negative depth) first
    const rankOf = new Map(byZ.map((sp, r) => [sp, r]));
    const n = deck.sprites.length;
    await this.runner.add(ANIM.asm.home, (k) => {
      const f = k * k; // the midpoint holds, then gives way to the target — each card's path curves (ruled 2026-10-30)
      const s = easeInOutSine(k);
      for (const { sp, s: a } of spots) {
        const rank = rankOf.get(sp) as number;
        const t = rowSpots[Math.min(rowSpots.length - 1, Math.floor(((rank + 0.5) / n) * rowSpots.length))];
        const mid = { x: t.x - m.cardW * 1.5, y: a.y - m.cardH * 1.25 }; // above the start, left of the target
        const wx = mid.x + (t.x - mid.x) * f;
        const wy = mid.y + (t.y - mid.y) * f;
        sp.setPosition(a.x + (wx - a.x) * s, a.y + (wy - a.y) * s);
        sp.setAngle(90 * k);
      }
    }, easeInOutSine);
    for (const sp of deck.sprites) sp.destroy(); // the fan's sprites give way to the real row — pixel-identical in the same spots; the cut rode as a member and gives way with its fellows
    deck.sprites = [];
    this.stackStanding = true; // the row stands again — a resize repositions it, never resurrects one (ruled 2026-11-05)
    for (const s of this.stack?.sprites ?? []) s.setVisible(true); // the real row steps back in exactly where the fan landed (ruled 2026-10-30)
  }

  /** The discards and the spent shoe leave off the top of the screen, then everything is gone (ruled 2026-10-30). */
  private async spentExitTop(): Promise<void> {
    const spent = this.stack?.sprites ?? [];
    const all = [...this.discards, ...spent];
    for (const img of all) img.setDepth(CEREMONY.depth - 1); // the exit rides the ceremony's top band — over every felt element (ruled 2026-11-23)
    const jobs = all.map((img) =>
      place(this.runner, img, { x: img.x, y: img.y }, { x: img.x + 60, y: -this.layout.metrics.cardH * 2 }, ANIM.asm.in),
    );
    await Promise.all(jobs);
    for (const img of all) img.destroy();
    this.discards = [];
    this.stack = undefined;
    this.stackStanding = false; // the spent shoe left the table — a resize may not resurrect it (ruled 2026-11-05)
  }

  /** The ceremony column's geometry: true card size, centered, one row per sprite group (spec E15). */
  private ceremonyGeom(rows: number): { x: number; y: number; w: number; h: number; step: number } {
    const m = this.layout.metrics;
    const w = m.cardW * CEREMONY.scale;
    const h = m.cardH * CEREMONY.scale;
    const step = ceremonyStep(rows, h, CEREMONY.minStep, CEREMONY.runFrac);
    return {
      x: this.layout.safe.x + (this.layout.safe.w - w) / 2,
      y: this.layout.safe.y + (this.layout.safe.h - (h + (rows - 1) * step)) / 2,
      w,
      h,
      step,
    };
  }

  /** The home stack stands down — the ceremony deck owns the table until the rebuild. */
  private retireStack(): void {
    for (const s of this.stack?.sprites ?? []) s.setVisible(false);
    this.stackStanding = false; // the ceremony's stand-down — a resize may not resurrect it
  }

  /** The standard half cut — the skip-all path. */
  private finishCut(cards: number): number {
    this.announce?.("Standard cut. Dealing resumes.");
    return Math.round(cards / 2);
  }

  /** The entrance: the merged deck glides from the shoe to the center — true card size throughout (spec E15). */
  private async growToCenter(deck: CenterDeck): Promise<void> {
    const home = this.shoePoint();
    const targets = deck.sprites.map((s) => ({ x: s.x, y: s.y }));
    const s0 = this.runner.skipCount;
    await Promise.all(
      deck.sprites.map((s, i) => {
        const from = { x: home.x, y: home.y + (deck.n - 1 - i) * CARD_STACK.deckPx };
        s.setPosition(from.x, from.y);
        return place(this.runner, s, from, targets[i], ANIM.cutSeq.part);
      }),
    );
    if (this.runner.skipCount > s0 || this.cutSkipAll)
      for (const [i, s] of deck.sprites.entries()) s.setPosition(targets[i].x, targets[i].y);
  }

  /** The shuffle (spec E15): three cycles — waterfall, then strip-out chunks. Orthogonal everywhere but the fall. */
  private async shuffleRitual(deck: CenterDeck): Promise<void> {
    this.announce?.("Shuffling the deck.");
    const order = deck.sprites.map((_, i) => i); // slot s = the s-th dealt; sprite 0 deals first, the bottom row
    for (let c = 0; c < ANIM.shuffle.cycles && !this.cutSkipAll; c++) {
      await this.waterfall(deck, order);
      for (let p = 0; p < ANIM.shuffle.pulls && !this.cutSkipAll; p += 2) {
        // two chunks in flight — one right, one left; selections stay sequential, order-safe (spec E15)
        const before = new Map(order.map((sprite, s) => [sprite, s]));
        const first = this.selectChunk(order);
        const second = p + 1 < ANIM.shuffle.pulls ? this.selectChunk(order) : undefined;
        const finalSlot = new Map(order.map((sprite, s) => [sprite, s]));
        const sideOf = new Map<number, number>();
        first.chunk.forEach((sprite) => sideOf.set(sprite, -1));
        second?.chunk.forEach((sprite) => sideOf.set(sprite, 1));
        const behindZ = new Map<number, number>();
        first.chunk.forEach((sprite, k) => behindZ.set(sprite, -9.5 - k * 0.02));
        second?.chunk.forEach((sprite, k) => behindZ.set(sprite, -9.5 - (first.chunk.length + k) * 0.02));
        const flyers = order.filter((sprite) => finalSlot.get(sprite) !== before.get(sprite));
        const s0 = this.runner.skipCount;
        await Promise.all(
          flyers.map((sprite) =>
            this.flyChunkCard(deck, sprite, finalSlot.get(sprite) as number, sideOf.get(sprite), behindZ.get(sprite))),
        );
        if (this.runner.skipCount > s0 || this.cutSkipAll) this.canonicalize(deck, order);
      }
    }
    this.canonicalize(deck, order);
  }

  /** Every sprite at its slot's row and depth — the canonical column, card 0 at the bottom (spec E15). */
  private canonicalize(deck: CenterDeck, order: number[]): void {
    const cx = deck.x + deck.w / 2;
    for (const [s, sprite] of order.entries()) {
      deck.sprites[sprite].setPosition(cx, deck.y + deck.h / 2 + (deck.n - 1 - s) * deck.step);
      deck.sprites[sprite].setDepth(-6.5 - s * zStep(deck.n));
    }
    this.ceremonyOrder = order; // the row truth the cut must select by — sprite indices died in the waterfall
  }

  /** One cycle's cascade: the halves rise, fan to the top corners, then fall on curves — randomly interleaving (spec E15). */
  private async waterfall(deck: CenterDeck, order: number[]): Promise<void> {
    const cx = deck.x + deck.w / 2;
    const safe = this.layout.safe;
    const m = this.layout.metrics;
    const slotY = (s: number): number => deck.y + deck.h / 2 + (deck.n - 1 - s) * deck.step;
    const h = Math.floor(deck.n / 2);
    // rise (V): both halves climb above the deck
    const riseA = safe.y + safe.h * 0.18;
    const riseB = safe.y + safe.h * 0.08;
    let s0 = this.runner.skipCount;
    await Promise.all(
      order.map((sprite, s) =>
        place(this.runner, deck.sprites[sprite], { x: deck.sprites[sprite].x, y: deck.sprites[sprite].y }, { x: cx, y: s < h ? riseA : riseB }, ANIM.cutSeq.part)),
    );
    const risen = (): void => {
      for (const [s, sprite] of order.entries()) deck.sprites[sprite].setPosition(cx, s < h ? riseA : riseB);
    };
    if (this.runner.skipCount > s0 || this.cutSkipAll) risen();
    // fan (H): the bottom half to the top-left, the top half to the top-right — the square law,
    // as the cut's aside: edge-touch, capped at the vertical rise, the spread paid for (spec E15)
    const square = deck.y + deck.h / 2 - Math.min(riseA, riseB); // the halves' vertical travel — the cap
    const roomL = cx - deck.w / 2 - (safe.x + 8) - (h - 1) * 1.5; // the fan's spread rides inside the room
    const roomR = safe.x + safe.w - 8 - cx - deck.w / 2 - (deck.n - h - 1) * 1.5;
    const cap = Math.max(deck.w, square);
    const fanL = cx - Math.min(roomL, cap);
    const fanR = cx + Math.min(roomR, cap);
    s0 = this.runner.skipCount;
    await Promise.all(
      order.map((sprite, s) => {
        const i = s < h ? s : s - h;
        const x = (s < h ? fanL : fanR) + i * 1.5;
        return place(this.runner, deck.sprites[sprite], { x: deck.sprites[sprite].x, y: deck.sprites[sprite].y }, { x, y: (s < h ? riseA : riseB) + i * 0.5 }, ANIM.shuffle.fan);
      }),
    );
    const fanned = (): void => {
      for (const [s, sprite] of order.entries()) {
        const i = s < h ? s : s - h;
        deck.sprites[sprite].setPosition((s < h ? fanL : fanR) + i * 1.5, (s < h ? riseA : riseB) + i * 0.5);
      }
    };
    if (this.runner.skipCount > s0 || this.cutSkipAll) fanned();
    // the riffle: a seeded merge — next card from either side until one runs dry (spec E15)
    const halfA = order.slice(0, h);
    const halfB = order.slice(h);
    const merged: number[] = [];
    let a = 0;
    let b = 0;
    while (a < halfA.length && b < halfB.length) merged.push(this.visualRng() < 0.5 ? halfA[a++] : halfB[b++]);
    while (a < halfA.length) merged.push(halfA[a++]);
    while (b < halfB.length) merged.push(halfB[b++]);
    order.splice(0, order.length, ...merged);
    // the fall (the one curved move): every card arcs from its corner down to bottom center, staggered by slot
    const fall0 = this.runner.skipCount;
    await Promise.all(
      order.map((sprite, s) => {
        const from = { x: deck.sprites[sprite].x, y: deck.sprites[sprite].y };
        const to = { x: cx, y: slotY(s) };
        const ctrl = { x: from.x + (cx - from.x) * 0.25, y: Math.min(from.y, to.y) - m.cardH * 0.5 };
        deck.sprites[sprite].setDepth(-6.5 - s * zStep(deck.n)); // final z before the fall — it lands already stacked
        return delay(this.runner, s * ANIM.shuffle.stagger).then(() =>
          curveTo(this.runner, deck.sprites[sprite], from, ctrl, to, ANIM.shuffle.fall));
      }),
    );
    if (this.runner.skipCount > fall0 || this.cutSkipAll) this.canonicalize(deck, order);
  }

  /** Select a random chunk and commit its new slots to the order — the mutation is sequential, order-safe (spec E15). */
  private selectChunk(order: number[]): { chunk: number[]; moved: number[]; newSlot: Map<number, number> } {
    const n = order.length;
    const size = ANIM.shuffle.chunkMin + Math.floor(this.visualRng() * (ANIM.shuffle.chunkMax - ANIM.shuffle.chunkMin + 1));
    const start = Math.floor(this.visualRng() * (n - size + 1));
    const chunkSlots = Array.from({ length: size }, (_, k) => start + k);
    const chunk = chunkSlots.map((s) => order[s]);
    const chunkSet = new Set(chunk);
    const moved = order.filter((sprite) => !chunkSet.has(sprite)); // the others keep their order, shifted down
    const newSlot = new Map<number, number>();
    moved.forEach((sprite, s) => newSlot.set(sprite, s));
    chunk.forEach((sprite, k) => newSlot.set(sprite, n - size + k)); // the underneath end, dealt last
    order.splice(0, order.length, ...moved, ...chunk);
    return { chunk, moved, newSlot };
  }

  /** Fly one card of a strip-out: chunk cards make the orthogonal round trip behind the deck; displaced cards drop once. */
  private async flyChunkCard(
    deck: CenterDeck,
    sprite: number,
    toSlot: number,
    side: number | undefined,
    behindZ: number | undefined,
  ): Promise<void> {
    const cx = deck.x + deck.w / 2;
    const safe = this.layout.safe;
    const img = deck.sprites[sprite];
    const to = { x: cx, y: deck.y + deck.h / 2 + (deck.n - 1 - toSlot) * deck.step };
    if (side === undefined) {
      // displaced, never in flight sideways: it just settles into its new row
      await place(this.runner, img, { x: img.x, y: img.y }, to, ANIM.shuffle.pull);
      return;
    }
    const outX = cx + side * deck.w * 1.5;
    const upY = safe.y + deck.h / 2;
    // out (H)
    let s0 = this.runner.skipCount;
    await place(this.runner, img, { x: img.x, y: img.y }, { x: outX, y: img.y }, ANIM.shuffle.pull);
    if (this.runner.skipCount > s0 || this.cutSkipAll) img.setPosition(outX, img.y);
    // up (V)
    s0 = this.runner.skipCount;
    await place(this.runner, img, { x: img.x, y: img.y }, { x: outX, y: upY }, ANIM.shuffle.pull);
    if (this.runner.skipCount > s0 || this.cutSkipAll) img.setPosition(outX, upY);
    // z behind — the same tuck as the cut's front half (spec E15)
    img.setDepth(behindZ as number);
    // in (H), over the column at its raised height
    s0 = this.runner.skipCount;
    await place(this.runner, img, { x: img.x, y: img.y }, { x: cx, y: upY }, ANIM.shuffle.pull);
    if (this.runner.skipCount > s0 || this.cutSkipAll) img.setPosition(cx, upY);
    // down (V) into its final row
    s0 = this.runner.skipCount;
    await place(this.runner, img, { x: img.x, y: img.y }, to, ANIM.shuffle.pull);
    if (this.runner.skipCount > s0 || this.cutSkipAll) img.setPosition(to.x, to.y);
  }

  /** The ceremony deck: real backs at the ruled compression, center-screen — the shuffle and the cut share it (spec E15). */
  private spawnCenterDeck(atHome = false): CenterDeck {
    const rows = Math.ceil(this.cards / this.ceremonyGroup);
    const g = this.ceremonyGeom(rows);
    const sprites: Phaser.GameObjects.Image[] = [];
    const home = this.shoePoint();
    for (let i = 0; i < rows; i++) {
      const b = backSprite(this.scene, this.deck, this.backIdx, { x: 0, y: 0, w: g.w, h: g.h }, {
        id: `ceremony deck card ${i + 1} of ${rows}`,
        debug: false,
      });
      b.setPosition(g.x + g.w / 2, g.y + (rows - 1 - i) * g.step + g.h / 2); // shoe orientation: card 0 — the next card — at the bottom, the pile stacked above it
      b.setDepth(-6.5 - i * zStep(rows)); // the ritual deck rides the furniture band from birth — the sitting law's missed spot, fixed 2026-12-23
      if (atHome) {
        // the merged pile starts at the shoe, at home footprint — it grows into the ceremony (E15);
        // the fit rides the deck's aspect like every card (ruled 2026-11-04)
        b.setPosition(home.x, home.y + (rows - 1 - i) * CARD_STACK.deckPx);
        const r = fitIn({ x: 0, y: 0, w: this.layout.metrics.cardW, h: this.layout.metrics.cardH }, this.deck.aspect);
        b.setDisplaySize(r.w, r.h);
      }
      sprites.push(b);
    }
    registerObject(`ceremony deck card 1 of ${rows}`, "deck", "The shuffled deck, ready for the cut.");
    return { sprites, x: g.x, y: g.y, w: g.w, h: g.h, step: g.step, n: rows };
  }

  /** The prompt: carry the red card (bottom-center on the pointer); the release — tap, click, or Enter — sinks it (WCAG 2.5.2: nothing resolves on the down). */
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
        this.cutPromptLive = false;
        window.removeEventListener("keydown", onKey);
        this.scene.input.off("pointermove", onMove);
        this.scene.input.off("pointerup", onUp);
        this.scene.input.off("pointerupoutside", onUp);
        resolve(v);
      };
      /** The pointer's own row — the released row is the cut row, so a stationary tap seats exactly where it landed (T1). */
      const atFromPointer = (p: Phaser.Input.Pointer): number => {
        const k = Math.min(deck.n - 1, Math.max(0, Math.round(deck.n - 1 - (p.y - deck.y) / deck.step)));
        return Math.min(hi, Math.max(lo, (k + 1) * this.ceremonyGroup));
      };
      const onKey = (e: KeyboardEvent): void => {
        if (feltKeysMuted(e)) return; // the menu mutes the felt's keys (ruled 2026-10-30)
        if (this.cutSkipAll) return finish(Math.round(cards / 2));
        if (e.key === "ArrowUp") {
          e.preventDefault();
          at = Math.min(hi, at + this.ceremonyGroup); // moving the cut up takes more cards — one row per press (ruled 2026-10-29)
          this.moveCut(floater, deck, at);
          this.announce?.(`Cut position ${at} of ${cards}.`);
        } else if (e.key === "ArrowDown") {
          e.preventDefault();
          at = Math.max(lo, at - this.ceremonyGroup);
          this.moveCut(floater, deck, at);
          this.announce?.(`Cut position ${at} of ${cards}.`);
        } else if (e.key === "Enter") finish(at);
      };
      const onMove = (p: Phaser.Input.Pointer): void => {
        if (this.cutSkipAll) return;
        // the pointer lives in stripe space: the pointed row is the one whose top edge is under it (spec E15)
        at = atFromPointer(p);
        floater.setPosition(p.x, p.y - deck.h / 2 - deck.h * CARD.hoverFrac); // the card hovers above the pointer; the slot still reads the pointer's stripe
        this.cutDebug(deck, at);
      };
      const onUp = (p: Phaser.Input.Pointer): void => {
        if (this.cutSkipAll) return finish(Math.round(cards / 2));
        finish(atFromPointer(p));
      };
      this.cutPromptLive = true;
      window.addEventListener("keydown", onKey);
      this.scene.input.on("pointermove", onMove);
      this.scene.input.on("pointerup", onUp);
      this.scene.input.on("pointerupoutside", onUp); // a drag released off the felt seats at the edge row, never strands the prompt
    });
  }

  /** The red card's floater: a real Image (the baked cut texture), fit to the deck's aspect like every card — bottom-center rides the pointer. */
  private spawnCutCard(deck: CenterDeck): Phaser.GameObjects.Image {
    const pixelKey = this.deck.pixel && this.deck.cutCard ? `${this.deck.id}:cut` : undefined;
    const fit = fitIn({ x: 0, y: 0, w: deck.w, h: deck.h }, this.deck.aspect); // the same fit law as the ceremony backs — the floater always matches the deck's card size (ruled 2026-11-05)
    const f = cutCard(this.scene, deck.x, deck.y, fit.w, fit.h, {
      id: "the player's cut card",
      sr: "The cut card — where the shoe stops.",
      pixelKey,
    });
    f.setDepth(CEREMONY.depth); // the floater rides the ceremony's top band (ruled 2026-11-23)
    this.cutFloat = f;
    return f;
  }

  /** The cut's card position in rows — the sprite row a card position lands in (ruled 2026-10-29). */
  private atRows(at: number): number {
    return Math.ceil(at / this.ceremonyGroup);
  }

  /** The cut boundary's y in the ceremony deck — the front part's cards sit below it (shoe orientation, spec E15). */
  private cutBoundaryY(deck: CenterDeck, row: number): number {
    return deck.y + deck.h / 2 + (deck.n - row - 0.5) * deck.step; // the gap between rows row-1 and row
  }

  /** The floating cut card: snapped to the boundary on the deck's center column — the exact spot the seat targets. */
  private moveCut(f: Phaser.GameObjects.Image, deck: CenterDeck, at: number): void {
    f.setPosition(deck.x + deck.w / 2, this.cutBoundaryY(deck, this.atRows(at)));
    this.cutDebug(deck, at);
  }

  /** The cut's debug readout — the cut position in cards, its row, the boundary y — behind DEBUG.cut (spec E15). */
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
    this.cutDebugText.setText(`at=${at}c row=${this.atRows(at)} y=${Math.round(this.cutBoundaryY(deck, this.atRows(at)))}`);
  }

  /** Seat the floater: it sinks to the boundary — center on the line, interleaved into the deck's depth order. */
  private async seatCut(deck: CenterDeck, at: number): Promise<void> {
    const f = this.cutFloat;
    if (!f) return;
    const row = this.atRows(at);
    const boundary = this.cutBoundaryY(deck, row);
    f.setDepth(-6.5 - (row - 0.5) * zStep(deck.n)); // the drop enters the deck's depth order from the first pixel — between the clicked rows, the furniture band's interleave (the drag rode the top band, 2026-11-23; the seat is furniture — the sitting law's last missed spot, 2026-12-23)
    const cx = deck.x + deck.w / 2;
    if (Math.abs(f.x - cx) > 0.5) await place(this.runner, f, { x: f.x, y: f.y }, { x: cx, y: f.y }, ANIM.cutSeq.seat); // square over the gap
    await place(this.runner, f, { x: f.x, y: f.y }, { x: f.x, y: boundary }, ANIM.cutSeq.seat); // straight down
  }

  /** The felt cut, dealt like a dealer (spec E15): aside, up, behind, in line — then the card alone: aside, aligned, in line. `hold` leaves the sprites live for the ASM fan's own close. */
  private async playCut(deck: CenterDeck, at: number, close: "home" | "hold" = "home"): Promise<void> {
    // selection by ROW: the waterfall permuted the deck — sprite indices are no longer rows (spec E15)
    const order = this.ceremonyOrder ?? deck.sprites.map((_, i) => i);
    const row = this.atRows(at);
    const front = order.slice(0, row).map((s) => deck.sprites[s]); // the dealing end: the bottom rows, `at` cards
    const f = this.cutFloat;
    // shoe orientation: the front part is dealt last, so it lands in the TOP region — physically underneath
    const frontY = (i: number): number => deck.y + (row - 1 - i) * deck.step + deck.h / 2;
    const back = order.slice(row).map((s) => deck.sprites[s]);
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
    // (z-before-a) the z swap precedes the aside — the packet separates FROM BEHIND the deck, never
    // across its face. State before movement: the sink and pen laws, third instance (spec E15).
    // The cut is IN the lifted stack — its top card, the column law's deepest slot; deeper than
    // every packet card, matching its seat depth: no pop at the aside.
    for (const [i, s] of front.entries()) s.setDepth(-9 - (i + 1) * zStep(row));
    f?.setDepth(-9 - (row + 1) * zStep(row));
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
    const pulledFrontY = (i: number): number => safe.y + deck.h / 2 + (row - 1 - i) * deck.step;
    const dyBack = safe.y + safe.h - deck.h / 2 - backY(0);
    const pulledCutY = Math.max(safe.y + deck.h / 2, pulledFrontY(row - 1) - deck.h * 0.62);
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
    for (const [i, s] of front.entries()) s.setDepth(-6.5 - (deck.n - row + i) * zStep(deck.n));
    for (const [j, s] of back.entries()) s.setDepth(-6.5 - j * zStep(deck.n));
    if (f) {
      // (d) the cut card slides out to the side a bit — (e) aligns with the cut point — (f) slides in line
      const cutCardAt = Math.round(CARD_STACK.pen * this.cards);
      const penRow = Math.floor(cutCardAt / this.ceremonyGroup); // the pen card's row, counted from the dealt end
      const penY = deck.y + (deck.n - 1 - penRow) * deck.step + deck.h / 2; // the pen row's center
      f.setDepth(-6.5 - (penRow - 0.5) * zStep(deck.n)); // interleaves with the exchange's re-band — the cut slides in BETWEEN the rows again (the sitting law's missed spot, 2026-12-23)
      s0 = this.runner.skipCount;
      await place(this.runner, f, { x: f.x, y: f.y }, { x: cx + deck.w * 1.25, y: f.y }, ANIM.cutSeq.insert);
      await place(this.runner, f, { x: f.x, y: f.y }, { x: cx + deck.w * 1.25, y: penY }, ANIM.cutSeq.insert);
      await place(this.runner, f, { x: f.x, y: f.y }, { x: cx, y: penY }, ANIM.cutSeq.insert);
      if (this.runner.skipCount > s0 || this.cutSkipAll) f.setPosition(cx, penY);
      // the cut becomes a deck member: spliced at its slot, every sprite behind bumps one —
      // the fan and the close transform it exactly like every card, no second clock (ruled 2026-11-07)
      const slot = order[row + penRow];
      deck.sprites.splice(slot === undefined ? deck.sprites.length : slot, 0, f);
      this.cutFloat = undefined; // ownership transfers to the deck array
    }
    // the deck flies home — the deck ceremony's close; the ASM flow holds the sprites for its own fan (ruled 2026-10-30)
    if (close === "hold") return;
    s0 = this.runner.skipCount;
    const home = this.shoePoint();
    const foot = { w: this.layout.metrics.cardW, h: this.layout.metrics.cardH };
    const everything: Phaser.GameObjects.Image[] = [...deck.sprites]; // the cut rides as a member — one clock, one law (ruled 2026-11-07)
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
    deck.container?.destroy();
    for (const s of deck.sprites) s.destroy();
    this.cutFloat?.destroy();
  }

  /** Place one dealer sprite at its choreographed spot for its role index — the deck's own fit, never the raw box (ruled 2026-11-04). */
  private setDealer(img: Phaser.GameObjects.Image, index: number): void {
    const p = this.dealerPoint(index);
    img.setPosition(p.x, p.y);
    const r = fitIn({ x: 0, y: 0, w: this.layout.metrics.cardW, h: this.layout.metrics.cardH }, this.deck.aspect);
    img.setDisplaySize(r.w, r.h);
  }

  /** Re-place every live sprite from a fresh solve (resize, split) — a standing shoe repositions, none is conjured. */
  relayout(): void {
    if (this.stackStanding) this.rebuildStack(); // a resize repositions a standing shoe — it never conjures one (ruled 2026-11-05)
    if (this.insuranceLinePhase === "shown") this.paintInsuranceLine();
    const ts = this.layout.metrics.textSize;
    this.countText?.setPosition(this.layout.countHud.x + 8, this.layout.countHud.y + 6);
    this.countText?.setFontSize(ts);
    if (this.pamphletCover) {
      this.placePamphlet(); // the packet re-seats at the fresh solve — persistent, no rebirth (E24)
    }
    this.bankrollText?.setPosition(this.layout.bankrollPoint.x, this.layout.bankrollPoint.y);
    this.bankrollText?.setOrigin(this.layout.axisFlip ? 0 : 1, 1);
    this.bankrollText?.setFontSize(ts);
    const bc = this.betCircle();
    this.betSpotText?.setPosition(bc.x, bc.y);
    this.betSpotText?.setFontSize(Math.max(9, bc.r * 0.8));
    // the heat meter re-derives from the fresh pit solve — the fill repaints at the new geometry (E22)
    const hmt = { x: this.layout.pit.x + 4, y: this.layout.pit.y + 2, w: Math.max(40, this.layout.pit.w - 8), h: HEAT_METER.height };
    this.heatTrack?.setPosition(hmt.x, hmt.y);
    this.heatTrack?.setSize?.(hmt.w, hmt.h);
    if (this.heatShown) this.paintHeatMeter(this.heatFillValue);
    const box = { x: 0, y: 0, w: this.layout.metrics.cardW, h: this.layout.metrics.cardH };
    const r = fitIn(box, this.deck.aspect);
    for (const [line, list] of this.lines) {
      const pts = this.linePoints(line, list.length);
      list.forEach((img, i) => {
        const p = pts[i] as { x: number; y: number };
        img.setPosition(p.x, p.y);
        img.setDisplaySize(r.w, r.h);
      });
    }
    if (this.hole) {
      this.setDealer(this.hole, 0);
      if (this.holePeeked) {
        const off = this.peekOffset(); // the peek's mirrored seat re-derives at the fresh metrics — the offset never lapses
        this.hole.setPosition(this.hole.x + off.dx, this.hole.y + off.dy);
        this.paintPeekRing();
      }
    }
    if (this.up) this.setDealer(this.up, this.revealed ? 1 : 0);
    for (const [k, img] of this.dealerHits.entries()) this.setDealer(img, 2 + k);
    if (this.cutFloor && this.stack) {
      // the cut floor rides the deck's own fit law — the same box the ceremony landed it on, re-solved with the fresh layout (ruled 2026-11-07)
      const e = this.layout.deckExtra;
      const cb = this.stack.cutBox();
      this.cutFloor.setPosition(e.x + e.w / 2, e.y + e.h - cb.w / 2 - 4);
    }
    this.rebuildSideSpots(); // the ears and their bordered pay boxes re-derive at the fresh metrics (ruled 2026-11-07)
    this.reseatDiscards(); // the tray's deck-law stack re-seats at the fresh metrics (ruled 2026-11-07)
  }
}
