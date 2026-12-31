/**
 * The felt scene — composition: the static furniture (felt, wood, zones,
 * readouts) plus the live round driver and its renderer. One solve drives
 * everything; the driver owns the game, the scene owns the table.
 */
import Phaser from "phaser";
import { bumpClearOf, solveTable, MARGIN_FRAC, type Rect, type TableLayout } from "../layout/table.ts";
import { featureEnabled } from "../features.ts";
import { COREYS, DEBUG, DECK_SALT, FELT, HEAT_SALT, SHOE_SALT } from "../config.ts";
import { BlackjackSoundscape } from "../ui/soundscape/manager.ts";
import { ESCALATION_LEVELS, levelAssetKeys } from "../ui/soundscape/levels.ts";
import { audioPathFor } from "../ui/soundscape/assets.ts";
import { localStoragePrefs } from "../ui/soundscape/prefs.ts";
import { destroy, interactive, rect, text } from "../ui/kit.ts";
import { announce, anyModalOpen, cardScale, chipScale, textScale, feltTapSuppressed, getGameSpeed, onGameSpeed, registerObject, setGameSpeed, showPromoTip, hidePromoTip, utilityCluster } from "../ui/domshell.ts";
import { createStudio, type StudioDirector } from "../studio/director.ts";
import { ScriptedShoe } from "../studio/scripted-shoe.ts";
import { CreditLowerThird } from "../ui/credits/lower-third.ts";
import { deckAssets, deckOf, randomCandidates, resolveFixedDeck, rosterDecks, rosterEntry, type RosterEntry } from "../ui/decks/roster.ts";
import { pxChipKey, pxHalfKey } from "../ui/chips/art.ts";
import { DENOMS } from "../ui/chips/defs.ts";
import { CreditsDirector } from "../ui/credits/director.ts";
import { CreditRegistry, creditableFromDeck, creditLines } from "../ui/credits/registry.ts";
import { soundscapeCreditables } from "../ui/soundscape/credits.ts";
import { localStorageStore } from "../ui/credits/store.ts";
import { paintCutIn, paintWood } from "../ui/wood.ts";
import { sessionSeed, deriveStream } from "../ui/session.ts";
import { CUTSEQ_SALT } from "../config.ts";

/** The drop rolls' stream salt (E21) — the felt's own namespace, shared with the probes for the offline seed search. */
export const PROMO_SALT = 0x5eed;
import { CommandBus } from "../ui/input/bus.ts";
import { mountControls } from "../ui/input/controls.ts";
import type { ControlLegality, ControlMode, ControlsHandle } from "../ui/input/controls.ts";
import { HumanStrategy } from "../ui/input/human.ts";
import { RoundDriver } from "../ui/round/driver.ts";
import type { DriverShoe, RenderPort } from "../ui/round/driver.ts";
import { diffTable } from "../ui/round/table-model.ts";
import { SimPlayer } from "../core/player.ts";
import { HeatTally, type HeatJudgement } from "../ui/heat-tally.ts";
import { mountGameRules, type GameRulesHandle } from "../ui/gamerules.ts";
import { ledgerLines, wrapRuleLines } from "../ui/heat-ledger.ts";
import { applyHeatRules, heatEffect, type HeatEffectId } from "../core/heat.ts";
import { mountPamphlet, type PamphletHandle } from "../ui/pamphlet.ts";
import { AccuracyTally, AccuracyView, insuranceMistakePhrase, mistakePhrase } from "../ui/book/accuracy.ts";
import { mountBook } from "../ui/book/book.ts";
import { mountSideBetRules, type SideBetRulesHandle } from "../ui/sidebetrules.ts";
import { TableRenderer } from "../ui/round/render.ts";
import { ChipBoard, type BoardState } from "../ui/chips/board.ts";
import { DropTape } from "../ui/chips/droptune.ts";
import { chipPort } from "../ui/chips/wire.ts";
import { EffectDirector } from "../ui/fx/director.ts";
import { registerAllEffects } from "../ui/fx/effects/index.ts";
import { tapPort } from "../ui/fx/tap.ts";
import { SfxDirector } from "../ui/sfx/director.ts";
import { promoDef, resolveDrop, type PromoId } from "../core/promos.ts";
import { loadTable, rulesetOf, saveTable, describeTable, cardCountOf, payoutTag, SPANISH_BONUS, type TableConfig } from "../ui/table/table.ts";
import type { Ruleset } from "../core/rules.ts";
import type { SideBetId, SideBetWager } from "../core/sidebets.ts";
import { SIDE_BETS } from "../core/sidebets.ts";
import { formatMoney } from "../ui/chips/defs.ts";
import { cardRankIdx } from "../core/card.ts";
import { tagTable } from "../core/count.ts";
import { LEVELS, LEVEL_ORDER, tableOf, type LevelId } from "../levels/levels.ts";
import { advance, beaten, load, playedShoe, qualified, save, setLevel, type ProgressState } from "../levels/progress.ts";
import { mountDebugMenu } from "../ui/debug/menu.ts";
import { mountWagerPanel, type WagerHandle } from "../ui/wager.ts";
import { mountHelp } from "../ui/help.ts";
import { retryPhrase } from "../ui/announcements.ts";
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
  insuranceLine: 0xffd700,
  lineSlot: 0xffffff,
  betSpot: 0x22d3ee,
} as const;

/** The one Phaser scene: boots the felt and re-flows it on every resize. */
export class FeltScene extends Phaser.Scene {
  private readout?: Phaser.GameObjects.Text;
  private overlay: { obj: Phaser.GameObjects.Rectangle | Phaser.GameObjects.Text; id: string }[] = [];
  private readouts: { obj: Phaser.GameObjects.Text | Phaser.GameObjects.Rectangle | Phaser.GameObjects.Graphics; id: string }[] = [];
  /** the rules ledger's three print objects — the contextual bump translates them as one (Addendum 163) */
  private rulesPrint: { title: Phaser.GameObjects.Text; body: Phaser.GameObjects.Text } | null = null;
  /** the campaign's progression — the level the felt boots, the unlocks, the shoes played at this level (erratum E16) */
  private progress: ProgressState = load();
  /** the felt's count-visualizer toggle — every exposed card flashes its Hi-Lo tag (ruled 2026-11-06) */
  private countViz = (() => {
    try {
      const stored = localStorage.getItem("numero.viz");
      if (stored !== null) return stored === "1";
      // no stored preference: the practice aid defaults on at the Tutorial — the learning table (ruled 2026-11-07)
      try {
        const p = JSON.parse(localStorage.getItem("numero.progress") ?? "{}") as { level?: string };
        return p.level === "tutorial";
      } catch {
        return false;
      }
    } catch {
      return false;
    }
  })();
  /** the first ceremony stages the boot shoe — it never counts as a played one */
  private shoesSeen = false;
  /** the live table — the campaign boots its level's table; the sandbox boots the player's own stored table (the menu persists there) */
  private table: TableConfig =
    featureEnabled("ladder") && this.progress.level !== "sandbox"
      ? tableOf(LEVELS[this.progress.level])
      : loadTable();
  /** the options tab's staged config — the felt adopts it only when the driver commits the swap */
  private pendingTable?: TableConfig;

  /** The felt's side-bet picks for the render's spots (the active two, in order). */
  private activeSideBets(): SideBetId[] {
    const t = this.table;
    return [t.sideA, t.sideB].filter((b): b is SideBetId => Boolean(b));
  }

  /** The staked side wagers (erratum E21): the door reads what stands on the ears — the felt stakes the money (CTRL/ALT+digits), the table only names the bets (ruled 2026-11-06). */
  private sideWagers(): SideBetWager[] {
    const wagers: SideBetWager[] = [];
    if (this.table.sideA) {
      const stake = this.chips?.sideBetValue(0) ?? 0;
      if (stake > 0) wagers.push({ bet: this.table.sideA, stake, spot: 0 });
    }
    if (this.table.sideB) {
      const stake = this.chips?.sideBetValue(1) ?? 0;
      if (stake > 0) wagers.push({ bet: this.table.sideB, stake, spot: 1 });
    }
    return wagers;
  }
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
  /** the pamphlet window's handle (E22): the myths open from the felt's paper or the Guide button */
  private pamphlet?: PamphletHandle;
  private help?: ReturnType<typeof mountHelp>;
  /** the wager builder — the money layer's no-drag door (WCAG 2.5.7) */
  private wager?: WagerHandle;
  private menuLayout?: (l: TableLayout) => void;
  private accuracy?: AccuracyTally;
  private accuracyView?: AccuracyView;
  /** the decision referee — its play tier follows the live table (Spanish judges with its I18) */
  private judge?: SimPlayer;
  /** the ruleset the live shoe was built from — the effective table under the fired placards (E22) */
  private shoeRuleset?: Ruleset;
  /** the side-bet rules window — the felt pay-table click's teaching door (ruled 2026-11-13) */
  private sideBetRules?: SideBetRulesHandle;
  /** the game rules window (E22) — the table's rules and the hung placards, in plain language */
  private gameRules?: GameRulesHandle;
  /** the SP21 intro flag — once per session (ruled 2026-10-30) */
  private sp21IntroSeen = false;
  /** the studio director — the recording rig (?studio=1&take=); undefined in the shipped game */
  private studio?: StudioDirector;
  /** the credits director — one slot, the collision law, the per-save seen-log */
  private credits?: CreditsDirector;
  /** armed by every fresh-shoe ceremony; the shoe's first exposed card fires the deck's credit */
  private creditsArm = false;
  /** the deck draw's counter — each random shoe advances its own child stream */
  private deckDraws = 0;
  /** true once a table swap resolved the deck this ceremony — the cut flow's random draw stands down */
  private deckResolvedThisCeremony = false;
  /** every deck id whose art is resident — the lazy window keeps this at the active deck plus the one before it */
  private loadedDecks = new Set<string>();

  /** Runtime audio loader — the soundscape's lazy-load seam: queue the missing keys, await the loader's completion. */
  private async ensureAudio(keys: string[]): Promise<void> {
    const missing = keys.filter((k) => !this.cache.audio.exists(k));
    if (!missing.length) return;
    for (const k of missing) this.load.audio(k, [audioPathFor(k, "ogg"), audioPathFor(k, "mp3")]);
    if (!this.load.totalToLoad) return;
    await new Promise<void>((res) => {
      this.load.once(Phaser.Loader.Events.COMPLETE, () => res());
      this.load.start();
    });
  }

  constructor() {
    super("felt");
  }

  /** Load the boot deck's art before the scene boots — one deck, the resolved pick; the game starts while everything else loads lazily (ruled 2026-11-13). */
  preload(): void {
    const boot = resolveFixedDeck(this.table.deckId, this.table.easyToRead).entry;
    this.loadedDecks.add(boot.id);
    for (const f of deckAssets(boot)) {
      if (f.svg) this.load.svg(f.key, f.file);
      else this.load.image(f.key, f.file);
    }
    // random mode: the boot pick draws with the ceremony's own stream math — draw #0 now, so the game starts on ONE deck
    // (a ?seed= session derives it deterministically; a plain session's boot deck is arbitrary, as it always was)
    let active = boot;
    if (this.table.deckMode === "random") {
      const cands = randomCandidates(this.table.easyToRead);
      const stream = deriveStream(this.seed ?? sessionSeed(), DECK_SALT + this.deckDraws++ * 0x1000193);
      active = cands[Math.floor(stream() * cands.length)] ?? cands[0]!;
      if (active.id !== boot.id) {
        this.loadedDecks.add(active.id);
        for (const f of deckAssets(active)) {
          if (f.svg) this.load.svg(f.key, f.file);
          else this.load.image(f.key, f.file);
        }
      }
      this.deckResolvedThisCeremony = true; // the boot ceremony reuses the boot pick — the flag resets at the ceremony's close
    }
    // the pixel chips: tiny pngs, always resident — the board routes to them while the active deck is pixel
    for (const d of DENOMS) this.load.image(pxChipKey(d.value), `assets/chips/pixel/${d.value}.png`);
    this.load.image(pxHalfKey("heads"), "assets/chips/pixel/0.5-heads.png");
    this.load.image(pxHalfKey("tails"), "assets/chips/pixel/0.5-tails.png");
    // the California bear (Addendum 163): the collection spot's icon — the first side-bet icon, public domain (Wikimedia)
    this.load.svg("bear-ca", "assets/bear-of-california.svg", { width: 360, height: 180 });
    this.deck = deckOf(active);
  }

  /** The frame tick: the chip board's hover follows the mouse live (ruled 2026-11-13); the felt's outlines ride the same pointer. */
  override update(): void {
    const p = this.input.activePointer;
    this.render?.hoverAt?.(p.worldX, p.worldY);
    this.chips?.hoverTick();
  }

  /** Boot the felt: camera background, the readout, and the resize hook. */
  create(): void {
    // the studio mounts first: a take's table override and speed must land before any readout or ruleset derives
    try {
      this.studio = createStudio();
    } catch (err) {
      console.error(err); // a bad ?take= must not brick the felt — boot studioless and say why
      this.studio = undefined;
    }
    if (this.studio) {
      this.table = this.studio.applyTable(this.table);
      const speed = this.studio.bootSpeed();
      if (speed !== undefined) setGameSpeed(speed);
    }
    this.cameras.main.setBackgroundColor(FELT.background);
    // pixel decks render nearest-neighbor, never smoothed (ruled 2026-11-04) — the pixel chips ride along
    for (const entry of rosterDecks()) {
      if (!entry.pixel) continue;
      const pixelDeck = deckOf(entry);
      if (pixelDeck.cutCard) this.textures.get(`${entry.id}:cut`)?.setFilter(Phaser.Textures.FilterMode.NEAREST);
      for (let b = 0; b < pixelDeck.backCount; b++) this.textures.get(pixelDeck.backFor(b).key)?.setFilter(Phaser.Textures.FilterMode.NEAREST);
      for (let c = 0; c < 52; c++) this.textures.get(pixelDeck.faceFor(c).key)?.setFilter(Phaser.Textures.FilterMode.NEAREST);
    }
    for (const d of DENOMS) this.textures.get(pxChipKey(d.value))?.setFilter(Phaser.Textures.FilterMode.NEAREST);
    this.textures.get(pxHalfKey("heads"))?.setFilter(Phaser.Textures.FilterMode.NEAREST);
    this.textures.get(pxHalfKey("tails"))?.setFilter(Phaser.Textures.FilterMode.NEAREST);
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
    window.addEventListener("numero-refit", () => this.reflow(this.scale.gameSize.width, this.scale.gameSize.height)); // the dials' door: a same-size full recompute (ruled 2026-11-07)
    this.controls = mountControls(this.bus);
    if (this.layout) this.controls.layout(this.layout);
    this.controls.setMode("idle");
    // the live game: renderer, human strategy, driver — the felt comes alive
    if (this.deck && this.layout) {
      const ruleset = rulesetOf(this.table);
      const seed = this.studio?.seedOverride() ?? sessionSeed();
      this.seed = seed;
      let shoesBuilt = 1; // the create-time shoe is index 0; each table swap builds the next
      if (DEBUG.replay) console.log("[replay] session seed", seed);
      this.render = new TableRenderer(
        this,
        this.deck,
        this.layout,
        LEVELS[this.progress.level].buyIn,
        cardCountOf(this.table),
        (key) => this.controls?.handles(key) ?? false,
        announce,
        deriveStream(seed, CUTSEQ_SALT),
        (hands: number) => this.reflow(this.scale.gameSize.width, this.scale.gameSize.height, hands),
        (x: number, y: number) => this.chips?.hitTest(x, y) ?? false,
        (active: boolean) => {
          this.chips?.setCeremonyLock(active); // the ceremony's edges lock the chips' own gestures (ruled 2026-11-23)
          if (active) hidePromoTip(); // a DOM tooltip never rides over the ritual (the Z-review, 2026-12-22)
        },
      );
      (this.render as TableRenderer).feltHoverTargets = () => {
        const b = this.rulesText?.getBounds();
        return b ? [{ id: "rules-print", r: { x: b.x, y: b.y, w: b.width, h: b.height } }] : [];
      }; // wired once, after the render exists — the print mounts re-entrantly during construction, where this.render is still undefined (the boot hang, 2026-12-22); the provider reads the live rulesText, so one assignment serves every re-mount
      this.render.setLayout(this.layout);
      this.render.setCsm(!!this.table.csm);
      const machineCards = this.table.csm ? this.table.csm.decks * 52 : cardCountOf(this.table);
      this.render.setCards(machineCards, this.table.decks, false); // the shoe's form is a boot fact — data only: the ceremony dispatches shoe-style, and the sprites paint at the close (ruled 2026-11-05)
      this.render.setSideBets(this.activeSideBets()); // the table's side-bet picks render their spots at boot (erratum E21)
      this.sideBetRules = mountSideBetRules();
      this.sideBetRules.setBets(this.activeSideBets());
      this.gameRules = mountGameRules(); // the game rules window — the rules print's click and the utility cluster's door (E22)
      this.gameRules.setTable(this.table, this.tableRuleTags(), this.driver?.activeHeatEffects() ?? []);
      this.render.onPayTableTap = (bet) => {
        if (feltTapSuppressed()) return; // a finished drag's release never opens the rules (nit 15, 2026-12-22)
        this.sideBetRules?.open(bet);
      }; // the pay-table tap door — the rules window opens for the tapped bet (ruled 2026-11-13)
      this.pamphlet = mountPamphlet(); // the house's myths window — the felt's paper opens it (E22)
      this.render.onPamphletTap = () => {
        if (feltTapSuppressed()) return; // the same suppression — the myths never open under a finished drag
        this.pamphlet?.open();
      }; // the pamphlet tap door — the myths open for the tapped paper (E22)
      this.syncPamphlet(); // a sitting restored mid-heat re-parks the paper (E22)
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
        setMode: (mode: ControlMode, legal?: ControlLegality) => {
          driver?.promptGate(mode, legal); // the button's life rides the window's events — no mode watcher hides it (the standing-window rework)
        },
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
      // the soundscape: sampled atmosphere under the synth feedback voice —
      // created once, self-waits the autoplay unlock, lazy-loads per level;
      // the demo build clamps the ladder to the Quiet Card Room (ruled 2026-11-04);
      // the campaign boots at its level's room — Tutorial and 1 share room 1 (ruled 2026-11-06)
      const soundscape = new BlackjackSoundscape(this, ESCALATION_LEVELS[LEVELS[this.progress.level].room], {
        levels: featureEnabled("ladder") ? ESCALATION_LEVELS : [ESCALATION_LEVELS[0]],
        keysFor: (lvl) => levelAssetKeys(lvl),
        ensureAudio: (keys) => this.ensureAudio(keys),
      });
      // the credit hooks: songs fire on track start, sounds on first play, beds when a room goes live —
      // the director's collision law arbitrates the boot burst (first shows, the rest wait for their next trigger)
      soundscape.onTrackChange = (key) => {
        this.credits?.fire(`song:${key}`);
        songLive = true;
        wakeAmbience();
      };
      soundscape.onEventFired = (_cat, key) => this.credits?.fire(`sound:${key}`);
      soundscape.onLevelChange = (info) => {
        for (const k of levelAssetKeys(info.index)) if (k.startsWith("bed_")) this.credits?.fire(`sound:${k}`);
      };
      // the persisted tab prefs apply before the unlock so the first beat is already the player's mix —
      // music dials at half by default (ruled 2026-11-05) unless a saved dial says otherwise
      const savedPrefs = localStoragePrefs().read();
      if (savedPrefs.music !== undefined) soundscape.setMusicEnabled(savedPrefs.music);
      if (savedPrefs.ambience !== undefined) soundscape.setAmbienceEnabled(savedPrefs.ambience);
      soundscape.setMusicVolume(savedPrefs.musicVol ?? 0.5);
      soundscape.setAmbienceVolume(savedPrefs.ambVol ?? 0.5);
      for (const [name, on] of Object.entries(savedPrefs.categories ?? {})) soundscape.setCategoryEnabled(name, on);
      // the boot choreography (ruled 2026-11-05): music leads so its credit always
      // shows; the ambience fades in while the player does the cut ceremony — waking
      // only once the ceremony is underway AND the song credit has landed, so the bed
      // credits can never steal the song's slot at boot
      soundscape.start({ music: true, ambience: false });
      let ceremonyBegun = false;
      let songLive = false;
      let ambienceWoken = false;
      const wakeAmbience = (): void => {
        if (ambienceWoken || savedPrefs.ambience === false) return;
        if (!ceremonyBegun || !songLive) return;
        ambienceWoken = true;
        soundscape.setAmbienceEnabled(true, 4);
        // the bed credits defer past the song credit's showing window — the same-beat
        // burst would drop them permanently (beds have no natural retrigger)
        window.setTimeout(() => {
          for (const k of levelAssetKeys(soundscape.levelIndex)) if (k.startsWith("bed_")) this.credits?.fire(`sound:${k}`);
        }, 8000);
      };
      this.events.once(Phaser.Scenes.Events.DESTROY, () => soundscape.destroy());
      (window as unknown as { __soundscape?: BlackjackSoundscape }).__soundscape = soundscape; // TEMP: the audio diagnosis (Addendum 134)
      // the physical money layer: the board seeds the rack, answers the wager
      // door, and flies the settle moments — the chipPort taps it in-line
      const chips = new ChipBoard({
        scene: this,
        layout: () => this.layout as TableLayout,
        sfx,
        announce,
        stakes: () => ({ min: this.table.min, max: this.table.max, sideMin: this.table.sideMin ?? this.table.min, sideMax: this.table.sideMax ?? this.table.max }),
        onWagerPrompt: (mode) => this.wager?.open(mode),
        onPromoStaked: (chips_) => this.onPromosStaked(chips_), // the board's own hook — the teaching lines fire at the stake; the burn waits for the Deal press
        askConfirm: (q) => this.askConfirm(q), // the destruction warning's yes/no (ruled 2026-11-07)
        resolveDrop: (rate, held) => {
          this.promoRng ??= deriveStream(seed, PROMO_SALT); // the drops' own stream — deterministic under ?seed (the replay law)
          return this.dropTape.serve(() => resolveDrop(this.promoRng!, rate, this.table.promoDrops !== false, held)); // the tape pins the rolls — a replayed mint never re-rolls (the rework)
        },
        activeSideBets: () => this.activeSideBets(),
        promoTip: (text, x, y) => {
          if (text && x !== undefined && y !== undefined) showPromoTip(text, x, y);
          else hidePromoTip();
        },
        onBetTooLow: (at, word) => {
          if (at && word) fx.stampAt(word, at.x, at.y - 20, "#ffd700"); // the ear's own refusal stamp (ruled 2026-11-13)
          else fx.play("bet-too-low-fx"); // the circle's def — the menu's Fire button and toggle live here
        },
        pixelChips: () => this.deck?.pixel ?? false,
      });
      chips.boot(LEVELS[this.progress.level].buyIn); // the seed rain (the /40 law) and the saved-slot fill fly in the same wave (the level's buy-in, E16)
      this.chips = chips;
      // the wager builder — the money layer's no-drag door (WCAG 2.5.7): one dialog serves every regime
      this.wager = mountWagerPanel({
        wagerPool: () => chips.wagerPool(),
        slotValue: (n) => chips.slotValue(n),
        placeWager: (target, promoIds) => chips.placeWager(target, promoIds),
        stageIntoSlot: (n, target) => chips.stageIntoSlot(n, target),
        stakes: () => ({ min: this.table.min, max: this.table.max, sideMin: this.table.sideMin ?? this.table.min, sideMax: this.table.sideMax ?? this.table.max }),
        reclaimFelt: () => chips.reclaimFelt(),
        heldPromos: () => chips.heldPromos(),
        standingStake: () => chips.standingStake(),
        stakeSide: (spot, target) => {
          if (this.sideBetsClosed()) {
            announce("Side bets are closed while the Renaissance hangs. Insurance remains.", { important: true });
            return false;
          }
          const ok = this.chips?.onSideBetStake(spot, target.reduce((a, v) => a + v, 0)) ?? false;
          if (ok) this.render?.sideStakeSpoken?.(spot, this.chips?.sideBetValue(spot) ?? 0); // the ear's spoken stake follows (ruled 2026-11-06)
          return ok;
        },
        sidePicks: () => [this.table.sideA ? SIDE_BETS[this.table.sideA].name : undefined, this.table.sideB ? SIDE_BETS[this.table.sideB].name : undefined],
        sideBetsClosed: () => this.sideBetsClosed(), // the Renaissance's shutter — the builder's side legs stand down (E22)
      });
      // the ear tap rides the board's tapAt now (identical discrimination to the main circle); the builder opens pre-targeted through onWagerPrompt
      this.bus.on((c) => {
        if (c.kind === "bet") chips.betFromSlot(c.slot);
      });
      // the human legs against the board's funds gate — doubles, splits, and
      // the hedge must come off the rack; the house never fronts a dry tray.
      // the referee is the same decision layer the sims run — the live table picks the tier (Spanish judges with its I18)
      const judge = new SimPlayer({ play: this.table.game === "sp21" ? "sp21-i18" : "i18+fab4", insurance: "index" });
      this.judge = judge;
      const heatTally = new HeatTally(); // the pit's own read — the basic chart and the I18 oracle judge every play (E22)
      const accuracy = new AccuracyTally();
      const accuracyView = new AccuracyView(this);
      this.accuracy = accuracy;
      this.accuracyView = accuracyView;
      this.attachMulliganKey(); // the M key: live only while the floating button is (ruled 2026-11-07)
      // the referee judges the possible: a funds-blocked double/split reads as unavailable,
      // so the book's Ds/Dh fallbacks rule the hand instead of demanding the impossible
      this.human = new HumanStrategy(this.bus, gated, chips.funds(), {
        play: (view, action) => {
          // promo hands skip the judge: a staked chip warps the best-play math in unpredictable ways (ruled 2026-11-07)
          if ((chips.stakedPromos().field.length ?? 0) > 0) return;
          const judged = {
            ...view,
            canDouble: view.canDouble && chips.funds().double(),
            canSplit: view.canSplit && chips.funds().split(),
          };
          const correct = judge.play(judged) === action;
          accuracy.record(correct, correct ? undefined : mistakePhrase(view, action));
          heatTally.record(judged, action); // the pit's read rides the same judged view — the gauge drinks it (E22)
          accuracyView.flash(correct);
          accuracyView.layout(this.layout as TableLayout, accuracy.snapshot());
        },
        insurance: (view, took) => {
          if ((chips.stakedPromos().field.length ?? 0) > 0) return; // the judge never sees a promo hand (ruled 2026-11-07)
          const correct = judge.insurance(view) === took;
          accuracy.record(correct, correct ? undefined : insuranceMistakePhrase(view, took));
          heatTally.recordInsurance(view, took); // the hedge reads too: at-index takes are loud, off-index takes are blunders (E22)
          accuracyView.flash(correct);
          accuracyView.layout(this.layout as TableLayout, accuracy.snapshot());
        },
      }, () => (this.driver?.activeHeatEffects() ?? []).includes("pamphlet")); // the pamphlet's law (E22): the spoken prompts lose their count
      chips.onRackChange(() => this.human?.refreshMode());
      const creditsRegistry = new CreditRegistry();
      const creditsStore = localStorageStore();
      for (const entry of rosterDecks()) creditsRegistry.register(creditableFromDeck(deckOf(entry)));
      for (const c of soundscapeCreditables()) creditsRegistry.register(c);
      creditsRegistry.register({ id: "asset:kenney-fonts", kind: "asset", name: "Kenney Fonts", author: "Kenney", license: "CC0 1.0", source: "https://kenney.nl" });
      creditsRegistry.register({ id: "asset:bear-of-california", kind: "asset", name: "Bear of California", author: "State of California (derivative: Fluffy89502)", license: "Public Domain", source: "https://commons.wikimedia.org/wiki/File:Bear_of_California.svg" });
      const lowerThird = new CreditLowerThird(this); // the credit as felt-native text — one line-slot above Last Mistake
      this.credits = new CreditsDirector(creditsRegistry, creditsStore, {
        show: (c) => {
          if (!this.layout) return;
          const lines = creditLines(c);
          lowerThird.show(lines.join("\n"), this.layout);
          const kindLabel = c.kind === "deck" ? "Deck" : c.kind === "song" ? "Song" : c.kind === "sound" ? "Sound" : "Asset";
          registerObject(`${c.kind} credit`, "text", `${kindLabel}: ${lines.join(", ")}.`);
        },
        hide: () => lowerThird.hide(),
      });

      const fxPort = tapPort(
        this.render,
        (e) => {
          fx.handle(e);
          // the shoe's first exposed card fires the deck's credit (ruled 2026-11-04); the burn is unseen
          if (this.creditsArm && e.type === "deal" && e.role !== "hole") {
            this.creditsArm = false;
            if (this.deck) this.credits?.fire(`deck:${this.deck.id}`);
          }
        },
        COREYS.bankroll,
      );
      const moneyPort = chipPort(fxPort, chips);
      // the shoe beat: the accuracy readout's "this shoe" freezes into "last" at every shuffle
      const bookPort: RenderPort = {
        ...moneyPort,
        beginRound: () => {
          this.dropTape.beginRound(); // the window died with the deal — the tape's round moves (the rework)
          return moneyPort.beginRound();
        },
        cutFlow: async (cards: number) => {
          if (this.shoesSeen) this.progress = playedShoe(this.progress); // the previous shoe completed — E16's one-shoe count; the boot's staging never counts
          this.shoesSeen = true;
          save(this.progress);
          ceremonyBegun = true; // the player is doing the cut — the ambience may now wake (once the song is live)
          wakeAmbience();
          accuracy.endShoe();
          this.creditsArm = true; // the fresh ceremony arms the deck credit — the shoe's first exposed card fires it
          await this.commitTable(); // a staged swap commits — and its deck fully resolves — before any ceremony art spawns (the previous-deck race, ruled 2026-11-06)
          // the fresh shoe resolves its deck — a table swap already resolved at the commit; random draws fresh each shoe
          if (this.table.deckMode === "random" && !this.deckResolvedThisCeremony) await this.resolveShoeDeck();
          this.deckResolvedThisCeremony = false;
          // the Spanish 21 intro plays once per session, before the first Spanish cut ceremony (ruled 2026-10-30)
          if (rulesetOf(this.table).spanish && !this.sp21IntroSeen) {
            this.sp21IntroSeen = true;
            await this.render!.spanishIntro();
          }
          const at = await moneyPort.cutFlow(cards);
          // the shoe paints at the ceremony's close, never during it — the cut gathers a clean table (ruled 2026-11-05)
          this.render?.setCards(cards, this.table.decks);
          if (qualified(this.progress, this.chips?.bankroll() ?? 0)) {
            if (this.progress.level === "bonus" && !this.progress.won) await this.promptVictory(); // the terminus: the win, offered once
            else if (!this.pitReAskBlocked()) await this.promptAdvance(); // E16's gate: the pit calls at the shoe's end — a full shuffle after its last call
          }
          return at;
        },
        dealCard: async (dest, line, role, card) => {
          await moneyPort.dealCard(dest, line, role, card);
          if (this.table.csm && card !== undefined) {
            this.csmCards += 1;
            this.render?.queueCsmShift?.(); // beside the flight, never a beat of its own — CSM play is shoe-fast (ruled 2026-11-07)
          }
          if (this.countViz && role !== "hole" && card !== undefined) this.flashTag(dest, line, card); // the visualizer: exposed cards flash their tag — the hole waits for its reveal
        },
        csmIntro: async () => {
          await this.render?.csmIntro?.();
        },
        csmRefill: async () => {
          await this.render?.csmRefill?.();
          announce("The machine swallows the discards.");
        },
        revealHole: async (card) => {
          await moneyPort.revealHole(card);
          if (this.countViz && card !== undefined) this.flashTag("dealer", -1, card);
        },
        sideBetSettled: async (spot, bet, tier, won, net) => {
          await moneyPort.sideBetSettled?.(spot, bet, tier, won, net);
          this.render?.sideStakeSpoken?.(spot, this.chips?.sideBetValue(spot) ?? 0); // the ear's spoken stake follows the settle (ruled 2026-11-06)
        },
        heatWatched: async () => {
          await this.render?.heatWatched?.(); // the meter mounts already filled — the silent accrual made visible (E22)
          registerObject("pit watch", "state", "The pit boss is watching the table — the meter is up."); // the spoken read's standing presence (E22)
        },
        heatGauge: (gauge, watched, cooling) => this.render?.heatGauge?.(gauge, watched, cooling), // the fill tweens, filling and draining visibly (E22); the lock breathes (E24)
        heatReturned: async () => {
          await this.render?.heatReturned?.(); // the meter fades down with the pit's un-watch
          registerObject("pit watch", "state", "The pit boss has looked away — the meter is down."); // the state row follows the pit's gaze (E22)
        },
        heatPlacard: async (def) => {
          await moneyPort.heatPlacard?.(def); // the tap hears every fire — the title blooms and the tier sting plays (E24)
          this.refreshReadouts(); // the ledger grows — the placard's line joins the print (E22)
          this.gameRules?.setTable(this.table, this.tableRuleTags(), this.driver?.activeHeatEffects() ?? []); // the window recomposes live (E22)
          this.syncPamphlet(); // the pamphlet parks over the count HUD while its effect hangs (E22)
          const fee = this.californiaFee();
          if (fee > 0) {
            chips?.draftCollection(fee); // the ante flies in at the hang — the idle's standing fee (Addendum 163)
            chips?.setCollectionSpot(true); // the bear hangs with the placard (Addendum 163)
          }
        },
        collection: () => {
          chips?.sweepCollection(); // the standing ante flies to the pit as the hand opens — the fee is taken at Deal (Addendum 163)
        },
        heatSessionEnd: () => {
          chips?.clearCollection(); // an un-swept ante is the player's again (Addendum 163)
          chips?.setCollectionSpot(false); // the bear leaves with the sitting
          this.render?.heatSessionEnd?.(); // the sitting died — the meter hides instantly (E22)
          this.refreshReadouts(); // the ledger clears with the sitting
          this.gameRules?.setTable(this.table, this.tableRuleTags(), []); // the window drops its placards (E22)
          this.syncPamphlet(); // the paper leaves with the sitting (E22)
        },
        sight: (what, card) => {
          if (what === "hole") this.render?.peekHole?.(card);
          else this.render?.psychicPreview?.(card);
        },
        mulliganWindow: (open, line) => {
          // the window's life drives the button — the prompt's card-count seat refresh still refines it (the standing-window rework)
          if (open) {
            this.heatSnapshot = heatTally.snapshot();
            this.chipSnapshot = chips.snapshotState();
            this.dropCursor = this.dropTape.cursor();
          }
          this.updateMulliganButton({ canMulligan: open, line });
        },
        rewound: async (state) => {
          if (this.heatSnapshot) heatTally.restore(this.heatSnapshot); // the judge's book rewinds with the table (the rework)
          await this.render?.rewindDiscard(state.manifest);
          this.render?.unrevealHole();
          if (state.table) await this.render?.rewindRestore(state.table); // the post-finish press: the settle swept the anchor's cards — they come back from the tray
          this.dropTape.restoreCursor(this.dropCursor);
          chips.rewindTo(this.chipSnapshot!); // the chips' full resync — the window's spawns, burns, and moves all undo (the rework)
          chips.lockForResumedRound(); // the restored stake stands under the round lock — grabbable money never rides a live round (the rework, 2026-12-29)
        },
        predictionSwap: () => {
          // silent by design (E6b): only Peek teaches the hole — the swap's knowledge is PP's price
        },
        settleLine: async (line, outcome, net, bonus, promo) => {
          await moneyPort.settleLine(line, outcome, net, bonus, promo);
          if (promo?.ghostMult && promo.ghostMult > 1) this.render?.promoPulse?.(line, `×${promo.ghostMult} — the Ghost rides`);
          else if (promo?.pushConverted) this.render?.promoPulse?.(line, "Push Power pays the push");
          else if (promo?.airbagTaken.length) this.render?.promoPulse?.(line, "The Airbag takes the loss");
        },
        endRound: async () => {
          // the window survives the settle to the bet door — the next deal hides the button (the standing-window rework)
          await moneyPort.endRound();
          const fee = this.californiaFee();
          if (fee > 0) chips?.draftCollection(fee); // the fresh ante flies in at the idle — idempotent when it already stands (Addendum 163)
          this.render?.sideStakeSpoken?.(0, this.chips?.sideBetValue(0) ?? 0); // the sweep empties the ears — the speech follows
          this.render?.sideStakeSpoken?.(1, this.chips?.sideBetValue(1) ?? 0);
          this.render?.clearPsychic?.(); // Psychic's preview dies with the round (E6b)
          if (this.table.csm && this.csmCards >= 208 && !this.csmShoeCounted) {
            this.csmShoeCounted = true; // the machine's first full pass is E16's one-shoe count at a CSM (ruled 2026-11-07)
            this.progress = playedShoe(this.progress);
            save(this.progress);
          }
          const cooled = !this.table.csm || this.csmCards - this.csmAskedAt >= 208; // the re-ask cooldown: one machine pass between pit calls
          if (cooled && qualified(this.progress, this.chips?.bankroll() ?? 0)) {
            if (this.progress.level === "bonus" && !this.progress.won) {
              await this.promptVictory(); // the terminus: the win, offered once — the pit never calls this table again
            } else if (!this.pitReAskBlocked()) {
              await this.promptAdvance(); // E16's gate, deferred to the hand's end — the pit never calls mid-hand
              this.csmAskedAt = this.csmCards; // Stay or Advance — the pit holds its peace for the next machine pass
            }
          }
        },
        // the mid-hand reconstruction: the same ritual minus the accuracy reset — the shoe is not over
        reconstructFlow: async (cards: number) => {
          this.progress = playedShoe(this.progress); // a reconstruction IS a shoe dealt to its end — the pen-1.0 tables (the Tutorial) only ever end this way (ruled 2026-11-07)
          save(this.progress);
          const at = await moneyPort.cutFlow(cards);
          this.render?.setCards(cards, this.table.decks); // the same close paint: the shoe appears when the ceremony ends
          return at;
        },
      };
      const wake = (): void => {
        sfx.resume();
        window.removeEventListener("pointerdown", wake);
        window.removeEventListener("keydown", wake);
      };
      window.addEventListener("pointerdown", wake);
      window.addEventListener("keydown", wake);
      const menu = mountDebugMenu({
        sfx,
        soundscape,
        credits: {
          reset: () => {
            creditsStore.clear();
            announce("Credits reset — every credit will show again.");
          },
        },
        chips,
        table: {
          get: () => this.table,
          set: (cfg) => this.applyTable(cfg),
        },
        tableLocked: () => this.tableLocked(),
        levels: featureEnabled("testLevel")
          ? {
              list: () => LEVEL_ORDER.map((id) => ({ id, label: LEVELS[id].name })),
              jump: (id) => this.jumpToLevel(id as LevelId),
            }
          : undefined,
        heatArm: {
          arm: () => this.driver?.armWatchDebug() ?? false, // the watch arms at the threshold — the next settle mounts the meter (E22)
          hang: (id: HeatEffectId) => this.driver?.forcePlacardDebug(id) ?? false, // the debug hang door (E24)
          clear: () => this.driver?.sessionEnd(), // the sitting boundary clears the placards (E22)
        },
        viz: {
          get: () => this.countViz,
          set: (on) => {
            this.countViz = on;
            try {
              localStorage.setItem("numero.viz", on ? "1" : "0");
            } catch {
              // storage is a nicety, never a gate
            }
          },
        },
      });
      this.menuLayout = (l) => menu.layout(l);
      this.controls?.setUiSounds((id: string) => sfx.play(id));
      driver = new RoundDriver({
        bus: this.bus,
        strategy: {
          play: async (view) => {
            this.updateMulliganButton(view); // the floating button lives exactly while a mulligan can act (ruled 2026-11-07)
            return this.human?.play(view) ?? "S";
          },
          insurance: async (v) => this.human?.insurance(v) ?? false,
        },
        port: bookPort,
        controls: {
          setMode: (mode: ControlMode, legal?: ControlLegality) => this.controls?.setMode(mode, legal),
        },
      announce,
      ruleset,
      rulesetOf: () => rulesetOf(this.table),
      makeShoe: (rs: Ruleset) => {
        this.shoeRuleset = rs; // the effective table under the fired placards — the reconstruction counts read it (E22)
        const stream = deriveStream(seed, SHOE_SALT + shoesBuilt++ * 0x1000193);
        // the studio's take rides a ScriptedShoe — the script is consulted at deal time, immune to the ceremony
        const shoe = this.studio ? new ScriptedShoe(rs, stream, this.studio) : new Shoe(rs, stream);
        if (this.table.startTc !== 0) {
          shoe.forceTc(this.table.startTc); // the forced count: removals counted as seen, before the ceremony (the stack paints at the close)
        }
        return shoe;
      },
      onShoePrepared: (shoe: DriverShoe) => this.prepareShoe(shoe),
      onTableApplied: () => this.commitTable(),
      bankrollProvider: () => chips.bankroll(),
      betUnits: COREYS.betUnits,
      wager: () => chips.prepareDeal(),
      sideBets: () => this.sideWagers(),
      isBusted: () => chips.isBust(),
      promos: () => this.chips?.stakedPromos(),
      standingStake: () => this.chips?.standingStake() ?? { main: 0, mainPromos: [], sides: [0, 0] },
      askConfirm: (q) => this.askConfirm(q),
      /** Heat (E22): the activation law (ruled 2026-11-21) — the ladder levels and the demo play it; the Tutorial and the local sandbox never do */
      heat: () => (featureEnabled("ladder") ? this.progress.level !== "tutorial" && this.progress.level !== "sandbox" : true),
      heatReads: () => heatTally.readAndReset(), // the judge's round tally — collected and zeroed at the settle (E22)
      heatRng: deriveStream(seed, HEAT_SALT), // the placard draw's stream — deterministic under ?seed (the random-draw law, ruled 2026-12-20)
      /** the mid-hand reconstruction: the felt's ritual over the rebuilt count */
      onExhaustion: async (live: readonly number[]) => {
        const rs = this.shoeRuleset ?? rulesetOf(this.table); // the effective table — Eight-Deck's +2 decks count here too (E22)
        const cards = rs.decks * (rs.spanish ? 48 : 52) - live.length;
        announce("Out of cards — the dealer reconstructs the shoe.", { important: true });
        return await this.render!.cutFlow(cards);
      },
    });
      this.driver = driver;
      // the opening ceremony: the boot shoe is only official once it has been cut —
      // the SP21 intro rides the ceremony wrapper's once-per-session gate (ruled 2026-10-30)
      driver.stageTableForBoot();
      driver.sessionEnd(); // the sitting opens clean — boot, refresh, and every clean break land here (E22, ruled 2026-11-12)
      void driver.runOpening();
      this.book = mountBook(ruleset);
      this.book.layout(this.layout); // the panel is born positioned — the first B press just toggles it
      this.help = mountHelp(); // the shortcuts card: the ? key and the corner button
      // the Bet door in the utility cluster: the money layer's permanent, name-addressable
      // entrance — open even when a bet stands on the circle (D would deal) — the bankroll
      // tap's hidden gesture could never serve keyboard, voice, or switch (K4)
      const cluster = utilityCluster();
      if (cluster) {
        const betBtn = document.createElement("button");
        betBtn.type = "button";
        betBtn.id = "numero-bet-btn";
        betBtn.textContent = "Bet";
        betBtn.setAttribute("aria-label", "Bet — open the bet builder");
        betBtn.addEventListener("click", () => this.wager?.open({ kind: "bet" }));
        cluster.insertBefore(betBtn, cluster.firstChild); // Bet first — it is the table's front door
      }
      // the e2e/debug namespace (mirrors DEBUG.replay's console logs): the journeys read the
      // live layout, the money layer, and the accuracy tallies — no state is mutated through it
      (window as unknown as { __numero?: object }).__numero = {
        layout: () => this.layout,
        bankroll: () => this.chips?.bankroll() ?? 0,
        isBust: () => this.chips?.isBust() ?? false,
        accuracy: () => this.accuracy?.snapshot() ?? null,
        heatMeter: () => this.render?.heatMeterState?.() ?? null, // TEMP (probe-side): the meter's live truth — ditched at the arc's close
        tray: () => this.chips?.trayFootprints() ?? [],
        collection: () => this.chips?.collectionCensus() ?? null, // TEMP (probe-side): the ante's census — ditched at the arc's close
        shelf: () => this.chips?.shelfPositions() ?? [], // TEMP (probe-side): the shelf chips' anchors — ditched at the arc's close
        deckCensus: () => ({
          stackSprites: this.render?.stackSpritesCensus() ?? [],
          holeAlive: this.render?.holeAlive() ?? false,
          psychic: this.render?.psychicCensus() ?? null,
        }), // TEMP (probe-side): the deck's sprite census — ditched at the arc's close
        heldPromos: () => this.chips?.heldPromos() ?? [], // TEMP (probe-side): the held promos' census — ditched at the arc's close
        betCensus: () =>
          (this.chips as unknown as { betStacks(): { value: number; zone: string; line: number; chips: { denom: number }[] }[] }).betStacks?.() ?? [], // TEMP (probe-side): the bet-zone stacks' anatomy — ditched at the arc's close
        invDump: () => this.chips?.invDump() ?? null, // TEMP (probe-side): the inventory's census by place — ditched at the arc's close
        tableCensus: () => {
          const truth = this.driver?.tableTruth() ?? null;
          const c = this.render?.census() ?? null;
          if (!truth || !c) return { ok: true, diffs: [] as string[], note: "no round in flight" };
          const diffs = [...diffTable(truth, c.ledger), ...c.diffs];
          return { ok: diffs.length === 0, diffs, truth, ledger: c.ledger, sprites: c.sprites };
        }, // the felt-vs-resolver census — the standing-window rework's witness (2026-12-29)
        funds: () => this.chips?.funds() ?? null, // TEMP (probe-side): the funds gate's live reads — ditched at the arc's close
        fundsDebug: () => this.chips?.fundsDebug() ?? null, // TEMP (probe-side): the bet stacks' raw dump — ditched at the arc's close
        payTables: () => this.render?.payTableRects() ?? [], // TEMP (probe-side): the pay-table boxes' centers — the e2e click-through aims by them; ditched at the arc's close
        spanishPrints: () => (this.sys.displayList ? (this.sys.displayList as unknown as { list: { type: string; depth: number }[] }).list.filter((o) => o.type === "Rectangle" && o.depth === -20).length : -1), // TEMP (probe-side): the Spanish boxes' live count — the resize-storm probe reads it; ditched at the arc's close
        soundscape, // the soundscape manager — live state for probes and the studio era
        studio: this.studio?.publicApi() ?? null, // the recording rig's console surface (?studio=1 only) — the teleprompter is the console and the dry-run transcript, never on-screen (ruled 2026-11-05: the recording looks like a regular game)
      };
      this.render.onBankrollTap(() => {
        if (feltTapSuppressed()) return; // a finished drag's release never sorts (nit 15, 2026-12-22)
        chips.reclaimFelt(); // the tap returns the bet and the staged winnings to the rack (ruled 2026-10-30)
        chips.sortRack();
      });
    }
    this.bus.on((c) => {
      if (c.kind === "book") this.book?.toggle();
      if (c.kind === "deal") this.render?.requestCutSkip();
      // the session-bust retry (C1): the new buy-in — $200 in forty reds, fresh accuracy,
      // the saved slots and every setting survive
      if (c.kind === "retry") this.retrySession();
      // the side-bet stakes (erratum E21): CTRL/ALT+digits press a saved slot's value onto an ear —
      // the ear's bet type must be picked in Table settings first; the board owns the empty bay (the builder door)
      if (c.kind === "sidebet-stake") {
        if (this.sideBetsClosed()) announce("Side bets are closed while the Renaissance hangs. Insurance remains.", { important: true });
        else {
          const bet = c.spot === 0 ? this.table.sideA : this.table.sideB;
          if (!bet) announce(`Slot ${c.slot} has no side bet picked — choose one in Table settings first.`);
          else {
            this.chips?.sideBetFromSlot(c.spot as 0 | 1, c.slot); // the saved-bet machinery: the bay drains to the ear, the bay restages (ruled 2026-11-07); an empty bay opens the slot builder (ruled 2026-11-13)
            this.render?.sideStakeSpoken?.(c.spot as 0 | 1, this.chips?.sideBetValue(c.spot as 0 | 1) ?? 0); // the ear's spoken stake follows (ruled 2026-11-06)
          }
        }
      }
      if (c.kind === "defeat") {
        if (c.take) {
          this.retrySession(); // Yes — the level's own buy-in re-seeds, the accuracy resets, the slots restage
          this.controls?.setMode("idle");
        } else {
          this.controls?.setMode("bust"); // No — the New Buy-In door stands as the manual path
          announce("Staying down — the New Buy-In door stands.", { important: true });
        }
      }
      if (c.kind === "confirm") {
        this.confirmResolve?.(c.take ?? false); // the destruction warning's answer — the awaiting fill resumes or cancels
        this.confirmResolve = undefined;
      }
    });
    const rules = rulesetOf(this.table);
    const level = LEVELS[this.progress.level];
    const venue = level.id === "sandbox" ? "Corey's Backroom" : level.name;
    const resplit = rules.rsa ? ", and you may resplit aces" : "";
    announce(`Welcome to Numero. ${venue}: ${describeTable(this.table)}${resplit}. Build a bet with D, a tap on the circle, or the slot keys — then deal.`, { important: true });
    if (this.deck) {
      // the browsed-map entry registers at boot; the visual fires on the shoe's first card now (ruled 2026-11-04)
      registerObject("deck credit", "text", `Deck: ${creditLines(creditableFromDeck(this.deck)).join(", ")}.`);
    }
    // every dialog is mounted — one more frame pass hands them their felt box
    // (the boot reflow near the top of create ran before any of them existed)
    this.reflow(this.scale.gameSize.width, this.scale.gameSize.height);
  }

  /** The fresh shoe resolves its deck: the drawn deck — fixed or random — loads at its own ceremony (the staggered law, ruled 2026-11-10); a failed deck stands down and the resident deck deals. */
  private async resolveShoeDeck(): Promise<void> {
    let entry: RosterEntry;
    if (this.table.deckMode === "random") {
      const cands = randomCandidates(this.table.easyToRead);
      const stream = deriveStream(this.seed ?? sessionSeed(), DECK_SALT + this.deckDraws++ * 0x1000193);
      entry = cands[Math.floor(stream() * cands.length)] ?? cands[0]!;
    } else {
      entry = resolveFixedDeck(this.table.deckId, this.table.easyToRead).entry;
    }
    if (!(await this.ensureDeck(entry))) return; // the failed deck stands down — the resident deck deals this shoe
    const prevId = (this.deck as Deck | undefined)?.id;
    this.deck = deckOf(entry);
    this.render?.setDeck(this.deck);
    this.chips?.refreshChipArt(); // the universal chip switch: every standing chip re-skins to the adopted deck's mode
    // the residency window: the active deck and the one it replaced stay — everything else frees (both modes, ruled 2026-11-10)
    const keep = new Set([entry.id, ...(prevId ? [prevId] : [])]);
    for (const id of [...this.loadedDecks]) {
      if (keep.has(id)) continue;
      const stale = rosterEntry(id);
      if (stale) for (const f of deckAssets(stale)) this.textures.remove(f.key);
      this.loadedDecks.delete(id);
    }
  }

  /** Queue one deck's art files on the loader — reservation before queueing so concurrent calls never double-queue. */
  private queueDeck(entry: RosterEntry): void {
    if (this.loadedDecks.has(entry.id)) return;
    this.loadedDecks.add(entry.id);
    for (const f of deckAssets(entry)) {
      if (f.svg) this.load.svg(f.key, f.file);
      else this.load.image(f.key, f.file);
    }
  }

  /** Make one deck's art resident — a runtime load hidden inside the ceremony the player is already watching. */
  private async ensureDeck(entry: RosterEntry): Promise<boolean> {
    if (this.loadedDecks.has(entry.id)) return true;
    this.queueDeck(entry);
    if (!this.load.isLoading()) this.load.start();
    const done = new Promise<void>((resolve) => this.load.once(Phaser.Loader.Events.COMPLETE, resolve));
    const bad = new Promise<string>((resolve) => this.load.once(Phaser.Loader.Events.FILE_LOAD_ERROR, (file: Phaser.Loader.File) => resolve(file.key)));
    const failed = await Promise.race([done.then(() => ""), bad]);
    if (failed) {
      this.loadedDecks.delete(entry.id); // the reservation releases — the fallback deck stays law
      announce(`The ${entry.name} deck failed to load — the resident deck deals this shoe.`, { important: true });
      return false;
    }
    if (deckOf(entry).pixel) {
      for (const f of deckAssets(entry)) this.textures.get(f.key)?.setFilter(Phaser.Textures.FilterMode.NEAREST);
    }
    return true;
  }

  /** The session-bust retry (C1): burn everything, rain the buy-in again, reset the accuracy accounting — the saved slots restage, the settings stand. */
  private retrySession(): void {
    this.driver?.resetMachineRamp(); // a new sitting: the machine's stacked Deep Pen dies with the old one (ruled 2026-11-10)
    this.driver?.sessionEnd(); // a new sitting: the placards come down, the gauge and the watch die (E22, ruled 2026-11-12)
    if (!this.chips) return;
    const buyIn = LEVELS[this.progress.level].buyIn; // the level's own buy-in (E16) — the sandbox's is Corey's $200
    this.chips.retrySession(buyIn, LEVELS[this.progress.level].min);
    this.accuracy?.reset();
    this.accuracyView?.layout(
      this.layout as TableLayout,
      this.accuracy?.snapshot() ?? { mistake: "—", shoe: "—", last: "—", session: "—" },
    );
    this.render?.setBankroll(this.chips.bankroll());
    this.controls?.setMode("idle");
    announce(retryPhrase(buyIn), { important: true });
  }

  /** The pit's call (E16's gate): the level's win threshold is met at the shoe's end — offer the next table (the cash-out ritual is future polish). */
  /** the CSM session's dealt cards — the machine's shoe equivalence and the pit's cooldown ride it (ruled 2026-11-07) */
  /** the floating Mulligan button — the promo affordance by the active hand (ruled 2026-11-07) */
  private mulliganBtn?: HTMLButtonElement;
  /** the judge's book at the window's open — the rewind restores it (the standing-window rework) */
  private heatSnapshot: HeatJudgement | undefined;
  /** the drop tape — the mint's rolls pinned per round; a replayed mint never re-rolls (the standing-window rework) */
  private dropTape = new DropTape();
  /** the tape's call position at the window's open — the rewind restores it (the standing-window rework) */
  private dropCursor = 0;
  /** the felt's chip state at the window's open — the rewind restores it (the standing-window rework) */
  private chipSnapshot: BoardState | undefined;
  /** the rules print's body text — its bounds are the hover target (nit 12, 2026-12-22) */
  private rulesText?: Phaser.GameObjects.Text;
  /** the key's liveness: true only while the acting line carries a staked Mulligan with a use left */
  private mulliganLive = false;
  private mulliganLine = 0;

  /** The floating button's state: live exactly while the acting line's mulligan can act (ruled 2026-11-07). */
  private updateMulliganButton(view: { canMulligan?: boolean; line?: number; cardCount?: number }): void {
    const live = view.canMulligan === true;
    this.mulliganLive = live;
    this.mulliganLine = view.line ?? 0;
    const btn = this.mulliganButton();
    if (!live) {
      btn.style.display = "none";
      hidePromoTip();
      return;
    }
    const cv = this.game.canvas.getBoundingClientRect();
    const fx = cv.width / this.scale.gameSize.width;
    // the button's box reads the layout's one-size law — every bar button IS a card, so the seat's offset never drifts with the bar's live contents (the one-seat law, 2026-12-22)
    const m = (this.layout as TableLayout).metrics;
    const cssW = m.cardW * fx;
    const cssH = m.cardH * fx;
    const seat = this.render?.mulliganSeat?.(this.mulliganLine, cssW / fx, view.cardCount); // the seat reads the engine's hand size — the queue's drain never moves the button (2026-12-23)
    if (!seat) return;
    btn.style.display = "flex";
    btn.style.left = `${cv.left + seat.x * fx - cssW / 2}px`;
    btn.style.top = `${cv.top + seat.y * fx - cssH / 2}px`;
  }

  /** The floating button, born once: bar-styled, keyed, tooltip-teaching (ruled 2026-11-07). */
  private mulliganButton(): HTMLButtonElement {
    if (this.mulliganBtn) return this.mulliganBtn;
    const btn = document.createElement("button");
    btn.id = "numero-btn-mulligan";
    btn.type = "button";
    btn.className = "numero-btn";
    const kbd = document.createElement("kbd");
    kbd.textContent = "M";
    const span = document.createElement("span");
    span.textContent = "Mulligan";
    btn.append(kbd, span); // the bar's own card structure — the shortcut reads on the face (ruled 2026-11-10)
    btn.setAttribute("aria-label", "Mulligan — discard the last card and draw a replacement (key M)");
    const st = btn.style;
    st.position = "fixed";
    st.display = "none";
    st.zIndex = "40";
    st.alignItems = "center";
    st.justifyContent = "center";
    btn.addEventListener("click", () => {
      if (this.human?.pendingPlay) {
        this.human.answerPlay("M"); // the prompt's own M — the rewind command; the driver's intent never arms (the standing-window rework)
      } else {
        this.bus.emit({ kind: "mulligan" }); // outside a prompt: the driver's mid-round intent, or the bet-door resume
      }
    });
    btn.addEventListener("mouseenter", (e) => {
      const promos = this.chips?.stakedPromos();
      const mull = promos?.lines[this.mulliganLine]?.find((c) => c.id.startsWith("mulligan"));
      if (!mull) return;
      const def = promoDef(mull.id);
      showPromoTip(`${def.name} (${def.tier}) — ${def.describe} Key M.`, e.clientX, e.clientY);
    });
    btn.addEventListener("mouseleave", () => hidePromoTip());
    document.body.appendChild(btn);
    this.mulliganBtn = btn;
    this.events.once(Phaser.Scenes.Events.DESTROY, () => {
      btn.remove();
      this.mulliganBtn = undefined;
    });
    return btn;
  }

  /** The M key: dead unless the floating button is live, and it defers to the bar whenever the bar claims M — one emit per press (ruled 2026-11-07). */
  private attachMulliganKey(): void {
    document.addEventListener("keydown", (e) => {
      if (e.key !== "m" && e.key !== "M") return;
      if (this.controls?.handles("m")) return; // offer mode's bar binding owns M (ruled 2026-11-10) — the two emitters never double-fire
      if (!this.mulliganLive || anyModalOpen()) return;
      e.preventDefault();
      if (this.human?.pendingPlay) this.human.answerPlay("M"); // the prompt's own M (the standing-window rework)
      else this.bus.emit({ kind: "mulligan" }); // outside a prompt: the driver's intent, or the bet-door resume
    });
  }

  private csmCards = 0;
  private csmAskedAt = 0;
  /** The last pit call's {level, shoes} — the re-ask law: no repeat until a full shuffle passes at the same table (ruled 2026-11-14). */
  private lastPitAsk: { level: LevelId; shoes: number } | null = null;

  /** the pending destruction-warning answer (the yes/no machinery, ruled 2026-11-07) */
  private confirmResolve?: (ok: boolean) => void;
  /** the drop economy's own stream — deterministic under ?seed, one draw per mint gate (E21) */
  private promoRng: (() => number) | undefined;

  /** A promo stakes: the teaching lines fire here at stake time — Hot Hand's burn lives at the Deal press (ruled 2026-11-10). */
  private onPromosStaked(chips_: { denom: number; id: PromoId }[]): void {
    for (const chip of chips_) {
      const def = promoDef(chip.id);
      announce(`${def.name} rides the bet — ${def.describe}`);
    }
  }

  /** The destruction warning's ask: the yes/no machinery on the insurance bindings (ruled 2026-11-07). */
  private askConfirm(question: string): Promise<boolean> {
    announce(question, { important: true });
    this.controls?.setMode("confirm");
    return new Promise<boolean>((resolve) => {
      this.confirmResolve = resolve;
    });
  }
  private csmShoeCounted = false;

  /** The re-ask law: the pit holds its peace until a full shuffle passes after its last call — shoe games count shoes; the CSM keeps its machine-pass cooldown. */
  private pitReAskBlocked(): boolean {
    if (this.table.csm) return false;
    const ask = this.lastPitAsk;
    return ask !== null && ask.level === this.progress.level && this.progress.shoes <= ask.shoes;
  }

  /** The terminus's call: the Bonus beaten — the victory panel resolves once and the campaign carries the win forever after. */
  private promptVictory(): Promise<void> {
    const net = (this.chips?.bankroll() ?? 0) - LEVELS[this.progress.level].buyIn;
    return new Promise<void>((resolve) => {
      const panel = document.createElement("div");
      panel.id = "numero-victory";
      panel.setAttribute("role", "dialog");
      panel.setAttribute("aria-modal", "true");
      panel.setAttribute("aria-label", "You beat the game");
      panel.style.cssText =
        "position:fixed;z-index:82;left:50%;top:50%;transform:translate(-50%,-50%);background:rgba(10,14,12,0.96);color:#e8f5ee;border:1px solid #3a5a4a;border-radius:8px;font:13px/1.45 monospace;padding:14px 18px;max-width:min(92vw,480px);";
      const h = document.createElement("h2");
      h.textContent = "YOU BEAT THE GAME";
      panel.appendChild(h);
      const body = document.createElement("p");
      body.textContent = `You're up ${formatMoney(net)} at the final table — every level cleared. The pit salutes you.`;
      panel.appendChild(body);
      const row = document.createElement("div");
      row.style.cssText = "display:flex;gap:8px;margin-top:10px;";
      const done = (): void => {
        window.removeEventListener("keydown", onKey, true);
        panel.remove();
        this.progress = beaten(this.progress);
        save(this.progress);
        announce("You beat the game — every level cleared. The table is yours.", { important: true });
        resolve();
      };
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = "Play on";
      b.setAttribute("aria-label", "Play on — keep sitting at the final table");
      b.style.cssText =
        "min-height:44px;font:600 13px monospace;color:#e8f5ee;background:#0b5d3b;border:1px solid #3a5a4a;border-radius:6px;cursor:pointer;padding:6px 10px;";
      b.addEventListener("click", () => done());
      row.appendChild(b);
      panel.appendChild(row);
      const onKey = (e: KeyboardEvent): void => {
        if (e.key === "y" || e.key === "Y" || e.key === "n" || e.key === "N" || e.key === "Enter" || e.key === "Escape") {
          e.preventDefault();
          done();
        }
      };
      window.addEventListener("keydown", onKey, true);
      document.body.appendChild(panel);
      b.focus();
    });
  }

  /** E16's gate: THE PIT CALLS — the qualified player is offered the next level (Advance/Stay), resolving on the answer. */
  private promptAdvance(): Promise<void> {
    this.lastPitAsk = { level: this.progress.level, shoes: this.progress.shoes }; // the re-ask law: this table holds its peace until a full shuffle passes
    const next = LEVELS[LEVEL_ORDER[LEVEL_ORDER.indexOf(this.progress.level) + 1] ?? this.progress.level];
    const net = (this.chips?.bankroll() ?? 0) - LEVELS[this.progress.level].buyIn;
    return new Promise<void>((resolve) => {
      const panel = document.createElement("div");
      panel.id = "numero-advance";
      panel.setAttribute("role", "dialog");
      panel.setAttribute("aria-modal", "true");
      panel.setAttribute("aria-label", "The pit invites you to the next table");
      panel.style.cssText =
        "position:fixed;z-index:82;left:50%;top:50%;transform:translate(-50%,-50%);background:rgba(10,14,12,0.96);color:#e8f5ee;border:1px solid #3a5a4a;border-radius:8px;font:13px/1.45 monospace;padding:14px 18px;max-width:min(92vw,480px);";
      const h = document.createElement("h2");
      h.textContent = "THE PIT CALLS";
      panel.appendChild(h);
      const body = document.createElement("p");
      body.textContent = `You're up ${formatMoney(net)} at this table. ${next.name} — ${formatMoney(next.min)} to ${formatMoney(next.max)}, buy-in ${formatMoney(next.buyIn)}.`;
      panel.appendChild(body);
      const row = document.createElement("div");
      row.style.cssText = "display:flex;gap:8px;margin-top:10px;";
      const done = (go: boolean): void => {
        window.removeEventListener("keydown", onKey, true);
        panel.remove();
        resolve();
        if (go) {
          this.progress = advance(this.progress);
          save(this.progress);
          announce(`The ${next.name} table opens — buy-in ${formatMoney(next.buyIn)}.`, { important: true });
          this.applyLevel();
        } else {
          announce("Staying at this table — the invitation stands at the next shuffle.", { important: true });
        }
      };
      const mk = (label: string, aria: string, go: boolean): HTMLButtonElement => {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = label;
        b.setAttribute("aria-label", aria);
        b.style.cssText =
          "min-height:44px;font:600 13px monospace;color:#e8f5ee;background:#0b5d3b;border:1px solid #3a5a4a;border-radius:6px;cursor:pointer;padding:6px 10px;";
        b.addEventListener("click", () => done(go));
        row.appendChild(b);
        return b;
      };
      const advanceBtn = mk(`Advance to ${next.name}`, `Advance to ${next.name} — buy-in ${formatMoney(next.buyIn)}`, true);
      mk("Stay", "Stay at this table", false);
      panel.appendChild(row);
      const onKey = (e: KeyboardEvent): void => {
        if (e.key === "y" || e.key === "Y" || e.key === "Enter") {
          e.preventDefault();
          done(true);
        } else if (e.key === "n" || e.key === "N" || e.key === "Escape") {
          e.preventDefault();
          done(false);
        }
      };
      window.addEventListener("keydown", onKey, true);
      document.body.appendChild(panel);
      advanceBtn.focus();
    });
  }

  /** The clean break: the progression saved, the seed param stripped (a new game is a new session — the replay tool lives only in a manual refresh), then the reload. */
  private cleanReload(): void {
    const url = new URL(window.location.href);
    url.searchParams.delete("seed");
    window.location.href = url.href;
  }

  /** Commit the felt to the progression's current level — the table, the buy-in, the room; the door and the advance share it. */
  private applyLevel(): void {
    save(this.progress);
    this.cleanReload(); // the clean break: the boot derives the table, the buy-in, and the room from the saved progression (ruled 2026-11-06); the seed goes with the old game (ruled 2026-11-07)
  }

  /** The visualizer's tag: the exposed card flashes its Hi-Lo value above the card (E9's toggleable aid; ruled 2026-11-06). */
  private flashTag(dest: string, line: number, card: number): void {
    const sprite = dest === "dealer" ? this.render?.dealerSprites().at(-1) : this.render?.lineSprites(line).at(-1);
    if (!sprite) return;
    const tag = tagTable("hilo")[cardRankIdx(card)];
    const t = this.add
      .text(sprite.x, sprite.y - 46, tag > 0 ? `+${tag}` : `${tag}`, {
        fontFamily: "monospace",
        fontSize: "16px",
        color: tag > 0 ? "#7dffa0" : tag < 0 ? "#ff6b6b" : "#e8f5ee",
        stroke: "#000000",
        strokeThickness: 3,
      })
      .setOrigin(0.5, 0.5)
      .setDepth(60);
    this.tweens.add({ targets: t, y: t.y - 42, alpha: 0, duration: 3000, onComplete: () => t.destroy() });
  }

  /** The testLevel door's jump: straight to a level — the table, the buy-in, the room (local builds only). */
  private jumpToLevel(id: LevelId): void {
    this.progress = setLevel(this.progress, id);
    save(this.progress);
    this.applyLevel();
  }

  /** The campaign's table lock: a level plays the house's rules — the sandbox's table menu lives in the sandbox (ruled 2026-11-06). */
  private tableLocked(): boolean {
    return featureEnabled("ladder") && this.progress.level !== "sandbox";
  }

  /** Re-solve the table (hands-aware: a split re-solves at the live count), repaint the wood rail and every debug zone for the viewport. */
  private reflow(w: number, h: number, hands?: number): void {
    if (w <= 0 || h <= 0) return; // a minimized window's degenerate size never paints — the restore reflows at full size
    const n = hands ?? this.render?.activeHands ?? 1;
    const sizeChanged = this.lastSize?.w !== w || this.lastSize?.h !== h;
    this.lastSize = { w, h };
    this.layout = solveTable(w, h, { hands: n, cardScale: cardScale(), chipScale: chipScale(), textScale: textScale() });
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
      this.bumpRulesClearOfSideBets(); // after the pay boxes exist — their paint-time size decides the bump (Addendum 163)
      this.driver?.relayout();
      this.chips?.relayout();
    }
    this.accuracyView?.layout(this.layout, this.accuracy?.snapshot() ?? { mistake: "—", shoe: "—", last: "—", session: "—" });
    this.book?.layout(this.layout);
    // the dialogs ride the felt's frame too — the safe rect, exactly (ruled 2026-11-03)
    this.wager?.layout(this.layout);
    this.help?.layout(this.layout);
    this.sideBetRules?.layout(this.layout);
    this.gameRules?.layout(this.layout);
    this.menuLayout?.(this.layout);
  }

  /** The table's standing readouts: stakes on the pit's floor, rules on deck extra's floor (spec E14). */
  private paintTableReadouts(): void {
    const l = this.layout;
    if (!l) return;
    const stakes = text(this, l.stakesPoint.x, l.stakesPoint.y, `Table ${this.table.min} – ${this.table.max}\nSide Bets ${this.table.sideMin ?? this.table.min} – ${this.table.sideMax ?? this.table.max}`, {
      id: "table stakes",
      sr: `Table minimum ${this.table.min}, maximum ${this.table.max}. Side bets run ${this.table.sideMin ?? this.table.min} to ${this.table.sideMax ?? this.table.max}.`,
      color: FELT.readout,
      size: l.metrics.textSize,
      align: "center",
      stroke: "#000000",
      strokeWidth: 3,
    });
    stakes.setOrigin(0.5, 1);
    stakes.setDepth(-15); // felt text — under the cards, part of the table (ruled 2c.4)
    this.readouts.push({ obj: stakes, id: "table stakes" });
    // the rules ledger (E22, Addendum 163): a centered square print between the dealer's and the
    // player's cards — bordered like the pay tables, the small print's font; rule lines wrap at the
    // box's width, the row budget caps the display, and the ratchet still erases from the top
    const small = Math.max(9, Math.round(l.metrics.textSize * 0.62)); // the pay prints' font (ruled 2026-11-07)
    const pad = 6;
    const lineH = small * 1.35;
    const innerW = l.rules.w - pad * 2;
    const maxChars = Math.max(10, Math.floor(innerW / (small * 0.62))); // the monospace grid's width law
    const maxRows = Math.max(1, Math.floor((l.rules.h - pad * 2 - lineH) / lineH)); // the box's row budget — the title takes its own row
    const effectIds = this.driver?.activeHeatEffects() ?? [];
    const effectNames = effectIds.map((id) => heatEffect(id).name);
    const plan = ledgerLines(wrapRuleLines(this.tableRuleTags(), maxChars), wrapRuleLines(effectNames, maxChars), maxRows);
    const cx = l.rules.x + l.rules.w / 2;
    const title = text(this, cx, l.rules.y + pad, "TABLE RULES", {
      id: "table rules title",
      sr: "Table rules.",
      color: FELT.readout,
      size: small,
      align: "center",
    });
    title.setOrigin(0.5, 0);
    title.setDepth(-15);
    this.readouts.push({ obj: title, id: "table rules title" });
    const rules = text(this, cx, l.rules.y + pad + lineH, plan.lines.join("\n"), {
      id: "table rules",
      sr: `${plan.lines.join("; ")}${plan.erased > 0 ? `; and ${plan.erased} erased rule${plan.erased === 1 ? "" : "s"} still in effect` : ""}.`,
      color: FELT.readout,
      size: small,
      align: "center",
    });
    rules.setOrigin(0.5, 0); // top-anchored under the title — the ledger grows downward (ruled 2026-11-21)
    rules.setDepth(-15); // felt text — under the cards, part of the table (ruled 2c.4)
    interactive(rules);
    rules.on("pointerdown", () => this.gameRules?.open()); // the click door: the Game Rules window (ruled 2026-11-21)
    this.rulesText = rules; // the print's own hover target: the interactive body, not the box (nit 12, 2026-12-22); the provider wires once, after the render exists
    this.readouts.push({ obj: rules, id: "table rules" });
    this.rulesPrint = { title, body: rules }; // the pair moves as one on the contextual bump (Addendum 163; the box left the felt, 2026-12-22)
    // the Spanish bonus print: two bordered boxes on the left, directly above the Last Mistake line's band —
    // centered titles, two-column pay rows on the monospace grid, one shared width (ruled 2026-11-07)
    if (rulesetOf(this.table).spanish) {
      const size = Math.max(9, Math.round(l.metrics.textSize * 0.62));
      const pad = 6;
      const boxBottom = l.controls.y - l.metrics.textSize * 5.6; // the mistake line's top band, one small gap above it
      const col = (tier: string, pays: string, width: number): string =>
        `${tier.padEnd(width, " ")} — ${pays}`;
      const ladderCol = Math.max(...SPANISH_BONUS.ladder.singles.map((r) => r.tier.length), ...SPANISH_BONUS.ladder.tiers.map((t) => t.tier.length));
      const ladderBody = [
        ...SPANISH_BONUS.ladder.singles.map((r) => col(r.tier, r.pays, ladderCol)),
        `   ${SPANISH_BONUS.ladder.sharedNote}`,
        ...SPANISH_BONUS.ladder.tiers.map((t) => col(t.tier, t.pays, ladderCol)),
      ].join("\n");
      const superCol = Math.max(...SPANISH_BONUS.super.rows.map((r) => r.tier.length));
      const superBody = [
        SPANISH_BONUS.super.subject,
        ...SPANISH_BONUS.super.rows.map((r) => col(r.tier, r.pays, superCol)),
      ].join("\n");
      const ladderBodyText = text(this, 0, 0, ladderBody, { id: "spanish bonus table", sr: `Spanish bonus pays: ${SPANISH_BONUS.ladder.singles.map((r) => `${r.tier} pays ${r.pays}`).join(", ")}, and for ${SPANISH_BONUS.ladder.sharedNote}: ${SPANISH_BONUS.ladder.tiers.map((t) => `${t.tier.toLowerCase()} pays ${t.pays}`).join(", ")}. ${SPANISH_BONUS.voidNote}`, color: FELT.readout, size });
      const superBodyText = text(this, 0, 0, superBody, { id: "spanish super bonus", sr: `${SPANISH_BONUS.super.header}: ${SPANISH_BONUS.super.subject}. ${SPANISH_BONUS.super.rows.map((r) => `${r.tier} pays ${r.pays}`).join(", ")}. ${SPANISH_BONUS.voidNote}`, color: FELT.readout, size });
      for (const t of [ladderBodyText, superBodyText]) {
        t.setOrigin(0, 0);
        t.setDepth(-21);
      }
      const titleH = size * 1.25; // the title takes its own line — the body never underlaps it (ruled 2026-11-07)
      const boxW = Math.max(ladderBodyText.width, superBodyText.width) + pad * 2;
      const ladderH = ladderBodyText.height + pad * 2 + titleH;
      const superH = superBodyText.height + pad * 2 + titleH;
      const superTop = boxBottom - superH - l.metrics.textSize * 0.4;
      const ladderTop = superTop - ladderH - l.metrics.textSize * 0.4;
      ladderBodyText.setPosition(l.controls.x + pad, ladderTop + pad + titleH);
      superBodyText.setPosition(l.controls.x + pad, superTop + pad + titleH);
      const ladderTitle = text(this, l.controls.x + boxW / 2, ladderTop + pad * 0.6, SPANISH_BONUS.ladder.header, { id: "spanish bonus header", sr: `${SPANISH_BONUS.ladder.header}.`, color: FELT.readout, size, align: "center" });
      ladderTitle.setOrigin(0.5, 0);
      ladderTitle.setDepth(-21);
      const superTitle = text(this, l.controls.x + boxW / 2, superTop + pad * 0.6, SPANISH_BONUS.super.header, { id: "spanish super header", sr: `${SPANISH_BONUS.super.header}.`, color: FELT.readout, size, align: "center" });
      superTitle.setOrigin(0.5, 0);
      superTitle.setDepth(-21);
      const ladderBox = rect(this, { x: l.controls.x, y: ladderTop, w: boxW, h: ladderH }, {
        id: "spanish bonus box", sr: "The Spanish bonus pays box.", color: 0xd8d4c0, alpha: 0, outlined: true,
      }).setDepth(-20);
      const superBox = rect(this, { x: l.controls.x, y: superTop, w: boxW, h: superH }, {
        id: "spanish super bonus box", sr: "The Spanish super bonus box.", color: 0xd8d4c0, alpha: 0, outlined: true,
      }).setDepth(-20);
      this.readouts.push({ obj: ladderBodyText, id: "spanish bonus table" });
      this.readouts.push({ obj: superBodyText, id: "spanish super bonus" });
      // the titles and boxes join the tracked set — the readouts' teardown sweeps all six by their exact ids (the double-draw fix, ruled 2026-11-13)
      this.readouts.push({ obj: ladderTitle, id: "spanish bonus header" });
      this.readouts.push({ obj: superTitle, id: "spanish super header" });
      this.readouts.push({ obj: ladderBox, id: "spanish bonus box" });
      this.readouts.push({ obj: superBox, id: "spanish super bonus box" });
    }
  }

  /** The rules print's contextual bump: translate the print down past any overlapping side-bet pay table, only when they overlap (Addendum 163). */
  private bumpRulesClearOfSideBets(): void {
    if (!this.layout || !this.rulesPrint || !this.render) return;
    const rects = this.render.payTableRects().map((p) => ({ x: p.x - p.w / 2, y: p.y - p.h / 2, w: p.w, h: p.h }));
    const dy = bumpClearOf(this.layout.rules, rects).y - this.layout.rules.y;
    if (dy <= 0) return;
    const print = this.rulesPrint;
    print.title.setY(print.title.y + dy);
    print.body.setY(print.body.y + dy);
  }

  /** The California fee under the live effects — zero while the placard does not hang (Addendum 163). */
  private californiaFee(): number {
    const effects = this.driver?.activeHeatEffects() ?? [];
    if (!effects.includes("california")) return 0;
    return applyHeatRules(this.shoeRuleset ?? rulesetOf(this.table), effects).collectionPerHand ?? 0;
  }

  /** The Renaissance's shutter — the side wagers are suspended while the placard hangs; insurance is exempt (E22's roster). */
  private sideBetsClosed(): boolean {
    const effects = this.driver?.activeHeatEffects() ?? [];
    return applyHeatRules(this.shoeRuleset ?? rulesetOf(this.table), effects).sideBetsSuspended === true;
  }

  /** The pamphlet's felt state (E22): the paper parks over the count HUD while its effect hangs, gone with the sitting. */
  private syncPamphlet(): void {
    const up = (this.driver?.activeHeatEffects() ?? []).includes("pamphlet");
    this.render?.setPamphlet(up);
    this.pamphlet?.setVisible(up);
  }

  /** The live rule tags for the felt's rules readout — derived from the ruleset, never a constant. */
  private tableRuleTags(): string[] {
    const rs = rulesetOf(this.table);
    const dealer = `${rs.s17 ? "S17" : "H17"}${rs.rsa ? " • RSA" : " • No RSA"}${rs.das ? " • DAS" : " • No DAS"}`;
    const tags = [dealer];
    if (!rs.spanish) tags.push(payoutTag(rs.bjPayout)); // at a Spanish table the felt's bonus print owns the numbers (ruled 2026-11-07)
    if (rs.redoubleMax > 0) tags.push("Redoubling");
    if (rs.surrender) tags.push("Late Surrender");
    return tags;
  }

  /** The options tab staged a table: persist it and hand the swap to the driver — the furniture commits at the ceremony, never mid-round. */
  private applyTable(cfg: TableConfig): void {
    if (this.tableLocked()) {
      announce("The house sets this table while you play a level — the LEVELS tab jumps tables.", { important: true });
      return;
    }
    saveTable(cfg);
    this.cleanReload(); // the clean break: a table change starts the game over, exactly like a refresh — and a new game rolls a new seed (ruled 2026-11-07)
  }

  /** The shoe is cut: the studio's take count lands here and wins over the table's make-time startTc (main's own forcing already survives the ceremony's re-seeing shuffle). */
  /** The shoe's prepare hook: the studio's forced TC lands here. */
  private prepareShoe(shoe: DriverShoe): void {
    const studioTc = this.studio?.takePendingTc();
    if (studioTc === undefined || studioTc === 0) return;
    const s = shoe as Shoe;
    const before = s.total;
    if (s instanceof ScriptedShoe && this.studio) {
      s.forceTcExcluding(studioTc, this.studio.reservedCards()); // the take's pinned cards are never removal candidates
    } else {
      s.forceTc(studioTc);
    }
    if (s.total !== before) this.render?.setCards(s.total, this.table.decks); // the stack band re-derives to the shrunken shoe
  }

  /** The swap commits at the ceremony: the felt adopts the staged table and refreshes every piece of furniture in one beat. */
  private async commitTable(): Promise<void> {
    if (!this.pendingTable) return;
    this.table = this.pendingTable;
    this.pendingTable = undefined;
    await this.resolveShoeDeck(); // the swap resolves the deck first — the stack and the waterfall build with it (ruled 2026-11-04)
    this.deckResolvedThisCeremony = true;
    this.render?.setDeck(this.deck as Deck);
    this.book?.setRuleset(rulesetOf(this.table));
    // the stack band paints at the ceremony's close (cutFlow's close paint) — the swap gathers a clean table too
    this.judge?.setPlay(this.table.game === "sp21" ? "sp21-i18" : "i18+fab4");
    this.refreshReadouts();
    this.render?.setSideBets(this.activeSideBets()); // the table's side-bet picks ride the swap (erratum E21)
    this.sideBetRules?.setBets(this.activeSideBets()); // the Side Bets door follows the swap's roster
    announce(`The table is now ${describeTable(this.table)} — fresh shoe, fresh cut.`, { important: true });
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
    add(l.insuranceLine, ZONE_COLORS.insuranceLine, "insuranceLine", "The insurance line.");
  }
}
