/**
 * The round driver — the felt's state machine (spec E14): one shoe from the
 * session seed, a fixed-unit bet, and the core's async resolver wired to the
 * human's bus strategy. Pure orchestration; the port and controls inject.
 */
import type { LineOutcome, RoundEvent, RewindCheckpoint } from "../../core/resolver.ts";
import type { Sp21Bonus } from "../../core/hand.ts";
import { playRound, type PromoLedger } from "../../core/resolver.ts";
import type { SideBetId, SideBetOutcome, SideBetWager } from "../../core/sidebets.ts";
import { hotHandLows, type PromoChip } from "../../core/promos.ts";
import type { Ruleset } from "../../core/rules.ts";
import type { Shoe } from "../../core/shoe.ts";
import type { Strategy, Action } from "../../core/strategy/view.ts";
import { DEBUG } from "../../config.ts";
import { countPhrase, phraseFor, splitSettlePhrase, stakeRecapPhrases } from "../announcements.ts";
import { HEAT_NORMAL_LINE, HEAT_TABLE, HEAT_WATCH_LINE, HeatSystem, applyHeatRules, heatEffect, type HeatEffectDef, type HeatEffectId } from "../../core/heat.ts";
import type { RngFn } from "../../core/rng.ts";
import type { ControlMode, ControlLegality } from "../input/controls.ts";
import { type TableModel, emptyTable, foldEvent, tableOfCheckpoint, diffTable } from "./table-model.ts";

/** The shoe surface the driver needs — the real Shoe satisfies it structurally. */
export interface DriverShoe {
  /** the current queue — the reconstruction count derives from its length */
  readonly cards: readonly number[];
  deal(): number;
  remaining(): number;
  dealtCount(): number;
  needsShuffle(): boolean;
  shuffle(): void;
  cut(at: number): void;
  /** CSM only: stage a finished card into the machine's tray (compacted out of the dealt prefix) */
  discard(card: number): void;
  /** Re-live discarded cards — the bet-door rewind's tray inversion (the standing-window rework, optional: only the resume path calls it) */
  reclaim?(cards: readonly number[]): void;
  /** CSM only: the refill — everything rejoins unknown, the count resets */
  recycleDiscards(): void;
  /** Known removal (Hot Hand's burn, E6): lows out of the next window, seen and counted */
  removeKnown?(n: number, klass: "low" | "high", windowSize?: number): number[];
  /** Deep Pen's live ramp (ruled 2026-11-10): the current shoe's cut card slides deeper */
  deepen?(pct: number): void;
  /** A session boundary (ruled 2026-11-12): the sitting's stacked pen dies with it */
  resetSessionPen?(): void;
  readonly total: number;
  readonly cutIndex: number;
  readonly count: { runningCount(): number; trueCount(): number; decksRemaining(): number };
}

/** The renderer's side of the driver: every call may await its animations. */
export interface RenderPort {
  /** A round begins: clear the table's old sprites, show the bet marker. */
  beginRound(): void;
  /** Deal one card into its choreographed spot; hole cards arrive face down. */
  dealCard(dest: "player" | "dealer", line: number, role: "initial" | "hit" | "rehit" | "double" | "up" | "hole", card: number | undefined): Promise<void>;
  /** The hole flips: identity arrives only now. */
  revealHole(card: number): Promise<void>;
  /** A split: the band re-solves, cards resize and re-place. */
  createLine(hands: number, line: number, from: number): Promise<void>;
  /** A line settles: the flash, then the money's flight — net carries the swing; bonus names a Sp21 bonus win. */
  settleLine(line: number, outcome: LineOutcome, net: number, bonus?: Sp21Bonus, promo?: PromoLedger): Promise<void>;
  /** A staked side bet resolves: the felt's spots and money moves arrive with Phase 2's felt arc (optional — headless ports log it). */
  /** The bet-door rewind: the staged bets return to the rack — nothing deals (the standing-window rework, optional). */
  refundStagedBets?(): Promise<void> | void;
  /** California Rules (E22): the house's per-round collection fee, drafted at round start. */
  collection?(amount: number): Promise<void> | void;
  sideBetSettled?(spot: number, bet: SideBetId, tier: string, won: boolean, net: number): Promise<void> | void;
  /** Psychic/Peek's sight: the private knowledge arrives — the felt surfaces it, the count already quantified (E6b, optional). */
  sight?(what: "hole" | "top", card: number): void;
  /** The mulligan window's life: the button shows and seats by the anchor line (the standing-window rework, optional). */
  mulliganWindow?(open: boolean, line: number): void;
  /** The rewind's felt work: the window's cards fly home, the hole un-reveals, the chips resync to the anchor's stakes (the standing-window rework, optional). The post-finish press also carries the anchor's table — the settle swept those cards, so the felt seats them again. */
  rewound?(state: {
    line: number;
    manifest: readonly RoundEvent[];
    stakes: readonly { stake: number; doubled: boolean; promos: PromoChip[] }[];
    insurance: number;
    table?: TableModel;
  }): Promise<void> | void;
  /** Perfect Prediction's hole swap — the felt teaches it only through Peek (E6b, optional). */
  predictionSwap?(from: number, to: number): void;
  /** The insurance settles — the pump awaits the money flight (the sweep may not race it, ruled 2026-11-07). */
  insuranceSettled(won: boolean, payout: number): Promise<void> | void;
  /** The hedge declined: the line dies at the answer (the operator's law, 2026-12-22). */
  insuranceDeclined(): void;
  /** The dealer breaks: exact, from the engine — the settle stamps carry the bust. */
  dealerBusted(total: number): void;
  /** The player draws to 21 (not a natural) — the felt may mark the moment. */
  /** The draw-to-21 moment — the felt may await the hit card's landing before the stars fire (the timing law, 2026-12-22). */
  playerTwentyOne(line: number): Promise<void> | void;
  /** A hit or double lands a hard 17-20 — the made-hand series' note (ruled 2026-11-10, optional). */
  madeHand?(line: number, total: number): void;
  /** The dealer's peek turns a natural — the felt reveals here, before the money moves (ruled 2026-11-10). */
  dealerBlackjack(card?: number): Promise<void> | void;
  /** The dealer peeks at the hole card (ten or ace up) — the read is paced, the hand waits for it. */
  peek(): Promise<void> | void;
  /** The peek found no natural — the relief beat. */
  peekClean(): void;
  /** Insurance is offered — the alert before the question. */
  insuranceOffered(): void;
  /** The player's decision lands — the action's voice. */
  decision(action: Action): void;
  /** The hedge is taken — the money stands at the circle's side; even money pays flat instead (ruled 2026-11-10). */
  insuranceTaken(amount: number, evenMoney?: boolean): Promise<void> | void;
  /** California Rules (E22): the house's per-round collection — the money layer books the take. */
  collection?(amount: number): Promise<void> | void;
  /** The round's cards sweep to the discard tray. */
  endRound(): Promise<void>;
  /** CSM only: the machine slides into the shoe cell — no cut ceremony, nothing to cut (ruled 2026-11-07) */
  csmIntro?(): Promise<void>;
  /** CSM only: the discard tray flies home across the pit — the refill beat (ruled 2026-11-07) */
  csmRefill?(): Promise<void>;
  /** A burned card flies to the discard, face down — unseen, uncounted (E15). */
  burnCard(): Promise<void>;
  /** Counts and shoe state after the latest event — the HUD never recounts. */
  updateCounts(rc: number, decksRemaining: number, dealt: number, cutAt: number): void;
  /** The bankroll readout, live at the chip column's floor. */
  setBankroll(units: number): void;
  /** The end-of-shoe flow (spec E15): shuffle arcs, the player's cut, the felt sequence. Resolves with the cut position. */
  cutFlow(cards: number): Promise<number>;
  /** The mid-hand reconstruction ritual: the shuffle arcs over the rebuilt count, the player's cut. Resolves with the cut position. */
  reconstructFlow(cards: number): Promise<number>;
  /** Re-place every live sprite from a fresh solve (resize, split). */
  relayout(): void;
  /** Heat (E22): the watch fires — the meter mounts on the pit, already partly filled (the silent accrual made visible). */
  heatWatched?(): Promise<void> | void;
  /** Heat (E22): the gauge's live value after each round — the meter fills and drains; watched false means the pit looked away. */
  heatGauge?(gauge: number, watched: boolean, cooling?: boolean): void;
  /** Heat (E22): a placard fires — the felt hangs it in the effects ledger and speaks the favor (the marketing law). */
  heatPlacard?(def: HeatEffectDef): Promise<void> | void;
  /** Heat (E22): the zero-hold completed — the pit looks away, the meter comes down. */
  heatReturned?(): Promise<void> | void;
  /** Heat (E22): the session boundary — placards, watch, and gauge die with the sitting. */
  heatSessionEnd?(): void;
}

/** The driver's controls surface — the real bar, or a fake in tests. */
export interface DriverControls {
  setMode(mode: ControlMode, legal?: ControlLegality): void;
}
/** Injected speech + captions (domshell's announcer). */
export type Announce = (text: string, opts?: { speaker?: string; important?: boolean }) => void;

/** The events whose phrases are decision-relevant — they jump the SR queue in concise mode. */
const IMPORTANT_EVENTS = new Set([
  "round-start",
  "line-settled",
  "round-end",
  "insurance-settled",
  "dealer-busted",
  "player-twenty-one",
  "dealer-blackjack",
  "insurance-offered",
  // the mulligan's life and its rewind are decision-relevant — the button's user must hear both, mid-beat or not (the standing-window rework, 2026-12-29)
  "mulligan-window",
  "rewind",
  // the split's creation is decision-relevant too — a new hand opened, and its phrase is otherwise coalesced away by the dealt card that follows it (2026-12-29)
  "line-created",
]);

/**
 * Build the driver: bus, strategy, port, controls — and the felt comes alive.
 * The strategy's prompt hook gates the bar behind the pump, so buttons light
 * only after the cards land.
 */
/** The wager door: the board answers the deal with a stake, or null to refuse. */
export type WagerProvider = () => number | null;

/** One queued event with its count snapshot and its session-log index. */
type QueueItem = { e: RoundEvent; at: number; dealt: number; rc: number; tc: number; cutAt: number };
/** A queued line-settled event — the coalesced payout run's element. */
type SettledItem = QueueItem & { e: Extract<RoundEvent, { kind: "line-settled" }> };

/** The felt's state machine: Deal in, one full round through the core, bankroll out. */
export class RoundDriver {
  private shoe: DriverShoe;
  /** the live ruleset — rebuilt at every table change (the ceremony carries the swap) */
  private ruleset: Ruleset;
  /** the felt changed the table — applies at the next shoe boundary */
  private tableDirty = false;
  private state: "idle" | "busy" = "idle";
  /** The cut ceremony is live — Deal presses defer and fire the moment it lands */
  private cutRunning = false;
  private dealQueued = false;
  private hands = 1;
  private queue: QueueItem[] = [];
  private draining = false;
  private idleResolvers: (() => void)[] = [];
  private cutAnnounced = false;
  private staked: SideBetWager[] = [];
  /** the mulligan window's committed anchor — the bet-door press re-enters the finished round here; the next deal kills it (the standing-window rework) */
  private anchor: RewindCheckpoint | undefined;
  /** the table's truth — the resolver's visible state, folded synchronously with every emit and reset from the anchor at every rewind (the census, 2026-12-29) */
  private table: TableModel = emptyTable();
  /** the fold's fidelity log: every checkpoint where the folded table disagreed with the engine's own state — empty means the model never lied */
  readonly fidelityLog: string[] = [];
  /** a queued mulligan press — the resolver's gates drain it mid-round (the standing-window rework) */
  private rewindIntent = false;
  /** the session's side-bet journal — the resume retracts the window's tail from it (the standing-window rework) */
  private ledgerJournal: SideBetOutcome[] = [];
  /** the session's event log — the engine appends through the env; the rewind's manifest diffs from it (the standing-window rework) */
  private eventLog: RoundEvent[] = [];
  /** the resume's restore already flew its manifest — the pump's rewind event skips the second flight (the standing-window rework) */
  private resumePending = false;
  /** a fired placard changed the shoe's construction (the Machine, Eight-Deck) — the rebuild lands at the next idle ceremony (E22) */
  private placardRebuild = false;

  /** the CSM hand counter — hands since the last discard return (ruled 2026-11-07) */
  private csmRounds = 0;
  /** Deep Pen's CSM ramp — hands added between returns by staked wins (ruled 2026-11-07) */
  private csmPenHands = 0;
  /** the two dials (E22) — mounted only where the felt rules heat lives */
  private readonly heat?: HeatSystem;
  /** the previous round's stake — the raise tell's baseline */
  private prevWager = 0;
  /** the round's line-0 loss — Tourist's reset trigger (the chip's E6 law) */
  private lineLost = false;
  /** the floored true count at the wager — the count-matched raise's read */
  private tcAtBet = 0;

  constructor(
    private readonly deps: {
      bus: { on(h: (c: { kind: string; take?: boolean }) => void): () => void };
      strategy: Strategy;
      port: RenderPort;
      controls: DriverControls;
      announce: Announce;
      ruleset: Ruleset;
      /** the felt's live table — consulted at every shoe boundary to rebuild the shoe */
      rulesetOf: () => Ruleset;
      /** the shoe factory — built from the driver's EFFECTIVE ruleset: the fired placards ride along (E22) */
      makeShoe: (ruleset: Ruleset) => DriverShoe;
      /** the derived bankroll — the money layer's inventory answers, the driver never counts */
      bankrollProvider: () => number;
      betUnits: number;
      /** the live wager door (the chip board); absent means the fixed unit bet */
      wager?: WagerProvider;
      /** the session-bust gate — a refused deal that was a bust flips the bar to the retry door */
      isBusted?: () => boolean;
      /** mid-hand shoe exhaustion: the felt's reconstruction ceremony over the rebuilt count */
      onExhaustion?: (live: readonly number[]) => Promise<number>;
      /** the furniture commit: the felt adopts its staged table the moment the swap lands, before the new shoe is built (ruled 2026-10-29) */
      onTableApplied?: () => void;
      /** the shoe is cut and ready — after the ceremony's shuffle+cut, before the burn; the studio's scripted shoe and forced count mount here */
      onShoePrepared?: (shoe: DriverShoe) => void;
      /** the staked side bets (erratum E21) — read at round start, resolved inside the round; absent means none staked */
      sideBets?: () => SideBetWager[];
      /** the staked promos (S4/S5) — read at round start with Ghost's trigger; absent until the rack carries promo chips (Landing 3) */
      promos?: () => {
        lines: PromoChip[][];
        field: PromoChip[];
        lostLastHand: boolean;
      } | undefined;
      /** the live re-read — the scam rider joins the field mid-round at the insurance take (ruled 2026-11-10) */
      freshPromos?: () => {
        lines: PromoChip[][];
        field: PromoChip[];
        lostLastHand: boolean;
      } | undefined;
      /** the standing stakes' recap truth — the round-end step-0 line reads the felt's live money (the bet workflow, ruled 2026-11-12) */
      standingStake?: () => { main: number; mainPromos: string[]; sides: number[] };
      /** the destruction warning's ask — the yes/no machinery on the insurance bindings (ruled 2026-11-07) */
      askConfirm?: (question: string) => Promise<boolean>;
      /** Heat (E22): the activation gate — answered once at mount; the felt rules where heat lives (the ladder and the demo, never the tutorial or the local sandbox) */
      heat?: () => boolean;
      /** Heat (E22): the judge's round tally — the accuracy referee's three-way read, collected and zeroed at every round's settle */
      heatReads?: () => { i18Plays: number; loudTells: number; blunders: number };
      /** Heat: the placard draw's stream (the random-draw law, ruled 2026-12-20) — the felt derives it from the session seed */
      heatRng?: RngFn;
    },
  ) {
    this.ruleset = deps.ruleset;
    this.heat = deps.heat?.() ? new HeatSystem(deps.heatRng) : undefined;
    this.ruleset = this.recomputeRuleset();
    this.shoe = deps.makeShoe(this.ruleset);
    deps.bus.on((c) => {
      if (c.kind === "deal" && this.state === "idle") void this.startRound();
      // a Deal press during the cut ceremony: skip the ritual and deal the moment it lands
      else if (c.kind === "deal" && this.cutRunning) this.dealQueued = true;
      // a mulligan press: mid-round it queues the intent for the gates; at the bet door it rewinds the finished round (the standing-window rework)
      else if (c.kind === "mulligan" && this.state === "idle" && this.anchor) void this.resumeRewind();
      else if (c.kind === "mulligan") this.rewindIntent = true;
    });
  }

  /** The bankroll right now (units) — always the money layer's answer, never a driver count. */
  get balance(): number {
    return this.deps.bankrollProvider();
  }

  /** The fired placards (draw order) — the felt's meter and effects ledger read the sitting live (E22). */
  activeHeatEffects(): readonly HeatEffectId[] {
    return this.heat?.effects() ?? [];
  }

  /** Recompute the live ruleset: the felt's table plus the fired placards' surgery (E22). */
  private recomputeRuleset(): Ruleset {
    this.ruleset = applyHeatRules(this.deps.rulesetOf(), this.heat?.effects() ?? []);
    return this.ruleset;
  }

  /** True when a placard changed the shoe's construction — the rebuild ceremonies key on it (E22). */
  private shoeConstructionChanged(before: Ruleset): boolean {
    const after = this.ruleset;
    return before.decks !== after.decks || !!before.csm !== !!after.csm;
  }

  /** The active hand count — the renderer re-solves the band from it. */
  get activeHands(): number {
    return this.hands;
  }

  /** The table's truth: the resolver's visible state, folded from the event stream and reset from the anchor at every rewind — the census's engine-side witness. */
  tableTruth(): TableModel {
    return this.table;
  }

  /** Re-place every live sprite from a fresh solve. */
  relayout(): void {
    this.deps.port.relayout();
  }

  /** A sitting boundary (the bust re-buy, the table change): every Deep Pen ramp dies with the sitting — never persisted, never carried (ruled 2026-11-12, session-based for all deck types). */
  resetMachineRamp(): void {
    this.csmPenHands = 0;
    this.shoe.resetSessionPen?.();
  }

  /** A sitting boundary (E22, ruled 2026-11-12): placards, watch, and gauge die — boot, refresh, level change, table change, bust re-buy. */
  sessionEnd(): void {
    this.heat?.onSessionEnd();
    this.prevWager = 0;
    this.deps.port.heatGauge?.(HEAT_TABLE.gaugeStart, false);
    this.deps.port.heatSessionEnd?.();
  }

  /** The debug door (E22): arm the watch — the dials read the threshold, so the very next settled round fires the watch. False when heat is off at this table. */
  armWatchDebug(): boolean {
    if (!this.heat) return false;
    this.heat.streak = HEAT_TABLE.watchStreak;
    return true;
  }

  /** The debug door (E24): hang one heat effect through the real fire path — the felt learns it mid-sitting. False when heat is off or it already hangs. */
  forcePlacardDebug(id: HeatEffectId): boolean {
    if (!this.heat) return false;
    if (this.heat.has(id)) return false;
    this.heat.forceDebug(id);
    const before = this.ruleset;
    this.recomputeRuleset();
    if (this.shoeConstructionChanged(before)) this.placardRebuild = true; // the Machine, Eight-Deck: the ceremony keys on the construction
    const def = heatEffect(id);
    this.deps.announce(`${def.name}. ${def.line}`, { important: true }); // the marketing law: the forced hang ships announced too
    void this.deps.port.heatPlacard?.(def);
    return true;
  }

  /** The strategy's prompt gate: light the bar only once the pump has landed. */
  promptGate(mode: ControlMode, legal?: ControlLegality): void {
    void this.pumpIdle().then(() => this.deps.controls.setMode(mode, legal));
  }

  /** One full round: shuffle beat if due, deal, play, settle — bankroll lands. */
  /** The mid-hand reconstruction ritual — the Standard Cut lives through it; shared by the fresh deal and the rewind's resume. */
  private readonly onExhaustionHook = async (live: readonly number[]): Promise<number> => {
    const cards = this.shoe.cards.length - live.length;
    this.deps.announce("Out of cards — the dealer reconstructs the shoe.", { important: true });
    this.deps.controls.setMode("cut"); // the reconstruction is a real ceremony — the Standard Cut lives through it (ruled 2026-11-06)
    const at = await this.deps.port.reconstructFlow(cards);
    this.deps.controls.setMode("busy"); // the round continues — the next prompt repaints from here
    this.deps.port.updateCounts(this.shoe.count.runningCount(), this.shoe.count.trueCount(), this.shoe.dealtCount(), this.shoe.cutIndex); // the recounted HUD lands NOW — the reconstruction's fresh truth (ruled 2026-11-10)
    return at;
  };

  /** The render feed's enqueue — the HUD facts snapshot here; the resolver runs ahead. Shared by the fresh deal and the rewind's resume. */
  private readonly eventHook = (e: RoundEvent): void => {
    // snapshot at enqueue: the resolver runs ahead; the HUD must not — and `at` pins the event's log index for the rewind's manifest
    const at = this.eventLog.length - 1;
    // the truth folds synchronously with the emit — the checkpoint fidelity reads it mid-resolver, never lagging the pump
    this.table = e.kind === "rewind" && this.anchor ? tableOfCheckpoint(this.anchor) : foldEvent(this.table, e);
    this.queue.push({
      e,
      at,
      dealt: this.shoe.dealtCount(),
      rc: this.shoe.count.runningCount(),
      tc: this.shoe.count.trueCount(),
      cutAt: this.shoe.cutIndex,
    });
    if (e.kind === "line-settled" && e.line === 0) this.lineLost = e.outcome === "lose" || e.outcome === "bust"; // Tourist's trigger rides the live settle stream (E22)
    if (DEBUG.replay && e.kind === "card") {
      console.log("[replay] card", e.role, e.card ?? "(hidden)");
    }
    void this.drain();
  };

  /** The bet-door rewind: the staged bets return to the rack, the finished round re-enters at its anchor — nothing deals (the standing-window rework). The heat stays silent: the pit judged the original timeline; the felt's stat restore rides slice 4 (the spec's pin). */
  private async resumeRewind(): Promise<void> {
    const cp = this.anchor;
    if (!cp || this.state !== "idle") return;
    this.table = tableOfCheckpoint(cp); // the truth rewinds with the table
    this.hands = Math.max(1, cp.lines.length); // the band's truth rewinds with it
    this.state = "busy";
    this.deps.controls.setMode("busy");
    await this.deps.port.refundStagedBets?.(); // the new hand's staged bets return — the resumed round settles the original wagers
    // the manifest flies BEFORE the re-entry: the previous call's log is intact here, gone inside the new one
    const manifest = this.eventLog.slice(cp.eventCursor).filter((x) => x.kind === "card" || x.kind === "hole-revealed");
    // the settle swept the table before this press — the anchor's cards ride along so the felt can seat them again
    const table = tableOfCheckpoint(cp);
    await this.deps.port.rewound?.({
      line: cp.idx,
      manifest,
      stakes: cp.lines.map((l) => ({ stake: l.stake, doubled: l.doubled, promos: (cp.promosSnap?.lines[cp.idx] ?? []) as PromoChip[] })),
      insurance: cp.insuranceBet,
      table,
    });
    this.resumePending = true; // the resumed call's own rewind event skips the second flight
    this.announceEvent({
      kind: "rewind",
      line: cp.idx,
      cursor: cp.eventCursor,
      stakes: cp.lines.map((l) => ({ stake: l.stake, doubled: l.doubled, promos: (cp.promosSnap?.lines[cp.idx] ?? []) as PromoChip[] })),
      insurance: cp.insuranceBet,
    });
    const res = await playRound({
      ruleset: this.ruleset,
      shoe: this.shoe as unknown as Shoe,
      strategy: this.deps.strategy,
      betUnits: cp.betUnits,
      unitDollars: 1,
      sideBets: cp.sideWagers.length > 0 ? cp.sideWagers : undefined,
      promos: cp.promosSnap, // the stake-time snapshot — the chip-loss survival reads its uses (the rework)
      freshPromos: this.deps.promos,
      onExhaustion: this.onExhaustionHook,
      ledgerJournal: this.ledgerJournal,
      eventLog: this.eventLog,
      checkpointSink: (sink) => { this.anchor = sink; this.checkpointFidelity(sink); },
      takeRewind: () => {
        const v = this.rewindIntent;
        this.rewindIntent = false;
        return v;
      },
      events: this.eventHook,
    }, { checkpoint: cp }); // THE fix (2026-12-29): the resume argument was missing — the "resume" ran a full fresh round, dealing a new hand on top of the restored one
    await this.pumpIdle();
    if (res.deepPenWins) {
      // Deep Pen's consumed ramp (ruled 2026-11-10): the replay's wins ramp the shoe like any other
      if (this.ruleset.csm) {
        this.csmPenHands += res.deepPenWins;
        this.deps.announce(`Deep Pen stacks the machine — ${this.csmPenHands} extra hand${this.csmPenHands === 1 ? "" : "s"} between returns.`);
      } else {
        this.shoe.deepen?.(res.deepPenWins / 100);
        this.deps.announce(`Deep Pen deepens the session — the cut card slides ${res.deepPenWins}% deeper and stays.`);
      }
    }
    this.deps.port.setBankroll(this.deps.bankrollProvider());
    this.state = "idle";
    this.deps.controls.setMode("idle");
  }

  /** The deal press: the shoe's maintenance, the wager lock, the burns, the round, the dials — the bet door's engine (spec E14). */
  private async startRound(): Promise<void> {
    this.state = "busy";
    this.deps.controls.setMode("busy");
    if (this.anchor) this.deps.port.mulliganWindow?.(false, 0); // the commit point — the window (and the felt's button) die with the deal (the standing-window rework)
    this.anchor = undefined;
    this.hands = 1;
    // the shoe's maintenance runs first when it's due — the wager is read fresh once the felt is truly open,
    // so the player can stage bets straight through the cut ceremony (ruled 2026-10-28)
    if (this.shoe.needsShuffle()) {
      await this.runCutCeremony();
      this.deps.controls.setMode("busy");
    }
    const stake = this.resolveStake();
    if (stake <= 0) {
      // the wager door refused the deal: a bust asks the defeat question — Yes retries the level,
      // No settles into the retry door; anything else (no bet, table limits) reopens the idle bar
      this.state = "idle";
      if (this.deps.isBusted?.() === true) {
        this.deps.controls.setMode("defeat");
      } else {
        this.deps.controls.setMode("idle");
      }
      return;
    }
    // the shoe's truth lands before the first card of every round — the mount default never goes stale (ruled 2c.9)
    this.deps.port.updateCounts(this.shoe.count.runningCount(), this.shoe.count.trueCount(), this.shoe.dealtCount(), this.shoe.cutIndex);
    // the money locks the moment the deal is accepted — the Hot Hand burn flies after the lock,
    // never over grabbable bets (the operator's mid-burn removal, 2026-11-23)
    this.deps.port.beginRound();
    // the Hot Hand burn fires at the Deal press, not the stake — one burn per hand, never spammable (ruled 2026-11-10)
    const lows = hotHandLows(this.deps.promos?.()?.field ?? []);
    if (lows > 0) {
      const burned = this.shoe.removeKnown?.(lows, "low", 20) ?? [];
      if (burned.length > 0) {
        this.deps.announce(`Hot Hand burns ${burned.length} low card${burned.length === 1 ? "" : "s"} from the next 20 — the count knows.`);
        for (const _card of burned) await this.deps.port.burnCard(); // the composition change made flesh — the tray takes them
      }
    }
    this.lineLost = false; // Tourist's reset watches line 0 fresh each round (E22)
    this.tcAtBet = this.shoe.count.trueCount(); // the wager's count — the pit's correlation read (E22)
    this.staked = this.ruleset.sideBetsSuspended ? [] : this.deps.sideBets?.() ?? []; // the Renaissance's shutter — staked ears resolve nothing while it hangs (E22)
    this.announceEvent({ kind: "round-start" });
    const res = await playRound({
      ruleset: this.ruleset,
      shoe: this.shoe as unknown as Shoe,
      strategy: this.deps.strategy,
      betUnits: stake,
      unitDollars: 1,
      sideBets: this.staked.length > 0 ? this.staked : undefined,
      promos: this.deps.promos?.(),
      freshPromos: this.deps.promos,
      onExhaustion: this.onExhaustionHook,
      ledgerJournal: this.ledgerJournal,
      eventLog: this.eventLog,
      checkpointSink: (sink) => { this.anchor = sink; this.checkpointFidelity(sink); },
      takeRewind: () => {
        const v = this.rewindIntent;
        this.rewindIntent = false;
        return v;
      },
      events: this.eventHook,
    });
    await this.pumpIdle();
    // the dials drink the round (E22): the pit's read is the real count and the real wagers — the HUD's blindness is the player's
    if (this.heat) {
      const judged = this.deps.heatReads?.() ?? { i18Plays: 0, loudTells: 0, blunders: 0 };
      const field = this.deps.promos?.()?.field ?? [];
      const report = this.heat.onRound({
        net: res.net,
        wager: stake,
        prevWager: this.prevWager,
        tcAtBet: this.tcAtBet,
        i18Plays: judged.i18Plays,
        loudTells: judged.loudTells,
        blunders: judged.blunders,
        sideBetPlayed: this.staked.length > 0,
        camouflage: field.some((chip) => chip.id === "camouflage"),
        touristLost: field.some((chip) => chip.id === "tourist") && this.lineLost,
      });
      this.prevWager = stake;
      this.deps.port.heatGauge?.(report.gauge, report.watched, report.cooldownLeft > 0);
      if (report.watchFired) {
        this.deps.announce(HEAT_WATCH_LINE, { important: true });
        await this.deps.port.heatWatched?.();
      }
      for (const def of report.firedEffects) {
        this.deps.announce(`${def.name}. ${def.line}`, { important: true }); // the marketing law: every placard ships as a favor (E22)
        await this.deps.port.heatPlacard?.(def);
      }
      if (report.firedEffects.length > 0) {
        const before = this.ruleset;
        this.recomputeRuleset(); // the placard bends the live table — the next round resolves under it (E22)
        if (this.shoeConstructionChanged(before)) this.placardRebuild = true; // the Machine, Eight-Deck: a new construction means a fresh shoe at the idle ceremony
      }
      if (report.returnedToNormal) {
        this.deps.announce(HEAT_NORMAL_LINE, { important: true });
        await this.deps.port.heatReturned?.();
      }
    }
    if (res.deepPenWins) {
      // Deep Pen's consumed ramp (ruled 2026-11-10): the shoe's cut slides live; the machine stacks hands between returns for the whole sitting
      if (this.ruleset.csm) {
        this.csmPenHands += res.deepPenWins;
        this.deps.announce(`Deep Pen stacks the machine — ${this.csmPenHands} extra hand${this.csmPenHands === 1 ? "" : "s"} between returns.`);
      } else {
        this.shoe.deepen?.(res.deepPenWins / 100);
        this.deps.announce(`Deep Pen deepens the session — the cut card slides ${res.deepPenWins}% deeper and stays.`);
      }
    }
    this.deps.port.setBankroll(this.deps.bankrollProvider());
    // a new shoe: hold busy through the ritual — the state hole (idle during the ceremony)
    // let Deal presses spawn concurrent rounds mid-animation (the unplayable second hand)
    if (this.shoe.needsShuffle() || this.tableDirty || this.placardRebuild) {
      await this.refreshShoe(); // the swap + the ceremony (or the machine's intro) live in refreshShoe now (ruled 2026-11-07)
      return;
    }
    this.state = "idle";
    this.deps.controls.setMode("idle");
    if (this.rewindIntent) {
      // a press that landed during the settle animations outlived every gate — the bet door answers it now, never the next round
      this.rewindIntent = false;
      if (this.anchor) void this.resumeRewind();
    }
  }

  /** The cut ceremony: the arcs, the player's cut, the pen card home — the bar opens on cut and closes on busy. (A dirty table stages in refreshShoe now — ruled 2026-11-07.) */
  private async runCutCeremony(): Promise<void> {
    this.cutRunning = true;
    this.deps.controls.setMode("cut");
    try {
      const at = await this.deps.port.cutFlow(this.shoe.total);
      this.shoe.shuffle();
      this.shoe.cut(at);
      this.deps.onShoePrepared?.(this.shoe); // the studio's mount: the shoe is whole and pos is 0 exactly now
      this.cutAnnounced = false;
      // the fresh shoe's own burn: the top card leaves unseen and uncounted, right here at the cut — the first deal owes only the hand's (ruled 2026-10-30)
      if (this.ruleset.burn && this.shoe.dealtCount() === 0) {
        this.shoe.deal();
        await this.deps.port.burnCard();
      }
      // the shoe's truth at the ceremony's close: the starting RC/TC lands while the player still sets the bet (ruled 2026-11-02)
      this.deps.port.updateCounts(this.shoe.count.runningCount(), this.shoe.count.trueCount(), this.shoe.dealtCount(), this.shoe.cutIndex);
    } finally {
      // the controls always come back — a failed ceremony degrades to the standing cut, never a bricked table (ruled 2026-10-30)
      this.cutRunning = false;
      this.deps.controls.setMode("busy");
    }
  }

  /** The felt changed the table: idle applies the new shoe now (the ceremony); mid-round stages it for the next idle. */
  requestTableChange(): void {
    this.tableDirty = true;
    if (this.state === "idle") void this.refreshShoe();
  }

  /** Stage the boot shoe for its opening ceremony — the felt calls once at create (ruled 2026-10-30). */
  stageTableForBoot(): void {
    this.tableDirty = true;
  }

  /** The opening ceremony: the boot shoe becomes official only once it has been cut; resolves with the felt idle. */
  async runOpening(): Promise<void> {
    await this.refreshShoe();
  }

  /** Idle table refresh: the ceremony stages the new shoe, then the felt sits idle again. */
  private async refreshShoe(): Promise<void> {
    this.state = "busy";
    this.deps.controls.setMode("busy");
    if (this.anchor) this.deps.port.mulliganWindow?.(false, 0); // the shuffle is the window's death too — the shoe the anchor's cards would return to is gone
    this.anchor = undefined;
    this.rewindIntent = false;
    if (this.placardRebuild) {
      // a fired placard changed the shoe's construction (the Machine, Eight-Deck): a fresh shoe from the
      // effective ruleset — applied on the spot with a fresh setup, no furniture commit (the table didn't move, E22)
      this.recomputeRuleset();
      this.shoe = this.deps.makeShoe(this.ruleset);
      this.csmRounds = 0; // a fresh machine counts from zero
      this.placardRebuild = false;
    }
    if (this.tableDirty) {
      this.deps.onTableApplied?.(); // the staged table commits here — one state, one swap, never mid-round (ruled 2026-10-29)
      this.recomputeRuleset(); // the fresh base — the table change is a sitting boundary, the felt ended the placards before calling (E22)
      this.shoe = this.deps.makeShoe(this.ruleset); // the new shoe: constructor shuffles with the shared, advancing rng
      this.resetMachineRamp(); // a table change is a new sitting for the machine — the stacked Deep Pen dies with it (ruled 2026-11-10)
      this.tableDirty = false;
    }
    if (this.ruleset.csm) {
      await this.deps.port.csmIntro?.(); // the machine slides in — no cut card, nothing to cut (ruled 2026-11-07)
    } else {
      await this.runCutCeremony();
    }
    this.state = "idle";
    this.deps.controls.setMode("idle");
    this.deps.announce("The shoe is fresh — place your bet and deal.", { important: true });
    if (this.dealQueued) {
      this.dealQueued = false; // a Deal pressed during the swap fires the moment it lands
      void this.startRound();
    }
  }

  /** The event sink: every event phrases itself, paces, and updates the counts. */
  private async drain(): Promise<void> {
    if (this.draining) return;
    this.draining = true;
    try {
      while (this.queue.length > 0) {
        const item = this.queue.shift();
        if (!item) break;
        // a run of side-bet settles resolves on one beat: two losing ears never make the player wait twice (ruled 2026-11-10)
        if (item.e.kind === "sidebet-settled") {
          const run: SettledItem[] = [item as SettledItem];
          for (;;) {
            const next = this.queue[0];
            if (!next || next.e.kind !== "sidebet-settled") break;
            run.push(this.queue.shift() as SettledItem);
          }
          if (run.length === 1) {
            await this.apply(item.e, item.at, item.dealt, item.rc, item.tc, item.cutAt);
            continue;
          }
          await Promise.all(run.map((r) => this.apply(r.e, r.at, r.dealt, r.rc, r.tc, r.cutAt)));
          continue;
        }
        if (item.e.kind !== "line-settled") {
          await this.apply(item.e, item.at, item.dealt, item.rc, item.tc, item.cutAt);
          continue;
        }
        // a run of settlements pays in one beat: the split hands land together, narrated as one line (ruled 2026-10-29)
        const run: SettledItem[] = [item as SettledItem];
        for (;;) {
          const next = this.queue[0];
          if (!next || next.e.kind !== "line-settled") break;
          run.push(this.queue.shift() as SettledItem);
        }
        if (run.length === 1) {
          await this.apply(item.e, item.at, item.dealt, item.rc, item.tc, item.cutAt);
          continue;
        }
        this.deps.announce(splitSettlePhrase(run.map((r) => r.e)), { important: true });
        await Promise.all(run.map((r) => this.deps.port.settleLine(r.e.line, r.e.outcome, r.e.net, r.e.bonus, r.e.promo)));
      }
    } finally {
      this.draining = false;
      const rs = this.idleResolvers;
      this.idleResolvers = [];
      for (const r of rs) r();
    }
  }

  /** Resolves once the pump has applied every queued event. */
  private pumpIdle(): Promise<void> {
    if (!this.draining && this.queue.length === 0) return Promise.resolve();
    return new Promise((resolve) => this.idleResolvers.push(resolve));
  }

  /** Apply one event: phrase it, animate it, keep the counts honest — and voice the surfacing cut at its own instant. */
  private async apply(e: RoundEvent, at: number, dealt: number, rc: number, tc: number, cutAt: number): Promise<void> {
    if (!this.cutAnnounced && dealt >= cutAt) {
      this.cutAnnounced = true;
      this.deps.announce("The cut card is out — last hand of the shoe.", { important: true });
    }
    this.announceEvent(e);
    if (e.kind === "round-end") {
      if (!this.heat?.has("pamphlet")) this.deps.announce(countPhrase(rc, tc)); // the pamphlet's law (E22): the covered count never speaks
      for (const line of stakeRecapPhrases(this.deps.standingStake?.() ?? { main: 0, mainPromos: [], sides: [0, 0] })) {
        this.deps.announce(line); // step 0: what already stands, spoken after the count (the bet workflow, ruled 2026-11-12)
      }
    }
    switch (e.kind) {
      case "round-start":
        break;
      case "burn":
        await this.deps.port.burnCard();
        this.deps.port.updateCounts(rc, tc, dealt, cutAt);
        break;
      case "card":
        await this.deps.port.dealCard(e.to, e.line, e.role, e.card);
        if (this.ruleset.csm && e.card !== undefined) this.shoe?.discard(e.card); // the dealt card stages for the machine's next refill (ruled 2026-11-07)
        this.deps.port.updateCounts(rc, tc, dealt, cutAt);
        break;
      case "hole-revealed":
        await this.deps.port.revealHole(e.card);
        this.deps.port.updateCounts(rc, tc, dealt, cutAt);
        break;
      case "line-created":
        this.hands = Math.max(this.hands, e.line + 1);
        await this.deps.port.createLine(this.hands, e.line, e.from);
        break;
      case "line-settled":
        await this.deps.port.settleLine(e.line, e.outcome, e.net, e.bonus, e.promo);
        break;
      case "insurance-settled":
        await this.deps.port.insuranceSettled(e.won, e.payout);
        break;
      case "sidebet-settled": {
        // the spot rides the door's own ear tag, the event's index as the fallback — never a bet-id lookup (the lone-ear loss, ruled 2026-11-06)
        const w = this.staked[e.index];
        const spot = w?.spot ?? Math.max(0, e.index);
        await this.deps.port.sideBetSettled?.(spot, e.bet, e.tier, e.won, e.net); // awaited — the round-end sweep may not race a landing mint to the ear (ruled 2026-11-07)
        break;
      }
      case "dealer-busted":
        this.deps.port.dealerBusted(e.total);
        break;
      case "player-twenty-one":
        await this.deps.port.playerTwentyOne(e.line);
        break;
      case "made-hand":
        this.deps.port.madeHand?.(e.line, e.total);
        break;
      case "dealer-blackjack":
        await this.deps.port.dealerBlackjack(e.card);
        break;
      case "peek":
        await this.deps.port.peek();
        break;
      case "peek-clean":
        this.deps.port.peekClean();
        break;
      case "insurance-offered":
        this.deps.port.insuranceOffered();
        break;
      case "decision":
        this.deps.port.decision(e.action);
        break;
      case "insurance-declined":
        this.deps.port.insuranceDeclined();
        break;
      case "insurance-taken":
        await this.deps.port.insuranceTaken(e.amount, e.evenMoney);
        break;
      case "collection":
        await this.deps.port.collection?.(e.amount); // the money layer books the house's take (E22)
        break;
      case "sight":
        this.deps.port.sight?.(e.what, e.card); // the private knowledge surface — the count already quantified on sight (E6b)
        break;
      case "rewind": {
        if (this.resumePending) {
          this.resumePending = false; // the resume's manifest already flew before the re-entry — the restore's own event skips
          break;
        }
        // the manifest: the window's deals between the anchor's cursor and this rewind — the felt flies them home (the rework)
        const manifest = this.eventLog.slice(e.cursor, at).filter((x) => x.kind === "card" || x.kind === "hole-revealed");
        this.hands = Math.max(1, (this.anchor ? tableOfCheckpoint(this.anchor) : this.table).handCount); // the band rewinds with the rewind — the truth itself never resets here: eventHook already folded it, and a lagging pump reset would clobber the newer fold (fixed 2026-12-29)
        await this.deps.port.rewound?.({
          line: e.line,
          manifest,
          stakes: e.stakes,
          insurance: e.insurance,
          table: this.anchor ? tableOfCheckpoint(this.anchor) : undefined,
        });
        break;
      }
      case "mulligan-window":
        this.deps.port.mulliganWindow?.(e.open, e.line); // the button lives and seats by the anchor line (the rework)
        break;
      case "prediction-swap":
        this.deps.port.predictionSwap?.(e.from, e.to); // Perfect Prediction's hole swap — the felt teaches it only through Peek (E6b)
        break;
      case "round-end": {
        await this.deps.port.endRound();
        if (this.ruleset.csm) {
          this.csmRounds += 1;
          const machine = this.ruleset.csm;
          if (this.csmRounds >= machine.refillEvery + this.csmPenHands || (this.shoe?.remaining() ?? 999) < 15) {
            this.csmRounds = 0;
            this.shoe?.recycleDiscards(); // the operator's cadence — or the machine ran dry under a long Deep Pen window (ruled 2026-11-07)
            await this.deps.port.csmRefill?.();
            this.deps.announce("The machine swallows the discards — the count starts fresh.", { important: true });
            this.deps.port.updateCounts(this.shoe.count.runningCount(), this.shoe.count.trueCount(), this.shoe.dealtCount(), this.shoe.cutIndex); // the fresh count lands NOW, not at the next hand (ruled 2026-11-10)
          }
        }
        break;
      }
    }
  }

  /** The stake for this round: the wager door's answer, or the fixed unit bet. */
  private resolveStake(): number {
    const viaDoor = this.deps.wager ? this.deps.wager() : this.deps.betUnits;
    return viaDoor ?? 0;
  }

  /** The fold's fidelity check: the folded table must equal the engine's checkpoint at the commit — a drift here means the model lies (the census logs it, the battery asserts it). */
  private checkpointFidelity(cp: RewindCheckpoint): void {
    const diffs = diffTable(this.table, tableOfCheckpoint(cp));
    if (diffs.length > 0) this.fidelityLog.push(diffs.join("; "));
  }

  /** Phrase one event through the a11y map — speech and captions, one string. */
  private announceEvent(e: RoundEvent): void {
    this.deps.announce(phraseFor(e), { important: IMPORTANT_EVENTS.has(e.kind) });
  }
}