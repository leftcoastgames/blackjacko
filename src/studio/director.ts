/**
 * The studio director — the recording rig's one brain: the armed script, the
 * pending forced count, and the boot parameters (?studio=1&take=&tc=&speed=).
 * The felt consults it at two shoe moments; nothing here runs ungated.
 */

import type { Shoe } from "../core/shoe.ts";
import type { TableConfig } from "../ui/table/table.ts";
import { compileTake, parseToken, type CompiledTake } from "./compile.ts";
import { ScriptedShoe, type StageRequest } from "./scripted-shoe.ts";
import { listTakeIds, takeById } from "./takes.ts";
import { WILDCARD, type Take } from "./take.ts";

/** The cue bar's per-hand script: the label and the exact key cues in prompt order. */
export interface CueHand {
  label: string;
  actions: string[];
}

/** The studio director: queue, count, boot params, and the window API. */
export class StudioDirector {
  readonly enabled: boolean;
  private readonly params: URLSearchParams;
  private compiled?: CompiledTake;
  private paramTc?: number;
  private pendingTc?: number;
  private readonly paramSpeed?: number;
  /** how many script slots the shoe has consumed — the stage plan is keyed on it */
  private served = 0;

  constructor(search: string) {
    this.params = new URLSearchParams(search);
    this.enabled = this.params.get("studio") === "1" || this.params.get("studio") === "true";
    const tcRaw = this.params.get("tc");
    if (tcRaw !== null && tcRaw !== "") {
      const tc = Number(tcRaw);
      if (Number.isFinite(tc) && tc !== 0) {
        this.paramTc = Math.trunc(tc);
        this.pendingTc = this.paramTc;
      }
    }
    const speedRaw = this.params.get("speed");
    if (speedRaw !== null && speedRaw !== "") {
      const speed = Number(speedRaw);
      if (Number.isFinite(speed) && speed > 0) this.paramSpeed = Math.min(1, Math.max(0.01, speed));
    }
  }

  /** The mounted take, when a valid ?take= named one. */
  get take(): Take | undefined {
    return this.compiled?.take;
  }

  /** The take id the URL asked for, if any. */
  get takeId(): string | undefined {
    return this.params.get("take") ?? undefined;
  }

  /** The session speed override (?speed=0.6 slows the felt's clocks for the take). */
  bootSpeed(): number | undefined {
    return this.paramSpeed;
  }

  /** The seed override — the take's seed stands unless the URL names its own ?seed= (the retake knob wins). */
  seedOverride(): number | undefined {
    if (this.params.get("seed") !== null) return undefined;
    return this.compiled?.take.seed;
  }

  /** Compile the take and arm its queue. Throws on a compile error — a broken script should be loud. */
  mountTake(take: Take): CompiledTake {
    const compiled = compileTake(take);
    this.compiled = compiled;
    if (this.paramTc === undefined && take.tc !== undefined && take.tc !== 0) {
      this.pendingTc = take.tc;
    }
    return compiled;
  }

  /** Arm an ad-hoc queue from card tokens ("6S 10H ? ? 9D") — quick rigging without a take file. Bare ranks cycle suits per rank. */
  armQueue(tokens: string): void {
    const parsed = tokens
      .split(/[\s,]+/)
      .filter((t) => t.length > 0)
      .map((t) => parseToken(t));
    const perRank = new Map<number, number>();
    const queue = parsed.map((tok) => {
      if (tok.kind === "wild") return WILDCARD;
      if (tok.kind === "card") return tok.card as number;
      const rank = tok.rank as number;
      const suit = (perRank.get(rank) ?? 0) % 4;
      perRank.set(rank, (perRank.get(rank) ?? 0) + 1);
      return (rank << 2) | suit;
    });
    const compiled = this.ensureCompiled();
    compiled.queue = queue;
    compiled.stages = []; // an ad-hoc queue carries no count stages
    this.served = 0;
  }

  /** The holder for an ad-hoc queue when no take is mounted — plan/labels stay empty. */
  private ensureCompiled(): CompiledTake {
    if (!this.compiled) {
      this.compiled = {
        take: { id: "ad-hoc", title: "ad-hoc", blurb: "", table: {}, seed: 0, hands: [] },
        ruleset: undefined as never,
        queue: [],
        hands: [],
        stages: [],
        notes: [],
      };
    }
    return this.compiled;
  }

  /** The pending forced count, consumed — the boot ceremony applies it once. */
  takePendingTc(): number | undefined {
    const tc = this.pendingTc;
    this.pendingTc = undefined;
    return tc;
  }

  /** The ScriptSource surface the ScriptedShoe consults on every deal: the next pinned byte, "natural", or undefined when spent. */
  takeCard(): number | "natural" | undefined {
    if (!this.enabled) return undefined;
    const next = this.ensureCompiled().queue.shift();
    this.served += 1;
    if (next === undefined) return undefined;
    return next === WILDCARD ? "natural" : next;
  }

  /** The count stage for the slot about to be served, if the scripted hand stages one — the shoe restages before dealing it. */
  takeStage(): StageRequest | undefined {
    if (!this.enabled) return undefined;
    const compiled = this.ensureCompiled();
    const stage = compiled.stages.find((s) => s.slot === this.served);
    if (!stage) return undefined;
    return { tc: stage.tc, exposed: stage.exposed, reserved: this.reservedCards() };
  }

  /** The script's pinned cards still pending — forced-count removals skip them. */
  reservedCards(): number[] {
    return (this.compiled?.queue ?? []).filter((c) => c !== WILDCARD);
  }

  /** The shoe-preparation moment (the driver's onShoePrepared): the pending count lands on the just-cut shoe, scripted shoes excluding their pinned cards. */
  prepareShoe(shoe: Shoe): void {
    const tc = this.takePendingTc();
    if (tc === undefined || tc === 0) return;
    if (shoe instanceof ScriptedShoe) {
      shoe.forceTcExcluding(tc, this.reservedCards());
    } else {
      shoe.forceTc(tc);
    }
  }

  /** The table the felt plays this session: the take's overrides, never persisted. */
  applyTable(cfg: TableConfig): TableConfig {
    return { ...cfg, ...this.compiled?.take.table };
  }

  /** The cue bar's script: one label + action list per hand. */
  cuePlan(): { title: string; blurb: string; hands: CueHand[] } {
    const compiled = this.compiled;
    if (!compiled) return { title: "", blurb: "", hands: [] };
    return {
      title: compiled.take.title,
      blurb: compiled.take.blurb,
      hands: compiled.hands.map((h) => ({
        label: h.label,
        actions: compiled.take.hands[h.index]?.actions ?? [],
      })),
    };
  }

  /** The window API the console (and the videos) can drive live. */
  publicApi(): object {
    return {
      take: this.compiled?.take.id ?? null,
      title: this.compiled?.take.title ?? null,
      remaining: (): number => this.compiled?.queue.length ?? 0,
      plan: (): { title: string; blurb: string; hands: CueHand[] } => this.cuePlan(),
      armQueue: (tokens: string): void => this.armQueue(tokens),
      forceTc: (tc: number): void => {
        this.pendingTc = tc;
      },
      speed: this.paramSpeed ?? null,
    };
  }
}

/** Mount the studio from the URL: undefined when ?studio is absent, else a director with any named take mounted. */
export function createStudio(search: string = window.location.search): StudioDirector | undefined {
  let director: StudioDirector;
  try {
    director = new StudioDirector(search);
  } catch {
    return undefined;
  }
  if (!director.enabled) return undefined;
  const id = director.takeId;
  if (id !== undefined && id !== "") {
    const take = takeById(id);
    if (!take) throw new Error(`[studio] unknown take "${id}" — known takes: ${listTakeIds().join(", ")}`);
    director.mountTake(take);
  }
  return director;
}
