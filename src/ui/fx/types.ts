/**
 * The FX vocabulary — the event types the game emits, the categories the debug
 * menu groups by, and the one shape every effect definition takes. Pure types
 * and constants: no engine code, no DOM, so tests can build registries headless.
 */
import type Phaser from "phaser";
import type { LineOutcome } from "../../core/resolver.ts";
import type { Sp21Bonus } from "../../core/hand.ts";
import type { Action } from "../../core/strategy/view.ts";
import type { SideBetId } from "../../core/sidebets.ts";
import type { HeatEffectId, HeatTier } from "../../core/heat.ts";
import type { TableLayout } from "../../layout/table.ts";
import type { Deck } from "../decks/deck.ts";

/** One live-table moment, tapped from the render port and routed to effects. */
export type FxEvent =
  | { type: "deal-start"; dest: "player" | "dealer"; line: number; role: "initial" | "hit" | "rehit" | "double" | "up" | "hole"; card?: number }
  | { type: "deal"; dest: "player" | "dealer"; line: number; role: "initial" | "hit" | "rehit" | "double" | "up" | "hole"; card?: number }
  | { type: "peek" }
  | { type: "peek-clean" }
  | { type: "insurance-offer" }
  | { type: "insurance-taken"; amount: number }
  | { type: "action"; action: Action }
  | { type: "hole-revealed"; card: number }
  | { type: "line-created"; hands: number; line: number; from: number; pair?: [number, number] }
  | { type: "settle"; line: number; outcome: LineOutcome; dealerBust: boolean; insuranceWon?: boolean; evenMoney?: boolean; bonus?: Sp21Bonus }
  | { type: "insurance"; won: boolean; amount: number }
  | { type: "dealer-busted"; total: number }
  | { type: "player-21"; line: number }
  | { type: "made-hand"; line: number; total: number }
  | { type: "dealer-bj" }
  | { type: "shuffle-start" }
  | { type: "burn" }
  | { type: "round-start" }
  | { type: "round-end" }
  | { type: "shuffle" }
  | { type: "counts"; rc: number; tc: number; dealt: number; cutAt: number }
  | { type: "bankroll"; units: number; prev: number }
  | { type: "sidebet"; bet: SideBetId; tier: string; won: boolean; spot: number }
  | { type: "promo"; phase: "wagered" | "won" | "lost" | "expired"; family: string }
  | { type: "heat-placard"; effect: HeatEffectId; name: string; line: string; tier: HeatTier };

/** The effect families the menu and catalog group by. */
export type FxCategory = "cards" | "settle" | "chips" | "tension" | "promo" | "sidebets" | "heat";

/** The sound families the menu groups by. */
export type SfxCategory =
  | "cards"
  | "chips"
  | "actions"
  | "dealer"
  | "resolution"
  | "tension"
  | "spanish21"
  | "sidebets"
  | "promo"
  | "ui"
  | "heat";

/** Live-wired moments a definition reacts to; "manual" means debug-trigger only. */
export type FxTrigger = FxEvent["type"] | "manual";

/** One effect: registered once, triggered from live events or the debug menu. */
export interface FxDef {
  /** stable id — the catalog, menu, and persistence all key on it */
  id: string;
  /** human label in the debug menu */
  label: string;
  /** menu grouping */
  category: FxCategory;
  /** one-line description for the catalog and the menu tooltip */
  desc: string;
  /** on at boot unless the operator says otherwise */
  defaultEnabled: boolean;
  /** events this effect rides when wired into the live game */
  events: FxTrigger[];
  /** the side bets this motif serves — the director routes sidebet events by it (undefined: not bet-specific) */
  sideBets?: SideBetId[];
  /** play the effect; e is the live payload, absent in debug/demo mode */
  play: (ctx: FxContext, e?: FxEvent) => void;
  /** ambient effects implement stop for toggles and the panic button */
  stop?: (ctx: FxContext) => void;
}

/** The objects an effect may reap through the context. */
export type FxObject =
  | Phaser.GameObjects.Image
  | Phaser.GameObjects.Text
  | Phaser.GameObjects.Graphics
  | Phaser.GameObjects.Rectangle
  | Phaser.GameObjects.Particles.ParticleEmitter;

/** The scene surface every effect receives: the table, demo factories, cleanup. */
export interface FxContext {
  /** the live scene — kit creators and tweens hang off it */
  scene: Phaser.Scene;
  /** the current table layout — effects never cache geometry */
  layout: () => TableLayout;
  /** the deck for demo card sprites */
  deck: () => Deck;
  /** spawn a demo card at the pit's center (returns the kit-registered image) */
  demoCard: (card?: number) => Phaser.GameObjects.Image;
  /** spawn a demo chip stack at the bet spot (returns the chip images) */
  demoChips: (n?: number) => Phaser.GameObjects.Image[];
  /** the live sprites of one player line, oldest first */
  lineSprites: (line: number) => Phaser.GameObjects.Image[];
  /** the live dealer sprites: hole, up, then hits */
  dealerSprites: () => Phaser.GameObjects.Image[];
  /** register a transient object for the panic sweep under its kit id; ttl defaults to the sweep deadline, Infinity opts out (ambient-owned) */
  transient: (obj: FxObject, id?: string, ttl?: number) => string;
  /** destroy a kit object after ms, unregistering it from the shell */
  reap: (obj: { destroy(): void }, id: string, ms: number) => void;
  /** the FX band's depth baseline for particles and stamps */
  layer: number;
  /** the sound director — effects fire their paired recipes through it */
  sfx: SfxDirectorLike;
  /** the running win/loss streak (live state; negative for losing) */
  streak: () => number;
  /** camera shake through the intensity budget (smaller shakes coalesce) */
  shake: (intensity: number, ms: number) => void;
  /** true when the renderer is WebGL — camera filters no-op on canvas */
  webgl: () => boolean;
}

/** The sound surface effects are allowed to touch: play by recipe id. */
export interface SfxDirectorLike {
  /** play one registered recipe by id (no-op when muted or unknown) */
  play: (id: string) => void;
}
