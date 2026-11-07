/**
 * The table configuration — Corey's switchable sandbox (ruled 2026-10-29): game,
 * decks, dealer rule, DAS/RSA/LS, pen, stakes — live between shoes, persisted,
 * and consumed by the felt, the driver, and the options tab.
 */
import { blackjackRuleset, spanish21Ruleset, type Ruleset } from "../../core/rules.ts";
import type { SideBetId } from "../../core/sidebets.ts";

export type GameKind = "bj" | "sp21";

/** The live table: every field the felt, the driver, and the referee need to re-derive a shoe. */
export interface TableConfig {
  game: GameKind;
  decks: 1 | 2 | 6 | 8;
  s17: boolean;
  das: boolean;
  rsa: boolean;
  surrender: boolean;
  /** Spanish 21 only: redoubling allowed, up to three times (the WoO variable rule) */
  sp21Redoubles: boolean;
  /** Spanish 21 only: late surrender (on by default, the canonical law) */
  sp21Surrender: boolean;
  /** Spanish 21 only: double-down rescue (on by default, the canonical law) */
  sp21Rescue: boolean;
  /** burn cards: one face-down card at every shoe start and before every hand — unseen, uncounted */
  burn: boolean;
  /** the card deck's roster id — resolved through the Easy to Read override at every fresh shoe */
  deckId: string;
  /** fixed deals the chosen deck every shoe; random draws a fresh one per shoe (seed-derived) */
  deckMode: "fixed" | "random";
  /** Easy to Read Cards: the override rewrites the deck to the large-number sublist (ruled 2026-11-04) */
  easyToRead: boolean;
  /** the CSM: reshuffle before every round, no cut card (erratum E16's level 3) */
  freshShoe?: boolean;
  /** natural blackjack payout multiplier (1.5 = 3:2, 1.2 = 6:5 — erratum E16's level 3); absent is 3:2 */
  bjPayout?: number;
  /** the felt's two side-bet picks (erratum E21) — absent means the spots stand empty; the stakes live on the felt (ruled 2026-11-06) */
  sideA?: SideBetId;
  sideB?: SideBetId;
  /** the forced opening true count — low cards (or high cards, for negatives) leave the next shuffle, counted as seen */
  startTc: number;
  pen: number;
  min: number;
  max: number;
}

/** Corey's defaults: 1D S17 DAS RSA, no LS, 75% pen, $1–$25 (the felt's opening identity). */
export const COREYS_DEFAULT: TableConfig = {
  game: "bj",
  decks: 1,
  s17: true,
  das: true,
  rsa: true,
  surrender: false,
  sp21Redoubles: true,
  sp21Surrender: true,
  sp21Rescue: true,
  burn: false,
  deckId: "english",
  deckMode: "fixed",
  easyToRead: false,
  /** Corey's default roster: the Over/Under 13 pair (the website's ears, ruled 2026-11-06) */
  sideA: "over13",
  sideB: "under13",
  startTc: 0,
  pen: 0.75,
  min: 1,
  max: 25,
};

const TABLE_KEY = "numero.table";

/** Load the persisted table, merged over the defaults; absent or malformed, the defaults stand. */
export function loadTable(): TableConfig {
  try {
    const raw = localStorage.getItem(TABLE_KEY);
    if (raw === null) return { ...COREYS_DEFAULT };
    const stored = JSON.parse(raw) as Partial<TableConfig>;
    return { ...COREYS_DEFAULT, ...stored } as TableConfig;
  } catch {
    return { ...COREYS_DEFAULT };
  }
}

/** Persist the table — applied at the next shoe boundary by the felt. */
export function saveTable(cfg: TableConfig): void {
  try {
    localStorage.setItem(TABLE_KEY, JSON.stringify(cfg));
  } catch {
    // storage is a nicety, never a gate
  }
}

/** Derive the ruleset for a table config — the driver, the referee, and the Book all consume this one ruleset. */
export function rulesetOf(cfg: TableConfig): Ruleset {
  // the Spanish law is fixed (spec S10) except the variable rules: redoubling, late surrender, double-down rescue
  if (cfg.game === "sp21") {
    return spanish21Ruleset({
      decks: cfg.decks,
      s17: cfg.s17,
      pen: cfg.pen,
      redoubleMax: cfg.sp21Redoubles ? 3 : 0,
      surrender: cfg.sp21Surrender,
      rescue: cfg.sp21Rescue,
      burn: cfg.burn,
    });
  }
  return blackjackRuleset({
    decks: cfg.decks,
    s17: cfg.s17,
    das: cfg.das,
    rsa: cfg.rsa,
    surrender: cfg.surrender,
    pen: cfg.pen,
    burn: cfg.burn,
    freshShoe: cfg.freshShoe ?? false,
    bjPayout: cfg.bjPayout ?? 1.5,
  });
}

/** The table's true card count — deck count times deck size (52, or 48 Spanish). */
export function cardCountOf(cfg: TableConfig): number {
  return cfg.decks * (cfg.game === "sp21" ? 48 : 52);
}

/** The marquee line for a table config — the felt's announcement and the tab's summary. */
export function describeTable(cfg: TableConfig): string {
  const game = cfg.game === "sp21" ? "Spanish 21" : "Blackjack";
  const dealer = cfg.s17 ? "S17" : "H17";
  return `${game}, ${cfg.decks} deck${cfg.decks > 1 ? "s" : ""}, ${dealer}, $${cfg.min}–$${cfg.max}`;
}