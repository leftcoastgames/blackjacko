/**
 * The smooth-jazz radio station: a shuffled playlist with no immediate
 * repeats, A/B sound instances for click-free crossfades, optional gaps
 * between tracks, and wall-clock position tracking that survives pauses.
 */
import type { AnySound, SoundAdapter } from './sound-adapter.ts';
import type { MusicConfig, ResolvedMusicConfig } from './types.ts';
import { ManagedTimeout, formatClock, maybeUnref, rand, shuffle } from './util.ts';

interface ChannelSlot {
  sound: AnySound | null;
  key: string | null;
  envelope: number; // 0..1
  envelopeTarget: number;
  envelopeStep: number; // per tick
  envelopeTimer: ReturnType<typeof setInterval> | null;
  /** wall-clock playback tracking */
  playStartedAt: number; // Date.now() when playback (re)started
  pausedAt: number | null; // Date.now() while paused, else null
}

export interface MusicChannelHooks {
  onTrackChange?: (key: string) => void;
  /** The staggered load law (ruled 2026-11-10): each next track ensures itself resident before the spin-up — a failed load skips the track. */
  ensureKey?: (key: string) => Promise<void>;
}

const ENV_TICK_MS = 50;

/** The A/B crossfading music channel — shuffled playlist, gaps, wall-clock position. */
export class MusicChannel {
  private readonly cfg: ResolvedMusicConfig;
  private queue: string[] = [];
  private lastKey: string | null = null;

  private readonly slotA: ChannelSlot;
  private readonly slotB: ChannelSlot;
  private live: 'a' | 'b' = 'a';

  private state: 'stopped' | 'playing' | 'stopping' = 'stopped';
  private transitionTimer: ManagedTimeout | null = null;

  /** Multipliers owned by the manager. */
  profileVolume = 1;
  masterVolume = 1;
  duckLevel = 1;

  constructor(
    private readonly adapter: SoundAdapter,
    cfg: MusicConfig,
    private readonly hooks: MusicChannelHooks = {},
  ) {
    this.cfg = {
      playlist: cfg.playlist,
      volume: cfg.volume ?? 0.62,
      crossfadeSec: cfg.crossfadeSec ?? 3,
      gapSec: cfg.gapSec ?? [3, 9],
      shuffle: cfg.shuffle ?? true,
      trackGains: cfg.trackGains ?? {},
    };
    this.slotA = this.makeSlot();
    this.slotB = this.makeSlot();
  }

  /** One empty channel slot. */
  private makeSlot(): ChannelSlot {
    return {
      sound: null, key: null, envelope: 0, envelopeTarget: 0,
      envelopeStep: 0, envelopeTimer: null,
      playStartedAt: 0, pausedAt: null,
    };
  }

  // ------------------------------------------------------------------ state
  /** True while the channel is playing. */
  get isPlaying(): boolean {
    return this.state === 'playing';
  }

  /** The audibly-live track's key, null in silence. */
  get currentKey(): string | null {
    return this.liveSlot.key;
  }

  /** Seconds left of the currently audible track (approx, for HUDs). */
  get secondsLeft(): number {
    const slot = this.liveSlot;
    if (!slot.sound || !slot.key) return 0;
    return Math.max(0, slot.sound.duration - this.positionSecOf(slot));
  }

  /** Wall-clock position of the live track. */
  get positionSec(): number {
    return this.positionSecOf(this.liveSlot);
  }

  /** Human label for HUDs - key and clock, or silence. */
  get label(): string {
    const k = this.currentKey;
    return k ? `${k} \u00b7 ${formatClock(this.positionSec)}` : 'silence';
  }

  /** The liveSlot law. */
  private get liveSlot(): ChannelSlot {
    return this.live === 'a' ? this.slotA : this.slotB;
  }

  /** The idleSlot law. */
  private get idleSlot(): ChannelSlot {
    return this.live === 'a' ? this.slotB : this.slotA;
  }

  /** Wall-clock playback position of one slot. */
  private positionSecOf(slot: ChannelSlot): number {
    if (!slot.sound) return 0;
    const end = slot.pausedAt ?? Date.now();
    return Math.max(0, (end - slot.playStartedAt) / 1000);
  }

  // ------------------------------------------------------------------ queue
  /** Reshuffle the playlist, avoiding an immediate repeat of the last track. */
  private refillQueue(): void {
    let keys = this.cfg.playlist.slice();
    if (this.cfg.shuffle) {
      keys = shuffle(keys);
      // avoid the same track twice in a row across queue refills
      if (keys.length > 1 && this.lastKey && keys[0] === this.lastKey) {
        [keys[0], keys[1]] = [keys[1], keys[0]];
      }
    }
    this.queue = keys;
  }

  /** Pop the next track, refilling the queue when it runs dry. */
  private nextKey(): string | null {
    if (this.cfg.playlist.length === 0) return null;
    if (this.queue.length === 0) this.refillQueue();
    const k = this.queue.shift();
    this.lastKey = k ?? this.lastKey;
    return k ?? null;
  }

  /** Peek the queue's first spin-up key without consuming — the staggered wake ensures exactly this one (ruled 2026-11-10). */
  headTrack(): string | null {
    if (this.cfg.playlist.length === 0) return null;
    if (this.queue.length === 0) this.refillQueue();
    return this.queue[0] ?? null;
  }

  // ------------------------------------------------------------------ control
  /** Begin the rotation — the first track ensures itself resident, then fades in. */
  async start(): Promise<void> {
    if (this.state === 'playing' || this.cfg.playlist.length === 0) return;
    this.state = 'playing';
    const key = await this.nextKey();
    if (key) await this.spinUp(key);
  }

  /** Skip to the next track with a quick fade (immediate, no gap). */
  async skip(): Promise<void> {
    if (this.state !== 'playing') return;
    this.transitionTimer?.cancel();
    const old = this.liveSlot;
    this.fadeSlot(old, 0, 0.8, () => this.releaseSlot(old));
    const key = await this.nextKey();
    if (key) await this.spinUp(key);
  }

  /** Fade out and stop the rotation. */
  stop(fadeSec = 2): void {
    if (this.state === 'stopped') return;
    this.state = 'stopping';
    this.transitionTimer?.cancel();
    this.transitionTimer = null;
    for (const slot of [this.slotA, this.slotB]) {
      this.fadeSlot(slot, 0, fadeSec, () => this.releaseSlot(slot));
    }
    const t = setTimeout(() => {
      this.state = 'stopped';
    }, fadeSec * 1000 + 80);
    maybeUnref(t);
  }

  /** Release both slots and every timer. */
  destroy(): void {
    this.transitionTimer?.cancel();
    this.transitionTimer = null;
    this.releaseSlot(this.slotA);
    this.releaseSlot(this.slotB);
    this.state = 'stopped';
  }

  /** External volume change - applied immediately. */
  refresh(): void {
    this.applyVolumes();
  }

  // ------------------------------------------------------------------ live reconfig (level changes)
  /**
   * Swap the playlist live. The currently playing track finishes naturally
   * (radio-station style); the next track comes from the new list. Pass
   * `{ skipToNew: true }` to crossfade into a new-list track right away.
   */
  /** Retarget the playlist - live on skip, else at the next natural track. */
  setPlaylist(keys: string[], opts?: { skipToNew?: boolean }): void {
    this.cfg.playlist = keys.slice();
    this.queue = [];
    if (this.cfg.playlist.length === 0) return;
    if (opts?.skipToNew && this.state === 'playing') this.skip();
  }

  /** Live music volume change (config level, 0..1). */
  setVolume(v: number): void {
    this.cfg.volume = Math.max(0, Math.min(1, v));
    this.applyVolumes();
  }

  /** Live between-tracks gap change. */
  setGapSec(range: [number, number]): void {
    this.cfg.gapSec = [Math.max(0, range[0]), Math.max(0, range[1])];
  }

  /** Live crossfade length change (applies from the next transition). */
  setCrossfadeSec(sec: number): void {
    this.cfg.crossfadeSec = Math.max(0.2, sec);
  }

  /** Live per-track gain overrides (replaces the previous map). */
  setTrackGains(gains: Record<string, number>): void {
    this.cfg.trackGains = { ...gains };
    this.applyVolumes();
  }

  /** Tab hidden: freeze the wall clocks and timers. */
  suspend(): void {
    this.transitionTimer?.pause();
    for (const slot of [this.slotA, this.slotB]) {
      if (slot.sound && slot.pausedAt === null) {
        slot.pausedAt = Date.now();
        try {
          slot.sound.pause();
        } catch {
          /* noop */
        }
      }
    }
  }

  /** Tab visible again: unfreeze. */
  resume(): void {
    this.transitionTimer?.resume();
    for (const slot of [this.slotA, this.slotB]) {
      if (slot.sound && slot.pausedAt !== null) {
        // shift the wall-clock origin so position keeps tracking the audio
        slot.playStartedAt += Date.now() - slot.pausedAt;
        slot.pausedAt = null;
        try {
          slot.sound.resume();
        } catch {
          /* noop */
        }
      }
    }
  }

  // ------------------------------------------------------------------ flow
  /** Take the between-tracks gap, ensure the next track resident, then crossfade the idle slot up and the old one out. */
  private async beginNextTrack(): Promise<void> {
    if (this.state !== 'playing') return;
    const key = await this.nextKey();
    if (!key) return;

    const gap = rand(this.cfg.gapSec[0], this.cfg.gapSec[1]);
    if (gap > 0.05) {
      this.transitionTimer = new ManagedTimeout(
        () => void this.spinUp(key),
        gap * 1000,
      );
    } else {
      await this.spinUp(key);
    }
  }

  /** Create the incoming track sound, paused at zero volume — its key ensures itself resident first (ruled 2026-11-10); a failed ensure skips the track, the rotation moves on. */
  private async spinUp(key: string): Promise<void> {
    if (this.state !== 'playing') return;
    try {
      await this.hooks.ensureKey?.(key);
    } catch {
      this.scheduleFollowup();
      return;
    }
    if (this.state !== 'playing') return; // the ensure can outlast a stop — never resurrect
    const slot = this.idleSlot;
    this.releaseSlot(slot); // safety

    let sound: AnySound;
    try {
      sound = this.adapter.create(key, { volume: 0, loop: false });
    } catch {
      this.scheduleFollowup();
      return;
    }
    slot.sound = sound;
    slot.key = key;
    slot.playStartedAt = Date.now();
    slot.pausedAt = null;

    let played = false;
    try {
      played = sound.play({ volume: 0 });
    } catch {
      played = false;
    }
    if (!played) {
      this.releaseSlot(slot);
      this.scheduleFollowup();
      return;
    }

    // new slot becomes the live one; old one fades out
    this.live = this.live === 'a' ? 'b' : 'a';
    const fadeIn = Math.max(0.4, this.cfg.crossfadeSec);
    this.fadeSlot(slot, 1, fadeIn);

    const old = this.idleSlot;
    if (old.sound) {
      this.fadeSlot(old, 0, Math.max(0.4, this.cfg.crossfadeSec), () =>
        this.releaseSlot(old),
      );
    }

    this.hooks.onTrackChange?.(key);
    this.scheduleFollowup();
  }

  /** Schedule the fade-out just before the track ends, then the gap, then the next track. */
  private scheduleFollowup(): void {
    this.transitionTimer?.cancel();
    const slot = this.liveSlot;
    if (!slot.sound || !slot.key || this.state !== 'playing') return;

    const duration = slot.sound.duration > 0 ? slot.sound.duration : 180;
    const fade = Math.max(0.4, this.cfg.crossfadeSec);
    const fadeOutAt = Math.max(0.4, duration - fade);
    const remaining = Math.max(0.25, fadeOutAt - this.positionSecOf(slot));

    this.transitionTimer = new ManagedTimeout(() => {
      const cur = this.liveSlot;
      this.fadeSlot(cur, 0, fade, () => this.releaseSlot(cur));
      this.beginNextTrack();
    }, remaining * 1000);
  }

  // ------------------------------------------------------------------ slots
  /** Ease a slot envelope toward a target, releasing at zero. */
  private fadeSlot(
    slot: ChannelSlot,
    target: number,
    sec: number,
    done?: () => void,
  ): void {
    if (slot.envelopeTimer !== null) clearInterval(slot.envelopeTimer);
    slot.envelopeTarget = target;
    const ticks = Math.max(1, Math.round((sec * 1000) / ENV_TICK_MS));
    slot.envelopeStep = Math.abs(target - slot.envelope) / ticks || 0;

    slot.envelopeTimer = setInterval(() => {
      const dir = Math.sign(slot.envelopeTarget - slot.envelope);
      if (dir !== 0) {
        slot.envelope += dir * slot.envelopeStep;
        if (dir > 0 && slot.envelope > slot.envelopeTarget) slot.envelope = slot.envelopeTarget;
        if (dir < 0 && slot.envelope < slot.envelopeTarget) slot.envelope = slot.envelopeTarget;
      }
      this.applyVolumes();
      if (dir === 0 || slot.envelope === slot.envelopeTarget) {
        if (slot.envelopeTimer !== null) clearInterval(slot.envelopeTimer);
        slot.envelopeTimer = null;
        if (slot.envelopeTarget === 0 && slot.envelope === 0) done?.();
      }
    }, ENV_TICK_MS);
  }

  /** Stop, destroy, and empty one slot. */
  private releaseSlot(slot: ChannelSlot): void {
    if (slot.envelopeTimer !== null) clearInterval(slot.envelopeTimer);
    slot.envelopeTimer = null;
    try {
      slot.sound?.stop();
    } catch {
      /* noop */
    }
    try {
      slot.sound?.destroy();
    } catch {
      /* noop */
    }
    slot.sound = null;
    slot.key = null;
    slot.envelope = 0;
    slot.envelopeTarget = 0;
  }

  /** Write every slot composite volume through the adapter. */
  private applyVolumes(): void {
    for (const slot of [this.slotA, this.slotB]) {
      if (!slot.sound || !slot.key) continue;
      const trackGain = this.cfg.trackGains[slot.key] ?? 1;
      const v = Math.max(
        0,
        Math.min(
          1,
          trackGain *
            this.cfg.volume *
            this.profileVolume *
            this.masterVolume *
            this.duckLevel *
            slot.envelope,
        ),
      );
      this.adapter.setVolume(slot.sound, v);
    }
  }

  /** Called by the manager's central tick. */
  tick(): void {
    this.applyVolumes();
  }
}
