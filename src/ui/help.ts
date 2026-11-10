/**
 * The shortcuts card — one place lists every key, every button path, and the
 * voice-control law (K5's discoverability). The ? key and the Shortcuts
 * button open it; it rides the same modal law as every other dialog.
 */
import { announce, openModal, closeModal, singleKeysEnabled, utilityCluster, feltKeysMuted, anyModalOpen, appRoot, frameDialogPanel } from "./domshell.ts";
import type { TableLayout } from "../layout/table.ts";

/** The help card's handle. */
export interface HelpHandle {
  toggle(): void;
  /** Reflow the card into the felt's frame — the safe rect, exactly like the Book. */
  layout(l: TableLayout): void;
  destroy(): void;
}

/** The panel's one stylesheet, injected once. */
const HELP_CSS = `
#numero-help { position: fixed; z-index: 84; left: 50%; top: 50%; transform: translate(-50%, -50%);
  width: min(92vw, 480px); max-height: 86vh; overflow: auto; box-sizing: border-box;
  background: rgba(10, 14, 12, 0.96); color: #e8f5ee; border: 1px solid #3a5a4a; border-radius: 8px;
  font: 13px/1.5 monospace; padding: 10px 14px 14px; display: none; }
#numero-help[data-open="true"] { display: block; }
#numero-help h2 { font: 700 13px monospace; margin: 0 0 8px; color: #8fd8b0; letter-spacing: 0.05em; }
#numero-help h3 { font: 700 11px monospace; margin: 12px 0 4px; color: #8fd8b0; letter-spacing: 0.06em; }
#numero-help table { border-collapse: collapse; margin: 4px 0; }
#numero-help th, #numero-help td { border: 1px solid #2a3a32; padding: 3px 8px; text-align: left; font: 12px monospace; }
#numero-help th { color: #8fd8b0; }
#numero-help td kbd { background: #1a1a1a; color: #e8f5ee; border-radius: 0.3em; padding: 0.05em 0.4em; font: 700 0.9em monospace; }
#numero-help p { color: #9fb8a8; margin: 8px 0 0; }
#numero-help .close { position: absolute; top: 8px; right: 10px; font: 700 11px monospace; text-transform: lowercase; background: #0b5d3b;
  color: #e8f5ee; border: 1px solid #3a5a4a; border-radius: 4px; padding: 2px 8px; cursor: pointer; }
#numero-help button:focus-visible { outline: 2px solid #ffd700; }
`;

/** One shortcut row: the key, what it does, and its button path — the table makes the button-path law visible (2.1.4's disclosure). */
const SHORTCUTS: readonly (readonly [string, string, string])[] = [
  ["D", "Deal · Double · Standard Cut · New Buy-In (context)", "the Deal button"],
  ["H", "Hit · Yes (insurance)", "the Hit button"],
  ["S", "Stand · No (insurance)", "the Stand button"],
  ["P", "Split", "the Split button"],
  ["R", "Surrender · Rescue", "the Surrender button"],
  ["M", "Mulligan — when its chip is staked", "the floating Mulligan button by the hand"],
  ["B", "Open or close the strategy card", "the Book button"],
  ["1–6", "Bet the saved slot · build it when empty", "tap a slot bay, or the bet builder"],
  ["Ctrl+1–6", "Stake saved slot N on the left side spot", "the bet builder — STAKE TARGET picks the spot, then Stake"],
  ["Alt+1–6", "Stake saved slot N on the right side spot", "the bet builder — STAKE TARGET picks the spot, then Stake"],
  ["Arrows + Enter", "Place the cut, row by row", "tap the deck row, or the Standard Cut button"],
  ["X", "Flush pending narration", "—"],
  ["Z", "Repeat the last announcements", "the Repeat button"],
  ["?", "This shortcuts card", "the Shortcuts button"],
  ["`", "The options menu", "the Options button"],
  ["Esc", "Close the open dialog", "its close button"],
];

/** Mount the shortcuts card: the hidden panel and its modal law. */
export function mountHelp(): HelpHandle {
  const style = document.createElement("style");
  style.id = "numero-help-style";
  style.textContent = HELP_CSS;
  document.head.appendChild(style);
  const panel = document.createElement("div");
  panel.id = "numero-help";
  panel.dataset.open = "false";
  panel.setAttribute("role", "dialog");
  let frame: TableLayout | null = null;
  /** The Book's framing law on the card: the panel's edges are the felt's edges, exactly (ruled 2026-10-28). */
  const applyFrame = (): void => {
    if (!frame) return;
    frameDialogPanel(panel, frame); // the one framing law: the felt's box minus the utility bar's strip (ruled 2026-11-03)
  };
  panel.setAttribute("aria-modal", "true");
  panel.setAttribute("aria-label", "Shortcuts and controls");
  const close = document.createElement("button");
  close.type = "button";
  close.className = "close";
  close.textContent = "Close"; // capitalized to match the accessible name — Label in Name (2.5.3); CSS keeps the lowercase look
  close.setAttribute("aria-label", "Close the shortcuts card");
  close.addEventListener("click", () => toggle());
  panel.appendChild(close);
  const title = document.createElement("h2");
  title.textContent = "SHORTCUTS & CONTROLS";
  panel.appendChild(title);
  const table = document.createElement("table");
  const head = table.insertRow();
  for (const h of ["Key", "What it does", "Button path"]) {
    const th = document.createElement("th");
    th.textContent = h;
    head.appendChild(th);
  }
  for (const [key, what, path] of SHORTCUTS) {
    const row = table.insertRow();
    const k = row.insertCell();
    const kbd = document.createElement("kbd");
    kbd.textContent = key;
    k.appendChild(kbd);
    row.insertCell().textContent = what;
    row.insertCell().textContent = path;
  }
  panel.appendChild(table);
  const voice = document.createElement("p");
  voice.textContent =
    "Hands-free: OS voice control (Voice Access, Voice Control) can target every button by its name, and the full keyboard path serves switch users.";
  panel.appendChild(voice);
  const off = document.createElement("p");
  off.textContent = singleKeysEnabled()
    ? "Single-key shortcuts are on. They stand down while any dialog is open, and can be turned off in Options, Accessibility."
    : "Single-key shortcuts are off — every command still works through its button.";
  panel.appendChild(off);
  appRoot().appendChild(panel);

  const toggle = (): void => {
    const open = panel.dataset.open !== "true";
    panel.dataset.open = open ? "true" : "false";
    if (open) {
      applyFrame();
      openModal(panel, { onClose: () => toggle() });
      close.focus();
      announce("Shortcuts card open. Escape closes.", { important: true });
    } else {
      closeModal(panel);
    }
  };

  // the corner trigger — a named DOM button beside Options, so voice and switch users reach it (2.1.4)
  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.id = "numero-help-btn";
  trigger.textContent = "Shortcuts";
  trigger.setAttribute("aria-label", "Shortcuts and controls (?)");
  trigger.addEventListener("click", () => toggle());
  const cluster = utilityCluster();
  if (cluster) cluster.appendChild(trigger);
  else appRoot().appendChild(trigger);

  // the ? key — a shortcut that stands down while any dialog is open (its own card included)
  const onKey = (ev: KeyboardEvent): void => {
    if (feltKeysMuted(ev)) return;
    if (anyModalOpen()) return;
    if (ev.key === "?") {
      ev.preventDefault();
      toggle();
    }
  };
  window.addEventListener("keydown", onKey);

  return {
    toggle,
    layout(l: TableLayout): void {
      frame = l;
      applyFrame();
    },
    destroy() {
      window.removeEventListener("keydown", onKey);
      trigger.remove();
      closeModal(panel);
      panel.remove();
      style.remove();
    },
  };
}
