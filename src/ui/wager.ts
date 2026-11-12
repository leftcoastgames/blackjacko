/**
 * The wager builder — the money layer's dialog (2.5.7): stage chips with
 * buttons instead of a drag, place the bet, build the six saved slots, carry
 * the rack tools — one focus-trapped modal serving every regime, like the Book.
 */
import { announce, openModal, closeModal, appRoot, frameDialogPanel } from "./domshell.ts";
import { formatMoney, sumChips } from "./chips/defs.ts";
import type { WagerPrompt } from "./chips/board.ts";
import type { TableLayout } from "../layout/table.ts";
import { wagerStagedPhrase } from "./announcements.ts";
import {
  availableTotal,
  catalogue,
  clearStaged,
  initialWagerState,
  placeGuard,
  stagedTotal,
  stageChip,
  unstageChip,
  type WagerModelState,
} from "./wager-model.ts";

/** The board's surface the panel drives — ChipBoard satisfies it structurally; tests inject a fake. */
export interface WagerBoardApi {
  /** the spendable pool: rack chips plus the saved slots' */
  wagerPool(): number[];
  /** one saved slot's standing value (0 when empty) */
  slotValue(n: number): number;
  /** commit a staged multiset to the betting circle — picked promo chips ride along (identity and face) */
  placeWager(target: readonly number[], promoTokens?: readonly number[]): Promise<boolean>;
  /** commit a staged multiset to saved slot n */
  stageIntoSlot(n: number, target: readonly number[]): Promise<boolean>;
  /** press a saved slot: its composition goes to the circle — the digit keys' button path */
  betSlot(n: number): void;
  /** commit a staged multiset to a picked side spot — the cage fills it fresh (the keys' replace law); false on a refusal */
  stakeSide(spot: 0 | 1, target: readonly number[]): boolean;
  /** the picked side bets per ear — undefined when the spot carries no bet */
  sidePicks(): [string | undefined, string | undefined];
  /** return every chip on the felt home to the rack — the bankroll tap's hidden gesture, given its button */
  reclaimFelt(): void;
  /** break the largest breakable rack chip into change */
  breakLargestRackChip(): boolean;
  /** sort the rack */
  sortRack(): void;
  /** the table's live stakes */
  stakes(): { min: number; max: number };
  /** the table's held promo chips — the builder's PROMO CHIPS line (E6); the token is the chip's inventory id (ruled 2026-11-10) */
  heldPromos(): { token: number; id: string; name: string; tier: string; denom: number; describe: string }[];
  /** cash a held promo out at face — the sell-a-joker move's button path (S4); the token picks the chip */
  cashOutPromo(token: number): boolean;
}

/** The panel's handle: the felt opens it from the board's no-drag doors. */
export interface WagerHandle {
  open(mode: WagerPrompt): void;
  close(): void;
  isOpen(): boolean;
  /** Reflow the panel into the felt's frame — the safe rect, exactly like the Book. */
  layout(l: TableLayout): void;
  destroy(): void;
}

/** The panel's one stylesheet, injected once. */
const WAGER_CSS = `
#numero-wager { position: fixed; z-index: 82; left: 50%; top: 50%; transform: translate(-50%, -50%);
  width: min(92vw, 520px); max-height: 86vh; overflow: auto; box-sizing: border-box;
  background: rgba(10, 14, 12, 0.96); color: #e8f5ee; border: 1px solid #3a5a4a; border-radius: 8px;
  font: 13px/1.45 monospace; padding: 10px 14px 14px; display: none; }
#numero-wager[data-open="true"] { display: block; }
#numero-wager h2 { font: 700 13px monospace; margin: 0 0 4px; color: #8fd8b0; letter-spacing: 0.05em; }
#numero-wager .readout { color: #cfe8d8; margin: 2px 0 10px; }
#numero-wager .guard { color: #f2d06b; margin: -6px 0 10px; min-height: 1em; }
#numero-wager h3 { font: 700 11px monospace; margin: 10px 0 4px; color: #8fd8b0; letter-spacing: 0.06em; }
#numero-wager .chips { display: flex; flex-wrap: wrap; gap: 6px; }
#numero-wager button { min-height: 44px; min-width: 44px; font: 600 13px monospace; color: #e8f5ee;
  background: #0b5d3b; border: 1px solid #3a5a4a; border-radius: 6px; padding: 6px 10px; cursor: pointer;
  touch-action: manipulation; }
#numero-wager button:not(:disabled):hover { box-shadow: 0 0 0 1px #8fd8b0; }
#numero-wager button:focus-visible { outline: 3px solid #ffd700; outline-offset: 2px; }
#numero-wager button:disabled { opacity: 0.35; cursor: default; }
#numero-wager .actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 4px; }
#numero-wager .slots { display: flex; flex-wrap: wrap; gap: 6px; }
#numero-wager .close { position: absolute; top: 8px; right: 10px; font: 700 11px monospace; text-transform: lowercase; background: #0b5d3b;
  color: #e8f5ee; border: 1px solid #3a5a4a; border-radius: 4px; padding: 2px 8px; cursor: pointer; min-width: 0; min-height: 0; }
`;

/** Mount the wager builder: the hidden panel, its modal law, and the staging model's one home. */
export function mountWagerPanel(api: WagerBoardApi): WagerHandle {
  const style = document.createElement("style");
  style.id = "numero-wager-style";
  style.textContent = WAGER_CSS;
  document.head.appendChild(style);

  const panel = document.createElement("div");
  panel.id = "numero-wager";
  panel.dataset.open = "false";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-modal", "true");
  let frame: TableLayout | null = null;
  /** The Book's framing law on the builder: the panel's edges are the felt's edges, exactly (ruled 2026-10-28). */
  const applyFrame = (): void => {
    if (!frame) return;
    frameDialogPanel(panel, frame); // the one framing law: the felt's box minus the utility bar's strip (ruled 2026-11-03)
  };

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "close";
  closeBtn.textContent = "Close"; // capitalized to match the accessible name — Label in Name (2.5.3); CSS keeps the lowercase look
  closeBtn.setAttribute("aria-label", "Close the bet builder");
  panel.appendChild(closeBtn);

  const title = document.createElement("h2");
  title.id = "numero-wager-title";
  panel.appendChild(title);
  panel.setAttribute("aria-labelledby", "numero-wager-title");

  const readout = document.createElement("p");
  readout.className = "readout";
  panel.appendChild(readout);

  const guard = document.createElement("p");
  guard.className = "guard";
  guard.setAttribute("aria-hidden", "true");
  panel.appendChild(guard);

  const denomsHead = document.createElement("h3");
  denomsHead.textContent = "ADD CHIPS";
  panel.appendChild(denomsHead);
  const denomGroup = document.createElement("div");
  denomGroup.className = "chips";
  denomGroup.setAttribute("role", "group");
  denomGroup.setAttribute("aria-label", "Chip denominations — add to the staged bet");
  panel.appendChild(denomGroup);

  const stagedHead = document.createElement("h3");
  stagedHead.textContent = "STAGED BET — press a chip to remove it";
  panel.appendChild(stagedHead);
  const stagedGroup = document.createElement("div");
  stagedGroup.className = "chips";
  stagedGroup.setAttribute("role", "group");
  stagedGroup.setAttribute("aria-label", "Staged chips — remove from the bet");
  panel.appendChild(stagedGroup);

  const actionsHead = document.createElement("h3");
  actionsHead.textContent = "ACTIONS";
  panel.appendChild(actionsHead);
  const actions = document.createElement("div");
  actions.className = "actions";
  actions.setAttribute("role", "group");
  actions.setAttribute("aria-label", "Commit or cancel the staged bet");
  panel.appendChild(actions);

  const targetsHead = document.createElement("h3");
  targetsHead.textContent = "STAKE TARGET";
  panel.appendChild(targetsHead);
  const targets = document.createElement("div");
  targets.className = "actions";
  targets.setAttribute("role", "group");
  targets.setAttribute("aria-label", "Where the staged chips go — the circle or a picked side spot");
  panel.appendChild(targets);

  const promoHead = document.createElement("h3");
  promoHead.textContent = "PROMO CHIPS";
  panel.appendChild(promoHead);
  const promoGroup = document.createElement("div");
  promoGroup.className = "actions";
  promoGroup.setAttribute("role", "group");
  promoGroup.setAttribute("aria-label", "Held promo chips — stake one with the bet, or cash it out at face");
  panel.appendChild(promoGroup);

  const slotsHead = document.createElement("h3");
  slotsHead.textContent = "SAVE TO SLOT";
  panel.appendChild(slotsHead);
  const slots = document.createElement("div");
  slots.className = "slots";
  slots.setAttribute("role", "group");
  slots.setAttribute("aria-label", "Save the staged composition to a bet slot");
  panel.appendChild(slots);

  const betHead = document.createElement("h3");
  betHead.textContent = "BET A SAVED SLOT";
  panel.appendChild(betHead);
  const betSlots = document.createElement("div");
  betSlots.className = "slots";
  betSlots.setAttribute("role", "group");
  betSlots.setAttribute("aria-label", "Press a saved slot — its composition goes to the circle");
  panel.appendChild(betSlots);

  const toolsHead = document.createElement("h3");
  toolsHead.textContent = "RACK TOOLS";
  panel.appendChild(toolsHead);
  const tools = document.createElement("div");
  tools.className = "actions";
  tools.setAttribute("role", "group");
  tools.setAttribute("aria-label", "Rack tools");
  panel.appendChild(tools);

  appRoot().appendChild(panel);

  let model: WagerModelState = initialWagerState([]);
  let mode: WagerPrompt = { kind: "bet" };
  /** the picked promo ride-alongs (by the chip's inventory token) — included in the next Place, cleared on open (E6) */
  let promoPicks: Set<number> = new Set();

  /** Reconcile the model with a board that changed underneath it (a break, a failed commit): the budget re-reads live, and staged chips beyond it drop highest-first. */
  function refreshPool(): void {
    const spendable = sumChips(api.wagerPool());
    let staged = [...model.staged].sort((a, b) => b - a);
    while (staged.length > 0 && sumChips(staged) > spendable + 1e-9) staged.shift();
    model = { staged, spendable };
  }

  /** Repaint everything from the model — one render pass, no drift between views.
   *  The focused button survives: the rebuild swaps button nodes, so its place
   *  (group + index) is captured and restored — the keyboard never loses its
   *  footing mid-build (the bar's roving-focus law, K1, in dialog form). */
  function render(): void {
    const active = document.activeElement as HTMLElement | null;
    const hadFocus = !!active && panel.contains(active) && active.tagName === "BUTTON";
    const focusSig = hadFocus ? focusSignature(active as HTMLButtonElement) : null;
    const stakes = api.stakes();
    const slotMode = mode.kind === "slot" ? (mode as { kind: "slot"; slot: number }).slot : undefined;
    const sideMode = mode.kind === "side" ? mode.spot : undefined;
    const picks = api.sidePicks();
    title.textContent = slotMode !== undefined
      ? `BUILD SLOT ${slotMode}`
      : sideMode !== undefined
        ? `STAKE THE ${(picks[sideMode] ?? "side").toUpperCase()} SPOT`
        : "BUILD YOUR BET";
    readout.textContent = `Staged ${formatMoney(stagedTotal(model))} · Spendable ${formatMoney(availableTotal(model))} · Table ${formatMoney(stakes.min)}–${formatMoney(stakes.max)}`;

    denomGroup.textContent = "";
    for (const entry of catalogue(model)) {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = formatMoney(entry.denom);
      b.setAttribute("aria-label", `Add a ${formatMoney(entry.denom)} chip — the cage makes the change`);
      // a chip is stageable only if the budget covers it AND the table could ever place it — staging an unplaceable chip is a trap
      b.disabled = stagedTotal(model) + entry.denom > Math.min(model.spendable, stakes.max) + 1e-9;
      b.addEventListener("click", () => {
        model = stageChip(model, entry.denom);
        announce(wagerStagedPhrase(stagedTotal(model), availableTotal(model)));
        render();
      });
      denomGroup.appendChild(b);
    }

    stagedGroup.textContent = "";
    const counts = new Map<number, number>();
    for (const v of model.staged) counts.set(v, (counts.get(v) ?? 0) + 1);
    for (const [denom, count] of counts) {
      const b = document.createElement("button");
      b.type = "button";
      const visible = count > 1 ? `${formatMoney(denom)} ×${count}` : formatMoney(denom);
      b.textContent = visible;
      b.setAttribute("aria-label", `${visible} — remove one ${formatMoney(denom)} chip from the staged bet`);
      b.addEventListener("click", () => {
        model = unstageChip(model, denom);
        announce(wagerStagedPhrase(stagedTotal(model), availableTotal(model)));
        render();
      });
      stagedGroup.appendChild(b);
    }
    if (model.staged.length === 0) {
      const none = document.createElement("p");
      none.textContent = "Nothing staged.";
      stagedGroup.appendChild(none);
    }

    const verdict = placeGuard(model, stakes.min, stakes.max);
    guard.textContent = verdict.ok ? "" : (verdict.reason ?? "");

    actions.textContent = "";
    const promoTokens = [...promoPicks];
    const promoNames = promoTokens
      .map((token) => api.heldPromos().find((p) => p.token === token)?.name ?? "")
      .filter((n) => n.length > 0);
    const ridePhrase = promoNames.length > 0 ? ` and your ${promoNames.join(", ")}` : "";
    const place = document.createElement("button");
    place.type = "button";
    if (sideMode !== undefined) {
      const name = picks[sideMode] ?? "side";
      place.textContent = `Stake ${formatMoney(stagedTotal(model))}`;
      place.setAttribute("aria-label", `Stake the staged ${formatMoney(stagedTotal(model))} on the ${name} spot`);
      place.disabled = !verdict.ok || model.staged.length === 0;
      place.addEventListener("click", () => {
        if (api.stakeSide(sideMode, model.staged)) close();
        else {
          // the cage could not compose the side stake — reconcile and say so, never a silent nothing
          refreshPool();
          render();
          announce("That side stake couldn't be staged exactly — restage around the change.", { important: true });
        }
      });
    } else {
      place.textContent = promoTokens.length > 0 ? "Place bet + promo" : "Place bet";
      place.setAttribute("aria-label", `Place bet — the staged ${formatMoney(stagedTotal(model))}${ridePhrase} goes to the circle`);
      // nothing to place (no staged chips and no promos), or a staged bet the table can't take
      place.disabled = model.staged.length === 0 ? promoTokens.length === 0 : !verdict.ok;
      place.addEventListener("click", () => {
        void api.placeWager(model.staged, promoTokens).then((ok) => {
          if (ok) {
            close();
          } else {
            // the board could not compose the staged multiset — reconcile and say so, never a silent nothing
            refreshPool();
            render();
            announce("The rack can't compose that bet exactly — restage around the change.", { important: true });
          }
        });
      });
    }
    actions.appendChild(place);

    const clearBtn = document.createElement("button");
    clearBtn.type = "button";
    clearBtn.textContent = "Clear staged";
    clearBtn.setAttribute("aria-label", "Clear staged — every staged chip returns to the pool");
    clearBtn.disabled = model.staged.length === 0;
    clearBtn.addEventListener("click", () => {
      model = clearStaged(model);
      announce("Staged chips returned.");
      render();
    });
    actions.appendChild(clearBtn);

    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = "Cancel";
    cancel.setAttribute("aria-label", "Cancel — close the bet builder without placing a bet");
    cancel.addEventListener("click", () => close());
    actions.appendChild(cancel);

    // the stake target's toggle: the circle or a picked ear — one builder serves every destination (ruled 2026-11-06)
    const showTargets = slotMode === undefined && picks.some((p) => p !== undefined);
    targetsHead.style.display = showTargets ? "" : "none";
    targets.style.display = showTargets ? "" : "none";
    targets.textContent = "";
    if (showTargets) {
      const mk = (label: string, active: boolean, go: () => void): void => {
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = label;
        b.setAttribute("aria-pressed", active ? "true" : "false");
        b.addEventListener("click", () => {
          go();
          render();
        });
        targets.appendChild(b);
      };
      mk("Main circle", mode.kind === "bet", () => {
        mode = { kind: "bet" };
      });
      for (const s of [0, 1] as const) {
        const name = picks[s];
        if (name === undefined) continue;
        mk(`${name} spot`, sideMode === s, () => {
          mode = { kind: "side", spot: s };
        });
      }
    }

    // the PROMO CHIPS line: the shelf's held chips, stakeable with the main bet or cashable at face (E6)
    const held = api.heldPromos();
    const showPromos = held.length > 0 && slotMode === undefined;
    promoHead.style.display = showPromos ? "" : "none";
    promoGroup.style.display = showPromos ? "" : "none";
    promoGroup.textContent = "";
    if (showPromos) {
      const mainTarget = mode.kind === "bet";
      held.forEach((p, index) => {
        const item = document.createElement("div");
        item.className = "actions";
        item.setAttribute("role", "group");
        item.setAttribute("aria-label", `${p.name}, a ${p.tier} promo chip worth ${formatMoney(p.denom)}. ${p.describe}`);
        const stake = document.createElement("button");
        stake.type = "button";
        const picked = promoPicks.has(p.token);
        stake.textContent = picked ? `Ride: ${p.name}` : `Ride ${p.name}`;
        stake.setAttribute("aria-pressed", picked ? "true" : "false");
        stake.setAttribute(
          "aria-label",
          `${picked ? "Remove" : "Add"} ${p.name} — ${p.tier}, ${formatMoney(p.denom)}, ${p.describe}${mainTarget ? "" : " — promo chips stake the main bet only"}`,
        );
        stake.disabled = !mainTarget;
        stake.addEventListener("click", () => {
          if (picked) promoPicks.delete(p.token);
          else promoPicks.add(p.token);
          render();
        });
        item.appendChild(stake);
        const cash = document.createElement("button");
        cash.type = "button";
        cash.textContent = `Cash out ${formatMoney(p.denom)}`;
        cash.setAttribute("aria-label", `Cash out ${p.name} at face — ${formatMoney(p.denom)} plain to the rack, the chip is gone`);
        cash.addEventListener("click", () => {
          if (api.cashOutPromo(p.token)) {
            promoPicks.delete(p.token);
            announce(`The ${p.name} goes to the cage.`);
            refreshPool();
          }
          render();
        });
        item.appendChild(cash);
        const law = document.createElement("p");
        law.textContent = p.describe;
        item.appendChild(law);
        promoGroup.appendChild(item);
      });
      if (!mainTarget) {
        const note = document.createElement("p");
        note.textContent = "Promo chips stake the main bet only.";
        promoGroup.appendChild(note);
      }
    }

    // the slot row: hidden while a named slot's save is the primary action, and in side-stake mode
    slots.textContent = "";
    slotsHead.style.display = slotMode === undefined && sideMode === undefined ? "" : "none";
    slots.style.display = slotMode === undefined && sideMode === undefined ? "" : "none";
    if (slotMode === undefined) {
      for (let n = 1; n <= 6; n++) {
        const standing = api.slotValue(n);
        const b = document.createElement("button");
        b.type = "button";
        b.textContent = `${n}`;
        b.setAttribute(
          "aria-label",
          `${n} — save the staged ${formatMoney(stagedTotal(model))} to slot ${n}${standing > 0 ? `, replacing ${formatMoney(standing)}` : ""}`,
        );
        b.disabled = model.staged.length === 0;
        b.addEventListener("click", () => {
          void api.stageIntoSlot(n, model.staged).then((ok) => { if (ok) close(); });
        });
        slots.appendChild(b);
      }
    } else {
      const n = slotMode as number;
      const standing = api.slotValue(n);
      const save = document.createElement("button");
      save.type = "button";
      save.textContent = `Save to slot ${n}`;
      save.setAttribute(
        "aria-label",
        `Save to slot ${n} — the staged ${formatMoney(stagedTotal(model))}${standing > 0 ? `, replacing ${formatMoney(standing)}` : ""}`,
      );
      save.disabled = model.staged.length === 0;
      save.addEventListener("click", () => {
        void api.stageIntoSlot(n, model.staged).then((ok) => { if (ok) close(); });
      });
      actions.appendChild(save);
    }

    // the bet-a-slot row: the digit keys' button path — voice, switch, and touch all reach it
    betSlots.textContent = "";
    for (let n = 1; n <= 6; n++) {
      const standing = api.slotValue(n);
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = standing > 0 ? `${n} · ${formatMoney(standing)}` : `${n}`;
      b.setAttribute(
        "aria-label",
        standing > 0 ? `Bet slot ${n} · ${formatMoney(standing)} — its composition goes to the circle` : `Slot ${n} is empty`,
      );
      b.disabled = standing <= 0;
      b.addEventListener("click", () => {
        api.betSlot(n);
        close();
      });
      betSlots.appendChild(b);
    }

    tools.textContent = "";
    const sweep = document.createElement("button");
    sweep.type = "button";
    sweep.textContent = "Sweep the felt";
    sweep.setAttribute("aria-label", "Sweep the felt — the bet and any payouts return to the rack");
    sweep.addEventListener("click", () => {
      api.reclaimFelt();
      announce("The felt sweeps — everything returns to the rack.");
      render();
    });
    tools.appendChild(sweep);

    const makeChange = document.createElement("button");
    makeChange.type = "button";
    makeChange.textContent = "Make change";
    makeChange.setAttribute("aria-label", "Make change — break the largest rack chip into smaller denominations");
    makeChange.addEventListener("click", () => {
      api.breakLargestRackChip();
      refreshPool(); // the break reshaped the pool — staged chips that still stand, stand
      render();
    });
    tools.appendChild(makeChange);

    const sortBtn = document.createElement("button");
    sortBtn.type = "button";
    sortBtn.textContent = "Sort rack";
    sortBtn.setAttribute("aria-label", "Sort rack — denomination stacks, high to low");
    sortBtn.addEventListener("click", () => {
      api.sortRack();
      refreshPool(); // the sort moved chips between stacks — the pool's denominations stand, but re-read anyway
      render();
    });
    tools.appendChild(sortBtn);

    // the focus restore: the same group, the same index — the rebuild never strands the keyboard
    if (focusSig) {
      const group = [...panel.querySelectorAll<HTMLElement>("[role='group'], .actions")].find(
        (g) => groupSignature(g) === focusSig.group,
      );
      const target = (group?.children[focusSig.index] as HTMLElement | undefined) ?? undefined;
      if (target && target.tagName === "BUTTON") target.focus();
    }
  }

  function close(): void {
    if (panel.dataset.open !== "true") return;
    panel.dataset.open = "false";
    closeModal(panel);
  }

  /** One group's stable signature — its aria-label, else its class. */
  function groupSignature(g: HTMLElement): string {
    return g.getAttribute("aria-label") ?? g.className;
  }

  /** The focused button's place: which group, which index. */
  function focusSignature(b: HTMLButtonElement): { group: string; index: number } | null {
    const parent = b.closest<HTMLElement>("[role='group'], .actions");
    if (!parent) return null;
    const index = [...parent.children].indexOf(b);
    return index < 0 ? null : { group: groupSignature(parent), index };
  }

  closeBtn.addEventListener("click", () => close());

  return {
    open(m) {
      if (panel.dataset.open === "true") return;
      mode = m;
      model = initialWagerState(api.wagerPool());
      promoPicks = new Set(); // the ride-alongs never survive an open — every stake is a fresh pick (E6)
      panel.dataset.open = "true";
      applyFrame();
      render();
      // the modal law: trap, restore, and stand the felt's keys down (A3)
      openModal(panel, { onClose: () => close() });
      const first = [...denomGroup.querySelectorAll<HTMLButtonElement>("button")].find((b) => !b.disabled);
      (first ?? closeBtn).focus();
      const stakes = api.stakes();
      announce(
        m.kind === "bet"
          ? `Bet builder open. ${formatMoney(availableTotal(model))} spendable, table ${formatMoney(stakes.min)} to ${formatMoney(stakes.max)}.`
          : m.kind === "side"
            ? `Bet builder open — staking the ${api.sidePicks()[m.spot] ?? "side"} spot. ${formatMoney(availableTotal(model))} spendable.`
            : `Bet builder open for slot ${m.slot}. ${formatMoney(availableTotal(model))} spendable.`,
        { important: true },
      );
    },
    close,
    isOpen: () => panel.dataset.open === "true",
    layout(l: TableLayout): void {
      frame = l;
      applyFrame();
    },
    destroy() {
      close();
      panel.remove();
      style.remove();
    },
  };
}
