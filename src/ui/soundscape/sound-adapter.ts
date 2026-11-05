/**
 * The single seam between the engine and Phaser's sound API — feature
 * detection, variance, and the autoplay unlock live here, so porting to
 * another backend rewrites only this file. Phaser stays type-only (headless).
 */
import type Phaser from 'phaser';

/**
 * Phaser's Scene.sound is a union of NoAudio/HTML5/WebAudio managers, and in
 * Phaser 4 the concrete sound classes (WebAudioSound / HTML5AudioSound) carry
 * volume/seek/detune/pan while BaseSound does not - so we widen the type and
 * feature-detect at runtime. All calls are wrapped defensively downstream.
 */
export type AnySound = Phaser.Sound.BaseSound & {
  volume: number;
  mute: boolean;
  loop: boolean;
  seek: number;
  rate: number;
  detune?: number;
  pan?: number;
  setVolume?: (value: number) => unknown;
  setMute?: (value: boolean) => unknown;
  setLoop?: (value: boolean) => unknown;
  setRate?: (value: number) => unknown;
  setSeek?: (value: number) => unknown;
  setDetune?: (value: number) => unknown;
  setPan?: (value: number) => unknown;
};

export interface OneShotOptions {
  volume: number;
  /** Playback rate multiplier (1 = normal). Changes speed AND pitch. */
  rate?: number;
  /** Detune in cents -1200..1200 (Web Audio only). */
  detune?: number;
  /** Stereo pan -1..1 (Web Audio only, ignored on iOS/Safari). */
  pan?: number;
  /** Start offset in seconds (overrides seekWindowSec). */
  seek?: number;
  /**
   * For long sources (laughter reels, chatter): play a random window of
   * this many seconds instead of always starting from the top.
   */
  seekWindowSec?: number;
  loop?: boolean;
}

/** The engine-to-Phaser sound seam — creation, variance, unlock, and safe volume writes. */
export class SoundAdapter {
  private readonly manager: Phaser.Sound.BaseSoundManager;

  constructor(scene: Phaser.Scene) {
    this.manager = scene.sound;
  }

  /** True while the browser autoplay policy still blocks audio. */
  get locked(): boolean {
    return this.manager.locked;
  }

  /** Runs `cb` as soon as audio is unlocked (immediately if it already is). */
  onceUnlocked(cb: () => void): void {
    if (!this.locked) {
      cb();
      return;
    }
    this.manager.once('unlocked' as never, cb);
  }

  /** Create a persistent (non auto-destroying) sound instance. */
  create(key: string, opts?: { volume?: number; loop?: boolean }): AnySound {
    const s = this.manager.add(key, {
      volume: opts?.volume ?? 1,
      loop: !!opts?.loop,
    });
    return s as AnySound;
  }

  /** Safely set volume on any backend. */
  setVolume(s: AnySound, v: number): void {
    try {
      if (typeof s.setVolume === 'function') s.setVolume(v);
      else s.volume = v;
    } catch {
      /* sound may already be destroyed */
    }
  }

  /** Play a one-shot with variance; auto-destroys on completion, null on failure. */
  playOneShot(
    key: string,
    opts: OneShotOptions,
    onComplete?: (s: AnySound) => void,
  ): AnySound | null {
    let s: AnySound;
    try {
      s = this.create(key, { volume: opts.volume });
    } catch {
      return null;
    }

    // duration is known as soon as the decoded buffer sits in the cache.
    // If a seek window is requested for long sources, pick a random entry
    // point such that the window fits inside the file.
    let seek = opts.seek ?? 0;
    const windowSec = opts.seekWindowSec ?? 0;
    if (seek <= 0 && windowSec > 0 && s.duration > windowSec + 1) {
      seek = Math.random() * Math.max(0, s.duration - windowSec);
    }
    if (seek > 0 && s.duration > 0) {
      seek = Math.min(seek, Math.max(0, s.duration - 0.25));
    }

    const config: Record<string, number | boolean> = { volume: opts.volume };
    if (opts.rate !== undefined) config.rate = opts.rate;
    if (opts.detune !== undefined) config.detune = opts.detune;
    if (opts.pan !== undefined) config.pan = opts.pan;
    if (seek > 0) config.seek = seek;
    if (opts.loop) config.loop = true;

    let played = false;
    try {
      played = s.play(config as Phaser.Types.Sound.SoundConfig);
    } catch {
      played = false;
    }
    if (!played) {
      try {
        s.destroy();
      } catch {
        /* already gone */
      }
      return null;
    }

    const cleanup = (): void => {
      try {
        s.destroy();
      } catch {
        /* already gone */
      }
    };
    s.once('complete' as never, () => {
      cleanup();
      onComplete?.(s);
    });
    return s;
  }

  /** True if the current backend is Web Audio (supports detune, pan) — duck-typed so node tests never load the engine. */
  get isWebAudio(): boolean {
    return (this.manager as unknown as { context?: unknown }).context !== undefined;
  }
}
