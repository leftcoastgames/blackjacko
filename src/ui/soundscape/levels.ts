/**
 * The escalation ladder — four complete soundscape states, quiet card room to hostile pit; each is a plain
 * SoundscapeConfig plus LevelInfo whose info.hostility (0..1) is the escalation meter the game's rules can share.
 * The mix philosophy never changes — beds breathe and rotate, one-shots fire on variance timers; only density and playlist escalate.
 */
import type { EventCategoryConfig, EventKeySpec, SoundscapeConfig, SoundscapeLevel } from './types.ts';

// ------------------------------------------------------------------ key pools
const CLINKS: EventKeySpec[] = [
  'clink_glasses_toast', 'clink_short', 'clink_single', 'clink_wine_deep',
  'clink_champagne_ding',
];
const LAUGHS: EventKeySpec[] = ['laugh_crowd_long', 'laugh_audience_nine', 'laugh_comedy_crowd'];
const CHATTER: EventKeySpec[] = ['chatter_busy_room_2', 'chatter_small_crowd', 'chatter_bar_crowd'];
const CHEERS: EventKeySpec[] = [
  'cheer_crowd_cheering', 'cheer_yay_applause', 'cheer_short', 'cheer_hooray',
];
const CHEERS_DISTANT: EventKeySpec[] = ['cheer_distant_crowd', 'cheer_distant_yay'];
const SLOTS: EventKeySpec[] = [
  { key: 'slot_payout_small', weight: 3 },
  { key: 'slot_payout', weight: 2 },
  { key: 'slot_coin_tray', weight: 2 },
  { key: 'slot_coins_large', weight: 1 }, // jackpot-sized payout, random window
];
const SLOTS_DISTANT: EventKeySpec[] = [
  { key: 'slot_distant_payout', weight: 2 },
  { key: 'slot_distant_gleep', weight: 3 },
];
const SLOT_SPINS: EventKeySpec[] = [
  { key: 'slot_spin', weight: 2 },
  { key: 'slot_spin_alt', weight: 2 },
  { key: 'slot_take', weight: 1 },
];
const DICE: EventKeySpec[] = ['dice_table_roll', 'dice_roll_long', 'dice_roll_short'];
const DICE_DISTANT: EventKeySpec[] = ['dice_distant_table', 'dice_distant_long', 'dice_distant_short'];
const BAR: EventKeySpec[] = [
  { key: 'bar_cocktail_shaker', weight: 3 },
  'bar_ice_glass',
  'bar_martini_shake_pour',
];
const CARDS: EventKeySpec[] = [
  { key: 'card_shuffle_short', weight: 3 },
  { key: 'card_shuffle_riffle', weight: 2 },
  { key: 'card_shuffle_take', weight: 1 }, // long take, random window
];
const CARDS_DISTANT: EventKeySpec[] = ['card_shuffle_distant'];
const CHIPS: EventKeySpec[] = [
  { key: 'chips_clack', weight: 3 },
  { key: 'chips_push', weight: 2 },
  { key: 'chips_drop', weight: 1 },
];
const CHIPS_DISTANT: EventKeySpec[] = ['chips_distant'];
const ROULETTE: EventKeySpec[] = [
  { key: 'roulette_spin', weight: 2 },
  { key: 'roulette_take', weight: 1 },
];

/** Compact category builder - gaps + volume are the per-level dials. */
function ev(
  name: string,
  keys: EventKeySpec[],
  minGapSec: number,
  maxGapSec: number,
  extra?: Partial<EventCategoryConfig>,
): EventCategoryConfig {
  return {
    name, keys, minGapSec, maxGapSec,
    volume: 0.5,
    volumeVariance: 0.3,
    rateVariance: 0.05,
    detuneVariance: 60,
    panVariance: 0.5,
    maxConcurrent: 2,
    distribution: 'exponential',
    ...extra,
  };
}

// ------------------------------------------------------------------ level 1
const QUIET_CARD_ROOM: SoundscapeLevel = {
  info: {
    index: 0,
    name: 'The Quiet Card Room',
    subtitle: 'Single deck · dealer stands on 17 · blackjack pays 3:2',
    hostility: 0,
  },
  music: {
    // mellow, intimate, late-night
    playlist: [
      'music_lonely_in_the_bar',
      'music_backbay_lounge',
      'music_nostalgic_night',
      'music_lounging_by_moonlight',
      'music_moon_lounge',
      'music_dreamy_jazz',
    ],
    volume: 0.46,
    crossfadeSec: 4,
    gapSec: [5, 12], // the pianist takes his time
    shuffle: true,
    trackGains: {},
  },
  bed: {
    layers: [
      { key: 'bed_casino_old', level: 0.09, driftAmount: 0.22, driftPeriodSec: 33 },
      { key: 'bed_crowd_murmur', level: 0.06, driftAmount: 0.2, driftPeriodSec: 26 },
      { key: 'bed_talking_people', level: 0.05, driftAmount: 0.18, driftPeriodSec: 30 },
    ],
    activeLayers: 2,
    rotationSec: [80, 150],
    rotationFadeSec: 8,
    volume: 1,
  },
  events: [
    // THE card-room signature: the shuffle before every deal, chips stacking
    ev('card', CARDS, 8, 24, {
      volume: 0.13, volumeVariance: 0.25, rateVariance: 0.04,
      detuneVariance: 40, panVariance: 0.35, maxConcurrent: 2, seekWindowSec: 5,
    }),
    ev('chips', CHIPS, 10, 32, {
      volume: 0.11, volumeVariance: 0.25, rateVariance: 0.05,
      detuneVariance: 50, panVariance: 0.4, maxConcurrent: 2, seekWindowSec: 2,
    }),
    // someone at the bar, far away
    ev('clink', CLINKS, 45, 140, {
      volume: 0.15, panVariance: 0.5, maxConcurrent: 1,
    }),
    ev('laugh', LAUGHS, 100, 280, {
      volume: 0.15, panVariance: 0.4, maxConcurrent: 1, seekWindowSec: 5,
    }),
    ev('bar', BAR, 140, 360, {
      volume: 0.14, panVariance: 0.55, maxConcurrent: 1, seekWindowSec: 7,
    }),
    // regulars muttering at a nearby table
    ev('chatter', ['chatter_small_crowd'], 90, 240, {
      volume: 0.09, panVariance: 0.45, maxConcurrent: 1, seekWindowSec: 8,
    }),
    // no slots, no dice pit, no cheering - this is a card room
  ],
};

// ------------------------------------------------------------------ level 2
const BUSY_LOUNGE: SoundscapeLevel = {
  info: {
    index: 1,
    name: 'The Busy Lounge',
    subtitle: 'Six-deck shoe · dealer hits soft 17 · blackjack pays 3:2',
    hostility: 0.35,
  },
  music: {
    // the v1 suggested rotation - smooth, familiar
    playlist: [
      'music_smooth_lovin',
      'music_backbay_lounge',
      'music_ultralounge',
      'music_bossa_antigua',
      'music_jazz_brunch',
      'music_casa_bossa_nova',
    ],
    volume: 0.56,
    crossfadeSec: 3,
    gapSec: [3, 9],
    shuffle: true,
    trackGains: {},
  },
  bed: {
    layers: [
      { key: 'bed_bar_chatter_long', level: 0.3, driftAmount: 0.2, driftPeriodSec: 24 },
      { key: 'bed_bar_night_busy', level: 0.22, driftAmount: 0.16, driftPeriodSec: 31 },
      { key: 'bed_talking_people', level: 0.16, driftAmount: 0.18, driftPeriodSec: 27 },
      { key: 'bed_crowd_murmur', level: 0.12, driftAmount: 0.22, driftPeriodSec: 21 },
    ],
    activeLayers: 3,
    rotationSec: [55, 110],
    rotationFadeSec: 6,
    volume: 1,
  },
  events: [
    ev('clink', CLINKS, 14, 45, { volume: 0.3, panVariance: 0.55 }),
    ev('chatter', CHATTER, 25, 70, { volume: 0.2, seekWindowSec: 9, panVariance: 0.5 }),
    ev('laugh', LAUGHS, 45, 140, { volume: 0.28, volumeVariance: 0.35, maxConcurrent: 1, seekWindowSec: 6 }),
    // the craps pit is across the lounge now
    ev('cheer', CHEERS, 120, 320, {
      volume: 0.34, maxConcurrent: 1, panVariance: 0.5,
      duck: { amount: 0.55, attackSec: 0.15, releaseSec: 3 },
    }),
    ev('cheer_distant', CHEERS_DISTANT, 60, 170, { volume: 0.2, panVariance: 0.35, maxConcurrent: 1 }),
    ev('slot', SLOTS, 45, 130, { volume: 0.16, volumeVariance: 0.35, rateVariance: 0.06, panVariance: 0.7, seekWindowSec: 8 }),
    ev('slot_distant', SLOTS_DISTANT, 30, 90, { volume: 0.11, volumeVariance: 0.35, rateVariance: 0.06, panVariance: 0.5 }),
    ev('dice', DICE, 20, 65, { volume: 0.18, rateVariance: 0.08, panVariance: 0.75 }),
    ev('dice_distant', DICE_DISTANT, 14, 50, { volume: 0.11, rateVariance: 0.08, panVariance: 0.45, maxConcurrent: 3 }),
    ev('bar', BAR, 70, 220, { volume: 0.24, panVariance: 0.6, maxConcurrent: 1, seekWindowSec: 8 }),
    // your neighbors' tables
    ev('card_distant', CARDS_DISTANT, 25, 70, { volume: 0.1, panVariance: 0.6, maxConcurrent: 1 }),
    ev('chips_distant', CHIPS_DISTANT, 30, 85, { volume: 0.09, panVariance: 0.6, maxConcurrent: 1 }),
  ],
};

// ------------------------------------------------------------------ level 3
const MAIN_FLOOR: SoundscapeLevel = {
  info: {
    index: 2,
    name: 'The Main Floor',
    subtitle: 'Eight decks · continuous shuffler · blackjack pays 6:5',
    hostility: 0.7,
  },
  music: {
    // brighter, driving
    playlist: [
      'music_jazz_brunch',
      'music_smoother_move',
      'music_ultralounge',
      'music_groovy_jazz',
      'music_modern_jazz_samba',
      'music_smooth_like_jazz',
      'music_samba_isobel',
    ],
    volume: 0.66,
    crossfadeSec: 2.5,
    gapSec: [1, 5],
    shuffle: true,
    trackGains: {},
  },
  bed: {
    // real casino field recordings join the mix
    layers: [
      { key: 'bed_casino_floor', level: 0.15, driftAmount: 0.18, driftPeriodSec: 29 },
      { key: 'bed_casino_walla', level: 0.13, driftAmount: 0.2, driftPeriodSec: 24 },
      { key: 'bed_bar_night_busy', level: 0.14, driftAmount: 0.16, driftPeriodSec: 31 },
      { key: 'bed_bar_chatter_long', level: 0.12, driftAmount: 0.18, driftPeriodSec: 27 },
      { key: 'bed_talking_people', level: 0.1, driftAmount: 0.2, driftPeriodSec: 22 },
    ],
    activeLayers: 4,
    rotationSec: [45, 95],
    rotationFadeSec: 6,
    volume: 1,
  },
  events: [
    ev('clink', CLINKS, 10, 32, { volume: 0.32, panVariance: 0.55 }),
    ev('chatter', CHATTER, 16, 45, { volume: 0.24, seekWindowSec: 9 }),
    ev('laugh', LAUGHS, 35, 100, { volume: 0.3, volumeVariance: 0.35, maxConcurrent: 2, seekWindowSec: 6 }),
    ev('cheer', CHEERS, 70, 190, {
      volume: 0.36, maxConcurrent: 1,
      duck: { amount: 0.5, attackSec: 0.15, releaseSec: 2.6 },
    }),
    ev('cheer_distant', CHEERS_DISTANT, 40, 110, { volume: 0.24, maxConcurrent: 2 }),
    ev('slot', SLOTS, 20, 60, { volume: 0.2, volumeVariance: 0.35, rateVariance: 0.06, panVariance: 0.7, seekWindowSec: 8 }),
    ev('slot_distant', SLOTS_DISTANT, 12, 40, { volume: 0.14, volumeVariance: 0.35, rateVariance: 0.06, panVariance: 0.5, maxConcurrent: 3 }),
    // mechanical slot spins join the electronic dings
    ev('slot_spin', SLOT_SPINS, 16, 45, { volume: 0.13, panVariance: 0.65, seekWindowSec: 6 }),
    ev('dice', DICE, 12, 38, { volume: 0.22, rateVariance: 0.08, panVariance: 0.75 }),
    ev('dice_distant', DICE_DISTANT, 8, 28, { volume: 0.13, rateVariance: 0.08, panVariance: 0.45, maxConcurrent: 3 }),
    ev('roulette', ROULETTE, 30, 90, { volume: 0.15, panVariance: 0.7, seekWindowSec: 8, maxConcurrent: 1 }),
    ev('bar', BAR, 50, 150, { volume: 0.26, panVariance: 0.6, maxConcurrent: 1, seekWindowSec: 8 }),
    ev('card_distant', CARDS_DISTANT, 18, 55, { volume: 0.13, panVariance: 0.6 }),
    ev('chips_distant', CHIPS_DISTANT, 20, 60, { volume: 0.12, panVariance: 0.6 }),
  ],
};

// ------------------------------------------------------------------ level 4
const HIGH_VOLTAGE_PIT: SoundscapeLevel = {
  info: {
    index: 3,
    name: 'The High-Voltage Pit',
    subtitle: 'Eight decks · 6:5 · $500 minimum · the pit boss is watching',
    hostility: 1,
  },
  music: {
    // maximum energy
    playlist: [
      'music_samba_isobel',
      'music_modern_jazz_samba',
      'music_jazz_brunch',
      'music_groovy_jazz',
      'music_latin_lovers',
      'music_ultralounge',
    ],
    volume: 0.75,
    crossfadeSec: 2,
    gapSec: [0, 2], // relentless - the band never takes five
    shuffle: true,
    trackGains: {},
  },
  bed: {
    // the constant slot-machine wash: two real casino floors + a slot loop
    layers: [
      { key: 'bed_casino_ambiance', level: 0.2, driftAmount: 0.16, driftPeriodSec: 37 },
      { key: 'bed_slot_loop', level: 0.17, driftAmount: 0.14, driftPeriodSec: 41 },
      { key: 'bed_casino_floor', level: 0.15, driftAmount: 0.18, driftPeriodSec: 29 },
      { key: 'bed_casino_walla', level: 0.13, driftAmount: 0.2, driftPeriodSec: 24 },
      { key: 'bed_bar_night_busy', level: 0.12, driftAmount: 0.16, driftPeriodSec: 31 },
    ],
    activeLayers: 4,
    rotationSec: [40, 90],
    rotationFadeSec: 5,
    volume: 1,
  },
  events: [
    // CONSTANT slot machines - the defining sound of the modern casino floor
    ev('slot', SLOTS, 3, 9, {
      volume: 0.21, volumeVariance: 0.35, rateVariance: 0.06,
      detuneVariance: 50, panVariance: 0.7, maxConcurrent: 3, seekWindowSec: 6,
    }),
    ev('slot_distant', SLOTS_DISTANT, 2, 6, {
      volume: 0.14, volumeVariance: 0.35, rateVariance: 0.06,
      detuneVariance: 50, panVariance: 0.5, maxConcurrent: 3,
    }),
    ev('slot_spin', SLOT_SPINS, 6, 16, {
      volume: 0.16, panVariance: 0.65, seekWindowSec: 6, maxConcurrent: 3,
    }),
    ev('clink', CLINKS, 8, 24, { volume: 0.34, panVariance: 0.55 }),
    ev('chatter', CHATTER, 12, 32, { volume: 0.27, seekWindowSec: 9 }),
    ev('laugh', LAUGHS, 28, 75, { volume: 0.32, volumeVariance: 0.35, maxConcurrent: 2, seekWindowSec: 6 }),
    ev('cheer', CHEERS, 45, 120, {
      volume: 0.38, maxConcurrent: 1,
      duck: { amount: 0.45, attackSec: 0.12, releaseSec: 2.2 },
    }),
    ev('cheer_distant', CHEERS_DISTANT, 25, 70, { volume: 0.27, maxConcurrent: 2 }),
    ev('dice', DICE, 8, 24, { volume: 0.24, rateVariance: 0.08, panVariance: 0.75 }),
    ev('dice_distant', DICE_DISTANT, 6, 18, { volume: 0.15, rateVariance: 0.08, panVariance: 0.45, maxConcurrent: 3 }),
    ev('roulette', ROULETTE, 25, 70, { volume: 0.17, panVariance: 0.7, seekWindowSec: 8, maxConcurrent: 1 }),
    ev('bar', BAR, 45, 130, { volume: 0.28, panVariance: 0.6, maxConcurrent: 1, seekWindowSec: 8 }),
    ev('card_distant', CARDS_DISTANT, 15, 40, { volume: 0.15, panVariance: 0.6 }),
    ev('chips_distant', CHIPS_DISTANT, 15, 45, { volume: 0.14, panVariance: 0.6 }),
  ],
};

/** The escalation ladder, in order. */
export const ESCALATION_LEVELS: SoundscapeLevel[] = [
  QUIET_CARD_ROOM,
  BUSY_LOUNGE,
  MAIN_FLOOR,
  HIGH_VOLTAGE_PIT,
];

/** Short names for HUDs (level number, name, hostility). */
export function levelNames(): string[] {
  return ESCALATION_LEVELS.map((l) => `${l.info.index + 1}. ${l.info.name}`);
}

/** Every ambience asset key referenced by any level (for preloaders). */
export function escalationAssetKeys(): string[] {
  const keys = new Set<string>();
  for (const level of ESCALATION_LEVELS) {
    for (const l of level.bed.layers) keys.add(l.key);
    for (const e of level.events) {
      for (const k of e.keys) keys.add(typeof k === 'string' ? k : k.key);
    }
  }
  return [...keys];
}

/** One level's complete asset walk — playlist, bed layers, and event keys together; throws on a bad index. */
export function levelAssetKeys(level: number): string[] {
  const lvl = ESCALATION_LEVELS[level];
  if (!lvl) throw new Error(`[soundscape] no escalation level ${level}`);
  const keys = new Set<string>();
  for (const k of lvl.music.playlist) keys.add(k);
  for (const l of lvl.bed.layers) keys.add(l.key);
  for (const e of lvl.events) {
    for (const k of e.keys) keys.add(typeof k === 'string' ? k : k.key);
  }
  return [...keys];
}

/** A fresh deep-enough copy of one level's config — mutating the copy never corrupts the level definitions. */
export function createLevelConfig(level: number): SoundscapeConfig {
  const lvl = ESCALATION_LEVELS[level];
  if (!lvl) throw new Error(`[soundscape] no escalation level ${level}`);
  return {
    music: { ...lvl.music, playlist: [...lvl.music.playlist] },
    bed: { ...lvl.bed, layers: lvl.bed.layers.map((l) => ({ ...l })) },
    events: lvl.events.map((e) => ({
      ...e,
      keys: e.keys.map((k) => (typeof k === 'string' ? k : { ...k })),
      duck: e.duck ? { ...e.duck } : null,
    })),
  };
}
