/**
 * BlackjackSoundscape — the one class the game talks to: music, ambience bed,
 * and event spawner behind one duck bus, with the escalation ladder, mix
 * profiles, tab suspend, the autoplay unlock, and main's lazy-load seams.
 */
import type Phaser from 'phaser';
import { AmbienceBed } from './ambience-bed.ts';
import { AmbientEventSpawner } from './event-spawner.ts';
import { MusicChannel } from './music-channel.ts';
import { SoundAdapter } from './sound-adapter.ts';
import {
  PROFILES,
  type LevelInfo,
  type ProfileName,
  type SoundscapeConfig,
  type SoundscapeLevel,
  type SoundscapeProfile,
} from './types.ts';
import { ManagedInterval, clamp01 } from './util.ts';

export interface StartOptions {
  /** Start the music channel. Default true. */
  music?: boolean;
  /** Start the crowd bed + ambient event spawner. Default true. */
  ambience?: boolean;
}

export interface ManagerOptions {
  /**
   * The escalation ladder (see levels.ts). When provided, setLevel() can
   * transition the whole soundscape between these live.
   */
  levels?: SoundscapeLevel[];
  /** Which level to report as current at construction. Default 0. */
  initialLevel?: number;
  /** Injected adapter override — the headless test seam (main's injected-engine law). */
  adapter?: SoundAdapter;
  /** Loads asset keys before playback uses them — the lazy-load retrofit (ruled 2026-11-04: per-level loads; the demo ships level 1 only). */
  ensureAudio?: (keys: string[]) => Promise<void>;
  /** A level index's asset keys — pairs with ensureAudio (main's assets.levelAssetKeys). */
  keysFor?: (level: number) => string[];
}

export interface SetLevelOptions {
  /**
   * 'natural' (default): the current track finishes, the next one comes from
   * the new level's playlist - a radio station changing format.
   * 'skip': crossfade into the new playlist right away.
   */
  musicTransition?: 'natural' | 'skip';
  /** Bed crossfade length in seconds. Default 5. */
  bedFadeSec?: number;
}

/** The soundscape engine — start it after boot; it waits for the unlock itself. */
export class BlackjackSoundscape {
  static readonly VERSION = '1.1.0';

  config: SoundscapeConfig;

  /** Optional event hooks for HUDs / analytics. */
  onTrackChange?: (key: string) => void;
  onEventFired?: (category: string, key: string) => void;
  onLevelChange?: (info: LevelInfo) => void;

  private readonly adapter: SoundAdapter;
  private readonly music: MusicChannel;
  private readonly bed: AmbienceBed;
  private readonly spawner: AmbientEventSpawner;
  private readonly tick: ManagedInterval;
  private readonly levels: SoundscapeLevel[] | null;

  private profile: SoundscapeProfile = PROFILES['busy-floor'];
  private profileName: ProfileName = 'busy-floor';
  private currentLevel = 0;

  private musicEnabled = true;
  private ambienceEnabled = true;
  private musicVolume = 1;
  private ambienceVolume = 1;

  // duck bus: dips music + beds when a big event fires
  private duckEnvelope = 1;
  private duckTarget = 1;
  private duckAttackPerTick = 0;
  private duckReleasePerTick = 0;

  /** The injected lazy-load seam — loads asset keys before playback uses them. */
  private readonly ensureAudio?: (keys: string[]) => Promise<void>;
  /** The injected key walk — a level index to its asset keys. */
  private readonly keysFor?: (level: number) => string[];

  private started = false;
  private suspended = false;
  private destroyed = false;
  private duckReleaseTimer: ReturnType<typeof setTimeout> | null = null;
  /** Serializes lazy loads so rapid setLevel calls can never interleave half-loaded rooms. */
  private loadChain: Promise<void> = Promise.resolve();

  private readonly visibilityHandler = (): void => {
    if (document.hidden) this.suspend();
    else this.resume();
  };

  constructor(
    scene: Phaser.Scene,
    config: SoundscapeConfig,
    opts?: ManagerOptions,
  ) {
    this.config = config;
    this.levels = opts?.levels ?? null;
    // the boot level: the explicit override, else the passed room config's own index —
    // config and currentLevel can never disagree (the silent rooms fix, ruled 2026-11-07)
    this.currentLevel =
      opts?.initialLevel ?? (config as Partial<SoundscapeLevel>).info?.index ?? 0;
    this.adapter = opts?.adapter ?? new SoundAdapter(scene);
    this.ensureAudio = opts?.ensureAudio;
    this.keysFor = opts?.keysFor;

    this.music = new MusicChannel(this.adapter, config.music, {
      onTrackChange: (k) => this.onTrackChange?.(k),
      ensureKey: async (key) => {
        await this.ensureAudio?.([key]); // the staggered load law (ruled 2026-11-10): each track ensures itself at its own play
      },
    });
    this.bed = new AmbienceBed(this.adapter, config.bed);
    this.spawner = new AmbientEventSpawner(this.adapter, config.events, {
      onFire: (cat, key) => this.onEventFired?.(cat, key),
      onDuck: (duck) => this.duck(duck),
    });

    this.applyProfileVolumes();

    this.tick = new ManagedInterval(() => this.onTick(), 60);

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', this.visibilityHandler);
    }
  }

  // ------------------------------------------------------------------ start/stop
  /** Start the soundscape, lazy-loading the ambience set plus the first track; the playlist's rest ensures itself track-by-track (ruled 2026-11-10). */
  start(opts?: StartOptions): void {
    if (this.destroyed) return;
    const keys = this.keysFor ? this.keysFor(this.currentLevel).filter((k) => !k.startsWith('music_')) : [];
    const head = this.music.headTrack(); // the queue's first spin-up ensures its own key
    if (head) keys.push(head);
    this.loadThen(keys, () => this.beginStart(opts));
  }

  /** Runs a step behind the load chain — a failed load never bricks the room: the step runs regardless (ruled 2026-11-07; the old catch swallowed it and rooms 1-3 booted silent). */
  private loadThen(keys: string[], step: () => void): void {
    const ensure = this.ensureAudio && keys.length ? this.ensureAudio(keys) : Promise.resolve();
    this.loadChain = this.loadChain
      .then(() => ensure)
      .catch(() => {
        /* a failed load must never brick the room — the engine tolerates missing keys */
      })
      .then(() => {
        if (!this.destroyed) step();
      });
  }

  /** The unlock-gated start body, run only after the level's audio is resident. */
  private beginStart(opts?: StartOptions): void {
    if (this.destroyed) return;
    const withMusic = opts?.music ?? true;
    const withAmbience = opts?.ambience ?? true;

    const go = (): void => {
      if (this.destroyed) return;
      this.started = true;
      this.tick.resume();
      if (withMusic && this.musicEnabled) this.music.start();
      if (withAmbience && this.ambienceEnabled) {
        this.bed.start();
        this.spawner.start();
      }
    };

    if (this.adapter.locked) this.adapter.onceUnlocked(go);
    else go();
  }

  /** Fade everything out and stop. */
  stop(fadeSec = 1.5): void {
    this.music.stop(fadeSec);
    this.bed.stop(fadeSec);
    this.spawner.stop();
    this.started = false;
  }

  /** Stop everything and release the timers — the manager is dead after this. */
  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', this.visibilityHandler);
    }
    if (this.duckReleaseTimer !== null) clearTimeout(this.duckReleaseTimer);
    this.duckReleaseTimer = null;
    this.tick.destroy();
    this.music.destroy();
    this.bed.destroy();
    this.spawner.destroy();
  }

  // ------------------------------------------------------------------ toggles
  /** Master music toggle — starts or fades the channel. */
  setMusicEnabled(enabled: boolean, fadeSec = 1.5): void {
    this.musicEnabled = enabled;
    if (!this.started) return;
    if (enabled) this.music.start();
    else this.music.stop(fadeSec);
  }

  /** Master ambience toggle — starts or fades bed and spawner. */
  setAmbienceEnabled(enabled: boolean, fadeSec = 1.5): void {
    this.ambienceEnabled = enabled;
    if (!this.started) return;
    if (enabled) {
      this.bed.start();
      this.spawner.start();
    } else {
      this.bed.stop(fadeSec);
      this.spawner.stop();
    }
  }

  /** The master music toggle's state. */
  get isMusicEnabled(): boolean {
    return this.musicEnabled;
  }

  /** The master ambience toggle state. */
  get isAmbienceEnabled(): boolean {
    return this.ambienceEnabled;
  }

  // ------------------------------------------------------------------ levels
  /** The music master volume. */
  setMusicVolume(v: number): void {
    this.musicVolume = clamp01(v);
    this.music.masterVolume = this.musicVolume;
    this.music.refresh();
  }

  /** The ambience master volume. */
  setAmbienceVolume(v: number): void {
    this.ambienceVolume = clamp01(v);
    this.bed.masterVolume = this.ambienceVolume;
    this.spawner.setMasterVolume(this.ambienceVolume);
  }

  /** The music master volume current value. */
  get musicVolumeLevel(): number {
    return this.musicVolume;
  }

  /** The ambience master volume current value. */
  get ambienceVolumeLevel(): number {
    return this.ambienceVolume;
  }

  // ------------------------------------------------------------------ profiles
  /** Swap the mix profile - a fine-trim over whatever level is active. */
  setProfile(name: ProfileName): void {
    this.profileName = name;
    this.profile = PROFILES[name];
    this.applyProfileVolumes();
  }

  /** The active profile name. */
  get profileNameCurrent(): ProfileName {
    return this.profileName;
  }

  /** Push the profile multipliers into the three children. */
  private applyProfileVolumes(): void {
    this.music.profileVolume = this.profile.musicVolume;
    this.bed.profileVolume = this.profile.bedVolume;
    this.spawner.setProfile(this.profile.gapScale, this.profile.eventVolume);
    this.music.refresh();
  }

  // ------------------------------------------------------------------ escalation
  /** How many escalation levels are available (0 if none were provided). */
  get levelCount(): number {
    return this.levels?.length ?? 0;
  }

  /** Current 0-based escalation level (or -1 if no levels were provided). */
  get levelIndex(): number {
    return this.levels ? this.currentLevel : -1;
  }

  /** Metadata of the current level (null when no levels were provided). */
  get levelInfo(): LevelInfo | null {
    return this.levels ? this.levels[this.currentLevel].info : null;
  }

  /** All level metadata, for HUDs and level-select UIs. */
  get levelInfos(): LevelInfo[] {
    return this.levels ? this.levels.map((l) => l.info) : [];
  }

  /**
   * Escalate / de-escalate the whole casino. Music, beds and the ambient
   * event mix transition live - nothing restarts, the room just turns into
   * a different room:
   *  - the current track finishes naturally (or skips, see options),
   *    then the new level's playlist takes over,
   *  - bed layers crossfade to the new mix (~5s),
   *  - event categories reschedule onto the new, usually denser cadence.
   *
   * Typical hookup: every time the player's bankroll crosses a tier
   * threshold (or the shoe changes), call setLevel with the new tier.
   */
  /** Escalate/de-escalate live — the target level's audio lazy-loads before the transition applies. */
  setLevel(level: number, opts?: SetLevelOptions): void {
    if (!this.levels) {
      console.warn('[soundscape] setLevel() called but no levels were provided');
      return;
    }
    if (level < 0 || level >= this.levels.length) {
      console.warn(`[soundscape] level ${level} out of range (0..${this.levels.length - 1})`);
      return;
    }
    if (level === this.currentLevel) return;
    const next = this.levels[level];
    const keys = this.keysFor ? this.keysFor(level).filter((k) => !k.startsWith('music_')) : []; // the new level's tracks ensure themselves at their own play (ruled 2026-11-10)
    this.loadThen(keys, () => this.applyLevel(next, opts));
  }

  /** The transition body — music retargets, beds crossfade, the spawner reschedules onto the new mix. */
  private applyLevel(next: SoundscapeLevel, opts?: SetLevelOptions): void {
    this.currentLevel = this.levels ? this.levels.indexOf(next) : 0;
    this.config = next;

    // music: retarget volume/gaps now; playlist lands at the next track
    this.music.setVolume(next.music.volume ?? 0.62);
    this.music.setGapSec(next.music.gapSec ?? [3, 9]);
    this.music.setCrossfadeSec(next.music.crossfadeSec ?? 3);
    this.music.setTrackGains(next.music.trackGains ?? {});
    this.music.setPlaylist(next.music.playlist, {
      skipToNew: opts?.musicTransition === 'skip',
    });

    // beds crossfade, spawner reschedules
    this.bed.reconfigure(next.bed, opts?.bedFadeSec ?? 5);
    this.spawner.reconfigure(next.events);

    this.onLevelChange?.(next.info);
  }

  /** Escalate one level up (no-op at the top). */
  levelUp(): void {
    if (this.levelIndex < this.levelCount - 1) this.setLevel(this.levelIndex + 1);
  }

  /** De-escalate one level down (no-op at the bottom). */
  levelDown(): void {
    if (this.levelIndex > 0) this.setLevel(this.levelIndex - 1);
  }

  // ------------------------------------------------------------------ live control
  /** Skip to the next jazz track. */
  nextTrack(): void {
    this.music.skip();
  }

  /** Fire an ambience category right now (e.g. 'cheer' after a blackjack). */
  trigger(category: string): boolean {
    return this.spawner.trigger(category);
  }

  /** Fire a specific asset key once, bypassing the category system. */
  playKeyOnce(key: string, volume = 0.5): void {
    this.adapter.playOneShot(key, { volume, rate: 1, detune: 0, pan: 0 });
  }

  /** The audibly-live track key. */
  get currentTrackKey(): string | null {
    return this.music.currentKey;
  }

  /** Seconds left of the current track, for HUDs. */
  get trackSecondsLeft(): number {
    return this.music.secondsLeft;
  }

  /** The live bed layers keys. */
  get bedLayerKeys(): string[] {
    return this.bed.activeKeys;
  }

  /** The live bed layers levels. */
  get bedLayerLevels(): number[] {
    return this.bed.layerLevels;
  }

  /** The event category names - the tuning tab rows. */
  get categories(): string[] {
    return this.spawner.categoryNames;
  }

  /** Seconds until the category next fire, null when idle. */
  nextEventIn(category: string): number | null {
    return this.spawner.nextIn(category);
  }

  /** Lifetime fires for one category. */
  fireCount(category: string): number {
    return this.spawner.fireCount(category);
  }

  /** Per-category toggle - the tuning tab checkboxes. */
  /** True while a category's toggle is on. */
  isCategoryEnabled(category: string): boolean {
    return this.spawner.isEnabled(category);
  }

  /** One random sample key from a category — the tuning tab's play buttons. */
  categorySampleKey(category: string): string | null {
    return this.spawner.sampleKey(category);
  }

  /** Per-category toggle - the tuning tab checkboxes. */
  setCategoryEnabled(category: string, enabled: boolean): void {
    this.spawner.setEnabled(category, enabled);
  }

  /** Whether the backend supports detune and pan. */
  get isWebAudio(): boolean {
    return this.adapter.isWebAudio;
  }

  // ------------------------------------------------------------------ suspend
  /** Pause the whole soundscape (tab hidden). Auto-wired to visibilitychange. */
  /** Pause the whole soundscape (tab hidden). */
  suspend(): void {
    if (this.suspended || !this.started) return;
    this.suspended = true;
    this.tick.pause();
    this.music.suspend();
    this.bed.suspend();
    this.spawner.suspend();
  }

  /** Unfreeze after a suspend. */
  resume(): void {
    if (!this.suspended || this.destroyed) return;
    this.suspended = false;
    this.tick.resume();
    this.music.resume();
    this.bed.resume();
    this.spawner.resume();
  }

  // ------------------------------------------------------------------ duck bus
  /** Arm the duck envelope - big events dip the room, then it breathes back. */
  private duck(duckCfg: { amount?: number; attackSec?: number; releaseSec?: number }): void {
    const amount = clamp01(duckCfg.amount ?? 0.5);
    const attackSec = Math.max(0.02, duckCfg.attackSec ?? 0.15);
    const releaseSec = Math.max(0.2, duckCfg.releaseSec ?? 2.5);
    this.duckTarget = amount;
    this.duckAttackPerTick = (1 - amount) / ((attackSec * 1000) / 60);
    // release brings level from `amount` back to 1
    this.duckReleasePerTick = (1 - amount) / ((releaseSec * 1000) / 60);
    // hold the duck briefly (attack holds while the cheer plays), then release
    if (this.duckReleaseTimer !== null) clearTimeout(this.duckReleaseTimer);
    this.duckReleaseTimer = setTimeout(() => {
      this.duckTarget = 1;
    }, Math.max(attackSec, 0.6) * 1000);
  }

  /** The 60ms heartbeat: ease the duck envelope and tick the children. */
  private onTick(): void {
    // duck envelope easing
    if (this.duckEnvelope < this.duckTarget) {
      this.duckEnvelope = Math.min(this.duckTarget, this.duckEnvelope + this.duckReleasePerTick);
    } else if (this.duckEnvelope > this.duckTarget) {
      this.duckEnvelope = Math.max(this.duckTarget, this.duckEnvelope - this.duckAttackPerTick);
    }

    this.music.duckLevel = this.duckEnvelope;
    this.bed.duckLevel = this.duckEnvelope;
    this.music.tick();
    this.bed.tick(); // fast ducking response; bed also drifts on its own 100ms tick
  }
}
