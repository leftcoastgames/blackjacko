/**
 * The effect library's front door — the six batches in menu order, one
 * register call. The director owns routing and state; this file owns nothing
 * but the order the debug menu and the catalog present the families in.
 */
import type { FxDef } from "../types.ts";
import type { EffectDirector } from "../director.ts";
import { CARD_EFFECTS } from "./cards.ts";
import { SETTLE_EFFECTS } from "./settle.ts";
import { SPANISH_EFFECTS } from "./spanish21.ts";
import { CHIP_EFFECTS } from "./chips.ts";
import { TENSION_EFFECTS } from "./tension.ts";
import { PROMO_EFFECTS } from "./promo.ts";
import { SIDEBET_EFFECTS } from "./sidebets.ts";
import { HEAT_FX } from "./heat.ts";

/** Every effect in the library, batches concatenated in menu order. */
export const ALL_EFFECTS: FxDef[] = [
  ...CARD_EFFECTS,
  ...SETTLE_EFFECTS,
  ...SPANISH_EFFECTS,
  ...CHIP_EFFECTS,
  ...TENSION_EFFECTS,
  ...PROMO_EFFECTS,
  ...SIDEBET_EFFECTS,
  ...HEAT_FX,
];

/** Register the whole library with the director — the felt scene's one call. */
export function registerAllEffects(director: EffectDirector): void {
  for (const def of ALL_EFFECTS) director.register(def);
}
