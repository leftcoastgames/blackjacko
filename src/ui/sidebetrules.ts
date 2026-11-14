/**
 * The side-bet rules window — the felt's teaching surface: a pay-table click
 * or the Side Bets button opens the bet's prose, its ace law, and the ruled
 * paytable, so no player ever guesses which cards a bet reads (2026-11-13).
 */
import { announce, appRoot, closeModal, frameDialogPanel, mountUtilityButtons, openModal } from "./domshell.ts";
import { SIDE_BETS, paytableFor, type SideBetId } from "../core/sidebets.ts";
import type { TableLayout } from "../layout/table.ts";

/** The rules window's handle. */
export interface SideBetRulesHandle {
  /** Open the window on one bet — the felt pay-table click's door. */
  open(bet: SideBetId): void;
  /** The table's active bets — the Side Bets door follows the roster. */
  setBets(bets: readonly SideBetId[]): void;
  /** Reflow the panel into the felt's frame. */
  layout(l: TableLayout): void;
  destroy(): void;
}

/** The panel's one stylesheet, injected once. */
const RULES_CSS = `
#numero-siderules { position: fixed; z-index: 84; left: 50%; top: 50%; transform: translate(-50%, -50%);
  width: min(92vw, 480px); max-height: 86vh; overflow: auto; box-sizing: border-box;
  background: rgba(10, 14, 12, 0.96); color: #e8f5ee; border: 1px solid #3a5a4a; border-radius: 8px;
  font: 13px/1.5 monospace; padding: 10px 14px 14px; display: none; }
#numero-siderules[data-open="true"] { display: block; }
#numero-siderules h2 { font: 700 13px monospace; margin: 0 0 8px; color: #8fd8b0; letter-spacing: 0.05em; }
#numero-siderules h3 { font: 700 11px monospace; margin: 12px 0 4px; color: #8fd8b0; letter-spacing: 0.06em; }
#numero-siderules table { border-collapse: collapse; margin: 4px 0; }
#numero-siderules th, #numero-siderules td { border: 1px solid #2a3a32; padding: 3px 8px; text-align: left; font: 12px monospace; }
#numero-siderules th { color: #8fd8b0; }
#numero-siderules p { color: #9fb8a8; margin: 8px 0 0; }
#numero-siderules .close { position: absolute; top: 8px; right: 10px; font: 700 11px monospace; text-transform: lowercase; background: #0b5d3b;
  color: #e8f5ee; border: 1px solid #3a5a4a; border-radius: 4px; padding: 2px 8px; cursor: pointer; }
#numero-siderules button:focus-visible { outline: 2px solid #ffd700; }
`;

/** One bet's rules block: the name, the how prose, and the ruled paytable's tiers. */
function betBlock(bet: SideBetId): HTMLElement {
  const def = SIDE_BETS[bet];
  const block = document.createElement("section");
  const title = document.createElement("h3");
  title.textContent = def.name.toUpperCase();
  block.appendChild(title);
  const how = document.createElement("p");
  how.textContent = def.how;
  block.appendChild(how);
  const table = document.createElement("table");
  const head = table.insertRow();
  for (const h of ["Hand", "Pays"]) {
    const th = document.createElement("th");
    th.textContent = h;
    head.appendChild(th);
  }
  for (const row of paytableFor(bet)) {
    const tr = table.insertRow();
    tr.insertCell().textContent = row.tier;
    tr.insertCell().textContent = `${row.pays}:1`;
  }
  block.appendChild(table);
  return block;
}

/** Mount the side-bet rules window: the hidden panel, its modal law, and the named Side Bets trigger. */
export function mountSideBetRules(): SideBetRulesHandle {
  const style = document.createElement("style");
  style.id = "numero-siderules-style";
  style.textContent = RULES_CSS;
  document.head.appendChild(style);
  const panel = document.createElement("div");
  panel.id = "numero-siderules";
  panel.setAttribute("aria-modal", "true");
  panel.setAttribute("aria-label", "Side Bets — how each side bet works");
  const content = document.createElement("div");
  panel.appendChild(content);
  const close = document.createElement("button");
  close.type = "button";
  close.className = "close";
  close.textContent = "Close"; // capitalized to match the accessible name — Label in Name (2.5.3); CSS keeps the lowercase look
  close.setAttribute("aria-label", "Close the side-bet rules");
  close.addEventListener("click", () => toggle());
  panel.appendChild(close);
  appRoot().appendChild(panel);
  let frame: TableLayout | undefined;
  const applyFrame = (): void => {
    if (!frame) return;
    frameDialogPanel(panel, frame); // the one framing law: the felt's box minus the utility bar's strip (ruled 2026-11-03)
  };
  const show = (bets: readonly SideBetId[]): void => {
    content.replaceChildren();
    const title = document.createElement("h2");
    title.textContent = "SIDE BETS — HOW THEY PAY";
    content.appendChild(title);
    for (const bet of bets) content.appendChild(betBlock(bet));
  };
  const closePanel = (): void => {
    panel.dataset.open = "false";
    closeModal(panel);
  };
  const openPanel = (bets: readonly SideBetId[]): void => {
    show(bets);
    panel.dataset.open = "true";
    applyFrame();
    openModal(panel, { onClose: () => closePanel() });
    close.focus();
    announce("Side-bet rules open. Escape closes.", { important: true });
  };
  const toggle = (bets?: readonly SideBetId[]): void => {
    if (panel.dataset.open === "true") closePanel();
    else openPanel(bets ?? active);
  };
  // the corner trigger — a named DOM button beside the others, so voice and switch users reach the rules (2.1.4);
  // the cluster mounts here when the Options menu hasn't yet (the boot-order law — the mount is idempotent)
  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.id = "numero-siderules-btn";
  trigger.textContent = "Side Bets";
  trigger.setAttribute("aria-label", "Side Bets — how each side bet works"); // the visible label lives inside the name — Label in Name (2.5.3)
  trigger.addEventListener("click", () => toggle());
  const cluster = mountUtilityButtons();
  cluster.appendChild(trigger);
  let active: readonly SideBetId[] = [];
  return {
    open: (bet) => toggle([bet]),
    setBets: (bets) => {
      active = [...bets];
      trigger.style.display = active.length > 0 ? "" : "none"; // a table without ears has no Side Bets door
    },
    layout(l: TableLayout): void {
      frame = l;
      applyFrame();
    },
    destroy() {
      trigger.remove();
      closeModal(panel);
      panel.remove();
      style.remove();
    },
  };
}