/**
 * HumanStrategy — the felt's Strategy: decisions resolve from the command
 * bus, and the control bar is told exactly which actions are legal before
 * each promise is awaited. Sync sims never touch this class.
 */
import type { Action, InsuranceView, PlayerView, Strategy } from "../../core/strategy/view.ts";
import { isNatural } from "../../core/hand.ts";
import { caption } from "../domshell.ts";
import type { CommandBus } from "./bus.ts";
import { insurancePrompt, type ControlsHandle } from "./controls.ts";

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

  /** Await the player's action for the active line (legality drives the bar — funds included). */
  play(view: PlayerView): Promise<Action> {
    this.playView = view;
    this.controls.setMode("play", {
      double: view.canDouble && (this.funds?.double() ?? true),
      split: view.canSplit && (this.funds?.split() ?? true),
      surrender: view.canSurrender,
      rescue: view.canRescue,
    });
    return new Promise((resolve) => {
      this.resolvePlay = resolve;
    });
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
        if (view) this.adjudicate?.play(view, action);
        resolve(action);
      }
    }
  }
}