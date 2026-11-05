/**
 * Ready-made configuration wired to the shipped audio: the 18 music
 * candidates, the bed keys, and the neutral baseline config the escalation
 * levels dial up and down; the eager preloader is cut (the lazy law replaced it).
 */
import type { SoundscapeConfig } from './types.ts';

/** All 18 smooth-jazz candidates (lounge / smooth groove / bossa). */
export const MUSIC_CANDIDATES = {
  lounge: [
    'music_backbay_lounge', // Kevin MacLeod - late-night lounge piano
    'music_ultralounge', // Kevin MacLeod - swanky lounge groove
    'music_airport_lounge', // Kevin MacLeod - classic lounge exotica
    'music_moon_lounge', // Kevin MacLeod - moody space-lounge
    'music_lounging_by_moonlight', // Ahjay Stelino - slow moonlit lounge
    'music_lonely_in_the_bar', // Diego Nava - melancholy bar jazz
    'music_nostalgic_night', // Michael Ramir C. - noir night jazz
  ],
  smoothGroove: [
    'music_smooth_lovin', // Kevin MacLeod - smooth jazz anchor
    'music_jazz_brunch', // Kevin MacLeod - light upbeat combo
    'music_smoother_move', // Kevin MacLeod - smooth soul-jazz
    'music_smooth_like_jazz', // Ahjay Stelino - warm keys
    'music_groovy_jazz', // Francisco Alvear - groovy mid-tempo
    'music_dreamy_jazz', // Francisco Alvear - dreamy mellow
  ],
  bossa: [
    'music_bossa_antigua', // Kevin MacLeod - classic bossa
    'music_casa_bossa_nova', // Kevin MacLeod - warm bossa nova
    'music_modern_jazz_samba', // Kevin MacLeod - modern samba-jazz
    'music_samba_isobel', // Kevin MacLeod - playful latin samba
    'music_latin_lovers', // Ahjay Stelino - latin-flavored jazz
  ],
} as const;

/** The suggested 6-track rotation (one from each mood, longest tracks first). */
export const SUGGESTED_PLAYLIST: string[] = [
  'music_smooth_lovin',
  'music_backbay_lounge',
  'music_ultralounge',
  'music_bossa_antigua',
  'music_jazz_brunch',
  'music_casa_bossa_nova',
];

/** Crowd murmur bed loops (3 of 4 live at once, rotating). */
export const BED_KEYS = [
  'bed_bar_chatter_long', // 6:12 bar chatter
  'bed_bar_night_busy', // 2:59 busy night bar
  'bed_talking_people', // 1:21 talking crowd
  'bed_crowd_murmur', // 0:22 tight murmur loop
] as const;

/**
 * Build the full soundscape config. Every number here is a starting point -
 * tweak to taste. Gaps assume the 'busy-floor' profile; profiles scale them.
 */
/** The neutral busy-lounge baseline config — the levels dial it up and down from here. */
export function createCasinoSoundscapeConfig(): SoundscapeConfig {
  return {
    music: {
      playlist: [...SUGGESTED_PLAYLIST],
      volume: 0.62,
      crossfadeSec: 3,
      gapSec: [3, 9],
      shuffle: true,
      trackGains: {},
    },
    bed: {
      layers: [
        { key: BED_KEYS[0], level: 0.3, driftAmount: 0.2, driftPeriodSec: 24 },
        { key: BED_KEYS[1], level: 0.22, driftAmount: 0.16, driftPeriodSec: 31 },
        { key: BED_KEYS[2], level: 0.16, driftAmount: 0.18, driftPeriodSec: 27 },
        { key: BED_KEYS[3], level: 0.12, driftAmount: 0.22, driftPeriodSec: 21 },
      ],
      activeLayers: 3,
      rotationSec: [55, 110],
      rotationFadeSec: 6,
      volume: 1,
    },
    events: [
      {
        // cocktail glasses at the bar
        name: 'clink',
        keys: [
          'clink_glasses_toast',
          'clink_short',
          'clink_single',
          'clink_wine_deep',
          'clink_champagne_ding',
        ],
        minGapSec: 14,
        maxGapSec: 45,
        volume: 0.3,
        volumeVariance: 0.3,
        rateVariance: 0.05,
        detuneVariance: 70,
        panVariance: 0.55,
        maxConcurrent: 2,
        distribution: 'exponential',
      },
      {
        // raised voices nearby - random windows into longer chatter takes
        name: 'chatter',
        keys: ['chatter_busy_room_2', 'chatter_small_crowd', 'chatter_bar_crowd'],
        minGapSec: 25,
        maxGapSec: 70,
        volume: 0.2,
        volumeVariance: 0.3,
        rateVariance: 0.05,
        detuneVariance: 60,
        panVariance: 0.5,
        maxConcurrent: 2,
        seekWindowSec: 9,
        distribution: 'exponential',
      },
      {
        // someone's funny joke
        name: 'laugh',
        keys: ['laugh_crowd_long', 'laugh_audience_nine', 'laugh_comedy_crowd'],
        minGapSec: 45,
        maxGapSec: 140,
        volume: 0.28,
        volumeVariance: 0.35,
        rateVariance: 0.05,
        detuneVariance: 60,
        panVariance: 0.5,
        maxConcurrent: 1,
        seekWindowSec: 6,
        distribution: 'exponential',
      },
      {
        // the craps pit goes off - the BIG one, ducks the music
        name: 'cheer',
        keys: ['cheer_crowd_cheering', 'cheer_yay_applause', 'cheer_short', 'cheer_hooray'],
        minGapSec: 90,
        maxGapSec: 260,
        volume: 0.34,
        volumeVariance: 0.3,
        rateVariance: 0.04,
        detuneVariance: 40,
        panVariance: 0.5,
        maxConcurrent: 1,
        duck: { amount: 0.55, attackSec: 0.15, releaseSec: 3 },
        distribution: 'exponential',
      },
      {
        // a table across the floor wins one
        name: 'cheer_distant',
        keys: ['cheer_distant_crowd', 'cheer_distant_yay'],
        minGapSec: 50,
        maxGapSec: 150,
        volume: 0.2,
        volumeVariance: 0.3,
        rateVariance: 0.04,
        detuneVariance: 30,
        panVariance: 0.35,
        maxConcurrent: 1,
        distribution: 'exponential',
      },
      {
        // slot machines a few steps away
        name: 'slot',
        keys: [
          { key: 'slot_payout_small', weight: 3 },
          { key: 'slot_payout', weight: 2 },
          'slot_coin_tray',
          { key: 'slot_coins_large', weight: 1 }, // jackpot-sized payout, random window
        ],
        minGapSec: 35,
        maxGapSec: 110,
        volume: 0.18,
        volumeVariance: 0.35,
        rateVariance: 0.06,
        detuneVariance: 50,
        panVariance: 0.7,
        maxConcurrent: 2,
        seekWindowSec: 8,
        distribution: 'exponential',
      },
      {
        // slot dings from further across the floor
        name: 'slot_distant',
        keys: ['slot_distant_payout', 'slot_distant_gleep'],
        minGapSec: 25,
        maxGapSec: 80,
        volume: 0.12,
        volumeVariance: 0.35,
        rateVariance: 0.06,
        detuneVariance: 50,
        panVariance: 0.5,
        maxConcurrent: 2,
        distribution: 'exponential',
      },
      {
        // the dice pit: rhythmic rolls, close-ish
        name: 'dice',
        keys: ['dice_table_roll', 'dice_roll_long', 'dice_roll_short'],
        minGapSec: 18,
        maxGapSec: 60,
        volume: 0.2,
        volumeVariance: 0.3,
        rateVariance: 0.08,
        detuneVariance: 60,
        panVariance: 0.75,
        maxConcurrent: 2,
        distribution: 'exponential',
      },
      {
        // craps table in the distance (lowpassed + echo baked into the files)
        name: 'dice_distant',
        keys: ['dice_distant_table', 'dice_distant_long', 'dice_distant_short'],
        minGapSec: 12,
        maxGapSec: 45,
        volume: 0.12,
        volumeVariance: 0.3,
        rateVariance: 0.08,
        detuneVariance: 60,
        panVariance: 0.45,
        maxConcurrent: 3,
        distribution: 'exponential',
      },
      {
        // the cocktail waitress working the rail
        name: 'bar',
        keys: [
          { key: 'bar_cocktail_shaker', weight: 3 },
          'bar_ice_glass',
          'bar_martini_shake_pour',
        ],
        minGapSec: 70,
        maxGapSec: 220,
        volume: 0.24,
        volumeVariance: 0.3,
        rateVariance: 0.05,
        detuneVariance: 40,
        panVariance: 0.6,
        maxConcurrent: 1,
        seekWindowSec: 8,
        distribution: 'exponential',
      },
    ],
  };
}
