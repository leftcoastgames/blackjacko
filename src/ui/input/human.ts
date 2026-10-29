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
import { promptPhrase } from "../announcements.ts";

const PLAY_ACTIONS: Partial<Record<string, Action>> = {
  hit: "H",
  stand: "S",
  double: "D",
  split: "P",
  surrender: "R",
  rescue: "RESCUE",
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
  ) {
    this.off = bus.on((c) => this.onCommand(c));
  }

  /** Await the player's insurance decision — a natural speaks even money (ruled 2c.6). */
  insurance(view: InsuranceView): Promise<boolean> {
    const evenMoney = isNatural(view.playerCards);
    this.insuranceView = view;
    this.controls.setMode("insurance", { evenMoney, afford: this.funds?.insurance() ?? true });
    caption(insurancePrompt(evenMoney));
    return new Promise((resolve) => {
      this.resolveInsurance = resolve;
    });
  }

  /** Await the player's action for the active line (legality drives the bar — funds included, captioned when the gate bites). */
  play(view: PlayerView): Promise<Action> {
    this.playView = view;
    announce(promptPhrase(view), { important: true });
    const doubleBlocked = view.canDouble && !(this.funds?.double() ?? true);
    const splitBlocked = view.canSplit && !(this.funds?.split() ?? true);
    if (doubleBlocked) caption("Not enough chips to double — the rack and saved slots are short.");
    if (splitBlocked) caption("Not enough chips to split — the rack and saved slots are short.");
    this.controls.setMode("play", {
      double: view.canDouble && !doubleBlocked,
      split: view.canSplit && !splitBlocked,
      surrender: view.canSurrender,
      rescue: view.canRescue,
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
      const resolve = this.resolveInsurance;
      this.resolveInsurance = undefined;
      const view = this.insuranceView;
      this.insuranceView = undefined; // the prompt closed — refreshMode sleeps until the next one
      if (view) this.adjudicate?.insurance(view, c.take ?? false);
      resolve(c.take ?? false);
      return;
    }
    if (this.resolvePlay) {
      const action = PLAY_ACTIONS[c.kind];
      if (action) {
        const resolve = this.resolvePlay;
        this.resolvePlay = undefined;
        const view = this.playView;
        this.playView = undefined; // the prompt closed — refreshMode sleeps until the next one
        if (view) this.adjudicate?.play(view, action);
        resolve(action);
      }
    }
  }
}