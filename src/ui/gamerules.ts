/**
 * The game rules window (E22, ruled 2026-11-21): the felt's standing teaching
 * surface — the table's rules and every hung placard with plain-language
 * prose, opened from the rules print's click or the utility cluster.
 */
import { announce, appRoot, closeModal, frameDialogPanel, mountUtilityButtons, openModal } from "./domshell.ts";
import { describeTable, type TableConfig } from "./table/table.ts";
import { heatEffect, type HeatEffectId } from "../core/heat.ts";
import type { TableLayout } from "../layout/table.ts";

/** The window's handle. */
export interface GameRulesHandle {
  /** Open the window — the rules print's click door. */
  open(): void;
  /** Refresh the content — the mount, the placard fires, and the session boundary call it. */
  setTable(cfg: TableConfig, tableRules: readonly string[], effects: readonly HeatEffectId[]): void;
  /** Re-run the last composition — a live refresh while the window stands open. */
  refresh(): void;
  /** Reflow the panel into the felt's frame. */
  layout(l: TableLayout): void;
  destroy(): void;
}

/** The panel's one stylesheet, injected once (the side-bet window's law, re-keyed). */
const RULES_CSS = `
#numero-gamerules { position: fixed; z-index: 84; left: 50%; top: 50%; transform: translate(-50%, -50%);
  width: min(92vw, 520px); max-height: 86vh; overflow: auto; box-sizing: border-box;
  background: rgba(10, 14, 12, 0.96); color: #e8f5ee; border: 1px solid #3a5a4a; border-radius: 8px;
  font: 13px/1.5 monospace; padding: 10px 14px 14px; display: none; }
#numero-gamerules[data-open="true"] { display: block; }
#numero-gamerules h2 { font: 700 13px monospace; margin: 0 0 8px; color: #8fd8b0; letter-spacing: 0.05em; }
#numero-gamerules h3 { font: 700 11px monospace; margin: 12px 0 4px; color: #8fd8b0; letter-spacing: 0.06em; }
#numero-gamerules p { color: #9fb8a8; margin: 6px 0 0; }
#numero-gamerules p.favor { color: #cfe8da; font-style: italic; }
#numero-gamerules p.answer { color: #8fd8b0; margin-top: 2px; }
#numero-gamerules .close { position: absolute; top: 8px; right: 10px; font: 700 11px monospace; text-transform: lowercase; background: #0b5d3b;
  color: #e8f5ee; border: 1px solid #3a5a4a; border-radius: 4px; padding: 2px 8px; cursor: pointer; }
#numero-gamerules button:focus-visible { outline: 2px solid #ffd700; }
`;

/** The standing rules' plain-language prose, keyed by the tag's leading token. */
const RULE_PROSE: Record<string, string> = {
  S17: "The dealer stands on all 17s.",
  H17: "The dealer hits soft 17 — one more card can come.",
  RSA: "You may resplit aces when the table gives you another ace.",
  "No RSA": "Split aces take one card each — no resplitting.",
  DAS: "You may double down after splitting a pair.",
  "No DAS": "No doubling after a split — the split hands play out as they stand.",
  Redoubling: "After a double, you may double again — the Spanish game's escalation.",
  "Late Surrender": "You may forfeit half your bet and fold a bad first hand, after the dealer checks for blackjack.",
};

/** One rule tag's block: the tag as printed, then its plain language. */
function ruleBlock(tag: string): HTMLElement {
  const block = document.createElement("section");
  const title = document.createElement("h3");
  title.textContent = tag.toUpperCase();
  block.appendChild(title);
  for (const token of tag.split("•").map((s) => s.trim())) {
    const prose = document.createElement("p");
    prose.textContent = RULE_PROSE[token] ?? `${token} — the table plays it as printed.`;
    block.appendChild(prose);
  }
  return block;
}

/** One placard's block: the diegetic name, the favor it ships as, and the plain language of how it works. */
function effectBlock(id: HeatEffectId): HTMLElement {
  const def = heatEffect(id);
  const block = document.createElement("section");
  const title = document.createElement("h3");
  title.textContent = def.name.toUpperCase();
  block.appendChild(title);
  const favor = document.createElement("p");
  favor.className = "favor";
  favor.textContent = `"${def.line}"`;
  block.appendChild(favor);
  const how = document.createElement("p");
  how.textContent = def.note;
  block.appendChild(how);
  const answer = document.createElement("p");
  answer.className = "answer";
  answer.textContent = `Attacks: ${def.attacks}. The chip answer: ${def.antidote}.`;
  block.appendChild(answer);
  return block;
}

/** Mount the game rules window: the hidden panel, its modal law, and the named trigger. */
export function mountGameRules(): GameRulesHandle {
  const style = document.createElement("style");
  style.id = "numero-gamerules-style";
  style.textContent = RULES_CSS;
  document.head.appendChild(style);
  const panel = document.createElement("div");
  panel.id = "numero-gamerules";
  panel.setAttribute("aria-modal", "true");
  panel.setAttribute("aria-label", "Game Rules — how this table and its placards work");
  const content = document.createElement("div");
  panel.appendChild(content);
  const close = document.createElement("button");
  close.type = "button";
  close.className = "close";
  close.textContent = "Close"; // capitalized to match the accessible name — Label in Name (2.5.3); CSS keeps the lowercase look
  close.setAttribute("aria-label", "Close the game rules");
  close.addEventListener("click", () => closePanel());
  panel.appendChild(close);
  appRoot().appendChild(panel);
  let frame: TableLayout | undefined;
  let last: { cfg: TableConfig; rules: readonly string[]; effects: readonly HeatEffectId[] } | undefined;
  const applyFrame = (): void => {
    if (!frame) return;
    frameDialogPanel(panel, frame); // the one framing law: the felt's box minus the utility bar's strip (ruled 2026-11-03)
  };
  const show = (cfg: TableConfig, rules: readonly string[], effects: readonly HeatEffectId[]): void => {
    content.replaceChildren();
    const title = document.createElement("h2");
    title.textContent = "GAME RULES — THE TABLE AND THE PIT";
    content.appendChild(title);
    const summary = document.createElement("p");
    summary.textContent = describeTable(cfg);
    content.appendChild(summary);
    for (const tag of rules) content.appendChild(ruleBlock(tag));
    const heat = document.createElement("h2");
    heat.textContent = effects.length > 0 ? "THE PIT'S PLACARDS" : "THE PIT'S PLACARDS — NONE HANG";
    content.appendChild(heat);
    if (effects.length === 0) {
      const none = document.createElement("p");
      none.textContent = "No placards hang — the pit is easy. Win four hands in a row and meet the pit boss.";
      content.appendChild(none);
    }
    for (const id of effects) content.appendChild(effectBlock(id));
  };
  const closePanel = (): void => {
    panel.dataset.open = "false";
    closeModal(panel);
  };
  const openPanel = (): void => {
    if (last) show(last.cfg, last.rules, last.effects);
    panel.dataset.open = "true";
    applyFrame();
    openModal(panel, { onClose: () => closePanel() });
    close.focus();
    announce("Game rules open. Escape closes.", { important: true });
  };
  const trigger = document.createElement("button");
  trigger.type = "button";
  trigger.id = "numero-gamerules-btn";
  trigger.textContent = "Game Rules";
  trigger.setAttribute("aria-label", "Game Rules — how this table and its placards work"); // the visible label lives inside the name — Label in Name (2.5.3)
  trigger.addEventListener("click", () => openPanel());
  const cluster = mountUtilityButtons();
  cluster.appendChild(trigger);
  return {
    open: () => openPanel(),
    setTable: (cfg, rules, effects) => {
      last = { cfg, rules, effects };
      if (panel.dataset.open === "true") show(cfg, rules, effects); // a live refresh while the window stands open (E22)
    },
    refresh: () => {
      if (last && panel.dataset.open === "true") show(last.cfg, last.rules, last.effects);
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