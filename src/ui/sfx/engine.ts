/**
 * The synth engine — raw Web Audio, no samples: oscillators, filtered noise,
 * FM chimes, Karplus-Strong plucks, and envelopes over one master bus (gain,
 * lowpass, compressor). Every arcade sound in the game composes from these.
 */

/** One steady tone: type, frequency, duration, level, and start offset. */
export interface ToneOpts {
  freq: number;
  dur?: number;
  type?: OscillatorType;
  gain?: number;
  at?: number;
}

/** One pitch sweep: from gliding to (or toward) a target over the duration. */
export interface SweepOpts {
  from: number;
  to: number;
  dur?: number;
  type?: OscillatorType;
  gain?: number;
  at?: number;
}

/** One filtered noise burst — the flits, snaps, hisses, and shatters. */
export interface NoiseOpts {
  dur?: number;
  gain?: number;
  at?: number;
  type?: BiquadFilterType;
  freq?: number;
  q?: number;
  to?: number;
}

/** One FM bell: carrier ring at freq, modulator at ratio, index decaying. */
export interface ChimeOpts {
  freq: number;
  dur?: number;
  gain?: number;
  at?: number;
  ratio?: number;
  index?: number;
}

/** One low body thump with a noise click — the landing thud. */
export interface ThudOpts {
  gain?: number;
  at?: number;
  freq?: number;
}

/** One Karplus-Strong plucked string — the guitar and harp voice. */
export interface PluckOpts {
  freq: number;
  dur?: number;
  gain?: number;
  at?: number;
}

/** One arpeggio: notes in Hz, one step apart, each a short tone. */
export interface ArpOpts {
  notes: number[];
  step?: number;
  noteDur?: number;
  type?: OscillatorType;
  gain?: number;
  at?: number;
}

/** The engine's public face — recipes compose these, tests fake them. */
export interface SfxEngine {
  tone(o: ToneOpts): void;
  sweep(o: SweepOpts): void;
  noise(o: NoiseOpts): void;
  chime(o: ChimeOpts): void;
  thud(o: ThudOpts): void;
  pluck(o: PluckOpts): void;
  arp(o: ArpOpts): void;
  setVolume(v: number): void;
  setMuted(m: boolean): void;
  duckDb(db: number, ms: number): void;
  unduck(ms: number): void;
  sweepFilter(freq: number, ms: number): void;
  resume(): void;
}

/** A4 = 440; semitones up (or down) from it, 12 per octave. */
export function noteFreq(semi: number): number {
  return 440 * Math.pow(2, semi / 12);
}

/** Major-pentatonic degree i from A4 — the game's shared scale ladder. */
export function pentatonic(i: number, base = 0): number {
  const table = [0, 2, 4, 7, 9];
  const oct = Math.floor(i / 5);
  const step = table[((i % 5) + 5) % 5] as number;
  return noteFreq(base + step + oct * 12);
}

/** The maximum simultaneous voices — beyond this, new sounds are skipped. */
const VOICE_CAP = 14;

/** Render one Karplus-Strong string into an offline buffer — the burst runs in plain JS, so no live feedback cycle ever enters the graph. */
function renderPluck(ctx: BaseAudioContext, freq: number, dur: number): AudioBuffer {
  const sr = ctx.sampleRate;
  const n = Math.max(1, Math.floor(dur * sr));
  const buf = ctx.createBuffer(1, n, sr);
  const out = buf.getChannelData(0);
  const period = Math.max(2, Math.round(sr / Math.max(60, freq)));
  const line = new Float32Array(period);
  for (let i = 0; i < period; i++) line[i] = Math.random() * 2 - 1;
  let idx = 0;
  for (let i = 0; i < n; i++) {
    const cur = line[idx] as number;
    out[i] = cur;
    line[idx] = (cur + (line[(idx + 1) % period] as number)) * 0.5 * 0.996;
    idx = (idx + 1) % period;
  }
  return buf;
}

/** The real engine: lazily opens its AudioContext on the first gesture-safe call. */
export function createEngine(): SfxEngine {
  const ctxRef: { ctx?: AudioContext } = {};
  let master: GainNode | undefined;
  let filter: BiquadFilterNode | undefined;
  let comp: DynamicsCompressorNode | undefined;
  let noiseBuf: AudioBuffer | undefined;
  let muted = false;
  let volume = 0.8;
  let voices = 0;

  /** Open (or reuse) the context and its master chain. */
  const bus = (): AudioContext | undefined => {
    if (ctxRef.ctx) return ctxRef.ctx;
    try {
      const Ctor = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctor) return undefined;
      const ctx = new Ctor();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : volume;
      filter = ctx.createBiquadFilter();
      filter.type = "lowpass";
      filter.frequency.value = 20000;
      comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -18;
      comp.ratio.value = 6;
      master.connect(filter);
      filter.connect(comp);
      comp.connect(ctx.destination);
      noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
      const data = noiseBuf.getChannelData(0);
      for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
      ctxRef.ctx = ctx;
      return ctx;
    } catch {
      return undefined;
    }
  };

  /** Bookkeep one voice: returns true when the cap allows it. */
  const claim = (ctx: AudioContext): boolean => {
    if (voices >= VOICE_CAP) return false;
    voices += 1;
    ctx.resume().catch(() => undefined);
    return true;
  };

  /** Release a voice after its tail ends: endsAt is the relative offset the caller passed (at + dur), never context time. */
  const release = (ctx: AudioContext, endsAt: number): void => {
    setTimeout(() => {
      voices -= 1;
    }, Math.max(0, endsAt * 1000) + 120);
  };

  /** Build the standard gain envelope: instant attack, exponential decay. */
  const env = (ctx: AudioContext, at: number, dur: number, gain: number): GainNode => {
    const g = ctx.createGain();
    const t0 = ctx.currentTime + at;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t0 + 0.005);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    g.connect(master as GainNode);
    return g;
  };

  /** The engine's eight primitives over the shared bus. */
  const engine: SfxEngine = {
    tone(o) {
      const ctx = bus();
      if (!ctx || !claim(ctx)) return;
      const dur = o.dur ?? 0.12;
      const at = o.at ?? 0;
      const osc = ctx.createOscillator();
      osc.type = o.type ?? "square";
      osc.frequency.value = o.freq;
      osc.connect(env(ctx, at, dur, o.gain ?? 0.14));
      osc.start(ctx.currentTime + at);
      osc.stop(ctx.currentTime + at + dur + 0.02);
      release(ctx, at + dur);
    },
    sweep(o) {
      const ctx = bus();
      if (!ctx || !claim(ctx)) return;
      const dur = o.dur ?? 0.18;
      const at = o.at ?? 0;
      const t0 = ctx.currentTime + at;
      const osc = ctx.createOscillator();
      osc.type = o.type ?? "sine";
      osc.frequency.setValueAtTime(Math.max(20, o.from), t0);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, o.to), t0 + dur);
      osc.connect(env(ctx, at, dur, o.gain ?? 0.14));
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
      release(ctx, at + dur);
    },
    noise(o) {
      const ctx = bus();
      if (!ctx || !claim(ctx) || !noiseBuf) return;
      const dur = o.dur ?? 0.08;
      const at = o.at ?? 0;
      const t0 = ctx.currentTime + at;
      const src = ctx.createBufferSource();
      src.buffer = noiseBuf;
      src.loop = true;
      const bq = ctx.createBiquadFilter();
      bq.type = o.type ?? "bandpass";
      bq.Q.value = o.q ?? 1.1;
      bq.frequency.setValueAtTime(Math.max(40, o.freq ?? 1800), t0);
      if (o.to !== undefined) bq.frequency.exponentialRampToValueAtTime(Math.max(40, o.to), t0 + dur);
      const g = env(ctx, at, dur, o.gain ?? 0.18);
      src.connect(bq);
      bq.connect(g);
      src.start(t0);
      src.stop(t0 + dur + 0.02);
      release(ctx, at + dur);
    },
    chime(o) {
      const ctx = bus();
      if (!ctx || !claim(ctx)) return;
      const dur = o.dur ?? 0.6;
      const at = o.at ?? 0;
      const t0 = ctx.currentTime + at;
      const carrier = ctx.createOscillator();
      carrier.type = "sine";
      carrier.frequency.value = o.freq;
      const mod = ctx.createOscillator();
      mod.type = "sine";
      mod.frequency.value = o.freq * (o.ratio ?? 2.01);
      const modGain = ctx.createGain();
      const index = o.index ?? o.freq * 1.5;
      modGain.gain.setValueAtTime(index, t0);
      modGain.gain.exponentialRampToValueAtTime(1, t0 + dur * 0.6);
      mod.connect(modGain);
      modGain.connect(carrier.frequency);
      carrier.connect(env(ctx, at, dur, o.gain ?? 0.16));
      mod.start(t0);
      carrier.start(t0);
      mod.stop(t0 + dur + 0.02);
      carrier.stop(t0 + dur + 0.02);
      release(ctx, at + dur);
    },
    thud(o) {
      const ctx = bus();
      if (!ctx) return;
      engine.sweep({ from: (o.freq ?? 120) * 1.6, to: o.freq ?? 55, dur: 0.14, type: "sine", gain: o.gain ?? 0.3, at: o.at });
      engine.noise({ dur: 0.03, gain: (o.gain ?? 0.3) * 0.5, at: o.at, type: "lowpass", freq: 900 });
    },
    pluck(o) {
      const ctx = bus();
      if (!ctx || !claim(ctx)) return;
      const dur = o.dur ?? 0.5;
      const at = o.at ?? 0;
      const t0 = ctx.currentTime + at;
      const src = ctx.createBufferSource();
      src.buffer = renderPluck(ctx, o.freq, dur);
      src.connect(env(ctx, at, dur, o.gain ?? 0.2));
      src.start(t0);
      src.stop(t0 + dur + 0.02);
      release(ctx, at + dur);
    },
    arp(o) {
      const step = o.step ?? 0.06;
      const noteDur = o.noteDur ?? 0.11;
      for (const [i, f] of o.notes.entries()) {
        engine.tone({ freq: f, dur: noteDur, type: o.type, gain: o.gain, at: (o.at ?? 0) + i * step });
      }
    },
    setVolume(v) {
      volume = Math.max(0, Math.min(1, v));
      if (master && !muted) master.gain.value = volume;
    },
    setMuted(m) {
      muted = m;
      if (master) master.gain.value = m ? 0 : volume;
    },
    duckDb(db, ms) {
      const ctx = bus();
      if (!ctx || !master) return;
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.linearRampToValueAtTime(Math.max(0.0001, volume * Math.pow(10, db / 20)), ctx.currentTime + ms / 1000);
    },
    unduck(ms) {
      const ctx = bus();
      if (!ctx || !master) return;
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.linearRampToValueAtTime(muted ? 0 : volume, ctx.currentTime + ms / 1000);
    },
    sweepFilter(freq, ms) {
      const ctx = bus();
      if (!ctx || !filter) return;
      filter.frequency.cancelScheduledValues(ctx.currentTime);
      filter.frequency.linearRampToValueAtTime(Math.max(100, freq), ctx.currentTime + ms / 1000);
    },
    resume() {
      const ctx = bus();
      if (ctx && ctx.state === "suspended") void ctx.resume();
    },
  };
  return engine;
}
