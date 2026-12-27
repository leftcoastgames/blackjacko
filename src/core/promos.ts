/**
 * The promo chip law: the ruled 12-chip roster (E6/E6a/E6b), the stacking
 * resolver (S5), and the drop economy's pure core (E21). A promo is a real
 * chip — face value at risk, the ability live only while staked.
 */

import { cardRankIdx, isTenValue } from "./card.ts";
import { tagTable } from "./count.ts";
import type { RngFn } from "./rng.ts";
import type { LineOutcome } from "./resolver.ts";
import type { Sp21Bonus } from "./hand.ts";

/** A card byte — the one-byte rankIdx×4+suit encoding (card.ts). */
type Card = number;

/** The rarity classes — S4's ~70/25/5 weights govern drops; E6's battery owns the final stamps. */
export type PromoTier = "common" | "uncommon" | "rare";

/** The ability families — the drop roll's keys; ranked abilities append their rank. */
export type PromoBase =
  | "hot-hand" | "airbag" | "mulligan" | "insurance-scam" | "perfect-prediction"
  | "martingales-ghost" | "push-power" | "deep-pen" | "peek" | "camouflage" | "psychic" | "tourist";

/** A concrete promo chip id — ranked abilities carry one id per rank. */
export type PromoId =
  | "hot-hand-1" | "hot-hand-2" | "hot-hand-3" | "airbag" | "mulligan-1" | "mulligan-2"
  | "insurance-scam-1" | "insurance-scam-2" | "insurance-scam-3" | "perfect-prediction"
  | "martingales-ghost" | "push-power" | "deep-pen" | "peek" | "camouflage" | "psychic" | "tourist";

/** A promo chip: face value at risk, the ability, and its stamped tier (S4). */
export interface PromoChip {
  denom: number;
  id: PromoId;
}

/** One roster entry: the effect's numeric payload rides `params` per family. */
export interface PromoDef {
  id: PromoId;
  base: PromoBase;
  name: string;
  tier: PromoTier;
  params: { lows?: number; uses?: number; oddsBonus?: number; penDelta?: number };
  /** The tooltip / SR line — what the chip does while staked. */
  describe: string;
  /** The CSM table's variant — replaces `describe` where the mechanic differs (Deep Pen's pen-vs-extra-hand law, 5d). */
  describeCsm?: string;
}

/** The settlement adjustments S5 combines for one line: numerics add across the field, states are any-wins. */
export interface SettleMods {
  /** Σ Insurance Scam odds bonuses from the whole field — the caller adds the base insurance odds. */
  insuranceOddsBonus: number;
  /** Σ +1 per staked Martingale's Ghost on this line, gated on the lost last hand (0 or n). */
  lineWinBonus: number;
  /** Any staked Push Power converts a push on this hand to a win. */
  pushWins: boolean;
  /** Σ staked Airbags on this line — on a loss the house takes these instead of the line's rest. */
  airbags: number;
}

const HILO = tagTable("hilo");

/** The ruled roster (E6) at the operator's feel-balanced rarity spec (ruled 2026-11-10) — the battery's stamp stays retracted with its flawed harness; a rebuilt battery may re-stamp one day. */
export const PROMOS: PromoDef[] = [
  // the tiers are the operator's feel calls (ruled 2026-11-10): Ghost and Push Power sit common behind their
  // conditions, the heat pair swapped (Camouflage's multi-round halving outvalues Tourist's loss-reset), Mulligan
  // climbed a tier each, Airbag climbed for its insurance-umbrella interplay. The Addendum-140 battery stamp is
  // RETRACTED: its harness measured a spammable stake-time burn, earliest-lows removal, a fresh shoe every
  // hand, and 3000×2 underpowered samples — the HH1-over-HH3 ordering it produced was noise.
  { id: "hot-hand-1", base: "hot-hand", name: "Hot Hand I", tier: "common", params: { lows: 3 }, describe: "Burns 3 low cards from the next twenty cards in the shoe." },
  { id: "hot-hand-2", base: "hot-hand", name: "Hot Hand II", tier: "uncommon", params: { lows: 5 }, describe: "Burns 5 low cards from the next twenty cards in the shoe." },
  { id: "hot-hand-3", base: "hot-hand", name: "Hot Hand III", tier: "rare", params: { lows: 8 }, describe: "Burns 8 low cards from the next twenty cards in the shoe." },
  { id: "airbag", base: "airbag", name: "Airbag", tier: "uncommon", params: {}, describe: "If you lose a hand with this chip in play, you will only lose this chip." },
  { id: "mulligan-1", base: "mulligan", name: "Mulligan I", tier: "uncommon", params: { uses: 1 }, describe: "While this chip is in play, you can retry any decision you made up to 1 time per hand." },
  { id: "mulligan-2", base: "mulligan", name: "Mulligan II", tier: "rare", params: { uses: 2 }, describe: "While this chip is in play, you can retry any decision you made up to 2 times per hand." },
  { id: "insurance-scam-1", base: "insurance-scam", name: "Insurance Scam I", tier: "common", params: { oddsBonus: 1 }, describe: "When this chip is part of an insurance bet, your insurance payout is increased by 1 bet size." },
  { id: "insurance-scam-2", base: "insurance-scam", name: "Insurance Scam II", tier: "uncommon", params: { oddsBonus: 2 }, describe: "When this chip is part of an insurance bet, your insurance payout is increased by 2 bet sizes." },
  { id: "insurance-scam-3", base: "insurance-scam", name: "Insurance Scam III", tier: "rare", params: { oddsBonus: 3 }, describe: "When this chip is part of an insurance bet, your insurance payout is increased by 3 bet sizes." },
  { id: "perfect-prediction", base: "perfect-prediction", name: "Perfect Prediction", tier: "uncommon", params: {}, describe: "While this chip is in play, the dealer's hole card is always a ten." },
  { id: "martingales-ghost", base: "martingales-ghost", name: "Martingale's Ghost", tier: "common", params: {}, describe: "If you play this chip after losing a hand and win, your payout is doubled." },
  { id: "push-power", base: "push-power", name: "Push Power", tier: "common", params: {}, describe: "While this chip is in play, pushes pay as a win." },
  { id: "deep-pen", base: "deep-pen", name: "Deep Pen", tier: "rare", params: { penDelta: 1 }, describe: "Every hand won with this chip increases shoe penetration by 1%.", describeCsm: "Every hand won with this chip adds one more hand of play in between CSM reshuffles." },
  { id: "peek", base: "peek", name: "Peek", tier: "rare", params: {}, describe: "While this chip is in play, you can see the hole card." },
  { id: "camouflage", base: "camouflage", name: "Camouflage", tier: "uncommon", params: {}, describe: "While this chip is in play, heat gains are halved." },
  { id: "psychic", base: "psychic", name: "Psychic", tier: "rare", params: {}, describe: "While this chip is in play, you can see the next card in the shoe." },
  { id: "tourist", base: "tourist", name: "Tourist", tier: "common", params: {}, describe: "If you lose this chip, your heat is reset." },
];

const BY_ID = new Map<string, PromoDef>(PROMOS.map((d) => [d.id, d]));

/** The chip's law in the player's voice — the CSM variant replaces the shoe's where one exists (5d). */
export const promoDescribe = (def: PromoDef, csm: boolean): string => (csm && def.describeCsm ? def.describeCsm : def.describe);

/** Each family's rank cap — a Rare roll on a two-rank family lands its top rank. */
const RANK_CAP: Partial<Record<PromoBase, number>> = { "hot-hand": 3, mulligan: 2, "insurance-scam": 3 };

/** The def a drop hands out: the rolled family at the rolled tier, capped at the family's top rank. */
export function promoFor(base: PromoBase, tier: PromoTier): PromoDef {
  const cap = RANK_CAP[base];
  if (!cap) return promoDef(base as PromoId);
  const rank = tier === "common" ? 1 : tier === "uncommon" ? Math.min(2, cap) : cap;
  return promoDef(`${base}-${rank}` as PromoId);
}

/** The def for a chip id — the roster is total over the id union. */
export function promoDef(id: PromoId): PromoDef {
  const def = BY_ID.get(id);
  if (!def) throw new Error(`no such promo: ${id}`);
  return def;
}

/** The drop tiers' weights (S4) — the battery may re-stamp tiers, never these. */
export const TIER_WEIGHTS: Record<PromoTier, number> = { common: 70, uncommon: 25, rare: 5 };

/** The ruled drop rates per bet (E21, re-rated 2026-11-10): main 1/8, side 1/4 — max one promo per bet; the buy-in drops none (its four ride guaranteed). */
export const DROP_RATES = { main: 1 / 8, side: 1 / 4 } as const;

/** The mint guarantee (ruled 2026-11-21): blackjacks and bonus pays land a promo guaranteed — a plain draw-to-21 rolls like any win. */
export function mintGuaranteeFor(outcome: LineOutcome, bonus: Sp21Bonus | undefined): boolean {
  return outcome === "blackjack" || outcome === "super-bonus" || bonus !== undefined;
}

/** The held-promo cap: drops auto-decline while six ride the rack (S4's overflow law). */
export const MAX_HELD_PROMOS = 6;

/** S4's diegetic overflow decline — spoken at the moment a promo roll is refused. */
export const OVERFLOW_LINE = 'The dealer slides you plain chips: "Rack\'s full, friend. Color up if you want the good ones."';

/** S4's diegetic holder reminder — spoken after five hands holding promos but staking none. */
export const FRAME_EM_LINE = "You gonna play those or frame 'em?";

/** The drop roll's family list — uniform over the ruled twelve. */
export const PROMO_BASES: PromoBase[] = [
  "hot-hand", "airbag", "mulligan", "insurance-scam", "perfect-prediction", "martingales-ghost",
  "push-power", "deep-pen", "peek", "camouflage", "psychic", "tourist",
];

/** Roll a tier by S4's weights against one rng draw. */
export function rollTier(rng: RngFn): PromoTier {
  const roll = rng() * 100;
  return roll < TIER_WEIGHTS.common ? "common" : roll < TIER_WEIGHTS.common + TIER_WEIGHTS.uncommon ? "uncommon" : "rare";
}

/** Roll a whole promo: a uniform family, then its tier (S4's order — rarity governs drops). */
export function rollPromo(rng: RngFn): PromoDef {
  const base = PROMO_BASES[Math.floor(rng() * PROMO_BASES.length)];
  return promoFor(base, rollTier(rng));
}

/** The drop economy's one gate (E21): the rate draw, the family, the tier — and the held cap's decline. The felt calls it at every payout mint; off consumes nothing. */
export function resolveDrop(
  rng: RngFn,
  rate: number,
  dropsOn: boolean,
  held: number,
): { chip: PromoDef | null; declined: boolean } {
  if (!dropsOn) return { chip: null, declined: false };
  const roll = rng();
  if (roll >= rate) return { chip: null, declined: false };
  const base = PROMO_BASES[Math.floor(rng() * PROMO_BASES.length)];
  const def = promoFor(base, rollTier(rng));
  if (held >= MAX_HELD_PROMOS) return { chip: null, declined: true }; // S4's overflow: the roll hit, the shelf is full — the plain chip pays
  return { chip: def, declined: false };
}

/** S5's settlement resolver: numerics add across the field, line-bound states stay home (E6b). */
export function settleModsFor(line: readonly PromoChip[], field: readonly PromoChip[], lostLastHand: boolean): SettleMods {
  let insuranceOddsBonus = 0;
  let pushWins = false;
  for (const chip of field) {
    const def = promoDef(chip.id);
    if (def.base === "insurance-scam") insuranceOddsBonus += def.params.oddsBonus ?? 0;
    if (def.base === "push-power") pushWins = true;
  }
  let lineWinBonus = 0;
  let airbags = 0;
  for (const chip of line) {
    const def = promoDef(chip.id);
    if (def.base === "martingales-ghost" && lostLastHand) lineWinBonus += 1;
    if (def.base === "airbag") airbags += 1;
  }
  return { insuranceOddsBonus, lineWinBonus, pushWins, airbags };
}

/** The hedge's rider fit (ruled 2026-11-13): every held Insurance Scam whose face seats, greedily — largest face first, equal faces to the higher odds bonus — so multiple scams ride one hedge and their effects stack additively (S5). */
export function fitScamRiders(amount: number, held: PromoChip[]): PromoChip[] {
  const order = held
    .filter((c) => promoDef(c.id).base === "insurance-scam")
    .sort((a, b) => b.denom - a.denom || (promoDef(b.id).params.oddsBonus ?? 0) - (promoDef(a.id).params.oddsBonus ?? 0));
  const seats: PromoChip[] = [];
  let remaining = Math.round(amount * 2) / 2;
  for (const chip of order) {
    if (chip.denom <= remaining) {
      seats.push(chip);
      remaining = Math.round((remaining - chip.denom) * 2) / 2;
    }
  }
  return seats;
}

/** Σ Mulligan uses on a line (stake-order additive — S5). */
export function mulliganUsesFor(line: readonly PromoChip[]): number {
  return line.reduce((sum, chip) => sum + (promoDef(chip.id).params.uses ?? 0), 0);
}

/** Σ low cards a line's staked Hot Hands burn from the next 20 (stake-order additive — S5). */
export function hotHandLows(stakes: PromoChip[]): number {
  return stakes.reduce((sum, chip) => sum + (promoDef(chip.id).params.lows ?? 0), 0);
}

/** Burn the `lows` lowest-tagged cards from the deal window (ties take the earliest) — the burn is seen and counted. */
export function hotHandBurn(window: Card[], lows: number): { burned: Card[]; kept: Card[] } {
  const burnIdx = window
    .map((c, i) => ({ i, tag: HILO[cardRankIdx(c)] }))
    .filter(({ tag }) => tag > 0)
    .sort((a, b) => a.tag - b.tag || a.i - b.i)
    .slice(0, Math.max(0, lows))
    .map(({ i }) => i)
    .sort((a, b) => a - b);
  const burnSet = new Set(burnIdx);
  return { burned: burnIdx.map((i) => window[i]), kept: window.filter((_, i) => !burnSet.has(i)) };
}

/** Perfect Prediction's swap class — Spanish tables narrow it to the face cards (S6's variant note). */
export function isPredictionTarget(card: Card, spanish: boolean): boolean {
  const rank = cardRankIdx(card);
  return spanish ? rank >= 10 && rank <= 12 : isTenValue(card);
}
