/**
 * HumanStrategy — the felt's Strategy: decisions resolve from the command
 * bus, and the control bar is told exactly which actions are legal before
 * each promise is awaited. Sync sims never touch this class.
 */
import type { Action, InsuranceView, PlayerView, Strategy } from "../../core/strategy/view.ts";
import { isNatural } from "../../core/hand.ts";
import { caption, announce } from "../domshell.ts";
import type { CommandBus } from "./bus.ts";
import { insurancePrompt, type ControlsHandle } from "./controls.ts";
import { promptPhrase, insuranceRefusalPhrase } from "../announcements.ts";

const PLAY_ACTIONS: Partial<Record<string, Action>> = {
  hit: "H",
  stand: "S",
  double: "D",
  split: "P",
  surrender: "R",
  rescue: "RESCUE",
  redouble: "REDOUBLE",
  mulligan: "M",
};

/** The money gate the strategy legs against — the felt's board answers it. */
export interface FundsGate {
  double(): boolean;
  split(): boolean;
  insurance(): boolean;
}

/** The decision referee: the felt's accuracy system checks each play against the book. */
export interface PlayAdjudicator {
  play(view: PlayerView, action: Action): void;
  insurance(view: InsuranceView, took: boolean): void;
}

/** The open prompt's legality for one action — the bar's law and the refusal's law, one home (ruled 2026-10-29). */
export function playLegality(view: PlayerView, action: Action, funds?: FundsGate): boolean {
  if (view.doubled) {
    return (
      action === "S" ||
      (action === "RESCUE" && view.canRescue) ||
      (action === "REDOUBLE" && view.canRedouble && (funds?.double() ?? true))
    );
  }
  if (action === "D") return view.canDouble && (funds?.double() ?? true);
  if (action === "P") return view.canSplit && (funds?.split() ?? true);
  if (action === "R") return view.canSurrender;
  if (action === "M") return view.canMulligan;
  if (action === "RESCUE") return view.canRescue;
  return true; // hit and stand are always legal on an undoubled hand
}

/** Why a refused press was refused — the caption's one line (ruled 2026-10-29). */
export function refusalPhrase(view: PlayerView, action: Action, funds?: FundsGate): string {
  if (view.doubled && action === "H") return "A doubled hand can only stand or rescue.";
  if (action === "D" && view.canDouble && !(funds?.double() ?? true)) return "Not enough chips to double.";
  if (action === "P" && view.canSplit && !(funds?.split() ?? true)) return "Not enough chips to split.";
  if (action === "M" && view.canMulligan === false) return "No mulligan is staked on this hand.";
  return "That play isn't legal on this hand.";
}

/** The human at the felt: bus commands in, core decisions out. */
export class HumanStrategy implements Strategy {
  private resolvePlay?: (a: Action) => void;
  private resolveInsurance?: (take: boolean) => void;
  private playView?: PlayerView;
  private insuranceView?: InsuranceView;
  private readonly off: () => void;

  /** Wire the strategy to the bus, the control bar, the funds gate, and the referee. */
  constructor(
    bus: CommandBus,
    private readonly controls: ControlsHandle,
    private readonly funds?: FundsGate,
    private readonly adjudicate?: PlayAdjudicator,
    private readonly countHidden?: () => boolean,
  ) {
    this.off = bus.on((c) => this.onCommand(c));
  }

  /** Await the player's insurance decision — a natural speaks even money (ruled 2c.6). */
  insurance(view: InsuranceView): Promise<boolean> {
    const evenMoney = isNatural(view.playerCards);
    this.insuranceView = view;
    this.controls.setMode("insurance", { evenMoney, afford: this.funds?.insurance() ?? true });
    // the question itself must reach the SR player — captions alone are aria-hidden (S2, 4.1.3)
    announce(insurancePrompt(evenMoney), { important: true });
    caption(insurancePrompt(evenMoney));
    return new Promise((resolve) => {
      this.resolveInsurance = resolve;
    });
  }

  /** A play prompt is open — the mulligan's press answers it directly instead of arming the driver's intent (the standing-window rework). */
  get pendingPlay(): boolean {
    return this.resolvePlay !== undefined;
  }

  /** Answer the open prompt directly — the mulligan's press at a live prompt is the rewind command (the standing-window rework). */
  answerPlay(a: Action): void {
    const resolve = this.resolvePlay;
    this.resolvePlay = undefined;
    this.playView = undefined;
    resolve?.(a);
  }

  /** Await the player's action for the active line (legality drives the bar — funds included, captioned when the gate bites). */
  play(view: PlayerView): Promise<Action> {
    this.playView = view;
    const blind = this.countHidden?.() ?? false; // the pamphlet's law (E22): the spoken prompt loses its count clause
    announce(promptPhrase(blind ? { ...view, tc: null, rawTc: null, runningCount: null, decksRemaining: null } : view), { important: true });
    const doubleBlocked = view.canDouble && !(this.funds?.double() ?? true);
    const splitBlocked = view.canSplit && !(this.funds?.split() ?? true);
    if (doubleBlocked) caption("Not enough chips to double — the rack and saved slots are short.");
    if (splitBlocked) caption("Not enough chips to split — the rack and saved slots are short.");
    this.controls.setMode("play", {
      double: view.canDouble && !doubleBlocked,
      split: view.canSplit && !splitBlocked,
      surrender: view.canSurrender,
      rescue: view.canRescue,
      redouble: view.canRedouble && (this.funds?.double() ?? true),
    });
    return new Promise((resolve) => {
      this.resolvePlay = resolve;
    });
  }

  /** Re-read the funds gate while a prompt is open — racking staged chips wakes the buttons live. */
  refreshMode(): void {
    if (this.playView) {
      const view = this.playView;
      const doubleBlocked = view.canDouble && !(this.funds?.double() ?? true);
      const splitBlocked = view.canSplit && !(this.funds?.split() ?? true);
      this.controls.setMode("play", {
        double: view.canDouble && !doubleBlocked,
        split: view.canSplit && !splitBlocked,
        surrender: view.canSurrender,
        rescue: view.canRescue,
        redouble: view.canRedouble && (this.funds?.double() ?? true),
      });
    } else if (this.insuranceView) {
      this.controls.setMode("insurance", {
        evenMoney: isNatural(this.insuranceView.playerCards),
        afford: this.funds?.insurance() ?? true,
      });
    }
  }

  /** Stop listening (teardown). */
  dispose(): void {
    this.off();
  }

  /** Route one bus command to a pending insurance or play promise — the referee checks each choice. */
  private onCommand(c: { kind: string; take?: boolean }): void {
    if (this.resolveInsurance && c.kind === "insurance") {
      const view = this.insuranceView;
      if (c.take === true && !(this.funds?.insurance() ?? true)) {
        // an unaffordable hedge is refused out loud, never a silent no-op (S7)
        if (view) caption(insuranceRefusalPhrase());
        announce(insuranceRefusalPhrase());
        return;
      }
      const resolve = this.resolveInsurance;
      this.resolveInsurance = undefined;
      this.insuranceView = undefined; // the prompt closed — refreshMode sleeps until the next one
      if (view) this.adjudicate?.insurance(view, c.take ?? false);
      resolve(c.take ?? false);
      return;
    }
    if (this.resolvePlay) {
      const kind = c.kind; // the mulligan's press answers the prompt directly (the standing-window rework)
      const action = PLAY_ACTIONS[kind];
      if (action) {
        const view = this.playView;
        if (view && !playLegality(view, action, this.funds)) {
          caption(refusalPhrase(view, action, this.funds)); // an illegal press is refused, never silently clamped (ruled 2026-10-29)
          return;
        }
        const resolve = this.resolvePlay;
        this.resolvePlay = undefined;
        this.playView = undefined; // the prompt closed — refreshMode sleeps until the next one
        if (view) this.adjudicate?.play(view, action);
        resolve(action);
      }
    }
  }
}