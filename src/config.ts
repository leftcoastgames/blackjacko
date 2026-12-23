/**
 * One home for presentation constants: felt palette, card metrics, animation
 * timings, keybinds, and the debug flags the scenes read. Pure data plus the
 * one build-mode probe — no engine code — so the UI skin is tunable in one place.
 */

/** The felt: table surface colors (camera background + readout ink). */
export const FELT = {
  background: "#0b5d3b",
  fill: 0x0b5d3b,
  readout: "#e8f5ee",
} as const;

/** Debug flags: off in play — the felt renders as its single shade of green. */
export const DEBUG = {
  layout: false,
  /** the dealt-card sequence logs to console — the seeded replay evidence */
  replay: true,
  /** the cut prompt's live readout: the clicked card, the cut index, the boundary y */
  cut: false,
} as const;

/** The shoe's child-stream salt: the shuffle derives from ?seed=, touching nothing else. */
export const SHOE_SALT = 0x5bcd0e5;
export const CUTSEQ_SALT = 0x0defa11;
/** The heat draw's child-stream salt: the placard draw derives from ?seed=, touching nothing else. */
export const HEAT_SALT = 0x4ea7d;
/** The deck draw's child-stream salt: random mode's per-shoe deck pick derives from ?seed=, touching nothing else. */
export const DECK_SALT = 0xdecafbad;

/** The card palette: face, ink, and the red suit — plus the stack-rest margin (spec E8). */
export const CARD = {
  face: "#ffffff",
  ink: "#1a1a1a",
  red: "#c8102e",
  /** the felt gap between the bet circle's top and the first card's bottom (vs card height) */
  restFrac: 0.1,
  /** the cut card's hover gap above the pointer while the player carries it (vs card height) */
  hoverFrac: 0.5,
} as const;

/** The heat meter's skin (E22, ruled 2026-11-21): a slim fill bar along the pit's top — visible only while watched, the number never shows. */
export const HEAT_METER = {
  track: 0x1a1a1a,
  trackAlpha: 0.6,
  fill: 0xc8102e,
  fillAlpha: 0.9,
  /** the bar's height in px at reference scale — eyes rule the look at the comb pass */
  height: 7,
} as const;

/** Closed captions (CEA-style, spec E8): bottom-center band, on by default. */
export const CAPTIONS = {
  background: "rgba(0, 0, 0, 0.75)",
  color: "#ffffff",
  displayMs: 4000,
  maxWidthPct: 0.8,
} as const;

/** The lower-third credit (felt-native, re-ruled 2026-11-05): slide-fade in, hold, reverse out. */
export const LOWER_THIRD = {
  inMs: 1000,
  holdMs: 3000,
  outMs: 1000,
} as const;

/** The credit cooldown (ruled 2026-11-05, per kind): every kind shows at most once per this window. */
export const CREDIT_COOLDOWN_MS = 12000;

/**
 * The count-true stacks (ruled): one sprite per group of cards, pixels of
 * stripe per sprite; the max deck (2 decks) and shoe (8 decks) are tested.
 */
export const CARD_STACK = {
  deckPx: 1,
  shoePx: 2,
  group: 4,
  maxDeck: 104,
  maxShoe: 416,
  /** shoe-style handling begins past three decks (ruled 2026-10-29): a row in the pit, not a deck under the shoe */
  shoeMinDecks: 4,
  /** the visual pen — matches the felt ruleset's pen (Tony's: 0.75) */
  pen: 0.75,
} as const;

/**
 * The wood rail (spec E14): a procedural flow-field density — seeded knots
 * disturb a stream function whose level sets are the grain; every pixel is
 * an asymmetric annual ramp modulated by fiber, figure, and baked light.
 * The salt branches the rail's child RNG stream off the session seed (same
 * seed, same table; the shuffle's stream is never touched).
 */
export const WOOD = {
  salt: 0x776f6f64,
  early: 0x6b4423, // the light warm field between the annual lines
  late: 0x241307, // the thin dark latewood band
  knotCore: 0x2b120a, // the red-shifted near-black at a knot's center
  flow: 0.12, // swirl strength vs the window's short side, seeded ±40%
  spacing: 13, // base ring spacing in px, modulated ±15% by tone
  lateWidth: 0.18, // the latewood band's share of the annual cycle
  fiberAmp: 0.06, // fiber-noise luminance swing (stretched 8:1 along flow)
  figureAmp: 0.05, // the broad chatoyance bands' swing
  vignette: 0.28, // darkening toward the window edges
  rim: 0.18, // the warm highlight along the felt boundary (top-left biased)
} as const;

/** The cut-in shadow (spec E14): layered darkness just inside the felt's edge. */
export const CUT_IN = {
  steps: 8,
  alpha: 0.32,
} as const;

/** The cut card (spec E11): a red rounded square riding the pen mark in the stack graphic. */
export const CUT_CARD = {
  red: 0xc8102e,
  radius: 0.08,
} as const;

/** The cut ceremony's center deck (spec E15): one sprite per group of cards, true size — the ruled drop of the enlargement. */
export const CEREMONY = {
  /** the ceremony card size vs the table's card box — 1.0 plays the ritual at real card size */
  scale: 1.0,
  /** the stripe run's total height vs one ceremony card */
  runFrac: 0.8,
  /** the sliver's floor in px per row — big shoes compress to this (spec E15) */
  minStep: 2,
  /** the vertical margin the ceremony column must clear, total (ruled 2026-10-29) */
  marginPx: 16,
  /** the ceremony's depth band: above the cards, the chips, and every FX wash, under the curtain — the ritual plays over the felt (ruled 2026-11-23; the sitting law's comment, 2026-12-22) */
  depth: 280,
  /** the ceremony curtain's depth: an invisible click-swallower above everything, so no felt handler leaks under the ritual (ruled 2026-11-23) */
  curtainDepth: 320,
} as const;

/** The credits lower-third's band: above the ceremony — the reading surface outlives the ritual — and under the mid-flip coin (re-ruled 2026-12-22; the old -15 buried it under the chips, ruling 2c.4 superseded). */
export const CREDITS = { depth: 290 } as const;

/** The action buttons (spec E12): card-shaped placeholders — paper and ink. */
export const BUTTON = {
  paper: "#ffffff",
  ink: "#1a1a1a",
} as const;

/** Animation kit timings (ms) — the composable tween durations. */
export const ANIM = {
  place: 260,
  /** the deal press's aftermath (double-taps, key repeats) stays inert as a skip — the round's first beat must show */
  commandGrace: 300,
  stagger: 90,
  flip: 280,
  flash: 450,
  /** the waterfall shuffle (E15): cycles of cascade + strip-out chunks — orthogonal everywhere but the fall */
  shuffle: { cycles: 2, pulls: 5, chunkMin: 5, chunkMax: 20, fall: 260, stagger: 14, pull: 50, fan: 120 },
  /** the shoe-table ceremony (ruled 2026-10-29): the shuffler presents the shoe — rise, turn, spent leaves the top, to the cut column */
  asm: { rise: 620, turn: 620, in: 420, toCenter: 520, home: 620 },
  cutSeq: { seat: 100, part: 170, insert: 190, ret: 180 },
} as const;

/** Corey's Backroom — the felt's identity: the buy-in bankroll and the base betting unit (the table's stakes live in the switchable TableConfig). */
export const COREYS = {
  bankroll: 200,
  betUnits: 1,
} as const;

/** The juice harness (effects-testing branch): depths, budgets, and default levels. */
export const FX = {
  /** the FX band rides above the meta UI (100) — stamps at +40, washes at +60 */
  layer: 200,
  /** full-screen washes peak at this alpha — grade-tint strength */
  washAlpha: 0.14,
  /** camera shakes scale by this — the one global juice dial */
  shakeScale: 1,
  /** the sound engine's default master level */
  volume: 0.8,
} as const;

/** The physical chip system (effects-testing branch): geometry, flight, and fidget tunables. */
export const CHIPS = {
  /** the chip face radius vs the shared card width — the one size dial */
  rFrac: 0.21,
  /** the side band's height vs the face radius — the cylinder's depth (the thinness dial) */
  bandFrac: 0.22,
  /** the texture bakery's supersampling factor — vector art stays crisp when scaled */
  bakeScale: 2,
  /** a stack never exceeds this many chips — the next one founds a sibling beside it */
  maxStack: 20,
  /** the half-dollar piece: a slightly smaller radius and a slimmer band than any chip */
  halfRFrac: 0.17,
  halfBandFrac: 0.3,
  /** the resting chip band: under the cards, over the shoe deck and every felt print — the sitting law (re-ruled 2026-12-22: chips sit below the cards; the old above-cards band 150 superseded) */
  depth: -6,
  /** the dragged stack rides here — above every resting chip, still under the cards */
  dragDepth: -3,
  /** the flipping half-piece rides here — above drags, a chip under the cards: it lives in the tray where no card flies (the 2026-11-12 above-everything ruling superseded by the sitting law, 2026-12-22) */
  flipDepth: -2,
  /** the payout mirror's clone ceiling per wager stack: a legitimate payout clones at most a doubled block — more means the stake degenerated, and the mirror clamps rather than mints forever (the push-22 freeze, 2026-12-22) */
  payoutCloneMax: 8,
  /** payout/loss flights (ms) — the top-center commute */
  flyMs: 560,
  /** per-chip stagger inside a flight or stack build (ms) */
  stagger: 55,
  /** the riffle fidget: half-stack spread (face radii), per-chip slot (ms), settle (ms) */
  riffle: { spread: 2.1, step: 52, settle: 150 },
  /** the saved bet slots: a 2×3 bay grid reserved at the chip tray's floor (sizes in chip radii) */
  slots: { cols: 3, rows: 2, bayW: 2.5, bayH: 2.2, gap: 0.4, floorPad: 0.25, floorText: 1.1 },
  /** the default chip art scale — the debug menu's slider breathes around it */
  scale: 1,
} as const;

/** The build discrimination lives in src/features.ts — build profiles bake the exclude list, the runtime asks featureEnabled(). */


