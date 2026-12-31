/**
 * The felt census battery — every mulligan edge case, checked programmatically:
 * each scenario drives the real driver through a rewind site (the split's
 * included), and the table's three witnesses must agree — the fold against
 * every checkpoint (the fidelity log), the felt's ledger against the truth
 * at every idle, and the census diffs empty.
 */
import { describe, it, expect, vi } from "vitest";
import { CommandBus } from "../src/ui/input/bus.ts";
import { RoundDriver, type DriverShoe, type RenderPort } from "../src/ui/round/driver.ts";
import { blackjackRuleset, type Ruleset } from "../src/core/rules.ts";
import type { Action, PlayerView } from "../src/core/strategy/view.ts";
import type { PromoChip } from "../src/core/promos.ts";
import { type TableModel, emptyTable, modelBeginRound, modelDeal, modelReveal, modelUnreveal, modelSplit, modelSweep, rewindDiscardModel, restoreModel, diffTable } from "../src/ui/round/table-model.ts";

const ruleset: Ruleset = blackjackRuleset({ decks: 1 });

/** A shoe with a scripted queue — full determinism for every flow. */
class FakeShoe implements DriverShoe {
  private queue: number[];
  private dealtN = 0;
  needsShuffleFlag = false;
  readonly total: number;
  cutIndex: number;
  cuts: number[] = [];
  get cards(): readonly number[] {
    return this.queue;
  }
  count = {
    runningCount: () => 0,
    decksRemaining: () => 1,
    cardsSeen: () => 0,
    trueCount: () => 0,
    rawTrueCount: () => 0,
    expose: () => {},
    knownRemoval: () => {},
    recycle: () => {},
    reset: () => {},
  };

  constructor(cards: number[]) {
    this.queue = [...cards];
    this.total = cards.length;
    this.cutIndex = cards.length + 1; // the default shoe never auto-ends
  }

  cut(at: number): void {
    const c = Math.round(Math.min(0.9, Math.max(0.1, at / this.total)) * this.total);
    this.cuts.push(c);
    for (let i = 0; i < c; i++) this.queue.push(this.queue.shift() as number);
  }

  deal(): number {
    const card = this.queue.shift();
    this.dealtN += 1;
    return card as number;
  }

  remaining(): number {
    return this.queue.length;
  }

  dealtCount(): number {
    return this.dealtN;
  }

  needsShuffle(): boolean {
    return this.needsShuffleFlag;
  }

  shuffle(): void {
    this.queue = [...this.queue].reverse();
  }

  discard(_card: number): void {}

  /** CSM only: the refill — everything rejoins unknown; the battery never runs a machine. */
  recycleDiscards(): void {}

  /** Re-live discarded cards — the bet-door rewind's tray inversion; the battery's shoe keeps every card in the queue. */
  reclaim(_cards: readonly number[]): void {}
}

/** The script's answers, one per prompt; the last entry repeats. */
class ScriptStrategy {
  private script: Action[];
  insurancePrompts = 0;
  insuranceResponse = false;
  onPrompt?: (mode: "play" | "insurance", view?: PlayerView) => void;

  constructor(script: Action[]) {
    this.script = [...script];
  }

  async play(view: PlayerView): Promise<Action> {
    this.onPrompt?.("play", view);
    return this.script.length > 1 ? (this.script.shift() as Action) : this.script[0];
  }

  async insurance(): Promise<boolean> {
    this.insurancePrompts++;
    this.onPrompt?.("insurance");
    return this.insuranceResponse;
  }
}

/** The ledger port: every render call mirrors its table-model transition — the same mapping the real renderer performs at its sprite sites. */
function ledgerPort(log: string[], ledger: { model: TableModel }): RenderPort {
  return {
    beginRound: () => {
      log.push("begin");
      ledger.model = modelBeginRound(ledger.model);
    },
    dealCard: (dest, line, role, card) => {
      log.push(`card ${dest} ${role} L${line}`);
      ledger.model = modelDeal(ledger.model, dest, line, role, card ?? -1);
      return Promise.resolve();
    },
    revealHole: (card) => {
      log.push(`reveal ${card}`);
      ledger.model = modelReveal(ledger.model, card);
      return Promise.resolve();
    },
    createLine: (_hands, line, from) => {
      log.push("line");
      ledger.model = modelSplit(ledger.model, line, from);
      return Promise.resolve();
    },
    settleLine: (line, outcome, net) => {
      log.push(`settle L${line} ${outcome} net ${net}`);
      return Promise.resolve();
    },
    insuranceSettled: () => {},
    insuranceTaken: () => {},
    dealerBusted: () => {},
    peek: () => {},
    peekClean: () => {},
    insuranceOffered: () => {},
    insuranceDeclined: () => {},
    decision: (action) => log.push(`decision ${action}`),
    refundStagedBets: () => {
      log.push("refund staged");
    },
    playerTwentyOne: () => {},
    dealerBlackjack: () => {},
    endRound: () => {
      log.push("end");
      ledger.model = modelSweep(ledger.model);
      return Promise.resolve();
    },
    burnCard: () => Promise.resolve(),
    updateCounts: () => {},
    setBankroll: () => {},
    cutFlow: (cards: number) => Promise.resolve(Math.floor(cards / 2)),
    reconstructFlow: (cards: number) => Promise.resolve(Math.floor(cards / 2)),
    relayout: () => {},
    mulliganWindow: (open, line) => log.push(`mulligan-window ${open ? "open" : "close"} L${line}`),
    rewound: (state) => {
      log.push(`rewound L${state.line} cards ${state.manifest.length}${state.table ? " with table" : ""}`);
      ledger.model = rewindDiscardModel(ledger.model, state.manifest);
      ledger.model = modelUnreveal(ledger.model); // the felt's handler un-reveals between the flights and the restore
      if (state.table) ledger.model = restoreModel(ledger.model, state.table);
      return Promise.resolve();
    },
  };
}

/** Build the battery's table: bus, script strategy, driver, and the ledger port — the census's whole stage. */
function build(script: Action[], cards: number[], linePromos: PromoChip[] = [], insuranceResponse = false) {
  const bus = new CommandBus();
  const log: string[] = [];
  const ledger = { model: emptyTable() };
  const port = ledgerPort(log, ledger);
  const controls = { modes: [] as string[], setMode(mode: string): void { this.modes.push(mode); } };
  const strategy = new ScriptStrategy(script);
  strategy.insuranceResponse = insuranceResponse;
  const shoe = new FakeShoe(cards);
  const spoken: string[] = [];
  const driver = new RoundDriver({
    bus,
    strategy,
    port,
    controls,
    announce: (text) => spoken.push(text),
    ruleset,
    rulesetOf: () => ruleset,
    makeShoe: () => shoe,
    bankrollProvider: () => 200,
    betUnits: 1,
    promos: linePromos.length > 0 ? () => ({ lines: [linePromos], field: [], lostLastHand: false }) : undefined,
  });
  strategy.onPrompt = (mode, view) => driver.promptGate(mode, view ? { double: view.canDouble, split: view.canSplit, surrender: view.canSurrender, rescue: view.canRescue } : undefined);
  return { bus, driver, log, ledger, controls, spoken, strategy, shoe };
}

/** Wait until the predicate holds. */
async function until(pred: () => boolean): Promise<void> {
  await vi.waitFor(() => {
    if (!pred()) throw new Error("not yet");
  });
}

const S = (rank: number): number => rank * 4; // a spade of the rank index
const MULL = [{ id: "mulligan-2" as const, denom: 25 }]; // Mulligan II — two uses, the chained scenarios' chip

/** The census verdict at an idle: the truth against the felt's ledger, and the fold's own fidelity — every witness must agree. */
function assertCensus(t: ReturnType<typeof build>): void {
  expect(t.driver.fidelityLog).toEqual([]); // the fold never drifted from a checkpoint
  const truth = t.driver.tableTruth();
  const diffs = diffTable(truth, t.ledger.model);
  if (diffs.length > 0) console.log("[census] diffs:", JSON.stringify(diffs), "truth:", JSON.stringify(truth), "ledger:", JSON.stringify(t.ledger.model), "log:", JSON.stringify(t.log), "modes:", JSON.stringify(t.controls.modes));
  expect(diffs.length, diffs.join("; ") || "the census is green").toBe(0); // the felt shows exactly what the resolver shows
}

describe("the felt census — every mulligan edge, checked programmatically", () => {
  it("the main-line rewind: hit, M at the next decision, the anchor restored", async () => {
    const t = build(["H", "M", "S"], [S(4), S(5), S(2), S(6), S(4), S(5), S(2), S(6)], MULL);
    t.bus.emit({ kind: "deal" });
    await until(() => t.controls.modes.at(-1) === "idle");
    assertCensus(t);
    expect(t.log.filter((l) => l === "begin")).toHaveLength(1); // the replay never dealt a fresh hand
  });

  it("the split rewind at the split decision — the moved card walks back to its lane", async () => {
    // p1 and p2 are both eights: the split fires, line 1 draws, M rewinds to the pre-split anchor
    const t = build(["P", "M", "S"], [S(8), S(5), S(8), S(6), S(7), S(2), S(3), S(4), S(5), S(6)], MULL);
    t.bus.emit({ kind: "deal" });
    await until(() => t.controls.modes.at(-1) === "idle");
    assertCensus(t);
    expect(t.log).toContain("line"); // the split ran
    expect(t.log.filter((l) => l.startsWith("rewound")).join(" "), JSON.stringify(t.log)).toContain("with table"); // the rewind carried the pre-split anchor's table
  });

  it("the split rewind at line 1's decision — the two-lane anchor restored lane for lane", async () => {
    // split, line 1 hits, M at line 1's next decision — the anchor holds both lanes' cards
    const t = build(["P", "H", "M", "S"], [S(8), S(5), S(8), S(6), S(3), S(2), S(4), S(5), S(6), S(7)], MULL);
    t.bus.emit({ kind: "deal" });
    await until(() => t.controls.modes.at(-1) === "idle");
    assertCensus(t);
    const r = t.log.filter((l) => l.startsWith("rewound"));
    expect(r.length).toBeGreaterThanOrEqual(1);
  });

  it("the bet-door rewind after a split — a swept table re-seats wholly from the tray", async () => {
    const t = build(["P", "S"], [S(8), S(5), S(8), S(6), S(7), S(2), S(3), S(4), S(5), S(6)], MULL);
    t.bus.emit({ kind: "deal" });
    await until(() => t.controls.modes.at(-1) === "idle");
    t.bus.emit({ kind: "mulligan" }); // the bet-door press — the swept table restores from the tray
    await until(() => t.controls.modes.filter((m) => m === "busy").length >= 2);
    await until(() => t.controls.modes.at(-1) === "idle");
    assertCensus(t);
    expect(t.log).toContain("refund staged");
  });

  it("the double's post-decision rewind — the doubled anchor restored", async () => {
    // soft 19 v six: the double draws, M at the post-double decision rewinds to the doubled anchor
    const t = build(["D", "M", "S"], [S(1), S(5), S(9), S(6), S(3), S(2), S(4), S(5), S(6), S(7)], MULL);
    t.bus.emit({ kind: "deal" });
    await until(() => t.controls.modes.at(-1) === "idle");
    assertCensus(t);
  });

  it("the insurance anchor's rewind — the hedge's decision re-asks", async () => {
    // dealer ace up: the insurance take cuts the checkpoint; the M press rewinds to it
    const t = build(["H", "M", "S"], [S(4), S(0), S(5), S(9), S(2), S(6), S(7), S(3)], MULL, true);
    t.bus.emit({ kind: "deal" });
    await until(() => t.controls.modes.at(-1) === "idle");
    assertCensus(t);
  });

  it("chained rewinds — two uses, two anchors, the census holds through both", async () => {
    const t = build(["H", "M", "H", "M", "S"], [S(4), S(5), S(2), S(6), S(4), S(5), S(2), S(6), S(7), S(3)], MULL);
    t.bus.emit({ kind: "deal" });
    await until(() => t.controls.modes.at(-1) === "idle");
    assertCensus(t);
    expect(t.log.filter((l) => l.startsWith("rewound")).length).toBeGreaterThanOrEqual(2);
  });

  it("a plain round without a mulligan — the census is green at the settle", async () => {
    const t = build(["S"], [S(9), S(5), S(8), S(5), S(2), S(6), S(7), S(3)]);
    t.bus.emit({ kind: "deal" });
    await until(() => t.controls.modes.at(-1) === "idle");
    assertCensus(t);
  });
});
