/**
 * The felt scene — composition: the static furniture (felt, wood, zones,
 * readouts) plus the live round driver and its renderer. One solve drives
 * everything; the driver owns the game, the scene owns the table.
 */
import Phaser from "phaser";
import { solveTable, MARGIN_FRAC, type Rect, type TableLayout } from "../layout/table.ts";
import { COREYS, DEBUG, FELT, SHOE_SALT } from "../config.ts";
import { destroy, rect, text } from "../ui/kit.ts";
import { announce, getGameSpeed, onGameSpeed, registerObject, showLowerThird } from "../ui/domshell.ts";
import { englishDeck } from "../ui/decks/english.ts";
import { paintCutIn, paintWood } from "../ui/wood.ts";
import { sessionSeed, deriveStream } from "../ui/session.ts";
import { CUTSEQ_SALT } from "../config.ts";
import { CommandBus } from "../ui/input/bus.ts";
import { mountControls } from "../ui/input/controls.ts";
import type { ControlLegality, ControlMode, ControlsHandle } from "../ui/input/controls.ts";
import { HumanStrategy } from "../ui/input/human.ts";
import { RoundDriver } from "../ui/round/driver.ts";
import type { RenderPort } from "../ui/round/driver.ts";
import { SimPlayer } from "../core/player.ts";
import { AccuracyTally, AccuracyView, insuranceMistakePhrase, mistakePhrase } from "../ui/book/accuracy.ts";
import { mountBook } from "../ui/book/book.ts";
import { TableRenderer } from "../ui/round/render.ts";
import { ChipBoard } from "../ui/chips/board.ts";
import { chipPort } from "../ui/chips/wire.ts";
import { EffectDirector } from "../ui/fx/director.ts";
import { registerAllEffects } from "../ui/fx/effects/index.ts";
import { tapPort } from "../ui/fx/tap.ts";
import { SfxDirector } from "../ui/sfx/director.ts";
import { loadTable, rulesetOf, saveTable, describeTable, cardCountOf, type TableConfig } from "../ui/table/table.ts";
import { mountDebugMenu } from "../ui/debug/menu.ts";
import { Shoe } from "../core/shoe.ts";
import type { Deck } from "../ui/decks/deck.ts";

/** Debug zone colors (canvas numbers) — readable ink on the felt, debug-only. */
const ZONE_COLORS = {
  dealer: 0x3b82f6,
  player: 0x22c55e,
  shoe: 0xf97316,
  deckExtra: 0xc2410c,
  pit: 0x94a3b8,
  discard: 0x14b8a6,
  chipTray: 0xa855f7,
  controls: 0xf59e0b,
  countHud: 0xeab308,
  insuranceSpot: 0xec4899,
  lineSlot: 0xffffff,
  betSpot: 0x22d3ee,
} as const;

/** The one Phaser scene: boots the felt and re-flows it on every resize. */
export class FeltScene extends Phaser.Scene {
  private readout?: Phaser.GameObjects.Text;
  private overlay: { obj: Phaser.GameObjects.Rectangle | Phaser.GameObjects.Text; id: string }[] = [];
  private readouts: { obj: Phaser.GameObjects.Text; id: string }[] = [];
  /** the live table — the options tab stages changes; the shoe boundary applies them */
  private table: TableConfig = loadTable();
  private wood?: Phaser.GameObjects.Image;
  private shadow?: Phaser.GameObjects.Graphics;
  private felt?: Phaser.GameObjects.Rectangle;
  private layout?: TableLayout;
  /** the session's seed — memoized so the wood never re-rolls on a seedless boot (E14) */
  private seed?: number;
  private lastSize?: { w: number; h: number };
  private deck?: Deck;
  private bus = new CommandBus();
  private controls?: ReturnType<typeof mountControls>;
  private render?: TableRenderer;
  private driver?: RoundDriver;
  private chips?: ChipBoard;
  private human?: HumanStrategy;
  private book?: ReturnType<typeof mountBook>;
  private accuracy?: AccuracyTally;
  private accuracyView?: AccuracyView;

  constructor() {
    super("felt");
  }

  /** Load the deck's art files before the scene boots. */
  preload(): void {
    this.deck = englishDeck();
    for (let b = 0; b < this.deck.backCount; b++) {
      const f = this.deck.backFor(b);
      this.load.svg(f.key, f.file);
    }
    for (let c = 0; c < 52; c++) {
      const f = this.deck.faceFor(c);
      this.load.svg(f.key, f.file);
    }
  }

  /** Boot the felt: camera background, the readout, and the resize hook. */
  create(): void {
    this.cameras.main.setBackgroundColor(FELT.background);
    if (DEBUG.layout) {
      this.readout = text(this, 8, 8, "", {
        id: "readout",
        sr: "Canvas size and dealing axis readout",
        color: FELT.readout,
        debug: true,
      });
    }
    this.reflow(this.scale.gameSize.width, this.scale.gameSize.height);
    this.scale.on("resize", (size: Phaser.Structs.Size) => this.reflow(size.width, size.height));
    this.controls = mountControls(this.bus);
    if (this.layout) this.controls.layout(this.layout);
    this.controls.setMode("idle");
    // the live game: renderer, human strategy, driver — the felt comes alive
    if (this.deck && this.layout) {
      const ruleset = rulesetOf(this.table);
      const seed = sessionSeed();
      this.seed = seed;
      let shoesBuilt = 1; // the create-time shoe is index 0; each table swap builds the next
      if (DEBUG.replay) console.log("[replay] session seed", seed);
      this.render = new TableRenderer(
        this,
        this.deck,
        this.layout,
        COREYS.bankroll,
        cardCountOf(this.table),
        (key) => this.controls?.handles(key) ?? false,
        announce,
        deriveStream(seed, CUTSEQ_SALT),
        (hands: number) => this.reflow(this.scale.gameSize.width, this.scale.gameSize.height, hands),
        (x: number, y: number) => this.chips?.hitTest(x, y) ?? false,
      );
      this.render.setLayout(this.layout);
      this.render.setCards(cardCountOf(this.table), this.table.decks); // the deck/shoe form is a boot fact, not a swap fact
      // the a11y speed dial: the felt's three clocks all scale (tweens, timers, the runner)
      const applySpeed = (v: number): void => {
        this.tweens.timeScale = v;
        this.time.timeScale = v;
        this.render?.setSpeed(v);
      };
      applySpeed(getGameSpeed());
      onGameSpeed(applySpeed);
      let driver: RoundDriver | undefined;
      const gated: ControlsHandle = {
        setMode: (mode: ControlMode, legal?: ControlLegality) => driver?.promptGate(mode, legal),
        handles: (key: string) => this.controls?.handles(key) ?? false,
        layout: (l: TableLayout) => this.controls?.layout(l),
        setUiSounds: (play) => this.controls?.setUiSounds(play),
        destroy: () => this.controls?.destroy(),
      };
      // the juice harness: sound director, effect director, the port tap —
      // one emit per landed render call, routed to every armed effect
      const sfx = new SfxDirector();
      const fx = new EffectDirector({
        scene: this,
        layout: () => this.layout as TableLayout,
        deck: () => this.deck as Deck,
        lineSprites: (line: number) => this.render?.lineSprites(line) ?? [],
        dealerSprites: () => this.render?.dealerSprites() ?? [],
        sfx,
      });
      registerAllEffects(fx);
      fx.load();
      sfx.load();
      // the physical money layer: the board seeds the rack, answers the wager
      // door, and flies the settle moments — the chipPort taps it in-line
      const chips = new ChipBoard({
        scene: this,
        layout: () => this.layout as TableLayout,
        sfx,
        announce,
        stakes: () => this.table,
      });
      chips.boot(COREYS.bankroll); // the seed rain and the saved-slot fill fly in the same wave — the rack keeps its shape
      this.chips = chips;
      this.bus.on((c) => {
        if (c.kind === "bet") chips.betFromSlot(c.slot);
      });
      // the human legs against the board's funds gate — doubles, splits, and
      // the hedge must come off the rack; the house never fronts a dry tray.
      // the referee is the same decision layer the sims run — I18+F4, insurance by index
      const judge = new SimPlayer({ play: "i18+fab4", insurance: "index" });
      const accuracy = new AccuracyTally();
      const accuracyView = new AccuracyView(this);
      this.accuracy = accuracy;
      this.accuracyView = accuracyView;
      // the referee judges the possible: a funds-blocked double/split reads as unavailable,
      // so the book's Ds/Dh fallbacks rule the hand instead of demanding the impossible
      this.human = new HumanStrategy(this.bus, gated, chips.funds(), {
        play: (view, action) => {
          const judged = {
            ...view,
            canDouble: view.canDouble && chips.funds().double(),
            canSplit: view.canSplit && chips.funds().split(),
          };
          const correct = judge.play(judged) === action;
          accuracy.record(correct, correct ? undefined : mistakePhrase(view, action));
          accuracyView.flash(correct);
          accuracyView.layout(this.layout as TableLayout, accuracy.snapshot());
        },
        insurance: (view, took) => {
          const correct = judge.insurance(view) === took;
          accuracy.record(correct, correct ? undefined : insuranceMistakePhrase(view, took));
          accuracyView.flash(correct);
          accuracyView.layout(this.layout as TableLayout, accuracy.snapshot());
        },
      });
      chips.onRackChange(() => this.human?.refreshMode());
      const fxPort = tapPort(this.render, (e) => fx.handle(e), COREYS.bankroll);
      const moneyPort = chipPort(fxPort, chips);
      // the shoe beat: the accuracy readout's "this shoe" freezes into "last" at every shuffle
      const bookPort: RenderPort = {
        ...moneyPort,
        cutFlow: async (cards: number) => {
          accuracy.endShoe();
          return moneyPort.cutFlow(cards);
        },
        // the mid-hand reconstruction: the same ritual minus the accuracy reset — the shoe is not over
        reconstructFlow: async (cards: number) => moneyPort.cutFlow(cards),
      };
      const wake = (): void => {
        sfx.resume();
        window.removeEventListener("pointerdown", wake);
        window.removeEventListener("keydown", wake);
      };
      window.addEventListener("pointerdown", wake);
      window.addEventListener("keydown", wake);
      mountDebugMenu({
        fx,
        sfx,
        chips,
        table: {
          get: () => this.table,
          set: (cfg) => this.applyTable(cfg),
        },
      });
      this.controls?.setUiSounds((id: string) => sfx.play(id));
      driver = new RoundDriver({
        bus: this.bus,
        strategy: this.human,
        port: bookPort,
        controls: {
          setMode: (mode: ControlMode, legal?: ControlLegality) => this.controls?.setMode(mode, legal),
        },
      announce,
      ruleset,
      rulesetOf: () => rulesetOf(this.table),
      makeShoe: () => new Shoe(rulesetOf(this.table), deriveStream(seed, SHOE_SALT + shoesBuilt++ * 0x1000193)),
      bankrollProvider: () => chips.bankroll(),
      betUnits: COREYS.betUnits,
      wager: () => chips.prepareDeal(),
      /** the mid-hand reconstruction: the felt's ritual over the rebuilt count */
      onExhaustion: async (live: readonly number[]) => {
        const rs = rulesetOf(this.table);
        const cards = rs.decks * (rs.spanish ? 48 : 52) - live.length;
        announce("Out of cards — the dealer reconstructs the shoe.", { important: true });
        return await this.render!.cutFlow(cards);
      },
    });
      this.driver = driver;
      this.book = mountBook(ruleset);
      this.book.layout(this.layout); // the panel is born positioned — the first B press just toggles it
      this.render.onBankrollTap(() => chips.sortRack());
    }
    this.bus.on((c) => {
      if (c.kind === "book") this.book?.toggle();
      if (c.kind === "deal") this.render?.requestCutSkip();
    });
    announce(`Welcome to blackjacko. Corey's Backroom: ${describeTable(this.table)}, blackjack pays 3 to 2, and you may resplit aces. Drag chips to the betting circle, then deal.`, { important: true });
    if (this.deck && this.layout) {
      showLowerThird(this.deck.creditLines().join("\n"), this.layout);
      registerObject("deck credit", "text", `Deck: ${this.deck.creditLines().join(", ")}.`);
    }
  }

  /** Re-solve the table (hands-aware: a split re-solves at the live count), repaint the wood rail and every debug zone for the viewport. */
  private reflow(w: number, h: number, hands?: number): void {
    const n = hands ?? this.render?.activeHands ?? 1;
    const sizeChanged = this.lastSize?.w !== w || this.lastSize?.h !== h;
    this.lastSize = { w, h };
    this.layout = solveTable(w, h, { hands: n });
    if (sizeChanged) {
      if (this.wood) destroy(this, this.wood, "wood rail");
      this.wood = paintWood(this, { x: 0, y: 0, w, h }, this.layout.safe, this.seed ?? sessionSeed());
      this.wood.setDepth(-100); // the rail is the deepest background there is (E14)
      if (this.felt) destroy(this, this.felt, "felt");
      this.felt = rect(this, this.layout.safe, { id: "felt", sr: "The felt table surface.", color: FELT.fill });
      this.felt.setDepth(-50); // deep background — no stack band may ever fall behind the table
      if (this.shadow) destroy(this, this.shadow, "felt cut-in shadow");
      this.shadow = paintCutIn(this, this.layout.safe, Math.min(w, h) * MARGIN_FRAC);
    }
    for (const o of this.overlay) destroy(this, o.obj, o.id);
    this.overlay = [];
    for (const r of this.readouts) destroy(this, r.obj, r.id);
    this.readouts = [];
    if (DEBUG.layout) this.paintReadout(w, h);
    this.paintTableReadouts();
    if (DEBUG.layout) this.paintZones();
    this.controls?.layout(this.layout);
    if (this.render && this.layout) {
      this.render.setLayout(this.layout);
      this.render.relayout();
      this.driver?.relayout();
      this.chips?.relayout();
    }
    this.accuracyView?.layout(this.layout, this.accuracy?.snapshot() ?? { mistake: "—", shoe: "—", last: "—", session: "—" });
    this.book?.layout(this.layout);
  }

  /** The table's standing readouts: stakes on the pit's floor, rules on deck extra's floor (spec E14). */
  private paintTableReadouts(): void {
    const l = this.layout;
    if (!l) return;
    const stakes = text(this, l.stakesPoint.x, l.stakesPoint.y, `Table ${this.table.min} – ${this.table.max}`, {
      id: "table stakes",
      sr: `Table minimum ${this.table.min}, maximum ${this.table.max}.`,
      color: FELT.readout,
      size: l.metrics.textSize,
      stroke: "#000000",
      strokeWidth: 3,
    });
    stakes.setOrigin(0.5, 1);
    stakes.setDepth(-15); // felt text — under the cards, part of the table (ruled 2c.4)
    this.readouts.push({ obj: stakes, id: "table stakes" });
    const rules = text(this, l.rulesPoint.x, l.rulesPoint.y, this.tableRuleTags().join("\n"), {
      id: "table rules",
      sr: `Table rules: ${this.tableRuleTags().join("; ")}.`,
      color: FELT.readout,
      size: l.metrics.textSize,
      align: "center",
      stroke: "#000000",
      strokeWidth: 3,
    });
    rules.setOrigin(0.5, 1);
    rules.setDepth(-15); // felt text — under the cards, part of the table (ruled 2c.4)
    // pulled toward the screen's center whenever the letters would bleed past the safe edge
    rules.setX(
      Math.min(
        Math.max(l.rulesPoint.x, l.safe.x + rules.width / 2 + 4),
        l.safe.x + l.safe.w - rules.width / 2 - 4,
      ),
    );
    this.readouts.push({ obj: rules, id: "table rules" });
  }

  /** The live rule tags for the felt's rules readout — derived from the ruleset, never a constant. */
  private tableRuleTags(): string[] {
    const rs = rulesetOf(this.table);
    const dealer = `${rs.s17 ? "S17" : "H17"}${rs.rsa ? " • RSA" : " • No RSA"}`;
    const tags = [dealer, "Blackjacks Pay 3:2"];
    if (rs.das) tags.push("DAS");
    if (rs.surrender) tags.push("Late Surrender");
    tags.push(`Pen ${Math.round(rs.pen * 100)}%`);
    return tags;
  }

  /** The options tab changed the table: persist, refresh the furniture, and hand the swap to the driver. */
  private applyTable(cfg: TableConfig): void {
    this.table = cfg;
    saveTable(cfg);
    const ruleset = rulesetOf(cfg);
    this.book?.setRuleset(ruleset);
    this.render?.setCards(cardCountOf(cfg), cfg.decks);
    this.refreshReadouts();
    this.driver?.requestTableChange();
    announce(`The table is now ${describeTable(cfg)} — fresh shoe, fresh cut.`, { important: true });
  }

  /** Clear and repaint the felt's standing readouts from the live table. */
  private refreshReadouts(): void {
    for (const r of this.readouts) destroy(this, r.obj, r.id);
    this.readouts = [];
    this.paintTableReadouts();
  }

  /** Update the size/axis readout (flips with the aspect, per goal 1). */


  /** Update the size/axis readout (flips with the aspect, per goal 1). */
  private paintReadout(w: number, h: number): void {
    if (!this.readout) return;
    const portrait = h > w;
    const axis = `${portrait ? "PORTRAIT" : "LANDSCAPE"} — dealer top, player bottom`;
    this.readout.setText(`${w}×${h} · ${axis}`);
  }

  /** Draw the debug zone overlay: one outlined, labeled rect per zone. */
  private paintZones(): void {
    const l = this.layout;
    if (!l) return;
    const add = (r: Rect, color: number, id: string, sr: string): void => {
      if (r.w <= 0 || r.h <= 0) return;
      const obj = rect(this, r, { id, sr, color, alpha: 0.14, outlined: true, debug: true });
      this.overlay.push({ obj, id });
      const label = text(this, r.x + 3, r.y + 3, id, {
        id: `${id} label`,
        sr,
        color: "#ffffff",
        size: 11,
        debug: true,
      });
      this.overlay.push({ obj: label, id: `${id} label` });
    };
    add(l.dealer, ZONE_COLORS.dealer, "dealer", "The dealer's cards.");
    add(l.player, ZONE_COLORS.player, "player", "Your hands.");
    add(l.shoe, ZONE_COLORS.shoe, "shoe", "The dealing shoe, with the cut card.");
    add(l.deckExtra, ZONE_COLORS.deckExtra, "deckExtra", "The deck stack's bleed room.");
    add(l.pit, ZONE_COLORS.pit, "pit", "The middle of the table.");
    add(l.discard, ZONE_COLORS.discard, "discard", "The discard tray.");
    add(l.chipTray, ZONE_COLORS.chipTray, "chipTray", "Your chip tray.");
    add(l.controls, ZONE_COLORS.controls, "controls", "The action bar.");
    add(l.countHud, ZONE_COLORS.countHud, "countHud", "The running and true count.");
    for (const [i, s] of l.lineSlots.entries()) {
      add(s, ZONE_COLORS.lineSlot, `slot${i + 1}`, `Player line slot ${i + 1}.`);
    }
    for (const [i, b] of l.betSpots.entries()) {
      add(b, ZONE_COLORS.betSpot, `bet${i + 1}`, `Bet spot ${i + 1}.`);
    }
    for (const [i, s] of l.insuranceSpots.entries()) {
      add(s, ZONE_COLORS.insuranceSpot, `insurance${i + 1}`, `Insurance spot ${i + 1}.`);
    }
  }
}
