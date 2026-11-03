/**
 * The effects debug menu — a DOM cockpit over both directors: every effect
 * and sound listed by family, each with an arm/disarm toggle and an immediate
 * isolated trigger. Backquote or the FX button opens it; panic sweeps clean.
 */
import type { EffectDirector } from "../fx/director.ts";
import type { SfxDirector } from "../sfx/director.ts";
import type { ChipMenuApi } from "../chips/board.ts";
import type { FxCategory, SfxCategory } from "../fx/types.ts";
import { captionsEnabled, setCaptionsEnabled, getGameSpeed, setGameSpeed, isVerbose, setVerbose, isFormTarget, anyModalOpen, openModal, closeModal, singleKeysEnabled, setSingleKeysEnabled, hapticsEnabled, setHapticsEnabled, mountUtilityButtons, appRoot } from "../domshell.ts";
import type { TableConfig, GameKind } from "../../ui/table/table.ts";
import { describeTable } from "../../ui/table/table.ts";

/** The menu's dependencies: the two directors it drives, plus the live table when the felt is mounted. */
export interface DebugMenuDeps {
  fx: EffectDirector;
  sfx: SfxDirector;
  /** the chip board's operator surface, when the money layer is mounted */
  chips?: ChipMenuApi;
  /** the switchable table sandbox, when the felt is mounted */
  table?: TableMenuApi;
}

/** The options tab's surface over the live table: read the current config, stage a change. */
export interface TableMenuApi {
  get(): TableConfig;
  set(cfg: TableConfig): void;
}

/** The VFX families in presentation order, with their menu headings. */
const FX_SECTIONS: { cat: FxCategory; title: string }[] = [
  { cat: "cards", title: "VFX — Cards" },
  { cat: "settle", title: "VFX — Settlement" },
  { cat: "chips", title: "VFX — Chips & Payouts" },
  { cat: "tension", title: "VFX — Tension Overlays" },
  { cat: "promo", title: "VFX — Promo Chips" },
  { cat: "sidebets", title: "VFX — Side Bets" },
];

/** The SFX families in presentation order, with their menu headings. */
const SFX_SECTIONS: { cat: SfxCategory; title: string }[] = [
  { cat: "cards", title: "SFX — Cards" },
  { cat: "chips", title: "SFX — Chips" },
  { cat: "actions", title: "SFX — Actions" },
  { cat: "dealer", title: "SFX — Dealer" },
  { cat: "resolution", title: "SFX — Resolution" },
  { cat: "tension", title: "SFX — Tension" },
  { cat: "spanish21", title: "SFX — Spanish 21" },
  { cat: "sidebets", title: "SFX — Side Bets" },
  { cat: "promo", title: "SFX — Promo Chips" },
  { cat: "ui", title: "SFX — UI" },
];

/** The one menu stylesheet, injected once — monospace ink on dark paper. */
const MENU_CSS = `
#numero-fx-btn { font: 700 12px monospace;
  background: #1a1a1a; color: #e8f5ee; border: 1px solid #e8f5ee; border-radius: 6px;
  padding: 6px 10px; cursor: pointer; }
#numero-fx-panel { position: fixed; top: 44px; right: 8px; bottom: 8px; width: 400px; max-width: 92vw;
  z-index: 80; background: rgba(10, 14, 12, 0.96); color: #e8f5ee; border: 1px solid #3a5a4a;
  border-radius: 8px; font: 12px/1.45 monospace; display: flex; flex-direction: column; }
#numero-fx-panel[data-open="false"] { display: none; }
#numero-fx-head { padding: 10px 12px; border-bottom: 1px solid #3a5a4a; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
#numero-fx-head h2 { font: 700 13px monospace; margin: 0 auto 0 0; }
#numero-fx-tabs { display: flex; gap: 6px; }
.numero-fx-tab { font: 700 12px monospace; background: #0b5d3b; color: #e8f5ee; border: 1px solid #3a5a4a; border-radius: 6px; padding: 4px 10px; cursor: pointer; }
.numero-fx-tab[data-active="true"] { background: #14381f; }
#numero-fx-close { flex: 0 0 auto; font: 700 12px monospace; background: #0b5d3b; color: #e8f5ee; border: 1px solid #3a5a4a; border-radius: 6px; padding: 4px 10px; cursor: pointer; }
#numero-fx-acc { padding: 14px 16px; display: flex; flex-direction: column; gap: 14px; }
#numero-fx-table { padding: 14px 16px; display: flex; flex-direction: column; gap: 14px; }
#numero-fx-acc .row, #numero-fx-table .row { display: flex; align-items: center; gap: 10px; }
#numero-fx-acc .row label, #numero-fx-table .row label { flex: 0 0 auto; cursor: pointer; }
#numero-fx-game { display: flex; gap: 6px; }
#numero-fx-sp21-note { color: #9fb8a8; font-size: 11px; margin-top: -8px; }
#numero-fx-acc .row input[type="range"], #numero-fx-table .row input[type="range"] { flex: 1 1 auto; }
#numero-fx-table .row input[type="number"] { width: 72px; }
#numero-fx-fx { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; }
#numero-fx-controls { padding: 8px 12px; border-bottom: 1px solid #3a5a4a; display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
#numero-fx-search { flex: 1 1 120px; background: #0b5d3b; color: #e8f5ee; border: 1px solid #3a5a4a;
  border-radius: 4px; padding: 4px 8px; font: 12px monospace; }
#numero-fx-list { overflow-y: auto; padding: 4px 0 12px; flex: 1 1 auto; min-height: 0; }
.numero-fx-section { padding: 8px 12px 2px; display: flex; align-items: center; gap: 8px; }
.numero-fx-section h3 { font: 700 11px monospace; color: #8fd8b0; margin: 0 auto 0 0; letter-spacing: 0.06em; }
.numero-fx-row { display: flex; align-items: center; gap: 8px; padding: 3px 12px; }
.numero-fx-row[data-hit="false"] { display: none; }
.numero-fx-row label { flex: 1 1 auto; cursor: pointer; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.numero-fx-row .fire { flex: 0 0 auto; font: 700 11px monospace; background: #0b5d3b; color: #e8f5ee;
  border: 1px solid #3a5a4a; border-radius: 4px; padding: 2px 8px; cursor: pointer; }
.numero-fx-row .fire:hover { background: #12855a; }
.numero-fx-mini { font: 700 10px monospace; background: transparent; color: #8fd8b0; border: 1px solid #3a5a4a;
  border-radius: 4px; padding: 2px 6px; cursor: pointer; }
.numero-fx-mini:hover { background: #14381f; }
#numero-fx-panel button:focus-visible, #numero-fx-panel input:focus-visible, #numero-fx-btn:focus-visible { outline: 2px solid #ffd700; }
`;

/** Mount the menu: the toggle button, the utility cluster beside it, the panel, the keyboard hook. */
export function mountDebugMenu(deps: DebugMenuDeps): void {
  if (document.getElementById("numero-fx-panel")) return;
  const style = document.createElement("style");
  style.id = "numero-fx-style";
  style.textContent = MENU_CSS;
  document.head.appendChild(style);
  const btn = document.createElement("button");
  btn.id = "numero-fx-btn";
  btn.type = "button";
  btn.textContent = "Options";
  btn.setAttribute("aria-label", "Options — toggle the options menu (backquote)");
  // the utility cluster beside Options: Repeat (domshell's own) gets its button path here, and
  // Options joins it — always-addressable DOM buttons for voice and switch users (2.1.4's law)
  const cluster = mountUtilityButtons();
  const panel = document.createElement("div");
  panel.id = "numero-fx-panel";
  panel.dataset.open = "false";
  panel.setAttribute("role", "dialog");
  panel.setAttribute("aria-modal", "true");
  panel.setAttribute("aria-label", "Options menu");
  cluster.append(btn);
  appRoot().appendChild(panel);
  let setOpen = (open: boolean): void => {
    panel.dataset.open = open ? "true" : "false";
    deps.sfx.play(open ? "ui-menu-open" : "ui-menu-close");
    if (open) {
      // the modal law: trap, restore, and stand the felt's keys down while the menu stands (A3)
      openModal(panel, { onClose: () => setOpen(false) });
      deps.sfx.resume();
      panel.tabIndex = -1;
      panel.focus(); // the SR player learns the menu opened — focus moves, not silence
    } else {
      closeModal(panel);
    }
  };
  btn.addEventListener("click", () => setOpen(panel.dataset.open !== "true"));
  panel.addEventListener("click", () => deps.sfx.play("ui-press"));
  panel.addEventListener("mouseover", (ev) => {
    if ((ev.target as HTMLElement | null)?.tagName === "BUTTON") deps.sfx.play("ui-hover");
  });
  window.addEventListener("keydown", (ev) => {
    if ((ev.key === "`" || ev.key === "~") && !isFormTarget(ev) && !anyModalOpen()) {
      ev.preventDefault();
      setOpen(true);
    }
  });
  const commitMenu = buildPanel(panel, deps);
  if (commitMenu) {
    const prev = setOpen;
    setOpen = (open: boolean): void => {
      prev(open);
      if (!open) commitMenu(); // closing the menu applies the staged table batch at once (ruled 2026-10-30)
    };
  }
  // the explicit Close button — Escape's button path (Book, Help, and the builder all have one;
  // a touch-only SR player has no Escape key) — Label in Name: "Close" lives inside the name (2.5.3)
  const close = document.createElement("button");
  close.type = "button";
  close.id = "numero-fx-close";
  close.textContent = "Close";
  close.setAttribute("aria-label", "Close the options menu");
  close.addEventListener("click", () => setOpen(false));
  panel.querySelector("#numero-fx-head")?.appendChild(close);
}

/** Build the panel's whole body: the accessibility pane and the FX harness behind a tab bar. Returns the table pane's staged-batch commit. */
function buildPanel(panel: HTMLDivElement, deps: DebugMenuDeps): (() => void) | undefined {
  const head = document.createElement("div");
  head.id = "numero-fx-head";
  const title = document.createElement("h2");
  title.textContent = "OPTIONS";
  head.appendChild(title);
  const tabs = document.createElement("div");
  tabs.id = "numero-fx-tabs";
  const tableBtn = document.createElement("button");
  tableBtn.type = "button";
  tableBtn.className = "numero-fx-tab";
  tableBtn.textContent = "Table";
  tableBtn.setAttribute("aria-label", "Table — game, decks, dealer rule, and stakes");
  const accBtn = document.createElement("button");
  accBtn.type = "button";
  accBtn.className = "numero-fx-tab";
  accBtn.textContent = "Accessibility";
  accBtn.setAttribute("aria-label", "Accessibility — captions, speech, speed, shortcuts");
  const fxBtn = document.createElement("button");
  fxBtn.type = "button";
  fxBtn.className = "numero-fx-tab";
  fxBtn.textContent = "FX";
  fxBtn.setAttribute("aria-label", "FX — the effects test harness");
  tabs.append(tableBtn, accBtn, fxBtn);
  head.appendChild(tabs);
  panel.appendChild(head);

  const tbl = document.createElement("div");
  tbl.id = "numero-fx-table";
  const acc = document.createElement("div");
  acc.id = "numero-fx-acc";
  const fx = document.createElement("div");
  fx.id = "numero-fx-fx";
  fx.style.display = "none";
  acc.style.display = "none";
  panel.append(tbl, acc, fx);
  const setTab = (tab: "table" | "acc" | "fx"): void => {
    tbl.style.display = tab === "table" ? "flex" : "none";
    acc.style.display = tab === "acc" ? "flex" : "none";
    fx.style.display = tab === "fx" ? "flex" : "none";
    tableBtn.dataset.active = tab === "table" ? "true" : "false";
    accBtn.dataset.active = tab === "acc" ? "true" : "false";
    fxBtn.dataset.active = tab === "fx" ? "true" : "false";
  };
  tableBtn.addEventListener("click", () => setTab("table"));
  accBtn.addEventListener("click", () => setTab("acc"));
  fxBtn.addEventListener("click", () => setTab("fx"));
  setTab("table");
  let commitTable: (() => void) | undefined;
  if (deps.table) commitTable = buildTableSection(tbl, deps.table);

  // the accessibility pane: volume, mute, captions — every row persisted
  const volumeRow = document.createElement("div");
  volumeRow.className = "row";
  const volLabel = document.createElement("label");
  volLabel.textContent = "volume";
  volLabel.htmlFor = "numero-fx-volume";
  const vol = document.createElement("input");
  vol.type = "range";
  vol.id = "numero-fx-volume";
  vol.min = "0";
  vol.max = "100";
  vol.value = String(Math.round(deps.sfx.getVolume() * 100));
  vol.setAttribute("aria-label", "Master volume");
  vol.addEventListener("input", () => deps.sfx.setVolume(Number(vol.value) / 100));
  volumeRow.append(volLabel, vol);
  acc.appendChild(volumeRow);
  const muteRow = document.createElement("div");
  muteRow.className = "row";
  const mute = document.createElement("input");
  mute.type = "checkbox";
  mute.id = "numero-fx-mute";
  mute.checked = deps.sfx.isMuted();
  const muteLabel = document.createElement("label");
  muteLabel.htmlFor = "numero-fx-mute";
  muteLabel.textContent = "mute all sound";
  mute.addEventListener("change", () => deps.sfx.setMuted(mute.checked));
  muteRow.append(mute, muteLabel);
  acc.appendChild(muteRow);
  const capRow = document.createElement("div");
  capRow.className = "row";
  const cap = document.createElement("input");
  cap.type = "checkbox";
  cap.id = "numero-fx-captions";
  cap.checked = captionsEnabled();
  const capLabel = document.createElement("label");
  capLabel.htmlFor = "numero-fx-captions";
  capLabel.textContent = "captions";
  cap.setAttribute("aria-label", "Show captions");
  cap.addEventListener("change", () => setCaptionsEnabled(cap.checked));
  capRow.append(cap, capLabel);
  acc.appendChild(capRow);
  const verbRow = document.createElement("div");
  verbRow.className = "row";
  const verb = document.createElement("input");
  verb.type = "checkbox";
  verb.id = "numero-fx-verbose";
  verb.checked = isVerbose();
  const verbLabel = document.createElement("label");
  verbLabel.htmlFor = "numero-fx-verbose";
  verbLabel.textContent = "screen reader speaks everything";
  verb.setAttribute("aria-label", "Screen reader speaks everything");
  verb.addEventListener("change", () => setVerbose(verb.checked));
  verbRow.append(verb, verbLabel);
  acc.appendChild(verbRow);
  const speedRow = document.createElement("div");
  speedRow.className = "row";
  const speedLabel = document.createElement("label");
  speedLabel.textContent = "game speed";
  speedLabel.htmlFor = "numero-fx-speed";
  const speed = document.createElement("input");
  speed.type = "range";
  speed.id = "numero-fx-speed";
  speed.min = "50"; // the sqrt curve floors at 0.25× — a usable slow-mo, not the 100× crawl (ruled 2026-10-30)
  speed.max = "100";
  speed.value = String(Math.round(Math.sqrt(getGameSpeed()) * 100));
  speed.setAttribute("aria-label", "Game speed");
  speed.addEventListener("input", () => setGameSpeed((Number(speed.value) / 100) ** 2));
  speedRow.append(speedLabel, speed);
  acc.appendChild(speedRow);

  // the single-key shortcuts toggle (2.1.4's turn-off exception): off stands down every bare-letter
  // shortcut — buttons carry every command, so nothing is lost
  const keysRow = document.createElement("div");
  keysRow.className = "row";
  const keys = document.createElement("input");
  keys.type = "checkbox";
  keys.id = "numero-fx-single-keys";
  keys.checked = singleKeysEnabled();
  const keysLabel = document.createElement("label");
  keysLabel.htmlFor = "numero-fx-single-keys";
  keysLabel.textContent = "single-key shortcuts";
  keys.setAttribute("aria-label", "Single-key shortcuts — off leaves buttons as the only commands");
  keys.addEventListener("change", () => setSingleKeysEnabled(keys.checked));
  keysRow.append(keys, keysLabel);
  acc.appendChild(keysRow);

  // the haptic ticks toggle — touch feedback on chip grabs and drops
  const hapticsRow = document.createElement("div");
  hapticsRow.className = "row";
  const hap = document.createElement("input");
  hap.type = "checkbox";
  hap.id = "numero-fx-haptics";
  hap.checked = hapticsEnabled();
  const hapLabel = document.createElement("label");
  hapLabel.htmlFor = "numero-fx-haptics";
  hapLabel.textContent = "haptic ticks (vibrate on chip moves)";
  hap.setAttribute("aria-label", "Haptic ticks — vibrate on chip grabs and drops");
  hap.addEventListener("change", () => setHapticsEnabled(hap.checked));
  hapticsRow.append(hap, hapLabel);
  acc.appendChild(hapticsRow);

  // the FX pane: the harness, exactly as it was
  const fxHead = document.createElement("div");
  fxHead.id = "numero-fx-controls";
  const panic = document.createElement("button");
  panic.type = "button";
  panic.className = "numero-fx-mini";
  panic.textContent = "PANIC";
  panic.title = "Destroy every live effect and stop ambient loops";
  panic.setAttribute("aria-label", "PANIC — clear all live effects");
  panic.addEventListener("click", () => deps.fx.panic());
  fxHead.appendChild(panic);
  const defaults = document.createElement("button");
  defaults.type = "button";
  defaults.className = "numero-fx-mini";
  defaults.textContent = "DEFAULTS";
  defaults.title = "Reset every effect and sound to its code default";
  defaults.setAttribute("aria-label", "DEFAULTS — reset all arming to code defaults");
  defaults.addEventListener("click", () => {
    deps.fx.resetDefaults();
    deps.sfx.resetDefaults();
    syncBoxes(deps);
  });
  fxHead.appendChild(defaults);
  const search = document.createElement("input");
  search.type = "search";
  search.id = "numero-fx-search";
  search.placeholder = "filter…";
  search.setAttribute("aria-label", "Filter effects and sounds");
  fxHead.appendChild(search);
  fx.appendChild(fxHead);

  const list = document.createElement("div");
  list.id = "numero-fx-list";
  fx.appendChild(list);

  const rows: { el: HTMLDivElement; label: string }[] = [];
  for (const section of FX_SECTIONS) {
    list.appendChild(sectionHead(section.title, () => setAllFx(deps, section.cat, true), () => setAllFx(deps, section.cat, false)));
    for (const def of deps.fx.list()) {
      if (def.category !== section.cat) continue;
      rows.push(fxRow(deps, def.id, def.label, def.desc));
    }
  }
  for (const section of SFX_SECTIONS) {
    list.appendChild(sectionHead(section.title, () => setAllSfx(deps, section.cat, true), () => setAllSfx(deps, section.cat, false)));
    for (const def of deps.sfx.list()) {
      if (def.category !== section.cat) continue;
      rows.push(sfxRow(deps, def.id, def.label, def.desc));
    }
  }
  if (deps.chips) rows.push(...chipSection(list, deps.chips));
  for (const row of rows) list.appendChild(row.el);
  search.addEventListener("input", () => {
    const q = search.value.trim().toLowerCase();
    for (const row of rows) row.el.dataset.hit = row.label.toLowerCase().includes(q) ? "true" : "false";
  });
  return commitTable;
}

/** One section header with its all-on / all-off pair. */
function sectionHead(title: string, onAll: () => void, offAll: () => void): HTMLDivElement {
  const head = document.createElement("div");
  head.className = "numero-fx-section";
  const h = document.createElement("h3");
  h.textContent = title;
  const on = document.createElement("button");
  on.type = "button";
  on.className = "numero-fx-mini";
  on.textContent = "all on";
  on.setAttribute("aria-label", `${title}: arm all`);
  on.addEventListener("click", onAll);
  const off = document.createElement("button");
  off.type = "button";
  off.className = "numero-fx-mini";
  off.textContent = "all off";
  off.setAttribute("aria-label", `${title}: disarm all`);
  off.addEventListener("click", offAll);
  head.append(h, on, off);
  return head;
}

/** The chip section's persisted operator prefs: drag, riffle, and the art scale. */
interface ChipPrefs {
  input: boolean;
  riffle: boolean;
  scale: number;
}

/** The chip prefs' storage key — defaults stand wherever storage is absent. */
const CHIP_PREFS_KEY = "numero.chip-prefs";

/** Load the chip prefs; storage is a nicety — defaults stand. */
function loadChipPrefs(): ChipPrefs {
  try {
    const raw = localStorage.getItem(CHIP_PREFS_KEY);
    if (raw) return { input: true, riffle: true, scale: 1, ...(JSON.parse(raw) as Partial<ChipPrefs>) };
  } catch {
    // storage is a nicety — defaults stand
  }
  return { input: true, riffle: true, scale: 1 };
}

/** The chip board's operator section: triggers, the input toggles, the scale dial. */
function chipSection(list: HTMLDivElement, api: ChipMenuApi): { el: HTMLDivElement; label: string }[] {
  const prefs = loadChipPrefs();
  api.setInputEnabled(prefs.input);
  api.setRiffleEnabled(prefs.riffle);
  api.setScale(prefs.scale);
  const save = (): void => {
    try {
      localStorage.setItem(CHIP_PREFS_KEY, JSON.stringify(prefs));
    } catch {
      // same law as load: ignore absent storage
    }
  };
  const rows: { el: HTMLDivElement; label: string }[] = [];
  const headEl = document.createElement("div");
  headEl.className = "numero-fx-section";
  const headTitle = document.createElement("h3");
  headTitle.textContent = "CHIPS — LIVE MONEY SYSTEM";
  headEl.appendChild(headTitle);
  list.appendChild(headEl);
  const trigger = (label: string, run: () => void): void => {
    const el = document.createElement("div");
    el.className = "numero-fx-row";
    const name = document.createElement("label");
    name.style.flex = "1 1 auto";
    name.textContent = label;
    const fire = document.createElement("button");
    fire.type = "button";
    fire.className = "fire";
    fire.textContent = "▶";
    fire.setAttribute("aria-label", `${label} — trigger now`);
    fire.addEventListener("click", run);
    el.append(name, fire);
    rows.push({ el, label: `chips ${label}` });
    list.appendChild(el);
  };
  trigger("Grant $100 to tray", () => api.grant(100));
  trigger("Payout demo $37.50", () => api.payoutDemo(37.5));
  trigger("Payout demo $500", () => api.payoutDemo(500));
  trigger("Loss demo $25", () => api.lossDemo());
  trigger("Push nudge demo", () => api.pushDemo());
  trigger("Color-up now", () => api.colorUpNow());
  trigger("Riffle demo (tray)", () => api.riffleDemo());
  trigger("Sweep table to tray", () => api.sweepTable());
  trigger("Clear saved bet slots", () => api.clearSlots());
  const toggle = (label: string, read: () => boolean, write: (v: boolean) => void): void => {
    const el = document.createElement("div");
    el.className = "numero-fx-row";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = read();
    box.id = `numero-fx-c-${label.replace(/\s+/g, "-").toLowerCase()}`;
    box.setAttribute("aria-label", label);
    const name = document.createElement("label");
    name.htmlFor = box.id;
    name.style.flex = "1 1 auto";
    name.textContent = label;
    box.addEventListener("change", () => {
      write(box.checked);
      save();
    });
    el.append(box, name);
    rows.push({ el, label: `chips ${label}` });
    list.appendChild(el);
  };
  toggle("Chip drag input", () => api.inputEnabled(), (v) => {
    prefs.input = v;
    api.setInputEnabled(v);
  });
  toggle("Wheel-riffle fidget", () => api.riffleEnabled(), (v) => {
    prefs.riffle = v;
    api.setRiffleEnabled(v);
  });
  const scaleRow = document.createElement("div");
  scaleRow.className = "numero-fx-row";
  const scaleName = document.createElement("label");
  scaleName.style.flex = "1 1 auto";
  scaleName.textContent = "Chip scale";
  const slider = document.createElement("input");
  slider.type = "range";
  slider.min = "50";
  slider.max = "200";
  slider.step = "5";
  slider.value = String(Math.round(api.scale() * 100));
  slider.className = "numero-fx-slider";
  slider.setAttribute("aria-label", "Chip art scale percent");
  const readout = document.createElement("span");
  readout.textContent = `${Math.round(api.scale() * 100)}%`;
  slider.addEventListener("input", () => {
    const v = Number(slider.value) / 100;
    prefs.scale = v;
    api.setScale(v);
    readout.textContent = `${slider.value}%`;
    save();
  });
  scaleRow.append(scaleName, slider, readout);
  rows.push({ el: scaleRow, label: "chips scale" });
  list.appendChild(scaleRow);
  return rows;
}

/** One VFX row: arm toggle plus the isolated trigger button. */
function fxRow(deps: DebugMenuDeps, id: string, label: string, desc: string): { el: HTMLDivElement; label: string } {
  const el = document.createElement("div");
  el.className = "numero-fx-row";
  const box = document.createElement("input");
  box.type = "checkbox";
  box.checked = deps.fx.isEnabled(id);
  box.id = `numero-fx-v-${id}`;
  box.setAttribute("aria-label", `Arm ${label} during play`);
  const name = document.createElement("label");
  name.htmlFor = box.id;
  name.textContent = label;
  name.title = `${id} — ${desc}`;
  box.addEventListener("change", () => deps.fx.setEnabled(id, box.checked));
  const fire = document.createElement("button");
  fire.type = "button";
  fire.className = "fire";
  fire.textContent = "▶";
  fire.title = `${label}: ${desc}`;
  fire.setAttribute("aria-label", `${label} — trigger now`);
  fire.addEventListener("click", () => {
    deps.sfx.resume();
    deps.fx.play(id);
  });
  el.append(box, name, fire);
  return { el, label: `${label} ${id}` };
}

/** One SFX row: arm toggle plus the isolated play button. */
function sfxRow(deps: DebugMenuDeps, id: string, label: string, desc: string): { el: HTMLDivElement; label: string } {
  const el = document.createElement("div");
  el.className = "numero-fx-row";
  const box = document.createElement("input");
  box.type = "checkbox";
  box.checked = deps.sfx.isEnabled(id);
  box.id = `numero-fx-s-${id}`;
  box.setAttribute("aria-label", `Arm ${label} during play`);
  const name = document.createElement("label");
  name.htmlFor = box.id;
  name.textContent = label;
  name.title = `${id} — ${desc}`;
  box.addEventListener("change", () => deps.sfx.setEnabled(id, box.checked));
  const fire = document.createElement("button");
  fire.type = "button";
  fire.className = "fire";
  fire.textContent = "♪";
  fire.title = `${label}: ${desc}`;
  fire.setAttribute("aria-label", `Play ${label} now`);
  fire.addEventListener("click", () => {
    deps.sfx.resume();
    deps.sfx.play(id);
  });
  el.append(box, name, fire);
  return { el, label: `${label} ${id}` };
}

/** Arm or disarm one whole VFX family. */
function setAllFx(deps: DebugMenuDeps, cat: FxCategory, on: boolean): void {
  for (const def of deps.fx.list()) {
    if (def.category === cat) deps.fx.setEnabled(def.id, on);
  }
  syncBoxes(deps);
}

/** Arm or disarm one whole SFX family. */
function setAllSfx(deps: DebugMenuDeps, cat: SfxCategory, on: boolean): void {
  for (const def of deps.sfx.list()) {
    if (def.category === cat) deps.sfx.setEnabled(def.id, on);
  }
  syncBoxes(deps);
}

/** Re-sync every checkbox with the directors after a bulk change. */
function syncBoxes(deps: DebugMenuDeps): void {
  for (const box of document.querySelectorAll<HTMLInputElement>("#numero-fx-panel input[type=checkbox]")) {
    if (box.id.startsWith("numero-fx-v-")) box.checked = deps.fx.isEnabled(box.id.slice(7));
    if (box.id.startsWith("numero-fx-s-")) box.checked = deps.sfx.isEnabled(box.id.slice(7));
  }
}

/** The table pane: the switchable sandbox's controls — game, decks, rules, pen, stakes. Edits stage locally; closing the menu applies the batch at once (ruled 2026-10-30). */
function buildTableSection(list: HTMLDivElement, api: TableMenuApi): (() => void) | undefined {
  const draft: TableConfig = { ...api.get() };
  let dirty = false;
  const summary = document.createElement("div");
  summary.id = "numero-fx-table-summary";
  summary.textContent = `Now dealing: ${describeTable(draft)}.`;
  summary.setAttribute("aria-live", "polite");
  list.appendChild(summary);

  /** One field staged: the batch applies when the menu closes — one ceremony, once (ruled 2026-10-30). */
  const stage = (): void => {
    dirty = true;
    summary.textContent = `Staged for the next shoe: ${describeTable(draft)}.`;
    syncGame();
  };

  const row = (label: string, el: HTMLElement, id: string): HTMLDivElement => {
    const r = document.createElement("div");
    r.className = "row";
    const l = document.createElement("label");
    l.textContent = label;
    l.htmlFor = id;
    r.append(l, el);
    list.appendChild(r);
    return r;
  };

  // the game selector: a two-button control — the rule rows show only for the selected game
  const gameRow = document.createElement("div");
  gameRow.className = "row";
  const gameLabel = document.createElement("label");
  gameLabel.textContent = "Game";
  const seg = document.createElement("div");
  seg.id = "numero-fx-game";
  const buttons: { kind: GameKind; b: HTMLButtonElement }[] = [];
  for (const [kind, label] of [
    ["bj", "Blackjack"],
    ["sp21", "Spanish 21"],
  ] as const) {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "numero-fx-tab";
    b.textContent = label;
    b.setAttribute("aria-label", `${label} at the next shoe`);
    b.addEventListener("click", () => {
      if (draft.game === kind) return;
      draft.game = kind;
      stage();
    });
    seg.appendChild(b);
    buttons.push({ kind, b });
  }
  gameRow.append(gameLabel, seg);
  list.appendChild(gameRow);

  const sp21Note = document.createElement("div");
  sp21Note.id = "numero-fx-sp21-note";
  sp21Note.textContent =
    "Spanish 21's law is fixed: DAS, RSA, double on any count, player 21 always wins, Monkey count — the variable rules toggle below.";
  list.appendChild(sp21Note);

  const decks = document.createElement("select");
  decks.id = "numero-fx-decks";
  decks.setAttribute("aria-label", "Deck count — applies at the next shoe");
  for (const d of [1, 2, 6, 8]) {
    const o = document.createElement("option");
    o.value = String(d);
    o.textContent = `${d} deck${d > 1 ? "s" : ""}`;
    decks.appendChild(o);
  }
  decks.value = String(draft.decks);
  decks.addEventListener("change", () => { draft.decks = Number(decks.value) as TableConfig["decks"]; stage(); });
  row("Decks (next shoe)", decks, "numero-fx-decks");

  const s17 = document.createElement("input");
  s17.type = "checkbox";
  s17.id = "numero-fx-s17";
  s17.checked = draft.s17;
  s17.setAttribute("aria-label", "Dealer stands on soft 17 — applies at the next shoe");
  s17.addEventListener("change", () => { draft.s17 = s17.checked; stage(); });
  row("Dealer stands on soft 17", s17, "numero-fx-s17");

  const das = document.createElement("input");
  das.type = "checkbox";
  das.id = "numero-fx-das";
  das.checked = draft.das;
  das.setAttribute("aria-label", "Double after split — applies at the next shoe");
  das.addEventListener("change", () => { draft.das = das.checked; stage(); });
  const dasRow = row("Double after split", das, "numero-fx-das");

  const rsa = document.createElement("input");
  rsa.type = "checkbox";
  rsa.id = "numero-fx-rsa";
  rsa.checked = draft.rsa;
  rsa.setAttribute("aria-label", "Resplit aces — applies at the next shoe");
  rsa.addEventListener("change", () => { draft.rsa = rsa.checked; stage(); });
  const rsaRow = row("Resplit aces", rsa, "numero-fx-rsa");

  const ls = document.createElement("input");
  ls.type = "checkbox";
  ls.id = "numero-fx-ls";
  ls.checked = draft.surrender;
  ls.setAttribute("aria-label", "Late surrender — applies at the next shoe");
  ls.addEventListener("change", () => { draft.surrender = ls.checked; stage(); });
  const lsRow = row("Late surrender", ls, "numero-fx-ls");

  const pen = document.createElement("input");
  pen.type = "range";
  pen.id = "numero-fx-pen";
  pen.min = "10";
  pen.max = "100";
  pen.step = "5";
  pen.value = String(Math.round(draft.pen * 100));
  pen.setAttribute("aria-label", "Penetration percent — applies at the next shoe");
  pen.addEventListener("input", () => { draft.pen = Number(pen.value) / 100; stage(); });
  row("Penetration % (next shoe)", pen, "numero-fx-pen");

  // the variable Spanish rules live in the Spanish lane only (ruled 2026-10-30)
  const rd = document.createElement("input");
  rd.type = "checkbox";
  rd.id = "numero-fx-redouble";
  rd.checked = draft.sp21Redoubles;
  rd.setAttribute("aria-label", "Spanish 21 redoubling, up to three times — applies at the next shoe");
  rd.addEventListener("change", () => { draft.sp21Redoubles = rd.checked; stage(); });
  const rdRow = row("Redoubling, up to 3× (next shoe)", rd, "numero-fx-redouble");

  const spLs = document.createElement("input");
  spLs.type = "checkbox";
  spLs.id = "numero-fx-sp-ls";
  spLs.checked = draft.sp21Surrender;
  spLs.setAttribute("aria-label", "Spanish 21 late surrender — applies at the next shoe");
  spLs.addEventListener("change", () => { draft.sp21Surrender = spLs.checked; stage(); });
  const spLsRow = row("Late surrender (Spanish)", spLs, "numero-fx-sp-ls");

  const spRescue = document.createElement("input");
  spRescue.type = "checkbox";
  spRescue.id = "numero-fx-sp-rescue";
  spRescue.checked = draft.sp21Rescue;
  spRescue.setAttribute("aria-label", "Spanish 21 double-down rescue — applies at the next shoe");
  spRescue.addEventListener("change", () => { draft.sp21Rescue = spRescue.checked; stage(); });
  const spRescueRow = row("Double-down rescue (Spanish)", spRescue, "numero-fx-sp-rescue");

  const stc = document.createElement("input");
  stc.type = "number";
  stc.id = "numero-fx-starttc";
  stc.min = "-24";
  stc.max = "24";
  stc.step = "1";
  stc.value = String(draft.startTc);
  stc.setAttribute("aria-label", "Starting true count — the next shuffle removes cards to force it");
  stc.addEventListener("change", () => {
    const n = Number(stc.value); // zero is a valid draft — only an empty or non-finite field keeps the standing value (the falsy-zero bug, ruled 2026-11-02)
    if (stc.value.trim() !== "" && Number.isFinite(n)) draft.startTc = Math.min(24, Math.max(-24, Math.trunc(n)));
    stage();
  });
  row("Starting true count (next shuffle)", stc, "numero-fx-starttc");

  const burn = document.createElement("input");
  burn.type = "checkbox";
  burn.id = "numero-fx-burn";
  burn.checked = draft.burn;
  burn.setAttribute("aria-label", "Burn cards — one at every shoe start and before every hand, unseen and uncounted");
  burn.addEventListener("change", () => { draft.burn = burn.checked; stage(); });
  row("Burn cards", burn, "numero-fx-burn");

  const min = document.createElement("input");
  min.type = "number";
  min.id = "numero-fx-min";
  min.min = "1";
  min.value = String(draft.min);
  min.setAttribute("aria-label", "Table minimum bet");
  min.addEventListener("change", () => { draft.min = Math.max(1, Number(min.value) || draft.min); stage(); });
  row("Table minimum", min, "numero-fx-min");

  const max = document.createElement("input");
  max.type = "number";
  max.id = "numero-fx-max";
  max.min = "1";
  max.value = String(draft.max);
  max.setAttribute("aria-label", "Table maximum bet");
  max.addEventListener("change", () => { draft.max = Math.max(draft.min, Number(max.value) || draft.max); stage(); });
  row("Table maximum", max, "numero-fx-max");

  // the game law: the fixed-rule rows live only under Blackjack, the variable Spanish rules only under Spanish 21
  const bjRows = [dasRow, rsaRow, lsRow];
  const sp21Rows = [rdRow, spLsRow, spRescueRow];
  const syncGame = (): void => {
    const g = draft.game;
    for (const { kind, b } of buttons) b.dataset.active = kind === g ? "true" : "false";
    for (const r of bjRows) r.style.display = g === "bj" ? "flex" : "none";
    for (const r of sp21Rows) r.style.display = g === "sp21" ? "flex" : "none";
    sp21Note.style.display = g === "sp21" ? "block" : "none";
  };
  syncGame();
  /** Closing the menu applies the whole staged batch at once — one ceremony at the shoe boundary (ruled 2026-10-30). */
  return () => {
    if (!dirty) return;
    dirty = false;
    api.set(draft);
    summary.textContent = `Now dealing: ${describeTable(draft)}.`;
  };
}
