/**
 * Configuration types for the soundscape engine — everything it does is config-driven:
 * playlists, ambience beds, event categories, escalation levels, and mix profiles are all
 * plain data the operator retunes in one place, never engine code.
 */

export interface MusicConfig {
  /** Asset keys of the tracks to rotate through (the "chosen" songs). */
  playlist: string[];
  /** Master music volume 0..1. Default 0.62. */
  volume?: number;
  /** Crossfade length between tracks, seconds. Default 3. */
  crossfadeSec?: number;
  /** Random silent gap between tracks [min, max] seconds. Default [3, 9]. */
  gapSec?: [number, number];
  /** Shuffle the playlist (Fisher-Yates, no immediate repeats). Default true. */
  shuffle?: boolean;
  /** Optional per-track gain multiplier, e.g. { music_bossa_antigua: 0.9 }. */
  trackGains?: Record<string, number>;
}

export interface BedLayerConfig {
  /** Asset key of a looping crowd-murmur bed. */
  key: string;
  /** Base level for this layer when active, 0..1. */
  level?: number;
  /** Slow level drift, +/- fraction of level. Default 0.18. */
  driftAmount?: number;
  /** Drift period in seconds. Default 26 (each layer gets its own jitter). */
  driftPeriodSec?: number;
}

export interface AmbienceBedConfig {
  /** All available bed keys. The engine keeps `activeLayers` of them live. */
  layers: BedLayerConfig[];
  /** How many bed layers play simultaneously. Default min(3, layers.length). */
  activeLayers?: number;
  /** Every [min, max] seconds one layer rotates to a different bed key. Default [55, 110]. */
  rotationSec?: [number, number];
  /** Fade time for bed rotations, seconds. Default 6. */
  rotationFadeSec?: number;
  /** Bed master volume 0..1. Default 1 (mix happens via layer levels). */
  volume?: number;
}

export interface DuckConfig {
  /**
   * How far music + beds dip while this category fires.
   * 0.45 => duck to 45% of their normal level. Default 0.5.
   */
  amount?: number;
  /** Time to reach the ducked level. Default 0.15. */
  attackSec?: number;
  /** Time to climb back after the event. Default 2.5. */
  releaseSec?: number;
}

export type EventKeySpec = string | { key: string; weight: number };

export interface EventCategoryConfig {
  /** Category name (also the id used by `trigger()` and the debug panel). */
  name: string;
  /** Asset keys to pick from. Weighted via { key, weight }. */
  keys: EventKeySpec[];
  /** Minimum seconds between events. */
  minGapSec: number;
  /** Maximum seconds between events. */
  maxGapSec: number;
  /** Base volume 0..1. Default 0.5. */
  volume?: number;
  /** +/- multiplicative volume variance. Default 0.25. */
  volumeVariance?: number;
  /** +/- playback-rate variance around 1.0 (speed + pitch, like a turntable). Default 0.06. */
  rateVariance?: number;
  /** +/- detune variance in cents (pitch shift, Web Audio only). Default 80. */
  detuneVariance?: number;
  /** +/- stereo pan variance 0..1. Default 0.6. */
  panVariance?: number;
  /** Cap how many of this category may overlap. Default 2. */
  maxConcurrent?: number;
  /**
   * For long sources (crowd laughter reels, chatter): play a random window
   * of this many seconds rather than always from the top. 0 = play whole.
   */
  seekWindowSec?: number;
  /** Dip music + beds when this fires (e.g. big cheers). Default: none. */
  duck?: DuckConfig | null;
  /** Gap distribution: 'exponential' clusters naturally, 'uniform' is metronome-random. */
  distribution?: 'uniform' | 'exponential';
  /** Enable/disable without removing config. Default true. */
  enabled?: boolean;
}

export interface SoundscapeConfig {
  music: MusicConfig;
  bed: AmbienceBedConfig;
  events: EventCategoryConfig[];
}

// ------------------------------------------------------------------ escalation
/**
 * Escalation levels: as the player wins, the casino moves them from a quiet
 * back card room to a hostile, high-voltage main floor. Each level is a full
 * SoundscapeConfig plus the metadata below; the manager crossfades between
 * levels live via setLevel().
 */
export interface LevelInfo {
  /** 0-based escalation index. */
  index: number;
  /** Display name, e.g. 'The Quiet Card Room'. */
  name: string;
  /** One-line flavor: what the table rules feel like at this level. */
  subtitle: string;
  /**
   * 0..1 escalation meter for HUDs and game-rule mapping. Audio intensity
   * tracks this: bed density, event rate, music energy and volume all rise
   * with it. Your gameplay code can also read it to scale rules (deck count,
   * minimums, blackjack payout...).
   */
  hostility: number;
}

/** A complete soundscape state for one escalation level. */
export interface SoundscapeLevel extends SoundscapeConfig {
  info: LevelInfo;
}

/** Mix profiles: multipliers applied on top of the base config. */
export interface SoundscapeProfile {
  musicVolume: number;
  bedVolume: number;
  /** >1 = sparser events (gaps scale), <1 = denser. */
  gapScale: number;
  eventVolume: number;
}

export type ProfileName = 'busy-floor' | 'intimate-room' | 'quiet-night';

export const PROFILES: Record<ProfileName, SoundscapeProfile> = {
  /** The default: a lively main floor heard at arm's length. */
  'busy-floor': { musicVolume: 1, bedVolume: 1, gapScale: 1, eventVolume: 1 },
  /** High-limit room: hushed murmur, rare clinks, occasional lone laugh. */
  'intimate-room': { musicVolume: 0.92, bedVolume: 0.45, gapScale: 2.2, eventVolume: 0.72 },
  /** Nearly 3am: music up front, room far away. */
  'quiet-night': { musicVolume: 0.88, bedVolume: 0.3, gapScale: 3.4, eventVolume: 0.55 },
};

/** Resolved / defaulted flavors of the config pieces. */
export interface ResolvedMusicConfig extends Required<Omit<MusicConfig, 'trackGains'>> {
  trackGains: Record<string, number>;
}
export interface ResolvedBedLayerConfig extends Required<BedLayerConfig> {}
export interface ResolvedEventCategoryConfig extends Required<Omit<EventCategoryConfig, 'duck'>> {
  duck: DuckConfig | null;
}
