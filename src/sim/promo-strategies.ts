/**
 * The promo battery's bespoke strategies (E6b): the four play-changers wrapped
 * over a base Strategy, reading the round's live sight feed. Measured lower
 * bounds — the record notes each heuristic's conservatism.
 */
import { cardFaceValue, cardValue, isAce } from '../core/card.ts';
import type { InsuranceView, PlayerView, Strategy } from '../core/strategy/view.ts';

/** The live sight feed: the runner fills it from the round's event sink (card bytes). */
export interface SightRef {
  hole?: number;
  top?: number;
}

/** Mulligan (E6b): M whenever the last hit stiffened the hand — a hard 12–16 on 3+ cards with a use left. */
export class MulliganPlayer implements Strategy {
  private readonly base: Strategy;
  constructor(base: Strategy) {
    this.base = base;
  }

  /** Insurance passes through to the base chart. */
  insurance(v: InsuranceView): boolean {
    return this.base.insurance(v) === true;
  }

  /** The stiffening-hit mulligan, else the base chart's play. */
  play(v: PlayerView) {
    if (v.canMulligan && v.cardCount >= 3 && !v.soft && v.total >= 12 && v.total <= 16) return 'M';
    return this.base.play(v) as ReturnType<Strategy["play"]>;
  }
}

/** Perfect Prediction (E6b): the forced 10-hole makes ace-up insurance a sure 2:1 — always taken. */
export class PredictionPlayer implements Strategy {
  private readonly base: Strategy;
  constructor(base: Strategy) {
    this.base = base;
  }

  /** Always taken: the hole is a forced 10-value, so the dealer's ace-up natural is certain. */
  insurance(_v: InsuranceView): boolean {
    return true; // the hole is a forced 10-value — the dealer's ace-up natural is certain
  }

  /** The base chart plays — the chip's information is in the insurance seat. */
  play(v: PlayerView) {
    return this.base.play(v) as ReturnType<Strategy["play"]>;
  }
}

/** Peek (E6b): the known hole overrides the dealer's known total — pat dealers are beaten or dodged, drawing dealers are dodged. */
export class PeekPlayer implements Strategy {
  private readonly base: Strategy;
  private readonly sight: SightRef;
  constructor(base: Strategy, sight: SightRef) {
    this.base = base;
    this.sight = sight;
  }

  /** The known natural is insured for sure; otherwise the base chart decides. */
  insurance(v: InsuranceView): boolean {
    const hole = this.sight.hole;
    if (hole !== undefined && !isAce(hole) && cardFaceValue(hole) === 10) return true; // the known natural
    return this.base.insurance(v) === true;
  }

  /** Informed play against the dealer's known total: pats are beaten or dodged, stiffs are waited out. */
  play(v: PlayerView) {
    const hole = this.sight.hole;
    if (hole === undefined) return this.base.play(v);
    // the dealer's known total: ace demotion only matters for the double-ace (soft 12) case
    const holeVal = isAce(hole) ? 11 : cardValue(hole);
    const dv = isAce(hole) && v.up === 11 ? 12 : v.up + holeVal;
    const best = v.total;
    if (dv >= 17) {
      // the dealer pats at the known total: stand on any total that beats or ties it, otherwise draw
      if (best >= dv) return 'S';
      return v.canDouble && best >= 9 && best <= 11 ? 'D' : 'H';
    }
    // the dealer must draw from the known stiff: the player stands stiff and lets the draw happen
    if (best >= 12) return 'S';
    return v.canDouble && best >= 9 && best <= 11 ? 'D' : 'H';
  }
}

/** Insurance Scam (E6b): the raised odds only pay if insurance is taken — the measurement always takes it. */
export class ScamPlayer implements Strategy {
  private readonly base: Strategy;
  constructor(base: Strategy) {
    this.base = base;
  }

  /** Always taken: the raised odds only matter when the bet is placed. */
  insurance(_v: InsuranceView): boolean {
    return true; // the whole point of the chip — the raised odds only matter when the bet is placed
  }

  /** The base chart plays — the chip's value is in the insurance seat. */
  play(v: PlayerView) {
    return this.base.play(v) as ReturnType<Strategy["play"]>;
  }
}

/** Psychic (E6b): the known top card vetoes busting hits — the base chart plays, the known draw overrules. */
export class PsychicPlayer implements Strategy {
  private readonly base: Strategy;
  private readonly sight: SightRef;
  constructor(base: Strategy, sight: SightRef) {
    this.base = base;
    this.sight = sight;
  }

  /** Insurance passes through to the base chart. */
  insurance(v: InsuranceView): boolean {
    return this.base.insurance(v) === true;
  }

  /** The known draw vetoes busting hits: the base chart's H becomes S when the top would break the hand. */
  play(v: PlayerView) {
    const action = this.base.play(v) as ReturnType<Strategy["play"]>;
    const top = this.sight.top;
    if (action === 'H' && top !== undefined) {
      // the pessimistic drawn value: a known ace demotes to 1, so it can never bust by itself
      const drawn = isAce(top) ? 1 : cardValue(top);
      if (v.total + drawn > 21) return 'S'; // the known draw busts — the informed stand
    }
    return action;
  }
}
