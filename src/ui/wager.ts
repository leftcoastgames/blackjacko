/**
 * The bet workflow — the money layer's dialog as a wizard (2.5.7, COGA): one
 * question per step with a transactional commit at Done and the slot builder
 * chained beside it — no chip moves until the player says so (ruled 2026-11-12).
 */
import { announce, appRoot, openModal, closeModal, frameDialogPanel } from "./domshell.ts";
import { breakdown, formatMoney, sumChips } from "./chips/defs.ts";
import type { WagerPrompt } from "./chips/board.ts";
import type { TableLayout } from "../layout/table.ts";
import { betConfirmationPhrases } from "./announcements.ts";

/** The board's surface the workflow drives — ChipBoard satisfies it structurally; tests inject a fake. */
export interface WagerBoardApi {
  /** the spendable pool: rack chips plus the saved slots' */
  wagerPool(): number[];
  /** one saved slot's standing value (0 when empty) */
  slotValue(n: number): number;
  /** commit a multiset to the betting circle — picked promo chips ride along; set semantics replace the standing stake */
  placeWager(target: readonly number[], promoTokens?: readonly number[]): Promise<boolean>;
  /** commit a multiset to saved slot n */
  stageIntoSlot(n: number, target: readonly number[]): Promise<boolean>;
  /** commit a multiset to a picked side spot — the cage fills it fresh (the replace law); false on a refusal */
  stakeSide(spot: 0 | 1, target: readonly number[]): boolean;
  /** the picked side bets per ear — undefined when the spot carries no bet */
  sidePicks(): [string | undefined, string | undefined];
  /** the Renaissance's shutter — the side wagers are suspended while the placard hangs (E22); absent means open */
  sideBetsClosed?(): boolean;
  /** return every chip on the felt home to the rack — the sweep */
  reclaimFelt(): void;
  /** the table's live stakes — the side fields when the table rules them (the side legs read them) */
  stakes(): { min: number; max: number; sideMin?: number; sideMax?: number };
  /** the table's held promo chips — the workflow's promo step (E6); the token is the chip's inventory id (ruled 2026-11-10) */
  heldPromos(): { token: number; id: string; name: string; tier: string; denom: number; describe: string }[];
  /** the standing stakes' recap truth — the confirmation reads the post-commit board (ruled 2026-11-12) */
  standingStake(): { main: number; mainPromos: string[]; sides: number[] };
}

/** One configured bet of the flow — the target, its amount, and (main only) the riding promo tokens. */
interface Leg {
  target: "main" | 0 | 1;
  amount: number;
  promos: number[];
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
#numero-wager button { min-height: 44px; min-width: 44px; font: 600 13px monospace; color: #e8f5ee;
  background: #0b5d3b; border: 1px solid #3a5a4a; border-radius: 6px; padding: 6px 10px; cursor: pointer;
  touch-action: manipulation; }
#numero-wager button:not(:disabled):hover { box-shadow: 0 0 0 1px #8fd8b0; }
#numero-wager button:focus-visible { outline: 3px solid #ffd700; outline-offset: 2px; }
#numero-wager button:disabled { opacity: 0.35; cursor: default; }
#numero-wager .choices { display: flex; flex-direction: column; gap: 8px; margin-top: 8px; }
#numero-wager .choices button { width: 100%; text-align: left; }
#numero-wager .slots { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
#numero-wager .row { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
#numero-wager input[type="text"] { font: 14px monospace; padding: 8px 10px; background: #0a1210; color: #e8f5ee;
  border: 1px solid #3a5a4a; border-radius: 6px; width: 100%; box-sizing: border-box; }
#numero-wager .promo { display: flex; align-items: center; gap: 10px; padding: 6px 0; }
#numero-wager .promo .law { color: #9fc4ae; flex: 1; }
#numero-wager .promo button[aria-pressed="true"] { background: #0d8a57; box-shadow: 0 0 0 1px #8fd8b0; }
#numero-wager .note { color: #9fc4ae; margin: 8px 0 0; min-height: 1em; }
#numero-wager .foot { margin-top: 14px; border-top: 1px solid #22342c; padding-top: 8px; display: flex; gap: 8px; }
#numero-wager .close { position: absolute; top: 8px; right: 10px; font: 700 11px monospace; text-transform: lowercase; background: #0b5d3b;
  color: #e8f5ee; border: 1px solid #3a5a4a; border-radius: 4px; padding: 2px 8px; cursor: pointer; min-width: 0; min-height: 0; }
`;

/** Mount the bet workflow: the hidden panel, its modal law, and the step machine's one home. */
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
  /** The Book's framing law on the workflow: the panel's edges are the felt's edges, exactly (ruled 2026-10-28). */
  const applyFrame = (): void => {
    if (!frame) return;
    frameDialogPanel(panel, frame); // the one framing law: the felt's box minus the utility bar's strip (ruled 2026-11-03)
  };

  const closeBtn = document.createElement("button");
  closeBtn.type = "button";
  closeBtn.className = "close";
  closeBtn.textContent = "Close"; // capitalized to match the accessible name — Label in Name (2.5.3); CSS keeps the lowercase look
  closeBtn.setAttribute("aria-label", "Close — cancel the bet, nothing is staked");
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

  // the step machine's canvas: every step repaints this one container (one question per step — COGA)
  const body = document.createElement("div");
  panel.appendChild(body);

  const note = document.createElement("p");
  note.className = "note";
  panel.appendChild(note);

  const foot = document.createElement("div");
  foot.className = "foot";
  panel.appendChild(foot);

  appRoot().appendChild(panel);

  /** The live flow: the committed-so-far legs, the leg under construction, and the step it sits on. */
  let flow: { legs: Leg[]; leg: Leg | null; step: "target" | "amount" | "promo" | "closing" | "slot"; saveOpen: boolean } | null = null;
  /** The slot builder's selected slot — it advances after each save (the chained ramp law). */
  let slotAt = 1;
  /** The slot builder's last save line — the chain's spoken memory. */
  let saveNote = "";

  const say = (q: string): void => announce(q, { important: true });

  /** The target's spoken name. */
  function targetName(t: "main" | 0 | 1): string {
    if (t === "main") return "the main bet";
    return `the ${api.sidePicks()[t] ?? "side"} side bet`;
  }

  /** The flow's summary line — what stands configured so far. */
  function flowSummary(): string {
    if (!flow) return "";
    const parts = [...flow.legs, ...(flow.leg && flow.leg.amount > 0 ? [flow.leg] : [])].map(
      (l) => `${targetName(l.target)} ${formatMoney(l.amount)}`,
    );
    return parts.length > 0 ? `This bet so far: ${parts.join(", ")}.` : "No bets configured yet.";
  }

  /** Half-grid truth: the table's smallest unit is the fifty-cent piece. */
  function onHalfGrid(v: number): boolean {
    return Number.isFinite(v) && (v * 2) % 1 === 0;
  }

  /** The flow's total ask against the money that would actually be available (the standing stakes come home on replacement). */
  function budgetCheck(): { ok: boolean; need: number; have: number } {
    const legs = flow ? [...flow.legs, ...(flow.leg && flow.leg.amount > 0 ? [flow.leg] : [])] : [];
    const need = sumChips(legs.map((l) => l.amount));
    const standing = api.standingStake();
    const have = sumChips(api.wagerPool()) + standing.main + standing.sides[0] + standing.sides[1];
    return { ok: need <= have + 1e-9, need, have };
  }

  /** Repaint the current step — one question per step (COGA), focus landing on the step's first control. */
  function render(): void {
    const stakes = api.stakes();
    body.textContent = "";
    note.textContent = flow?.step === "slot" ? saveNote : "";
    readout.textContent = flow?.step === "slot"
      ? `Slots: ${[1, 2, 3, 4, 5, 6].map((n) => `${n}·${formatMoney(api.slotValue(n))}`).join("  ")} · Table ${formatMoney(stakes.min)}–${formatMoney(stakes.max)}`
      : `${flowSummary()} · Table ${formatMoney(stakes.min)}–${formatMoney(stakes.max)}`;
    guard.textContent = "";
    if (!flow) return;
    if (flow.step === "slot") renderSlotBuilder(stakes);
    else if (flow.step === "target") renderTargetStep();
    else if (flow.step === "amount") renderAmountStep(stakes);
    else if (flow.step === "promo") renderPromoStep();
    else renderClosing();
    const first = body.querySelector<HTMLElement>("input, button:not(:disabled)");
    (first ?? closeBtn).focus();
  }

  /** Enter a step: repaint, then speak its question — the announcement lives at the transition. */
  function goStep(step: "target" | "amount" | "promo" | "closing", question: string): void {
    if (!flow) return;
    flow.step = step;
    render();
    say(question);
  }

  /** Push the built leg into the flow's committed set (the add-another law). */
  function bankLeg(): void {
    if (!flow?.leg) return;
    flow.legs.push(flow.leg);
    flow.leg = null;
  }

  /** Step T — select your bet. Skipped entirely when no side bets are picked: a one-answer question is noise (COGA). */
  function renderTargetStep(): void {
    title.textContent = "Select your bet";
    const list = document.createElement("div");
    list.className = "choices";
    const mk = (label: string, target: "main" | 0 | 1): void => {
      const b = document.createElement("button");
      b.type = "button";
      b.textContent = label;
      b.addEventListener("click", () => {
        flow!.leg = { target, amount: 0, promos: [] };
        goStep("amount", "Select your amount.");
      });
      list.appendChild(b);
    };
    mk("Bet the main bet", "main");
    const picks = api.sidePicks();
    const closed = api.sideBetsClosed?.() ?? false;
    for (const s of [0, 1] as const) {
      if (picks[s] !== undefined && !closed) mk(`Bet the ${picks[s]} side bet`, s);
    }
    body.appendChild(list);
  }

  /** The moment an amount is chosen: the promo step runs only for a main bet with chips held (the conditional law). */
  function afterAmount(): void {
    const leg = flow!.leg!;
    if (leg.target === "main" && api.heldPromos().length > 0) {
      goStep("promo", "Use any promo chips? Select some, or press Done to continue.");
    } else {
      goStep("closing", "Add another bet, or press Done.");
    }
  }

  /** Step A — select your amount: the saved slots as quick picks, or a manual half-grid entry. Table limits spoken inline (3.3.2). */
  function renderAmountStep(stakes: { min: number; max: number; sideMin?: number; sideMax?: number }): void {
    const leg = flow!.leg!;
    // the side legs run the ruled side line; the main leg runs the table's (ruled 2026-11-13)
    const eff = leg.target === "main" ? stakes : { min: stakes.sideMin ?? stakes.min, max: stakes.sideMax ?? stakes.max };
    title.textContent = `Select your amount for ${targetName(leg.target)} — ${leg.target === "main" ? "table" : "side bets"} ${formatMoney(eff.min)} to ${formatMoney(eff.max)}`;
    const grid = document.createElement("div");
    grid.className = "slots";
    for (let n = 1; n <= 6; n++) {
      const standing = api.slotValue(n);
      const b = document.createElement("button");
      b.type = "button";
      if (standing > 0) {
        b.textContent = `${n} · ${formatMoney(standing)}`;
        b.setAttribute("aria-label", `Bet ${formatMoney(standing)} from saved slot ${n}`);
        b.addEventListener("click", () => {
          leg.amount = standing;
          afterAmount();
        });
      } else {
        b.textContent = `${n}`;
        b.setAttribute("aria-label", `Slot ${n} is empty — open the bet slot builder`);
        b.addEventListener("click", () => {
          slotAt = n;
          saveNote = "";
          flow!.step = "slot";
          render();
          say(`The bet slot builder — enter an amount for slot ${n}.`);
        });
      }
      grid.appendChild(b);
    }
    body.appendChild(grid);

    const input = document.createElement("input");
    input.type = "text";
    input.setAttribute("inputmode", "decimal");
    input.setAttribute("aria-label", `Custom amount for ${targetName(leg.target)}, in dollars`);
    body.appendChild(input);

    const hint = document.createElement("p");
    hint.className = "note";
    body.appendChild(hint);

    const row = document.createElement("div");
    row.className = "row";
    const cont = document.createElement("button");
    cont.type = "button";
    cont.textContent = "Continue";
    cont.disabled = true;
    cont.addEventListener("click", () => {
      leg.amount = Number.parseFloat(input.value);
      afterAmount();
    });
    row.appendChild(cont);
    // the demoted save row (ruled 2026-11-12): reachable after a manual entry, never blocking
    const saveLabel = document.createElement("span");
    saveLabel.textContent = "Save for reuse:";
    row.appendChild(saveLabel);
    const saveBtns: HTMLButtonElement[] = [];
    for (let n = 1; n <= 6; n++) {
      const sb = document.createElement("button");
      sb.type = "button";
      sb.textContent = `${n}`;
      sb.setAttribute("aria-label", `Save the entered amount to slot ${n}`);
      sb.disabled = true;
      sb.addEventListener("click", () => {
        const v = Number.parseFloat(input.value);
        void api.stageIntoSlot(n, breakdown(v)).then((ok) => {
          announce(ok ? `Saved ${formatMoney(v)} to slot ${n}.` : `Slot ${n} refused the save.`);
        });
      });
      saveBtns.push(sb);
      row.appendChild(sb);
    }
    body.appendChild(row);

    const sync = (): void => {
      const raw = input.value.trim();
      const v = Number.parseFloat(raw);
      const good = onHalfGrid(v) && v >= eff.min && v <= eff.max;
      cont.disabled = !good;
      for (const sb of saveBtns) sb.disabled = !good;
      hint.textContent = raw === ""
        ? ""
        : !onHalfGrid(v)
          ? "Half-dollar units — the smallest chip is fifty cents."
          : !good
            ? `${leg.target === "main" ? "The table" : "The side bets"} takes ${formatMoney(eff.min)} to ${formatMoney(eff.max)}.`
            : "";
    };
    input.addEventListener("input", sync);
  }

  /** Step P — use any promo chips? Multi-select toggles; Done is the default action (ruled 2026-11-12). */
  function renderPromoStep(): void {
    const leg = flow!.leg!;
    title.textContent = "Use any promo chips?";
    const list = document.createElement("div");
    for (const p of api.heldPromos()) {
      const item = document.createElement("div");
      item.className = "promo";
      const stake = document.createElement("button");
      stake.type = "button";
      const picked = leg.promos.includes(p.token);
      stake.textContent = picked ? `Riding: ${p.name}` : `Ride ${p.name}`;
      stake.setAttribute("aria-pressed", picked ? "true" : "false");
      stake.setAttribute("aria-label", `${picked ? "Remove" : "Add"} ${p.name} — ${p.tier}, ${formatMoney(p.denom)}`);
      stake.addEventListener("click", () => {
        if (picked) leg.promos = leg.promos.filter((t) => t !== p.token);
        else leg.promos.push(p.token);
        render();
      });
      item.appendChild(stake);
      const law = document.createElement("p");
      law.className = "law";
      law.textContent = `${p.name} — ${p.tier}, ${formatMoney(p.denom)}. ${p.describe}`;
      item.appendChild(law);
      list.appendChild(item);
    }
    body.appendChild(list);
    renderClosing();
  }

  /** The closing beat — Add another / Done — the last pair of every per-bet sequence (ruled 2026-11-12). */
  function renderClosing(): void {
    const beat = document.createElement("div");
    beat.className = "row";
    const picks = api.sidePicks();
    if (picks[0] !== undefined || picks[1] !== undefined) {
      const add = document.createElement("button");
      add.type = "button";
      add.textContent = "Add another bet";
      add.setAttribute("aria-label", "Add another bet — return to the bet selection");
      add.addEventListener("click", () => {
        bankLeg();
        goStep("target", "Select your bet.");
      });
      beat.appendChild(add);
    }
    const done = document.createElement("button");
    done.type = "button";
    done.textContent = "Done";
    done.setAttribute("aria-label", "Done — stake every configured bet; nothing moves until now");
    done.addEventListener("click", () => void commit());
    beat.appendChild(done);
    body.appendChild(beat);
  }

  /** The transactional commit: every leg stakes through the board's own seams, then the recap speaks the post-commit truth. */
  async function commit(): Promise<void> {
    if (!flow) return;
    const legs = [...flow.legs, ...(flow.leg && flow.leg.amount > 0 ? [flow.leg] : [])];
    const stakes = api.stakes();
    const offLimits = legs.find((l) => l.amount < stakes.min || l.amount > stakes.max);
    if (offLimits) {
      const msg = `${targetName(offLimits.target)} at ${formatMoney(offLimits.amount)} — the table takes ${formatMoney(stakes.min)} to ${formatMoney(stakes.max)}.`;
      guard.textContent = msg;
      say(msg);
      return;
    }
    const budget = budgetCheck();
    if (!budget.ok) {
      const msg = `That's ${formatMoney(budget.need)} total — ${formatMoney(budget.have)} is available.`;
      guard.textContent = msg;
      say(msg);
      return;
    }
    const failed: string[] = [];
    for (const l of legs) {
      const target = breakdown(l.amount);
      if (l.target === "main") {
        if (!(await api.placeWager(target, l.promos))) failed.push(targetName(l.target));
      } else if (!api.stakeSide(l.target, target)) {
        failed.push(targetName(l.target));
      }
    }
    if (failed.length > 0) {
      const msg = `Refused: ${failed.join(", ")} — those stakes stand unchanged.`;
      guard.textContent = msg;
      say(msg);
      return;
    }
    const recap = betConfirmationPhrases(api.standingStake());
    flow = null;
    close();
    for (const line of recap) say(line);
  }

  /** The slot builder — one window: amount + slot, chained so a whole ramp is inscribed in one visit (ruled 2026-11-12). */
  function renderSlotBuilder(stakes: { min: number; max: number; sideMin?: number; sideMax?: number }): void {
    // the save window is the union of both doors (ruled 2026-11-13): the saved bets feed the circle at the
    // table's stakes AND the ears at the side stakes — whichever is lower opens, and each door gates its own press
    const sMin = Math.min(stakes.min, stakes.sideMin ?? stakes.min);
    const sMax = Math.max(stakes.max, stakes.sideMax ?? stakes.max);
    title.textContent = `Bet slot builder — saving to slot ${slotAt}`;
    const input = document.createElement("input");
    input.type = "text";
    input.setAttribute("inputmode", "decimal");
    input.setAttribute("aria-label", `Amount to save, in dollars, for slot ${slotAt}`);
    body.appendChild(input);

    const grid = document.createElement("div");
    grid.className = "slots";
    for (let n = 1; n <= 6; n++) {
      const b = document.createElement("button");
      b.type = "button";
      const standing = api.slotValue(n);
      b.textContent = `${n}`;
      b.setAttribute("aria-pressed", n === slotAt ? "true" : "false");
      b.setAttribute("aria-label", `Save to slot ${n}${standing > 0 ? `, replacing ${formatMoney(standing)}` : " (empty)"}`);
      b.addEventListener("click", () => {
        slotAt = n;
        render();
      });
      grid.appendChild(b);
    }
    body.appendChild(grid);

    const hint = document.createElement("p");
    hint.className = "note";
    body.appendChild(hint);

    const row = document.createElement("div");
    row.className = "row";
    const save = document.createElement("button");
    save.type = "button";
    save.textContent = `Save to slot ${slotAt}`;
    save.disabled = true;
    save.addEventListener("click", () => {
      const v = Number.parseFloat(input.value);
      void api.stageIntoSlot(slotAt, breakdown(v)).then((ok) => {
        if (ok) {
          saveNote = `Saved ${formatMoney(v)} to slot ${slotAt}.`;
          const next = (slotAt % 6) + 1;
          announce(`${saveNote} Slot ${next}: enter an amount, or close.`, { important: true });
          slotAt = next;
          render();
        } else {
          saveNote = "That save was refused.";
          render();
        }
      });
    });
    row.appendChild(save);
    const done = document.createElement("button");
    done.type = "button";
    done.textContent = "Close";
    done.setAttribute("aria-label", "Close the bet slot builder");
    done.addEventListener("click", () => close());
    row.appendChild(done);
    body.appendChild(row);

    const sync = (): void => {
      const raw = input.value.trim();
      const v = Number.parseFloat(raw);
      const good = onHalfGrid(v) && v >= sMin && v <= sMax;
      save.disabled = !good;
      hint.textContent = raw === ""
        ? ""
        : !onHalfGrid(v)
          ? "Half-dollar units — the smallest chip is fifty cents."
          : !good
            ? `The save window is ${formatMoney(sMin)} to ${formatMoney(sMax)} — the circle takes ${formatMoney(stakes.min)} to ${formatMoney(stakes.max)}, the side bets ${formatMoney(stakes.sideMin ?? stakes.min)} to ${formatMoney(stakes.sideMax ?? stakes.max)}.`
            : "";
    };
    input.addEventListener("input", sync);
  }

  function close(): void {
    if (panel.dataset.open !== "true") return;
    flow = null; // the transactional law: cancel anywhere — nothing was ever staged
    saveNote = "";
    panel.dataset.open = "false";
    closeModal(panel);
  }

  // the felt sweep — the one tool that stays, footed under every step (S3's given button)
  const sweep = document.createElement("button");
  sweep.type = "button";
  sweep.textContent = "Sweep the felt";
  sweep.setAttribute("aria-label", "Sweep the felt — the bet and any payouts return to the rack");
  sweep.addEventListener("click", () => {
    api.reclaimFelt();
    announce("The felt sweeps — everything returns to the rack.");
  });
  foot.appendChild(sweep);

  closeBtn.addEventListener("click", () => close());

  return {
    open(m) {
      if (panel.dataset.open === "true") return;
      const stakes = api.stakes();
      if (m.kind === "slot") {
        // the slot builder: one window, chained after each save (the ramp law)
        flow = { legs: [], leg: null, step: "slot", saveOpen: false };
        slotAt = m.slot;
        saveNote = "";
      } else {
        const picks = api.sidePicks();
        const hasSides = (picks[0] !== undefined || picks[1] !== undefined) && !api.sideBetsClosed?.(); // the shutter stands down the side legs — a main-only question skips the step (E22)
        flow = m.kind === "side"
          ? { legs: [], leg: { target: m.spot, amount: 0, promos: [] }, step: "amount", saveOpen: false }
          : { legs: [], leg: hasSides ? null : { target: "main", amount: 0, promos: [] }, step: hasSides ? "target" : "amount", saveOpen: false };
      }
      panel.dataset.open = "true";
      applyFrame();
      // the modal law: trap, restore, and stand the felt's keys down (A3) — registered before the step's paint so the invoker is the restore target
      openModal(panel, { onClose: () => close() });
      render();
      say(m.kind === "slot"
        ? `The bet slot builder — enter an amount for slot ${m.slot}, or close.`
        : m.kind === "side"
          ? `Staking ${targetName(m.spot)}. Select your amount — side bets run ${formatMoney(stakes.sideMin ?? stakes.min)} to ${formatMoney(stakes.sideMax ?? stakes.max)}.`
          : hasSidePicks(api)
            ? "The bet workflow. Select your bet."
            : `The bet workflow. Select your amount — the table takes ${formatMoney(stakes.min)} to ${formatMoney(stakes.max)}.`);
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

/** Whether any side bet is picked on this table — the target step's skip law reads it. */
function hasSidePicks(api: WagerBoardApi): boolean {
  const picks = api.sidePicks();
  return picks[0] !== undefined || picks[1] !== undefined;
}
