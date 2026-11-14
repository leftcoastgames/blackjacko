/**
 * The campaign ladder (erratum E16, the five levels plus Corey's sandbox):
 * each entry's table, roster, stakes, buy-in, and win threshold — pure data
 * the felt and the progression read. The website build plays the sandbox.
 */
import type { SideBetId } from "../core/sidebets.ts";
import { COREYS_DEFAULT, type TableConfig } from "../ui/table/table.ts";

/** The felt's levels — the sandbox (Corey's Table) plus the campaign's five (E16). */
export type LevelId = "sandbox" | "tutorial" | "one" | "two" | "three" | "bonus";

/** One level's full shape: the table, the roster, the stakes, the money, the room. */
export interface LevelDef {
  id: LevelId;
  name: string;
  /** the table's shape over the defaults — decks, pen, rules, pays (E16's columns) */
  table: Partial<TableConfig>;
  /** the two ear picks — the level's roster (E16); absent ears stand empty */
  sideA?: SideBetId;
  sideB?: SideBetId;
  min: number;
  max: number;
  /** the side bets' own stakes — the ruled per-level line (ruled 2026-11-13) */
  sideMin: number;
  sideMax: number;
  /** the session's opening rack (E16's buy-in) */
  buyIn: number;
  /** winnings above the buy-in that end the level (E16) — undefined: it never ends */
  winningsToWin?: number;
  /** the soundscape room the level plays — the escalation ladder's index */
  room: number;
}

/** The ladder in play order — the sandbox first, then E16's five, the Bonus the terminus. */
export const LEVEL_ORDER: readonly LevelId[] = ["sandbox", "tutorial", "one", "two", "three", "bonus"];

/** The ladder's data (E16's tables): stakes, buy-ins, win thresholds, rosters, rooms. */
export const LEVELS: Record<LevelId, LevelDef> = {
  sandbox: {
    id: "sandbox",
    name: "Corey's Table",
    table: {},
    sideA: "over13",
    sideB: "under13",
    min: COREYS_DEFAULT.min,
    max: COREYS_DEFAULT.max,
    sideMin: 1,
    sideMax: 25,
    buyIn: 200,
    room: 0,
  },
  tutorial: {
    id: "tutorial",
    name: "The Tutorial — one deck, dealt to completion",
    table: { decks: 1, pen: 1, s17: true, surrender: true }, // the learning table: late surrender practices the chart (ruled 2026-11-07)
    sideA: "over13",
    sideB: "under13",
    min: 1,
    max: 25,
    sideMin: 1,
    sideMax: 25,
    buyIn: 75,
    winningsToWin: 40,
    room: 0,
  },
  one: {
    id: "one",
    name: "Level 1 — two decks, half the shoe",
    table: { decks: 2, pen: 0.5, s17: true },
    sideA: "perfect-pairs",
    sideB: "royal-match",
    min: 5,
    max: 100,
    sideMin: 1,
    sideMax: 50,
    buyIn: 500,
    winningsToWin: 200,
    room: 0,
  },
  two: {
    id: "two",
    name: "Level 2 — six decks, H17",
    table: { decks: 6, pen: 0.75, s17: false },
    sideA: "lucky-ladies",
    sideB: "buster",
    min: 25,
    max: 500,
    sideMin: 25,
    sideMax: 75,
    buyIn: 2000,
    winningsToWin: 1500,
    room: 1,
  },
  three: {
    id: "three",
    name: "Level 3 — the machine",
    table: { decks: 6, pen: 0.75, s17: false, csm: { decks: 4, refillEvery: 3 }, bjPayout: 1.2 },
    sideA: "lucky-lucky",
    sideB: "twenty-one-plus-three",
    min: 50,
    max: 1000,
    sideMin: 25,
    sideMax: 100,
    buyIn: 5000,
    winningsToWin: 6000,
    room: 2,
  },
  bonus: {
    id: "bonus",
    name: "The Bonus — eight Spanish decks, redoubling",
    table: { game: "sp21", decks: 8, pen: 0.75, s17: false, sp21Redoubles: true },
    sideA: "match-the-dealer",
    sideB: "buster",
    min: 100,
    max: 2000,
    sideMin: 25,
    sideMax: 100,
    buyIn: 8000,
    winningsToWin: 12500,
    room: 3,
  },
};

/** The level's full table config — the shape merged over Corey's defaults, stakes and picks folded in. */
export function tableOf(level: LevelDef): TableConfig {
  return { ...COREYS_DEFAULT, ...level.table, min: level.min, max: level.max, sideMin: level.sideMin, sideMax: level.sideMax, sideA: level.sideA, sideB: level.sideB };
}