/**
 * The chip table's pure law: the ten denominations with their casino colors,
 * the minimal-breakdown (color-up) solver, the splittable-loss solver, and
 * money formatting — no engine, no DOM, shared by felt and tests alike.
 */

/** One denomination's identity: value in dollars, felt colors, face label. */
export interface DenomDef {
  value: number;
  name: string;
  /** the body fill as a #rrggbb string — canvas ink, not a Phaser number */
  body: string;
  /** the edge-spot ink — the band's alternating blocks */
  spot: string;
  /** the face's text and ring ink */
  ink: string;
  /** the darker rim used for strokes and the bottom bulge's shade */
  rim: string;
}

/** The house ladder, low to high: white through gold (the user's ten). */
export const DENOMS: readonly DenomDef[] = [
  { value: 1, name: "white", body: "#f2f3ef", spot: "#3d5a80", ink: "#232733", rim: "#b9bdb4" },
  { value: 2.5, name: "pink", body: "#f2a3c0", spot: "#8c2f56", ink: "#5c1f38", rim: "#c86e92" },
  { value: 5, name: "red", body: "#c8382d", spot: "#f5e9d7", ink: "#f5e9d7", rim: "#8e231c" },
  { value: 25, name: "green", body: "#2e7d4f", spot: "#eef5ea", ink: "#eef5ea", rim: "#1d5434" },
  { value: 100, name: "black", body: "#26262b", spot: "#e8e8ea", ink: "#e8e8ea", rim: "#101013" },
  { value: 500, name: "purple", body: "#7b3fa0", spot: "#f0e6f7", ink: "#f0e6f7", rim: "#54276e" },
  { value: 1000, name: "orange", body: "#e8862e", spot: "#2b2013", ink: "#2b2013", rim: "#a85a1a" },
  { value: 2500, name: "blue", body: "#2b62c9", spot: "#eaf0ff", ink: "#eaf0ff", rim: "#1a3d85" },
  { value: 5000, name: "silver", body: "#c6ccd4", spot: "#3a4048", ink: "#2f343b", rim: "#8f97a1" },
  { value: 10000, name: "gold", body: "#e9b83c", spot: "#4d3608", ink: "#4d3608", rim: "#a8801f" },
] as const;

/** The ladder high-first — the breakdown solver's working order, the piece at its end; exported for the sort's near-denomination law (ruled 2026-11-10). */
export const LADDER: readonly number[] = [...DENOMS.map((d) => d.value), 0.5].sort((a, b) => b - a);

/** True when a value is the half-dollar piece — the money below the white. */
export function isPiece(value: number): boolean {
  return sameMoney(value, 0.5);
}

/** Snap a float onto the half-dollar grid — every denomination is a multiple of 0.5. */
export function snap(v: number): number {
  return Math.round(v * 2) / 2;
}

/** True when two half-grid money values carry the same value. */
export function sameMoney(a: number, b: number): boolean {
  return snap(a) === snap(b);
}

/** One denomination's definition by value; the $1 white is the never-miss floor. */
export function denomOf(value: number): DenomDef {
  for (const d of DENOMS) if (sameMoney(d.value, value)) return d;
  return DENOMS[0] as DenomDef;
}

/** Format dollars for readouts, captions, and chip faces: $2.50, $1,250, $10,000. */
export function formatMoney(v: number): string {
  const s = snap(v);
  const whole = Math.floor(s);
  const frac = Math.round((s - whole) * 100);
  const wholeStr = whole.toLocaleString("en-US");
  return frac === 0 ? `$${wholeStr}` : `$${wholeStr}.${String(frac).padStart(2, "0")}`;
}

/** Sum a list of denomination values. */
export function sumChips(values: readonly number[]): number {
  return snap(values.reduce((acc, v) => acc + v, 0));
}

/** The buy-in anchor: the catalogue chip closest to the target — the /40 law, ruled 2026-11-07. */
export function closestDenom(target: number): number {
  let best = Number.POSITIVE_INFINITY;
  let bestDist = Number.POSITIVE_INFINITY;
  for (const d of DENOMS) {
    const dist = Math.abs(d.value - target);
    if (dist < bestDist) {
      best = d.value;
      bestDist = dist;
    }
  }
  return best;
}

/** The color-up solver: the fewest chips summing to the amount — the half-dollar piece ends the ladder. */
export function breakdown(amount: number, capBelow?: number): number[] {
  const v = snap(amount);
  const cap = capBelow === undefined ? Number.POSITIVE_INFINITY : snap(capBelow);
  const allowed = LADDER.filter((d) => d < cap);
  const out: number[] = [];
  let rest = v;
  for (const d of allowed) {
    while (rest >= d - 1e-9) {
      out.push(d);
      rest = snap(rest - d);
    }
  }
  return out;
}

/** True when an amount can be paid exactly by the whole ladder (no rounding). */
export function exactChange(amount: number): boolean {
  return sumChips(breakdown(amount)) === snap(amount);
}

/** True when one chip of this value breaks into exact smaller change — with the piece, everything does. */
export function breaksEvenly(value: number): boolean {
  return sumChips(breakdown(value, value)) === value;
}

/** The splittable-loss solver: a breakdown of total whose top chips sum to exactly lost (surrender, rescue). */
export function splittable(total: number, lost: number): { kept: number[]; lostChips: number[] } {
  const t = snap(total);
  const l = snap(Math.min(Math.max(lost, 0), t));
  const kept = breakdown(t - l);
  const lostChips = breakdown(l);
  if (!sameMoney(sumChips(kept) + sumChips(lostChips), t)) {
    // unreachable on the half-grid, but the solver never lies about money
    return { kept: breakdown(t), lostChips: [] };
  }
  return { kept, lostChips };
}

/** Count each denomination in a chip list: a value→count map on the half grid. */
export function tallyChips(values: readonly number[]): Map<number, number> {
  const out = new Map<number, number>();
  for (const v of values) out.set(snap(v), (out.get(snap(v)) ?? 0) + 1);
  return out;
}

/** The exact-multiset composer's plan: pool chips to break (in order), then the denominations to pull. */
export interface ComposePlan {
  /** pool chip values to break, in application order */
  breaks: number[];
  /** the denominations pulled from the pool — equals the target multiset exactly */
  picks: number[];
}

/** The color-up shape guard: the requested shape only when its sum matches the value exactly — else the value's minimal breakdown. The shape is a request; the value is the law (ruled 2026-11-05). */
export function safeShape(shape: readonly number[] | undefined, value: number): number[] {
  if (shape !== undefined && Math.abs(sumChips(shape) - snap(value)) <= 1e-9) return [...shape];
  return breakdown(value);
}

/** The payout mirror's clone count for one wager stack: ⌊ratio⌋ plus the rounded fraction of the stack's own value — clamped to a sane ceiling, because a degenerate ratio (a stake read as near-zero) must clamp, never mint forever (the push-22 freeze, 2026-12-22). */
export function payoutClones(ratio: number, stackValue: number, max = 8): number {
  const full = Math.floor(ratio);
  const frac = ratio - full;
  const fracValue = stackValue * frac;
  const per = full + (fracValue >= 0.5 ? 1 : 0);
  if (!Number.isFinite(per) || per <= 0) return 0;
  return Math.min(max, per);
}

/** Plan an exact denomination-multiset pull from a pool: break larger chips or compose from smaller ones as needed — the cage works both directions; null when the pool genuinely cannot compose it. */
export function composeMultiset(target: readonly number[], pool: readonly number[]): ComposePlan | null {
  const want = tallyChips(target);
  const have = tallyChips(pool);
  if (sumChips(pool) + 1e-9 < sumChips(target)) return null;
  const breaks: number[] = [];
  const picks: number[] = [];
  const order = [...want.entries()].sort((a, b) => (b[0] as number) - (a[0] as number));
  for (const [denom, count] of order) {
    for (let i = 0; i < (count as number); i++) {
      if (!fillDenom(snap(denom), have, breaks, picks)) return null;
    }
  }
  return { breaks, picks };
}

/** Take one denomination from the working tally: break the smallest larger chip when the exact is missing, or compose the exact from smaller pool chips, largest first (the cage works both directions). */
function fillDenom(denom: number, have: Map<number, number>, breaks: number[], picks: number[]): boolean {
  let guard = 0;
  while (guard++ < 200) {
    if ((have.get(denom) ?? 0) > 0) {
      have.set(denom, (have.get(denom) as number) - 1);
      picks.push(denom);
      return true;
    }
    // color-down: the smallest larger chip, broken into its best change
    const bigger = [...have.entries()]
      .filter(([v, n]) => v > denom + 1e-9 && n > 0)
      .map(([v]) => v as number)
      .sort((a, b) => a - b)[0];
    if (bigger !== undefined) {
      have.set(bigger, (have.get(bigger) as number) - 1);
      breaks.push(bigger);
      for (const v of breakdown(bigger, bigger)) have.set(snap(v), (have.get(snap(v)) ?? 0) + 1);
      continue;
    }
    // color-up: compose the exact from the smaller pool chips, largest first —
    // every ladder denomination is the exact sum of smaller ladder chips, so the
    // greedy pass lands exactly; a shortfall means the pool genuinely can't cover it
    const smaller = [...have.entries()]
      .filter(([v, n]) => v < denom - 1e-9 && n > 0)
      .sort((a, b) => (b[0] as number) - (a[0] as number));
    let rem = denom;
    const taken: number[] = [];
    for (const [v, n] of smaller) {
      const take = Math.min(n as number, Math.floor((rem + 1e-9) / (v as number)));
      for (let i = 0; i < take && rem > 1e-9; i++) {
        taken.push(v as number);
        rem -= v as number;
      }
      if (rem <= 1e-9) break;
    }
    if (rem > 1e-9) return false;
    for (const v of taken) {
      have.set(v, (have.get(v) as number) - 1);
      picks.push(v);
    }
    return true;
  }
  return false;
}
