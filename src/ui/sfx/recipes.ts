/**
 * The recipe book — every arcade sound in the game, composed from the synth
 * engine's eight primitives. One shared pentatonic ladder keeps escalation
 * cohesive; each side bet speaks a motif pun only synthesis can pull off.
 */
import { noteFreq as N, pentatonic as P, type SfxEngine } from "./engine.ts";
import type { SfxCategory } from "../fx/types.ts";

/** One sound: registered once, played by id from effects or the debug menu. */
export interface SfxDef {
  /** stable id — the menu, catalog, and effect pairings key on it */
  id: string;
  /** human label in the debug menu */
  label: string;
  /** menu grouping */
  category: SfxCategory;
  /** one-line description for the catalog and tooltip */
  desc: string;
  /** on at boot unless the operator says otherwise */
  defaultEnabled: boolean;
  /** play the sound through an engine (or a fake, in tests) */
  play: (e: SfxEngine) => void;
}

/** A short percussive tick — the atom of clicks, knocks, and odometers. */
const tick = (e: SfxEngine, at: number, freq = 2400, gain = 0.1): void => {
  e.noise({ at, dur: 0.018, gain, type: "bandpass", freq, q: 3 });
};

/** One wooden knock — the trips and demolition's stress cracks. */
const knock = (e: SfxEngine, at: number, freq = 320): void => {
  e.tone({ at, freq, dur: 0.07, type: "triangle", gain: 0.22 });
  tick(e, at, freq * 4, 0.06);
};

/** The glass family: bright burst plus detuning chimes — tier 1..3. */
const glass = (e: SfxEngine, tier: number): void => {
  e.noise({ dur: 0.09, gain: 0.26, type: "highpass", freq: 3200 });
  const base = 1400;
  const count = 2 + tier * 2;
  for (let i = 0; i < count; i++) {
    e.chime({ at: 0.03 + i * 0.055, freq: base * Math.pow(0.93, i), dur: 0.5 - i * 0.05, gain: 0.09 });
  }
  if (tier >= 2) e.noise({ at: 0.24, dur: 0.3, gain: 0.12, type: "bandpass", freq: 2200, q: 0.7 });
  if (tier >= 3) e.thud({ at: 0, gain: 0.22, freq: 60 });
};

/** The demolition family: rumble, crack, debris — tier 1..3. */
const demolish = (e: SfxEngine, tier: number): void => {
  e.noise({ dur: 0.35, gain: 0.2, type: "lowpass", freq: 160, to: 90 });
  const cracks = 1 + tier;
  for (let i = 0; i < cracks; i++) knock(e, 0.12 + i * 0.09, 260 - i * 30);
  const debris = 2 + tier * 2;
  for (let i = 0; i < debris; i++) tick(e, 0.3 + i * 0.07, 900 + Math.random() * 1400, 0.08);
  if (tier >= 3) e.thud({ at: 0.05, gain: 0.3, freq: 45 });
};

/** One rising pentatonic run of n notes — the win and streak language. */
const runUp = (e: SfxEngine, n: number, step = 0.07, gain = 0.14): void => {
  for (let i = 0; i < n; i++) e.tone({ at: i * step, freq: P(i), dur: 0.12, type: "square", gain });
};

/** The castanet pair — two tight ticks, the flamenco consonant. */
const castanet = (e: SfxEngine, at: number, gain = 0.13): void => {
  tick(e, at, 3000, gain);
  tick(e, at + 0.035, 2600, gain * 0.8);
};

/** The palmas clap — a bandpassed handclap for the olé finish. */
const palmas = (e: SfxEngine, at: number, gain = 0.14): void => {
  e.noise({ at, dur: 0.05, gain, type: "bandpass", freq: 1300, q: 1.4 });
  e.noise({ at: at + 0.02, dur: 0.04, gain: gain * 0.7, type: "bandpass", freq: 1100, q: 1.4 });
};

/** The full recipe registry, in menu order. */
/** The reel-stop beat schedule in seconds — the recipes and the slot effects dance to this same clock. */
export const SP21_REEL_STOPS = [0.55, 1.0, 1.45] as const;

export const SFX_DEFS: SfxDef[] = [
  // --- cards: the flit family ---
  { id: "card-flit", label: "Card flit", category: "cards", desc: "A 45ms bandpass noise sweep — every card's flight.", defaultEnabled: true,
    play: (e) => e.noise({ dur: 0.045, gain: 0.16, type: "bandpass", freq: 1400, to: 2600, q: 1.2 }) },
  { id: "card-snap", label: "Card snap", category: "cards", desc: "The landing: a click plus a micro square tick.", defaultEnabled: true,
    play: (e) => {
      tick(e, 0, 2200, 0.16);
      e.tone({ at: 0.005, freq: 640, dur: 0.03, type: "square", gain: 0.08 });
    } },
  { id: "shuffle-fwips", label: "Shuffle — waterfall fwips", category: "cards", desc: "A run of card fwips at the waterfall's cadence.", defaultEnabled: true,
    play: (e) => {
      for (let i = 0; i < 14; i++) e.noise({ at: i * 0.14, dur: 0.05, gain: 0.12, type: "bandpass", freq: 1500 + (i % 3) * 220, q: 1.4 });
    } },
  { id: "shuffle-arcs", label: "Shuffle — arcs and riffle", category: "cards", desc: "The halves part, riffle, and square up.", defaultEnabled: true,
    play: (e) => {
      e.sweep({ from: 400, to: 900, dur: 0.7, type: "triangle", gain: 0.05 });
      for (let i = 0; i < 18; i++) e.noise({ at: 0.8 + i * 0.035, dur: 0.02, gain: 0.08, type: "bandpass", freq: 2100, q: 2 });
      e.noise({ at: 1.6, dur: 0.3, gain: 0.1, type: "lowpass", freq: 700, to: 260 });
    } },
  { id: "card-slide", label: "Card slide", category: "cards", desc: "A lowpassed swish for cards dragged into place.", defaultEnabled: true,
    play: (e) => e.noise({ dur: 0.09, gain: 0.1, type: "lowpass", freq: 900, to: 400 }) },
  { id: "hole-thunk", label: "Hole card thunk", category: "cards", desc: "The dealer's secret arrives with weight: thud under a flit.", defaultEnabled: true,
    play: (e) => {
      e.thud({ gain: 0.26, freq: 60 });
      e.noise({ dur: 0.05, gain: 0.1, type: "bandpass", freq: 900, to: 1400 });
    } },
  { id: "bust-slam", label: "Bust card slam", category: "cards", desc: "The card that broke you: descending saw plus a hard splat.", defaultEnabled: true,
    play: (e) => {
      e.noise({ dur: 0.16, gain: 0.24, type: "lowpass", freq: 500, to: 150 });
      e.sweep({ from: 120, to: 55, dur: 0.16, type: "sawtooth", gain: 0.16 });
    } },
  { id: "shoe-chik", label: "Shoe chik", category: "cards", desc: "The shoe's mechanical consonant as a card leaves.", defaultEnabled: true,
    play: (e) => {
      tick(e, 0, 3200, 0.1);
      e.noise({ at: 0.015, dur: 0.04, gain: 0.12, type: "bandpass", freq: 1500, to: 2400 });
    } },
  { id: "riffle-shuffle", label: "Riffle shuffle", category: "cards", desc: "Accelerating alternating ticks into a waterfall, then a thwack.", defaultEnabled: true,
    play: (e) => {
      let at = 0;
      for (let i = 0; i < 12; i++) {
        tick(e, at, 1600 + (i % 2) * 700, 0.09);
        at += 0.018 + i * 0.004;
      }
      e.noise({ at: at + 0.02, dur: 0.16, gain: 0.18, type: "lowpass", freq: 1200, to: 300 });
    } },
  { id: "peek-hiss", label: "Peek hiss", category: "cards", desc: "A near-subliminal sibilance while the dealer peeks.", defaultEnabled: true,
    play: (e) => e.noise({ dur: 0.2, gain: 0.05, type: "highpass", freq: 5200 }) },
  { id: "settle-tk", label: "Settle tk-tk-tk", category: "cards", desc: "The triple micro-tap as a hand's cards align.", defaultEnabled: true,
    play: (e) => {
      for (let i = 0; i < 3; i++) tick(e, i * 0.045, 2800, 0.07);
    } },
  { id: "cut-slice", label: "Cut card slice", category: "cards", desc: "A sharp zip and snap — the cut card surfaces.", defaultEnabled: true,
    play: (e) => {
      e.sweep({ from: 700, to: 2100, dur: 0.12, type: "sawtooth", gain: 0.09 });
      tick(e, 0.12, 2400, 0.14);
    } },

  // --- chips: the clink family ---
  { id: "chip-place", label: "Chip place", category: "chips", desc: "A pitched click with body — denomination sets the pitch.", defaultEnabled: true,
    play: (e) => {
      e.tone({ freq: 520, dur: 0.05, type: "triangle", gain: 0.2 });
      tick(e, 0, 2500, 0.12);
    } },
  { id: "chip-riffle", label: "Chip riffle", category: "chips", desc: "The fidget: rapid plastic clacks as the halves interleave, then the settle.", defaultEnabled: true,
    play: (e) => {
      for (let i = 0; i < 11; i++) tick(e, 0.16 + i * 0.048, 2100 + Math.random() * 700, 0.09);
      knock(e, 0.74, 240);
    } },
  { id: "chip-colorup", label: "Color-up shimmer", category: "chips", desc: "Chips merge to their highest value: a rising arp with a bell seal.", defaultEnabled: true,
    play: (e) => {
      for (let i = 0; i < 4; i++) e.tone({ at: i * 0.05, freq: P(i, -12), dur: 0.08, type: "triangle", gain: 0.13 });
      e.chime({ at: 0.24, freq: P(6, -12), dur: 0.28, gain: 0.08 });
    } },
  { id: "half-flip", label: "Half flip", category: "chips", desc: "A silver ping as the piece spins and settles.", defaultEnabled: true,
    play: (e) => {
      e.tone({ freq: 2093, dur: 0.06, type: "triangle", gain: 0.07 });
      tick(e, 0.13, 3600, 0.05);
    } },
  { id: "chip-stack-ladder", label: "Stack ladder", category: "chips", desc: "Each chip lands a note up the shared pentatonic.", defaultEnabled: true,
    play: (e) => {
      for (let i = 0; i < 5; i++) e.tone({ at: i * 0.07, freq: P(i, -12), dur: 0.06, type: "triangle", gain: 0.18 });
    } },
  { id: "chip-toss", label: "Chip toss", category: "chips", desc: "A spin whoosh and three randomized bounces.", defaultEnabled: true,
    play: (e) => {
      e.noise({ dur: 0.12, gain: 0.08, type: "bandpass", freq: 800, to: 1600 });
      for (let i = 0; i < 3; i++) tick(e, 0.12 + i * 0.09 + Math.random() * 0.02, 2000 + Math.random() * 800, 0.1);
    } },
  { id: "payout-cascade", label: "Payout cascade", category: "chips", desc: "Six quantized clinks running down the scale — the payout's voice.", defaultEnabled: true,
    play: (e) => {
      for (let i = 0; i < 6; i++) e.tone({ at: i * 0.06, freq: P(5 - i, -12), dur: 0.07, type: "triangle", gain: 0.16 });
      e.chime({ at: 0.4, freq: P(8, -12), dur: 0.3, gain: 0.08 });
    } },
  { id: "loss-rake", label: "Loss rake", category: "chips", desc: "The house drags your bet: a falling sweep and dull clunks.", defaultEnabled: true,
    play: (e) => {
      e.noise({ dur: 0.14, gain: 0.12, type: "bandpass", freq: 900, to: 300 });
      knock(e, 0.14, 180);
      knock(e, 0.22, 150);
    } },
  { id: "push-bump", label: "Push bump", category: "chips", desc: "The one soft thud of nothing happening, plus a lazy clack.", defaultEnabled: true,
    play: (e) => {
      e.thud({ gain: 0.14, freq: 90 });
      tick(e, 0.1, 1400, 0.06);
    } },
  { id: "chip-topple", label: "Chip topple", category: "chips", desc: "Domino clacks descending in pitch as the stack falls.", defaultEnabled: true,
    play: (e) => {
      for (let i = 0; i < 4; i++) knock(e, i * 0.07, 420 - i * 60);
    } },
  { id: "chip-tremble", label: "Chip tremble", category: "chips", desc: "A granular rattle — at-risk stacks vibrate.", defaultEnabled: true,
    play: (e) => {
      for (let i = 0; i < 9; i++) tick(e, i * 0.05 + Math.random() * 0.02, 3300 + Math.random() * 900, 0.05);
    } },
  { id: "tray-refill", label: "Tray refill", category: "chips", desc: "A muffled bag-of-chips rumble when the house restocks.", defaultEnabled: true,
    play: (e) => e.noise({ dur: 0.32, gain: 0.14, type: "lowpass", freq: 500, to: 220 }) },

  // --- actions ---
  { id: "act-hit", label: "HIT ka-chunk", category: "actions", desc: "The button and the urgent card as one gesture.", defaultEnabled: true,
    play: (e) => {
      e.noise({ dur: 0.06, gain: 0.14, type: "lowpass", freq: 420 });
      e.tone({ at: 0.02, freq: 190, dur: 0.05, type: "square", gain: 0.14 });
    } },
  { id: "act-stand", label: "STAND lock", category: "actions", desc: "A firm thock, then the small metallic latch of commitment.", defaultEnabled: true,
    play: (e) => {
      e.noise({ dur: 0.04, gain: 0.16, type: "bandpass", freq: 800 });
      e.tone({ at: 0.08, freq: 1250, dur: 0.025, type: "square", gain: 0.1 });
    } },
  { id: "act-double-echo", label: "DOUBLE echo", category: "actions", desc: "The chip sound twice — the copy an octave down, 80ms late.", defaultEnabled: true,
    play: (e) => {
      e.tone({ freq: 520, dur: 0.05, type: "triangle", gain: 0.2 });
      e.tone({ at: 0.08, freq: 260, dur: 0.07, type: "triangle", gain: 0.2 });
    } },
  { id: "act-split-zip", label: "SPLIT mirror zips", category: "actions", desc: "Two sweeps flying apart — the split is spatially audible.", defaultEnabled: true,
    play: (e) => {
      e.sweep({ from: 2000, to: 700, dur: 0.16, type: "sine", gain: 0.11 });
      e.sweep({ at: 0.03, from: 700, to: 2000, dur: 0.16, type: "sine", gain: 0.11 });
    } },
  { id: "act-surrender", label: "SURRENDER sigh", category: "actions", desc: "A descending bend — the sound of letting go.", defaultEnabled: true,
    play: (e) => e.sweep({ from: 620, dur: 0.45, to: 170, type: "triangle", gain: 0.13 }) },
  { id: "double-impact", label: "Double impact", category: "actions", desc: "The meaty commitment: a sub boom, a bark, the felt takes it.", defaultEnabled: true,
    play: (e) => {
      e.thud({ gain: 0.3, freq: 46 });
      e.noise({ at: 0.02, dur: 0.12, gain: 0.2, type: "lowpass", freq: 320, to: 120 });
      e.tone({ at: 0.06, freq: 82, dur: 0.22, type: "sawtooth", gain: 0.09 });
    } },
  { id: "act-insurance", label: "INSURANCE dink-donk", category: "actions", desc: "A two-tone alert — urgent, never a full alarm.", defaultEnabled: true,
    play: (e) => {
      e.tone({ freq: 880, dur: 0.07, type: "square", gain: 0.1 });
      e.tone({ at: 0.09, freq: 660, dur: 0.09, type: "square", gain: 0.1 });
    } },
  { id: "insurance-win", label: "Insurance win", category: "actions", desc: "The hedge pays: a two-note rise into a bright major chime.", defaultEnabled: true,
    play: (e) => {
      e.tone({ freq: N(0), dur: 0.12, type: "triangle", gain: 0.12 });
      e.tone({ at: 0.1, freq: N(7), dur: 0.14, type: "triangle", gain: 0.12 });
      e.chime({ at: 0.22, freq: P(5), dur: 0.6, gain: 0.11 });
    } },
  { id: "insurance-lost", label: "Insurance lost", category: "actions", desc: "A quiet descending pair — the hedge that wasn't needed.", defaultEnabled: true,
    play: (e) => {
      e.tone({ freq: N(2), dur: 0.12, type: "sine", gain: 0.09 });
      e.tone({ at: 0.11, freq: N(-3), dur: 0.22, type: "sine", gain: 0.08 });
    } },
  { id: "act-bet-lock", label: "Bet lock", category: "actions", desc: "The stamp thunk when a bet is locked in.", defaultEnabled: true,
    play: (e) => {
      e.thud({ gain: 0.2, freq: 110 });
      tick(e, 0.02, 1900, 0.09);
    } },

  // --- dealer ---
  { id: "dealer-flit", label: "Dealer flit", category: "dealer", desc: "The house's cards fly 15% lower in pitch — subliminal sides.", defaultEnabled: true,
    play: (e) => e.noise({ dur: 0.05, gain: 0.15, type: "bandpass", freq: 1000, to: 1600 }) },
  { id: "dealer-bust-glass", label: "Dealer bust — glass", category: "dealer", desc: "The centerpiece: bright burst, detuning bells, sparkle tail.", defaultEnabled: true,
    play: (e) => glass(e, 2) },
  { id: "dealer-bust-glass-big", label: "Dealer bust — big glass", category: "dealer", desc: "Tier 3: the full window, sub boom under the cascade.", defaultEnabled: true,
    play: (e) => glass(e, 3) },
  { id: "dealer-bust-triumph", label: "Dealer bust — triumphant", category: "dealer", desc: "The glass breaks UNDER a rising major run — the table wins together.", defaultEnabled: true,
    play: (e) => {
      e.noise({ dur: 0.09, gain: 0.26, type: "highpass", freq: 3200 });
      e.thud({ gain: 0.22, freq: 55 });
      for (let i = 0; i < 6; i++) e.tone({ at: 0.08 + i * 0.07, freq: P(i), dur: 0.12, type: "square", gain: 0.13 });
      e.chime({ at: 0.55, freq: P(7), dur: 0.7, gain: 0.12 });
      e.chime({ at: 0.62, freq: P(9), dur: 0.7, gain: 0.1 });
    } },
  { id: "dealer-bj-sting", label: "Dealer blackjack sting", category: "dealer", desc: "A minor-second stab over a sub boom — the horror interval.", defaultEnabled: true,
    play: (e) => {
      e.tone({ freq: 440, dur: 0.3, type: "sawtooth", gain: 0.12 });
      e.tone({ freq: 466, dur: 0.3, type: "sawtooth", gain: 0.12 });
      e.thud({ gain: 0.28, freq: 48 });
    } },
  { id: "dealer-exhale", label: "Dealer exhale", category: "dealer", desc: "A filtered 'hahh' — the peek found no blackjack.", defaultEnabled: true,
    play: (e) => e.noise({ dur: 0.28, gain: 0.08, type: "lowpass", freq: 1300, to: 500 }) },
  { id: "ace-menace", label: "Ace upcard menace", category: "dealer", desc: "A metallic ring over a swelling low drone.", defaultEnabled: true,
    play: (e) => {
      e.chime({ freq: 220, dur: 1.1, gain: 0.1, ratio: 4.01 });
      e.sweep({ from: 62, to: 48, dur: 1.1, type: "sawtooth", gain: 0.07 });
    } },
  { id: "ten-thud", label: "Ten upcard thud", category: "dealer", desc: "Heavy thump and a sub drop — the house shows its muscle.", defaultEnabled: true,
    play: (e) => {
      e.thud({ gain: 0.3, freq: 46 });
      e.sweep({ from: 90, to: 34, dur: 0.3, type: "sine", gain: 0.16 });
    } },
  { id: "dealer-draw-tick", label: "Dealer draw percussion", category: "dealer", desc: "Three metronome ticks, each one a rung up the ladder.", defaultEnabled: true,
    play: (e) => {
      for (let i = 0; i < 3; i++) e.tone({ at: i * 0.16, freq: P(i, -12), dur: 0.05, type: "square", gain: 0.11 });
    } },
  { id: "held-breath", label: "Held breath", category: "dealer", desc: "One sustained high sine — the bust window's held air.", defaultEnabled: true,
    play: (e) => e.tone({ freq: 1560, dur: 1.2, type: "sine", gain: 0.045 }) },
  { id: "dealer-ack", label: "Dealer acknowledgment", category: "dealer", desc: "A two-note woodblock 'hm-hm' — the grudging tip of the visor.", defaultEnabled: true,
    play: (e) => {
      e.tone({ freq: 880, dur: 0.06, type: "sine", gain: 0.13 });
      e.tone({ at: 0.1, freq: 660, dur: 0.08, type: "sine", gain: 0.13 });
    } },

  // --- resolution ---
  { id: "win-s", label: "WIN small", category: "resolution", desc: "Two notes — the minimal victory.", defaultEnabled: true,
    play: (e) => runUp(e, 2) },
  { id: "win-m", label: "WIN medium", category: "resolution", desc: "Three notes and a brighter tail.", defaultEnabled: true,
    play: (e) => runUp(e, 3) },
  { id: "win-l", label: "WIN big", category: "resolution", desc: "Four notes, a chime on top — the celebration tier.", defaultEnabled: true,
    play: (e) => {
      runUp(e, 4);
      e.chime({ at: 0.32, freq: P(6), dur: 0.5, gain: 0.12 });
    } },
  { id: "lose-muffled", label: "LOSE muffled", category: "resolution", desc: "A minor dyad behind glass — contrast is narrative.", defaultEnabled: true,
    play: (e) => {
      e.tone({ freq: N(-3), dur: 0.16, type: "triangle", gain: 0.11 });
      e.tone({ at: 0.12, freq: N(-6), dur: 0.22, type: "triangle", gain: 0.11 });
    } },
  { id: "blackjack-fanfare", label: "BLACKJACK fanfare", category: "resolution", desc: "Five rising notes, a bell cascade, a noise splash — the crown jewel.", defaultEnabled: true,
    play: (e) => {
      runUp(e, 5, 0.06);
      for (let i = 0; i < 3; i++) e.chime({ at: 0.34 + i * 0.08, freq: P(5 + i * 2), dur: 0.45, gain: 0.11 });
      e.noise({ at: 0.34, dur: 0.3, gain: 0.08, type: "highpass", freq: 5000 });
    } },
  { id: "player-bust-splat", label: "Player bust splat", category: "resolution", desc: "A deflating pitch drop with a splat — punishing no one.", defaultEnabled: true,
    play: (e) => {
      e.sweep({ from: 320, to: 70, dur: 0.24, type: "sawtooth", gain: 0.13 });
      e.noise({ at: 0.1, dur: 0.1, gain: 0.14, type: "lowpass", freq: 700, to: 200 });
    } },
  { id: "21-ting", label: "21 golden ting", category: "resolution", desc: "The unbeatable shield: one FM bell and a shimmer.", defaultEnabled: true,
    play: (e) => {
      e.chime({ freq: 880, dur: 0.5, gain: 0.13 });
      e.chime({ at: 0.07, freq: 1318, dur: 0.6, gain: 0.09 });
    } },
  { id: "made-17", label: "Made 17 note", category: "resolution", desc: "Hard 17 off a hit or double: the series' lowest note.", defaultEnabled: true,
    play: (e) => { e.chime({ freq: 523, dur: 0.3, gain: 0.08 }); } },
  { id: "made-18", label: "Made 18 note", category: "resolution", desc: "Hard 18: the series' second note.", defaultEnabled: true,
    play: (e) => { e.chime({ freq: 587, dur: 0.3, gain: 0.08 }); } },
  { id: "made-19", label: "Made 19 note", category: "resolution", desc: "Hard 19: the series' third note.", defaultEnabled: true,
    play: (e) => { e.chime({ freq: 659, dur: 0.3, gain: 0.08 }); } },
  { id: "made-20", label: "Made 20 note", category: "resolution", desc: "Hard 20: the series peaks below 21's ting.", defaultEnabled: true,
    play: (e) => { e.chime({ freq: 740, dur: 0.3, gain: 0.09 }); } },
  { id: "streak-note", label: "Streak ladder note", category: "resolution", desc: "The next rung up the pentatonic — three rungs demoed.", defaultEnabled: true,
    play: (e) => {
      for (let i = 0; i < 3; i++) e.tone({ at: i * 0.14, freq: P(i), dur: 0.12, type: "square", gain: 0.13 });
    } },
  { id: "odometer-ticks", label: "Odometer ticks", category: "resolution", desc: "Eight accelerating ticks resolving in a ka-ching.", defaultEnabled: true,
    play: (e) => {
      let at = 0;
      for (let i = 0; i < 8; i++) {
        tick(e, at, 2600, 0.07);
        at += 0.04 + (7 - i) * 0.012;
      }
      e.chime({ at: at + 0.05, freq: 1568, dur: 0.35, gain: 0.12 });
      e.chime({ at: at + 0.08, freq: 2093, dur: 0.4, gain: 0.1 });
    } },
  { id: "kaching", label: "Ka-ching", category: "resolution", desc: "The arcade economy lands: bell pair with a coin clink.", defaultEnabled: true,
    play: (e) => {
      e.chime({ freq: 1568, dur: 0.35, gain: 0.13 });
      e.chime({ at: 0.06, freq: 2093, dur: 0.45, gain: 0.11 });
      tick(e, 0.1, 1800, 0.09);
    } },
  { id: "lowbank-heartbeat", label: "Low bankroll heartbeat", category: "resolution", desc: "Slow sub double-thumps — the felt is worried for you.", defaultEnabled: true,
    play: (e) => {
      for (let i = 0; i < 2; i++) {
        e.thud({ at: i * 0.75, gain: 0.24, freq: 52 });
        e.thud({ at: i * 0.75 + 0.18, gain: 0.16, freq: 48 });
      }
    } },

  // --- tension ---
  { id: "heartbeat-tension", label: "Tension heartbeat", category: "tension", desc: "One clean double-thump — the looping pulse, in phase with its breath.", defaultEnabled: true,
    play: (e) => {
      e.thud({ gain: 0.22, freq: 55 });
      e.thud({ at: 0.18, gain: 0.15, freq: 50 });
    } },
  { id: "crowd-hush", label: "Crowd hush", category: "tension", desc: "The room ducks to silence before the reveal.", defaultEnabled: true,
    play: (e) => e.noise({ dur: 0.7, gain: 0.07, type: "lowpass", freq: 4200, to: 180 }) },
  { id: "crowd-rush", label: "Crowd rush", category: "tension", desc: "The murmur floods back after the verdict.", defaultEnabled: true,
    play: (e) => e.noise({ dur: 0.6, gain: 0.09, type: "lowpass", freq: 200, to: 3600 }) },
  { id: "fuse-fizz", label: "Fuse fizz", category: "tension", desc: "Six crackling micro-bursts — a decision burning down.", defaultEnabled: true,
    play: (e) => {
      for (let i = 0; i < 6; i++) e.noise({ at: i * 0.07, dur: 0.03, gain: 0.06, type: "highpass", freq: 5200 });
    } },
  { id: "cap-creak", label: "Cap strain creak", category: "tension", desc: "A slow filtered saw bend — the bet nears the table cap.", defaultEnabled: true,
    play: (e) => e.sweep({ from: 190, to: 260, dur: 0.7, type: "sawtooth", gain: 0.05 }) },
  { id: "split-pingpong", label: "Split ping-pong", category: "tension", desc: "Four alternating tones tracking the active-hand spotlight.", defaultEnabled: true,
    play: (e) => {
      for (let i = 0; i < 4; i++) e.tone({ at: i * 0.14, freq: i % 2 === 0 ? 988 : 740, dur: 0.08, type: "sine", gain: 0.1 });
    } },

  // --- spanish 21 bonuses (reel beats: SP21_REEL_STOPS above) ---
  { id: "sp21-five-card", label: "5-Card 21 run", category: "spanish21", desc: "Ascending notes — one per card — then the gong.", defaultEnabled: true,
    play: (e) => {
      for (let i = 0; i < 5; i++) e.tone({ at: i * 0.26, freq: P(i, -5), dur: 0.12, type: "square", gain: 0.13 });
      e.chime({ at: 5 * 0.26 + 0.05, freq: N(-17), dur: 0.9, gain: 0.16 });
    } },
  { id: "sp21-six-card", label: "6-Card 21 run", category: "spanish21", desc: "Six ascending notes — one per card — then the gong.", defaultEnabled: true,
    play: (e) => {
      for (let i = 0; i < 6; i++) e.tone({ at: i * 0.26, freq: P(i, -5), dur: 0.12, type: "square", gain: 0.13 });
      e.chime({ at: 6 * 0.26 + 0.05, freq: N(-17), dur: 0.9, gain: 0.16 });
    } },
  { id: "sp21-seven-card", label: "7-Card 21 run", category: "spanish21", desc: "Seven ascending notes — one per card — then the gong.", defaultEnabled: true,
    play: (e) => {
      for (let i = 0; i < 7; i++) e.tone({ at: i * 0.26, freq: P(i, -5), dur: 0.12, type: "square", gain: 0.13 });
      e.chime({ at: 7 * 0.26 + 0.05, freq: N(-17), dur: 0.9, gain: 0.16 });
    } },
  { id: "sp21-678-reels", label: "6-7-8 reel locks", category: "spanish21", desc: "Three slot-lock dings climbing, a small win chord — the ranks line up.", defaultEnabled: true,
    play: (e) => {
      e.tone({ at: SP21_REEL_STOPS[0], freq: N(2), dur: 0.09, type: "square", gain: 0.14 });
      e.tone({ at: SP21_REEL_STOPS[1], freq: N(4), dur: 0.09, type: "square", gain: 0.14 });
      e.tone({ at: SP21_REEL_STOPS[2], freq: N(7), dur: 0.12, type: "square", gain: 0.15 });
      e.chime({ at: SP21_REEL_STOPS[2] + 0.45, freq: P(7), dur: 0.5, gain: 0.13 });
    } },
  { id: "sp21-777-bells", label: "7-7-7 triple bells", category: "spanish21", desc: "Three bells, each brighter — suited sevens ring the jackpot.", defaultEnabled: true,
    play: (e) => {
      for (let i = 0; i < 3; i++) e.chime({ at: SP21_REEL_STOPS[i], freq: 1568 * Math.pow(1.06, i), dur: 0.5, gain: 0.14 });
    } },
  { id: "sp21-super-bonus", label: "SUPER BONUS siren", category: "spanish21", desc: "Rising siren, bell cascade, crowd — the rarest sound in the game.", defaultEnabled: true,
    play: (e) => {
      e.sweep({ from: 420, to: 1250, dur: 0.5, type: "sawtooth", gain: 0.1 });
      e.sweep({ at: 0.3, from: 420, to: 1250, dur: 0.5, type: "sawtooth", gain: 0.1 });
      for (let i = 0; i < 4; i++) e.chime({ at: 0.7 + i * 0.09, freq: P(7 + i), dur: 0.5, gain: 0.12 });
      e.noise({ at: 0.7, dur: 0.7, gain: 0.07, type: "lowpass", freq: 900, to: 2400 });
    } },
  { id: "sp21-unbeatable", label: "Unbeatable 21 ting", category: "spanish21", desc: "A tiny crystalline shield — player 21 always stands.", defaultEnabled: true,
    play: (e) => e.chime({ freq: 1760, dur: 0.28, gain: 0.09, ratio: 3.01 }) },
  { id: "sp21-redouble", label: "Redouble octave drop", category: "spanish21", desc: "The bet sound three times, each an octave lower.", defaultEnabled: true,
    play: (e) => {
      e.tone({ freq: 520, dur: 0.06, type: "triangle", gain: 0.2 });
      e.tone({ at: 0.1, freq: 260, dur: 0.07, type: "triangle", gain: 0.2 });
      e.tone({ at: 0.2, freq: 130, dur: 0.09, type: "triangle", gain: 0.2 });
    } },
  { id: "sp21-rescue", label: "Rescue rappel", category: "spanish21", desc: "A creak, an exhale, half a clink — the doubled half comes home.", defaultEnabled: true,
    play: (e) => {
      e.sweep({ from: 150, to: 92, dur: 0.4, type: "sawtooth", gain: 0.06 });
      e.noise({ at: 0.3, dur: 0.25, gain: 0.06, type: "lowpass", freq: 1200, to: 500 });
      tick(e, 0.5, 1600, 0.08);
    } },
  { id: "sp21-paytable-zap", label: "Paytable zap", category: "spanish21", desc: "A short zap — the felt's paytable row lights up.", defaultEnabled: true,
    play: (e) => e.sweep({ from: 2200, to: 320, dur: 0.07, type: "square", gain: 0.09 }) },

  // --- side bets: one motif each ---
  { id: "sb-over", label: "Over 13 mirror (up)", category: "sidebets", desc: "The rising inversion: upward gliss, bright high ding.", defaultEnabled: true,
    play: (e) => {
      e.sweep({ from: 400, to: 940, dur: 0.22, type: "sine", gain: 0.12 });
      e.chime({ at: 0.22, freq: 1318, dur: 0.4, gain: 0.12 });
    } },
  { id: "sb-under", label: "Under 13 mirror (down)", category: "sidebets", desc: "The exact inversion: downward gliss, mellow low ding.", defaultEnabled: true,
    play: (e) => {
      e.sweep({ from: 940, to: 400, dur: 0.22, type: "sine", gain: 0.12 });
      e.chime({ at: 0.22, freq: 440, dur: 0.4, gain: 0.12 });
    } },
  { id: "sb-teeter", label: "Exactly 13 teeter", category: "sidebets", desc: "A balancing wobble that settles at the knife's edge.", defaultEnabled: true,
    play: (e) => {
      for (let i = 0; i < 4; i++) e.tone({ at: i * 0.11, freq: i % 2 === 0 ? 500 : 448, dur: 0.09, type: "sine", gain: 0.11 - i * 0.02 });
    } },
  { id: "sb-pairs-perfect", label: "Perfect Pairs — unison", category: "sidebets", desc: "Two identical crystal chimes, 20ms apart — perfect unison shimmer.", defaultEnabled: true,
    play: (e) => {
      e.chime({ freq: 1046, dur: 0.6, gain: 0.13 });
      e.chime({ at: 0.02, freq: 1046, dur: 0.6, gain: 0.13 });
    } },
  { id: "sb-pairs-colored", label: "Perfect Pairs — colored", category: "sidebets", desc: "Same note, different waveform — the pun is audible.", defaultEnabled: true,
    play: (e) => {
      e.tone({ freq: 1046, dur: 0.3, type: "triangle", gain: 0.13 });
      e.tone({ at: 0.1, freq: 1046, dur: 0.3, type: "square", gain: 0.13 });
    } },
  { id: "sb-pairs-mixed", label: "Perfect Pairs — mixed", category: "sidebets", desc: "Slightly detuned unison — two voices nearly matching.", defaultEnabled: true,
    play: (e) => {
      e.tone({ freq: 1046, dur: 0.5, type: "sine", gain: 0.12 });
      e.tone({ at: 0.02, freq: 1052, dur: 0.5, type: "sine", gain: 0.12 });
    } },
  { id: "sb-royal-fanfare", label: "Royal Match — fanfare", category: "sidebets", desc: "Synthesized trumpets: a regal square-wave flourish.", defaultEnabled: true,
    play: (e) => e.arp({ notes: [N(0), N(4), N(7), N(12)], step: 0.09, noteDur: 0.16, type: "square", gain: 0.11 }) },
  { id: "sb-royal-full", label: "Royal Match — coronation", category: "sidebets", desc: "Fanfare plus a Karplus harp gliss and a cymbal sparkle.", defaultEnabled: true,
    play: (e) => {
      e.arp({ notes: [N(0), N(4), N(7), N(12)], step: 0.08, noteDur: 0.15, type: "square", gain: 0.11 });
      for (let i = 0; i < 5; i++) e.pluck({ at: 0.3 + i * 0.05, freq: P(i + 3), dur: 0.5, gain: 0.13 });
      e.noise({ at: 0.55, dur: 0.4, gain: 0.07, type: "highpass", freq: 5500 });
    } },
  { id: "sb-ladies-flutter", label: "Lucky Ladies — flutter", category: "sidebets", desc: "Accelerating heart double-thumps into a dreamy major-7th chime.", defaultEnabled: true,
    play: (e) => {
      const gaps = [0, 0.3, 0.52];
      for (const at of gaps) {
        e.thud({ at, gain: 0.18, freq: 58 });
        e.thud({ at: at + 0.14, gain: 0.12, freq: 52 });
      }
      e.chime({ at: 0.75, freq: 880, dur: 0.7, gain: 0.1 });
      e.chime({ at: 0.8, freq: 1234, dur: 0.7, gain: 0.08 });
    } },
  { id: "sb-buster-1", label: "Buster — rumble", category: "sidebets", desc: "Tier 1 demolition: a rumble and one glass pane.", defaultEnabled: true,
    play: (e) => demolish(e, 1) },
  { id: "sb-buster-2", label: "Buster — crack", category: "sidebets", desc: "Tier 2: the crack, the debris cascade begins.", defaultEnabled: true,
    play: (e) => demolish(e, 2) },
  { id: "sb-buster-3", label: "Buster — implosion", category: "sidebets", desc: "Tier 3: sub boom, long debris, victory sting on top.", defaultEnabled: true,
    play: (e) => {
      demolish(e, 3);
      e.arp({ at: 0.7, notes: [P(0), P(2), P(4)], step: 0.07, type: "square", gain: 0.12 });
    } },
  { id: "sb-buster-creak", label: "Buster — stress creak", category: "sidebets", desc: "The building weakens while the bet is live.", defaultEnabled: true,
    play: (e) => e.sweep({ from: 170, to: 130, dur: 0.5, type: "sawtooth", gain: 0.055 }) },
  { id: "sb-lucky-well", label: "Lucky Lucky — wishing well", category: "sidebets", desc: "A coin ting, a water plop, a rising wish chime.", defaultEnabled: true,
    play: (e) => {
      e.chime({ freq: 1568, dur: 0.2, gain: 0.1 });
      e.sweep({ at: 0.1, from: 900, to: 300, dur: 0.09, type: "sine", gain: 0.13 });
      e.chime({ at: 0.24, freq: P(3), dur: 0.5, gain: 0.12 });
    } },
  { id: "sb-lucky-777", label: "Lucky Lucky — suited 777", category: "sidebets", desc: "Three coin plips, a big splash, a star-twinkle cascade.", defaultEnabled: true,
    play: (e) => {
      for (let i = 0; i < 3; i++) e.sweep({ at: i * 0.1, from: 1100, to: 380, dur: 0.07, type: "sine", gain: 0.12 });
      e.noise({ at: 0.32, dur: 0.3, gain: 0.12, type: "lowpass", freq: 1600, to: 400 });
      for (let i = 0; i < 5; i++) e.chime({ at: 0.4 + i * 0.06, freq: P(7 + i), dur: 0.4, gain: 0.09 });
    } },
  { id: "sb-213-flush", label: "21+3 — flush whoosh", category: "sidebets", desc: "Water: a bandpass sweep upward through the cards.", defaultEnabled: true,
    play: (e) => e.noise({ dur: 0.3, gain: 0.13, type: "bandpass", freq: 400, to: 3000, q: 0.9 }) },
  { id: "sb-213-straight", label: "21+3 — straight rungs", category: "sidebets", desc: "Three rung blips — the ranks climbing.", defaultEnabled: true,
    play: (e) => {
      for (let i = 0; i < 3; i++) e.tone({ at: i * 0.09, freq: N(0 + i * 4), dur: 0.07, type: "square", gain: 0.12 });
    } },
  { id: "sb-213-trips", label: "21+3 — trips knocks", category: "sidebets", desc: "Three wooden knocks and a snap.", defaultEnabled: true,
    play: (e) => {
      for (let i = 0; i < 3; i++) knock(e, i * 0.11, 340);
      tick(e, 0.36, 2800, 0.12);
    } },
  { id: "sb-213-sf", label: "21+3 — straight flush", category: "sidebets", desc: "The rungs and the water fused.", defaultEnabled: true,
    play: (e) => {
      for (let i = 0; i < 3; i++) e.tone({ at: i * 0.09, freq: N(i * 4), dur: 0.07, type: "square", gain: 0.12 });
      e.noise({ dur: 0.35, gain: 0.12, type: "bandpass", freq: 400, to: 3400, q: 0.9 });
    } },
  { id: "sb-213-suited", label: "21+3 — suited trips", category: "sidebets", desc: "A crystalline musical shatter — the glass family's cousin.", defaultEnabled: true,
    play: (e) => {
      e.noise({ dur: 0.07, gain: 0.16, type: "highpass", freq: 4000 });
      for (let i = 0; i < 5; i++) e.chime({ at: i * 0.04, freq: 1800 * Math.pow(0.94, i), dur: 0.4, gain: 0.08 });
    } },
  { id: "sb-mtd-echo", label: "Match the Dealer — echo", category: "sidebets", desc: "Your card answers on the dealer's pitch, different instrument.", defaultEnabled: true,
    play: (e) => {
      e.tone({ freq: 660, dur: 0.12, type: "square", gain: 0.12 });
      e.tone({ at: 0.16, freq: 660, dur: 0.12, type: "triangle", gain: 0.12 });
    } },
  { id: "sb-mtd-suited", label: "Match the Dealer — suited", category: "sidebets", desc: "Perfect unison chime plus sparkle.", defaultEnabled: true,
    play: (e) => {
      e.chime({ freq: 880, dur: 0.5, gain: 0.12 });
      e.chime({ at: 0.02, freq: 880, dur: 0.5, gain: 0.12 });
      tick(e, 0.2, 3600, 0.06);
    } },
  { id: "sb-mtd-double", label: "Match the Dealer — double", category: "sidebets", desc: "A call-and-response duet resolving into a hug chord.", defaultEnabled: true,
    play: (e) => {
      e.tone({ freq: N(0), dur: 0.1, type: "square", gain: 0.11 });
      e.tone({ at: 0.12, freq: N(7), dur: 0.1, type: "triangle", gain: 0.11 });
      e.tone({ at: 0.24, freq: N(0), dur: 0.1, type: "triangle", gain: 0.11 });
      e.tone({ at: 0.36, freq: N(4), dur: 0.3, type: "square", gain: 0.1 });
      e.tone({ at: 0.36, freq: N(7), dur: 0.3, type: "triangle", gain: 0.1 });
    } },
  { id: "sb-mtd-miss", label: "Match the Dealer — miss", category: "sidebets", desc: "A dissonant near-miss wobble.", defaultEnabled: true,
    play: (e) => {
      e.tone({ freq: 660, dur: 0.14, type: "sine", gain: 0.1 });
      e.tone({ at: 0.05, freq: 699, dur: 0.18, type: "sine", gain: 0.1 });
    } },
  { id: "sb-busterspanish", label: "Buster Spanish — flamenco", category: "sidebets", desc: "A Phrygian guitar figure with castanets — the one bet with a genre.", defaultEnabled: true,
    play: (e) => {
      const phrygian = [-5, -6, -7, -8];
      for (const [i, semi] of phrygian.entries()) e.pluck({ at: i * 0.13, freq: N(semi), dur: 0.4, gain: 0.15 });
      for (let i = 0; i < 3; i++) castanet(e, 0.55 + i * 0.11);
    } },
  { id: "sb-busterspanish-ole", label: "Buster Spanish — olé", category: "sidebets", desc: "The bust: a rasgueado strum and syncopated palmas claps.", defaultEnabled: true,
    play: (e) => {
      for (let i = 0; i < 4; i++) e.pluck({ at: i * 0.03, freq: N(-5 + i * 2), dur: 0.55, gain: 0.14 });
      palmas(e, 0.18);
      palmas(e, 0.3);
      palmas(e, 0.46);
      castanet(e, 0.38);
    } },

  // --- promo chips ---
  { id: "promo-activate", label: "Promo activation", category: "promo", desc: "A sub boom with a charge sweep running underneath the drop.", defaultEnabled: true,
    play: (e) => {
      e.thud({ gain: 0.32, freq: 42 });
      e.sweep({ at: 0.05, from: 180, to: 1400, dur: 0.5, type: "sawtooth", gain: 0.06 });
    } },
  { id: "promo-motif-void", label: "Void family motif", category: "promo", desc: "Three low minor cluster notes — the chip that eats light.", defaultEnabled: true,
    play: (e) => e.arp({ notes: [N(-12), N(-9), N(-13)], step: 0.11, type: "triangle", gain: 0.13 }) },
  { id: "promo-motif-gold", label: "Gold Rush family motif", category: "promo", desc: "Three brassy major notes — the chip that pays in fire.", defaultEnabled: true,
    play: (e) => e.arp({ notes: [N(0), N(4), N(7)], step: 0.09, type: "square", gain: 0.12 }) },
  { id: "promo-motif-mirage", label: "Mirage family motif", category: "promo", desc: "Three detuned shimmer tones — the chip that bends truth.", defaultEnabled: true,
    play: (e) => {
      for (const [i, f] of [880, 884, 1318].entries()) e.tone({ at: i * 0.1, freq: f, dur: 0.4, type: "sine", gain: 0.09 });
    } },
  { id: "promo-win", label: "Promo win — major", category: "promo", desc: "The motif transformed to major, plus a sparkle cascade.", defaultEnabled: true,
    play: (e) => {
      e.arp({ notes: [N(0), N(4), N(7), N(12)], step: 0.07, type: "square", gain: 0.11 });
      for (let i = 0; i < 5; i++) e.chime({ at: 0.32 + i * 0.06, freq: P(7 + i), dur: 0.4, gain: 0.09 });
    } },
  { id: "promo-loss", label: "Promo loss — inverted", category: "promo", desc: "The motif inverted and descending — the chip dies in minor.", defaultEnabled: true,
    play: (e) => e.arp({ notes: [N(7), N(3), N(-2)], step: 0.13, type: "triangle", gain: 0.12 }) },
  { id: "promo-crackle", label: "Burning stake crackle", category: "promo", desc: "Five random fire pops — the wager is literally burning.", defaultEnabled: true,
    play: (e) => {
      for (let i = 0; i < 5; i++) e.noise({ at: i * 0.15 + Math.random() * 0.04, dur: 0.05, gain: 0.07, type: "lowpass", freq: 700 + Math.random() * 500 });
    } },
  { id: "promo-heartbeat", label: "Chip heartbeat", category: "promo", desc: "Five accelerating double-thumps — the chip knows it's close.", defaultEnabled: true,
    play: (e) => {
      const gaps = [0, 0.4, 0.72, 0.96, 1.14];
      for (const at of gaps) {
        e.thud({ at, gain: 0.16, freq: 62 });
        e.thud({ at: at + 0.12, gain: 0.11, freq: 56 });
      }
    } },
  { id: "promo-shatter", label: "Shatter-fountain win", category: "promo", desc: "Glass breaks upward — the payout rains out of the chip.", defaultEnabled: true,
    play: (e) => {
      glass(e, 1);
      for (let i = 0; i < 4; i++) e.chime({ at: 0.15 + i * 0.07, freq: P(5 + i), dur: 0.4, gain: 0.1 });
    } },
  { id: "promo-porcelain", label: "Porcelain snap", category: "promo", desc: "A sharp crack, then a slow low settle — the chip breaks clean.", defaultEnabled: true,
    play: (e) => {
      e.noise({ dur: 0.02, gain: 0.26, type: "bandpass", freq: 2500, q: 2 });
      e.sweep({ at: 0.03, from: 220, to: 60, dur: 0.4, type: "sine", gain: 0.12 });
    } },
  { id: "promo-poof", label: "Expiry poof", category: "promo", desc: "A tiny descending 'pfff' — the shoe claims its chip.", defaultEnabled: true,
    play: (e) => e.noise({ dur: 0.28, gain: 0.1, type: "lowpass", freq: 1800, to: 300 }) },
  { id: "promo-orbit", label: "Binary orbit fuse", category: "promo", desc: "Two motifs interweave and resolve in one fused chord.", defaultEnabled: true,
    play: (e) => {
      e.arp({ notes: [N(0), N(7)], step: 0.16, type: "triangle", gain: 0.1 });
      e.arp({ at: 0.08, notes: [N(4), N(12)], step: 0.16, type: "square", gain: 0.08 });
      e.tone({ at: 0.5, freq: N(0), dur: 0.4, type: "triangle", gain: 0.1 });
      e.tone({ at: 0.5, freq: N(4), dur: 0.4, type: "square", gain: 0.08 });
      e.tone({ at: 0.5, freq: N(7), dur: 0.4, type: "sine", gain: 0.1 });
    } },
  { id: "promo-house-drone", label: "House countermeasures", category: "promo", desc: "A low ominous bed with one metallic tray glint.", defaultEnabled: true,
    play: (e) => {
      e.tone({ freq: 72, dur: 1.4, type: "sawtooth", gain: 0.06 });
      e.chime({ at: 0.5, freq: 240, dur: 0.9, gain: 0.07, ratio: 5.01 });
    } },

  // --- ui ---
  { id: "ui-hover", label: "UI hover", category: "ui", desc: "A soft sine pip.", defaultEnabled: true,
    play: (e) => e.tone({ freq: 1200, dur: 0.02, type: "sine", gain: 0.05 }) },
  { id: "ui-press", label: "UI press", category: "ui", desc: "The ka-chunk, lite.", defaultEnabled: true,
    play: (e) => {
      e.noise({ dur: 0.03, gain: 0.1, type: "lowpass", freq: 600 });
      e.tone({ at: 0.01, freq: 240, dur: 0.04, type: "square", gain: 0.1 });
    } },
  { id: "ui-unlock", label: "Unlock jingle", category: "ui", desc: "The classic four-note do-mi-so-do.", defaultEnabled: true,
    play: (e) => e.arp({ notes: [N(0), N(4), N(7), N(12)], step: 0.09, type: "square", gain: 0.12 }) },
  { id: "ui-menu-open", label: "Menu open", category: "ui", desc: "A quick sweep up.", defaultEnabled: true,
    play: (e) => e.sweep({ from: 400, to: 820, dur: 0.1, type: "sine", gain: 0.08 }) },
  { id: "ui-menu-close", label: "Menu close", category: "ui", desc: "A quick sweep down.", defaultEnabled: true,
    play: (e) => e.sweep({ from: 820, to: 400, dur: 0.1, type: "sine", gain: 0.08 }) },
  { id: "session-tally", label: "Session tally", category: "ui", desc: "Accelerating ticks into a final chord — major if you're up.", defaultEnabled: true,
    play: (e) => {
      let at = 0;
      for (let i = 0; i < 6; i++) {
        tick(e, at, 2400, 0.08);
        at += 0.05 + (5 - i) * 0.02;
      }
      e.tone({ at: at + 0.1, freq: N(0), dur: 0.5, type: "square", gain: 0.1 });
      e.tone({ at: at + 0.1, freq: N(4), dur: 0.5, type: "square", gain: 0.1 });
      e.tone({ at: at + 0.1, freq: N(7), dur: 0.5, type: "square", gain: 0.1 });
    } },

  // --- heat: the placard's arrival, one sting per tier (E24) ---
  { id: "heat-tier-1", label: "Heat tier 1 — the courtesy", category: "heat", desc: "A bright corporate chime pair — the favor's fake warmth.", defaultEnabled: true,
    play: (e) => {
      e.chime({ freq: N(4), dur: 0.4, gain: 0.12 });
      e.chime({ at: 0.14, freq: N(11), dur: 0.5, gain: 0.11 });
      tick(e, 0.3, 3400, 0.05);
    } },
  { id: "heat-tier-2", label: "Heat tier 2 — the rules", category: "heat", desc: "A colder two-note figure a tritone apart — the table just changed.", defaultEnabled: true,
    play: (e) => {
      e.tone({ freq: N(2), dur: 0.16, type: "triangle", gain: 0.12 });
      e.tone({ at: 0.18, freq: N(-4), dur: 0.34, type: "triangle", gain: 0.12 });
    } },
  { id: "heat-tier-3", label: "Heat tier 3 — the count war", category: "heat", desc: "Three descending saw tones — the back room has read your play.", defaultEnabled: true,
    play: (e) => {
      for (let i = 0; i < 3; i++) e.tone({ at: i * 0.16, freq: N(3 - i * 3), dur: 0.2, type: "sawtooth", gain: 0.1 });
      e.thud({ at: 0.48, gain: 0.18, freq: 60 });
    } },
  { id: "heat-tier-4", label: "Heat tier 4 — the machine", category: "heat", desc: "A sub thump under a metallic tick ladder and a detuned saw swell — the human game.", defaultEnabled: true,
    play: (e) => {
      e.thud({ at: 0, gain: 0.3, freq: 48 });
      for (let i = 0; i < 5; i++) tick(e, 0.12 + i * 0.09, 2100 + i * 240, 0.09);
      e.sweep({ at: 0.1, from: 320, to: 640, dur: 0.7, type: "sawtooth", gain: 0.09 });
    } },
];
