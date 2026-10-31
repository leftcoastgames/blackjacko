/**
 * The control bar — six always-visible buttons (spec E14): the Book alone on
 * the left, the five actions on the right, every one exactly card-sized by
 * the solver's one-size law; context changes labels and state, never presence.
 */
import type { TableLayout } from "../../layout/table.ts";
import type { Command, CommandKind } from "./bus.ts";
import type { CommandBus } from "./bus.ts";
import { registerObject, feltKeysMuted } from "../domshell.ts";

/** The bar's context: idle (Deal only), play, insurance, busy (a round in flight), or cut (the end-of-shoe flow). */
export type ControlMode = "idle" | "play" | "insurance" | "busy" | "cut";

/** Legality flags the round driver passes alongside the play mode. */
export interface ControlLegality {
  double?: boolean;
  split?: boolean;
  surrender?: boolean;
  rescue?: boolean;
  /** Spanish 21 redoubling is available on this doubled hand */
  redouble?: boolean;
  /** the player holds a natural — the insurance pair speaks even money (ruled 2c.6) */
  evenMoney?: boolean;
  /** the rack cannot cover the hedge — the Yes button sits out (the inventory law) */
  afford?: boolean;
}

/** One context's binding: the key chip, the label, and the command — bets ride their own digit law, never a button. */
export interface Binding {
  label: string;
  key: string;
  kind: Exclude<CommandKind, "bet">;
  /** payload for the insurance pair */
  take?: boolean;
}

interface Spec {
  id: string;
  /** the rest identity, shown (disabled) whenever the context has no binding */
  base: { label: string; key: string };
  /** bindings per context; a context without a binding disables at base */
  bindings: Partial<Record<ControlMode | "rescue", Binding>>;
}

/** The five-button law table: D dual Deal/Double, H dual Hit/Take, S dual Stand/Pass, R dual Surrender/Rescue. */
export const CONTROL_SPECS: Spec[] = [
  {
    id: "deal-double",
    base: { label: "Deal", key: "D" },
    bindings: {
      idle: { label: "Deal", key: "D", kind: "deal" },
      play: { label: "Double", key: "D", kind: "double" },
      cut: { label: "Standard Cut", key: "D", kind: "deal" },
      rescue: { label: "Redouble", key: "D", kind: "redouble" },
    },
  },
  {
    id: "hit-take",
    base: { label: "Hit", key: "H" },
    bindings: {
      play: { label: "Hit", key: "H", kind: "hit" },
      insurance: { label: "Yes", key: "Y", kind: "insurance", take: true },
    },
  },
  {
    id: "stand-pass",
    base: { label: "Stand", key: "S" },
    bindings: {
      play: { label: "Stand", key: "S", kind: "stand" },
      insurance: { label: "No", key: "N", kind: "insurance", take: false },
    },
  },
  {
    id: "split",
    base: { label: "Split", key: "P" },
    bindings: { play: { label: "Split", key: "P", kind: "split" } },
  },
  {
    id: "surrender-rescue",
    base: { label: "Surrender", key: "R" },
    bindings: {
      play: { label: "Surrender", key: "R", kind: "surrender" },
      rescue: { label: "Rescue", key: "R", kind: "rescue" },
    },
  },
];

/** The Book: the sixth button — always enabled, alone on the panel's left. */
export const BOOK = { id: "book", label: "Book", key: "B", kind: "book" } as const;

/** A resolved button: its current binding plus legality. */
export interface ResolvedButton {
  id: string;
  label: string;
  key: string;
  kind: Exclude<CommandKind, "bet">;
  /** payload for the insurance pair */
  take?: boolean;
  /** the screen-reader phrase when it carries more than the label (the insurance pair's context) */
  sr?: string;
  enabled: boolean;
}

/** The insurance question's phrasing — the standing prompt's and the caption's one home (ruled 2c.6/2c.7). */
export function insurancePrompt(evenMoney: boolean): string {
  return insurancePromptLines(evenMoney).join(" ");
}

/** The standing prompt's two lines — stacked for legibility over the table (ruled 2c.9). */
export function insurancePromptLines(evenMoney: boolean): [string, string] {
  return evenMoney ? ["Would you like", "even money?"] : ["Would you like", "to buy insurance?"];
}

/** Resolve the six buttons for a mode — pure, unit-tested, no DOM. */
export function resolveButtons(mode: ControlMode, legal: ControlLegality = {}): ResolvedButton[] {
  return CONTROL_SPECS.map((spec) => {
    const ctx: ControlMode | "rescue" =
      mode === "play" && legal.rescue === true && spec.bindings.rescue ? "rescue" : mode;
    const binding = spec.bindings[ctx];
    let enabled = false;
    if (binding) {
      if (mode === "play") {
        // a doubled hand's bar: Redouble (when the table allows), Stand, Rescue — no more cards after the double (ruled 2026-10-29/30)
        enabled =
          legal.rescue === true
            ? binding.kind === "stand" ||
              binding.kind === "rescue" ||
              (binding.kind === "redouble" && legal.redouble === true)
            : binding.kind === "hit" ||
              binding.kind === "stand" ||
              (binding.kind === "double" && legal.double === true) ||
              (binding.kind === "split" && legal.split === true) ||
              (binding.kind === "surrender" && legal.surrender === true);
      } else {
        enabled = binding.kind !== "insurance" || binding.take !== true || legal.afford !== false;
      }
    }
    const sr =
      binding?.kind === "insurance"
        ? binding.take
          ? legal.evenMoney
            ? "Yes — take even money"
            : "Yes — take insurance"
          : "No"
        : undefined;
    return {
      id: spec.id,
      label: binding?.label ?? spec.base.label,
      key: binding?.key ?? spec.base.key,
      kind: binding?.kind ?? "hit",
      take: binding?.take,
      sr,
      enabled,
    };
  });
}

/** The mounted bar: mode switching, layout, command-key lookup, and teardown. */
export interface ControlsHandle {
  /** Enable exactly the legal actions for a table mode. */
  setMode(mode: ControlMode, legal?: ControlLegality): void;
  /** True when this key would fire an enabled button right now — commands are not skips. */
  handles(key: string): boolean;
  /** Position the bar from the solved layout. */
  layout(l: TableLayout): void;
  /** Attach the ui-sound voice: press and hover on the bar's buttons, the unlock when the bar wakes. */
  setUiSounds(play: (id: string) => void): void;
  /** Remove the bar and its keyboard listener. */
  destroy(): void;
}

/** Mount the control bar: the Book alone left, the five actions right, keyboard map, SR registration. */
export function mountControls(bus: CommandBus): ControlsHandle {
  const bar = document.createElement("div");
  bar.id = "bj-controls";
  const group = document.createElement("div");
  group.id = "bj-actions";
  bar.append(group);
  // the insurance/even-money question: standing furniture above its Yes/No pair (ruled 2c.7)
  const prompt = document.createElement("div");
  prompt.className = "bj-prompt";
  prompt.setAttribute("aria-hidden", "true");
  prompt.style.visibility = "hidden";
  bar.appendChild(prompt);
  const showPrompt = (text: string): void => {
    const yes = buttons.get("hit-take");
    const no = buttons.get("stand-pass");
    if (!yes || !no) return;
    prompt.textContent = text;
    const left = Math.min(yes.offsetLeft, no.offsetLeft);
    const right = Math.max(yes.offsetLeft + yes.offsetWidth, no.offsetLeft + no.offsetWidth);
    prompt.style.left = `${left + (right - left) / 2}px`;
    prompt.style.top = `${Math.min(yes.offsetTop, no.offsetTop) - prompt.offsetHeight - 6}px`;
    prompt.style.visibility = "visible";
  };
  const hidePrompt = (): void => {
    prompt.style.visibility = "hidden";
  };
  document.body.appendChild(bar);

  const buttons = new Map<string, HTMLButtonElement>();
  let mode: ControlMode = "idle";
  let legal: ControlLegality = {};
  let uiPlay: ((id: string) => void) | undefined;

  /** Send one resolved button's command if it is currently legal. */
  function emit(r: ResolvedButton): void {
    if (!r.enabled) return;
    uiPlay?.("ui-press");
    const c: Command = r.kind === "insurance" ? { kind: "insurance", take: r.take ?? false } : { kind: r.kind };
    bus.emit(c);
  }

  /** Repaint all five action buttons from the law table. */
  function render(): void {
    for (const r of resolveButtons(mode, legal)) {
      const b = buttons.get(r.id);
      if (!b) continue;
      b.disabled = !r.enabled;
      b.setAttribute("aria-label", `${r.sr ?? r.label} (key ${r.key})`);
      const kbd = b.querySelector("kbd");
      const span = b.querySelector("span");
      if (kbd) kbd.textContent = r.key;
      if (span) span.textContent = r.label;
    }
  }

  for (const [i, spec] of CONTROL_SPECS.entries()) {
    const b = document.createElement("button");
    b.className = "bj-btn";
    b.id = `bj-btn-${spec.id}`;
    b.type = "button";
    b.disabled = true;
    const kbd = document.createElement("kbd");
    const span = document.createElement("span");
    b.append(kbd, span);
    b.addEventListener("click", () => {
      const r = resolveButtons(mode, legal).find((x) => x.id === spec.id);
      if (r) emit(r);
    });
    b.addEventListener("mouseenter", () => uiPlay?.("ui-hover"));
    group.appendChild(b);
    buttons.set(spec.id, b);
    registerObject(`control ${i + 1} of ${CONTROL_SPECS.length}`, "button", "Context action; its label and key follow the table state.");
  }

  // the Book: always enabled, alone on the panel's outer side (spec E14)
  const book = document.createElement("button");
  book.className = "bj-btn";
  book.id = `bj-btn-${BOOK.id}`;
  book.type = "button";
  const bookKbd = document.createElement("kbd");
  const bookSpan = document.createElement("span");
  bookKbd.textContent = BOOK.key;
  bookSpan.textContent = BOOK.label;
  book.append(bookKbd, bookSpan);
  book.setAttribute("aria-label", `${BOOK.label} — the strategy card (key ${BOOK.key})`);
  book.addEventListener("click", () => {
    uiPlay?.("ui-press");
    bus.emit({ kind: BOOK.kind });
  });
  book.addEventListener("mouseenter", () => uiPlay?.("ui-hover"));
  bar.prepend(book);
  registerObject("control book", "button", "Book — open the strategy card (key B). It arrives in pt6.");

  const onKey = (e: KeyboardEvent): void => {
    if (feltKeysMuted(e)) return; // the menu mutes the felt's keys (ruled 2026-10-30)
    if (e.repeat) return;
    const target = e.target as HTMLElement | null;
    if (target?.tagName === "BUTTON" && (e.key === "Enter" || e.key === " ")) return;
    if (e.key.toLowerCase() === BOOK.key.toLowerCase()) {
      e.preventDefault();
      bus.emit({ kind: BOOK.kind });
      return;
    }
    // the saved bet slots: digits 1–6 press their slot while the table takes bets — idle, and straight through the cut
    if ((mode === "idle" || mode === "cut") && /^[1-6]$/.test(e.key)) {
      e.preventDefault();
      bus.emit({ kind: "bet", slot: Number(e.key) });
      return;
    }
    const r = resolveButtons(mode, legal).find((x) => x.enabled && x.key.toLowerCase() === e.key.toLowerCase());
    if (!r) return;
    e.preventDefault();
    emit(r);
  };
  window.addEventListener("keydown", onKey);

  return {
    setMode(m, l = {}) {
      if (mode === "busy" && m !== "busy") uiPlay?.("ui-unlock"); // the bar wakes: the unlock jingle
      mode = m;
      legal = l;
      render();
      if (m === "insurance") showPrompt(insurancePromptLines(l.evenMoney === true).join("\n"));
      else hidePrompt();
    },
    setUiSounds(play) {
      uiPlay = play;
    },
    handles(key: string): boolean {
      const k = key.toLowerCase();
      if (k === BOOK.key.toLowerCase()) return true; // the Book never sleeps
      if (k === "enter" || k === " ") return true; // button activation is a command
      if ((mode === "idle" || mode === "cut") && /^[1-6]$/.test(k)) return true; // the saved bet slots
      return resolveButtons(mode, legal).some((b) => b.enabled && b.key.toLowerCase() === k);
    },
    layout(l: TableLayout) {
      const c = l.controls;
      bar.classList.toggle("flipped", l.axisFlip);
      Object.assign(bar.style, {
        left: `${c.x}px`,
        top: `${c.y}px`,
        width: `${c.w}px`,
        height: `${c.h}px`,
      });
      // the prompt rides the table text law (ruled 2c.4) and re-centers with its buttons
      prompt.style.fontSize = `${l.metrics.textSize}px`;
      if (mode === "insurance") showPrompt(insurancePromptLines(legal?.evenMoney === true).join("\n"));
      // the one-size law (spec E14): the buttons ARE the cards — one solver value
      bar.style.setProperty("--bjz-btn-w", `${l.metrics.cardW}px`);
      bar.style.setProperty("--bjz-btn-h", `${l.metrics.cardH}px`);
      bar.style.setProperty("--bjz-btn-font", `${Math.max(9, l.metrics.cardH * 0.14)}px`);
      bar.style.setProperty("--bjz-btn-gap", `${l.metrics.buttonGap}px`);
    },
    destroy() {
      window.removeEventListener("keydown", onKey);
      bar.remove();
    },
  };
}