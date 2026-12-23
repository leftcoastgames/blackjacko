/**
 * The options menu — Table, Accessibility, and Audio tabs over the sound
 * director and the live table, plus the Debug tab (LEVELS, promo spawner)
 * as a local-build feature that stands down on the website profile.
 */
import type { SfxDirector } from "../sfx/director.ts";
import type { ChipMenuApi } from "../chips/board.ts";
import { captionsEnabled, cardScale, chipScale, textScale, setTextScale, setCardScale, setChipScale, setCaptionsEnabled, getGameSpeed, setGameSpeed, isVerbose, setVerbose, isFormTarget, anyModalOpen, openModal, closeModal, setUtilityBarEnabled, utilityBarEnabled, singleKeysEnabled, setSingleKeysEnabled, hapticsEnabled, setHapticsEnabled, mountUtilityButtons, appRoot, frameDialogPanel, announce } from "../domshell.ts";
import { etrEntries, resolveFixedDeck, rosterDecks, type RosterEntry } from "../decks/roster.ts";
import type { BlackjackSoundscape } from "../soundscape/manager.ts";
import { localStoragePrefs } from "../soundscape/prefs.ts";
import type { TableConfig, GameKind } from "../../ui/table/table.ts";
import { SIDE_BETS, type SideBetId } from "../../core/sidebets.ts";
import { HEAT_EFFECTS, type HeatEffectId } from "../../core/heat.ts";
import { PROMOS, type PromoId } from "../../core/promos.ts";
import type { TableLayout } from "../../layout/table.ts";
import { describeTable } from "../../ui/table/table.ts";
import { featureEnabled } from "../../features.ts";

/** The menu's dependencies: the sound director it drives, plus the chip board, the live table, and the deck-tuning hook when the felt is mounted. */
export interface DebugMenuDeps {
  sfx: SfxDirector;
  /** the chip board's operator surface, when the money layer is mounted */
  chips?: ChipMenuApi;
  /** the switchable table sandbox, when the felt is mounted */
  table?: TableMenuApi;
  /** the campaign's table lock — a level plays the house's rules; the editor stands down (ruled 2026-11-06) */
  tableLocked?: () => boolean;
  /** the testLevel door (local builds): the level-jump list */
  levels?: { list(): { id: string; label: string }[]; jump(id: string): void };
  /** the heat arm (E22): the watch arms at the threshold — the next settled round mounts the meter */
  heatArm?: { arm(): boolean; hang?(id: HeatEffectId): boolean; clear?(): void };
  /** the count visualizer's persisted toggle (E9's practice aid) */
  viz?: { get(): boolean; set(on: boolean): void };
  /** the soundscape manager, when the felt is mounted — the Audio tab's dials drive it */
  soundscape?: BlackjackSoundscape;
  /** the credits seen-log's reset door, when the felt is mounted */
  credits?: { reset(): void };
}

/** The options tab's surface over the live table: read the current config, stage a change. */
export interface TableMenuApi {
  get(): TableConfig;
  set(cfg: TableConfig): void;
}

/** The one menu stylesheet, injected once — monospace ink on dark paper. */
const MENU_CSS = `
#numero-fx-btn { font: 700 12px monospace;
  background: #1a1a1a; color: #e8f5ee; border: 1px solid #e8f5ee; border-radius: 6px;
  padding: 6px 10px; cursor: pointer; }
#numero-fx-panel { position: fixed; top: 44px; right: 8px; bottom: 8px; box-sizing: border-box; z-index: 80;
  z-index: 80; background: rgba(10, 14, 12, 0.96); color: #e8f5ee; border: 1px solid #3a5a4a;
  border-radius: 8px; font: 12px/1.45 monospace; display: flex; flex-direction: column; }
#numero-fx-panel[data-open="false"] { display: none; }
#numero-fx-head { padding: 10px 12px; border-bottom: 1px solid #3a5a4a; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
#numero-fx-head h2 { font: 700 13px monospace; margin: 0 auto 0 0; }
#numero-fx-tabs { display: flex; gap: 6px; }
.numero-fx-tab { font: 700 12px monospace; background: #0b5d3b; color: #e8f5ee; border: 1px solid #3a5a4a; border-radius: 6px; padding: 4px 10px; cursor: pointer; }
.numero-fx-tab[data-active="true"] { background: #14381f; }
#numero-fx-close { flex: 0 0 auto; font: 700 12px monospace; background: #0b5d3b; color: #e8f5ee; border: 1px solid #3a5a4a; border-radius: 6px; padding: 4px 10px; cursor: pointer; }
#numero-fx-acc { padding: 14px 16px; display: flex; flex-direction: column; gap: 14px; overflow-y: auto; min-height: 0; }
#numero-fx-table { padding: 14px 16px; display: flex; flex-direction: column; gap: 14px; overflow-y: auto; min-height: 0; }
#numero-fx-audio { padding: 14px 16px; display: flex; flex-direction: column; gap: 14px; overflow-y: auto; min-height: 0; }
#numero-fx-dbg { padding: 14px 16px; display: flex; flex-direction: column; gap: 14px; overflow-y: auto; min-height: 0; }
#numero-fx-acc .row, #numero-fx-table .row, #numero-fx-audio .row { display: flex; align-items: center; gap: 10px; }
#numero-fx-acc .row label, #numero-fx-table .row label, #numero-fx-audio .row label { flex: 0 0 auto; cursor: pointer; }
#numero-fx-game { display: flex; gap: 6px; }
#numero-fx-sp21-note { color: #9fb8a8; font-size: 11px; margin-top: -8px; }
#numero-fx-acc .row input[type="range"], #numero-fx-table .row input[type="range"] { flex: 1 1 auto; }
#numero-fx-table .row input[type="number"] { width: 72px; }
.numero-fx-row { display: flex; align-items: center; gap: 8px; padding: 3px 12px; }
.numero-fx-row label { flex: 1 1 auto; cursor: pointer; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.numero-fx-row .fire { flex: 0 0 auto; font: 700 11px monospace; background: #0b5d3b; color: #e8f5ee;
  border: 1px solid #3a5a4a; border-radius: 4px; padding: 2px 8px; cursor: pointer; }
.numero-fx-row .fire:hover { background: #12855a; }
.numero-fx-section { padding: 8px 12px 2px; display: flex; align-items: center; gap: 8px; }
.numero-fx-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; width: 100%; }
.numero-fx-grid button { min-height: 44px; font: 600 11px monospace; background: #0b5d3b; color: #e8f5ee;
  border: 1px solid #3a5a4a; border-radius: 6px; cursor: pointer; padding: 4px 6px; }
.numero-fx-grid button:hover { background: #12855a; }
.numero-fx-grid button:focus-visible { outline: 3px solid #ffd700; outline-offset: 2px; }
.numero-fx-section h3 { font: 700 11px monospace; color: #8fd8b0; margin: 0 auto 0 0; letter-spacing: 0.06em; }
#numero-fx-panel button:focus-visible, #numero-fx-panel input:focus-visible, #numero-fx-btn:focus-visible { outline: 2px solid #ffd700; }
`;

/** Mount the menu: the toggle button, the utility cluster beside it, the panel, the keyboard hook. Returns the panel's layout handle — the felt re-frames it on every reflow. */
export function mountDebugMenu(deps: DebugMenuDeps): { layout(l: TableLayout): void } {
  if (document.getElementById("numero-fx-panel")) return { layout: () => undefined };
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
  let frame: TableLayout | null = null;
  /** The one framing law: the felt's box minus the utility bar's strip (ruled 2026-11-03). */
  const applyFrame = (): void => {
    if (!frame) return;
    frameDialogPanel(panel, frame);
  };
  let setOpen = (open: boolean): void => {
    panel.dataset.open = open ? "true" : "false";
    deps.sfx.play(open ? "ui-menu-open" : "ui-menu-close");
    if (open) {
      applyFrame(); // the framed menu: the panel's edges are the felt's edges, exactly (ruled 2026-10-28)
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
  const built = buildPanel(panel, deps);
  const prev = setOpen;
  setOpen = (open: boolean): void => {
    if (!open && panel.dataset.open !== "true") return; // the re-entrant onClose re-close is a no-op — one commit, one ceremony
    prev(open);
    if (!open) {
      built.commit(); // closing the menu applies the staged table batch at once (ruled 2026-10-30)
      // the close returns the player to the felt: a form control holding focus (the deck select, a dial)
      // mutes the felt's single-key shortcuts (2.1.4) — release it so Deal answers after a swap
      const el = document.activeElement as HTMLElement | null;
      if (el && (el.tagName === "SELECT" || el.tagName === "INPUT" || el.tagName === "TEXTAREA")) el.blur();
    } else {
      built.refresh(); // the lock state may have moved since the last open — a jump, an advance
    }
  };
  // the explicit Close button — Escape's button path (Book, Help, and the builder all have one;
  // a touch-only SR player has no Escape key) — Label in Name: "Close" lives inside the name (2.5.3)
  const close = document.createElement("button");
  close.type = "button";
  close.id = "numero-fx-close";
  close.textContent = "Close";
  close.setAttribute("aria-label", "Close the options menu");
  close.addEventListener("click", () => setOpen(false));
  panel.querySelector("#numero-fx-head")?.appendChild(close);
  return {
    layout(l: TableLayout): void {
      frame = l;
      applyFrame();
    },
  };
}

/** Build the panel's whole body: the accessibility pane and the FX harness behind a tab bar. Returns the table pane's staged-batch commit and the lock refresher. */
function buildPanel(panel: HTMLDivElement, deps: DebugMenuDeps): { commit: () => void; refresh: () => void } {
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
  const audioBtn = document.createElement("button");
  audioBtn.type = "button";
  audioBtn.className = "numero-fx-tab";
  audioBtn.textContent = "Audio";
  audioBtn.setAttribute("aria-label", "Audio — game sounds, music, and ambience volumes");
  // the Debug tab: a local-build door — the website's profile stands it down (ruled 2026-11-12)
  const debug = featureEnabled("debugTab");
  const debugBtn = debug ? document.createElement("button") : null;
  if (debugBtn) {
    debugBtn.type = "button";
    debugBtn.className = "numero-fx-tab";
    debugBtn.textContent = "Debug";
    debugBtn.setAttribute("aria-label", "Debug — the LEVELS door and local tools");
  }
  const fxBtn = document.createElement("button");
  fxBtn.type = "button";
  tabs.append(tableBtn, accBtn, audioBtn);
  if (debugBtn) tabs.append(debugBtn);
  head.appendChild(tabs);
  panel.appendChild(head);

  const tbl = document.createElement("div");
  tbl.id = "numero-fx-table";
  const acc = document.createElement("div");
  acc.id = "numero-fx-acc";
  acc.style.display = "none";
  const aud = document.createElement("div");
  aud.id = "numero-fx-audio";
  aud.style.display = "none";
  const dbg = debug ? document.createElement("div") : null;
  if (dbg) {
    dbg.id = "numero-fx-dbg";
    dbg.style.display = "none";
  }
  panel.append(tbl, acc, aud, ...(dbg ? [dbg] : []));
  let activeTab: "table" | "acc" | "audio" | "debug" = "table";
  const setTab = (tab: "table" | "acc" | "audio" | "debug"): void => {
    activeTab = tab;
    tbl.style.display = tab === "table" ? "flex" : "none";
    acc.style.display = tab === "acc" ? "flex" : "none";
    aud.style.display = tab === "audio" ? "flex" : "none";
    if (dbg) dbg.style.display = tab === "debug" ? "flex" : "none";
    tableBtn.dataset.active = tab === "table" ? "true" : "false";
    accBtn.dataset.active = tab === "acc" ? "true" : "false";
    audioBtn.dataset.active = tab === "audio" ? "true" : "false";
    if (debugBtn) debugBtn.dataset.active = tab === "debug" ? "true" : "false";
  };
  tableBtn.addEventListener("click", () => setTab("table"));
  accBtn.addEventListener("click", () => setTab("acc"));
  audioBtn.addEventListener("click", () => setTab("audio"));
  debugBtn?.addEventListener("click", () => setTab("debug"));
  setTab("table");
  // the campaign's lock note, the testLevel door's jump list, and the visualizer's toggle (ruled 2026-11-06)
  if (dbg && deps.levels) {
    const section = document.createElement("div");
    section.style.cssText = "margin:0 0 12px;pointer-events:auto;opacity:1;";
    const h = document.createElement("h3");
    h.textContent = "LEVELS";
    section.appendChild(h);
    for (const entry of deps.levels.list()) {
      const b = document.createElement("button");
      b.type = "button";
      b.style.cssText = "display:block;width:100%;margin:4px 0;text-align:left;";
      b.textContent = entry.label;
      b.setAttribute("aria-label", `Jump to ${entry.label}`);
      b.addEventListener("click", () => {
        deps.levels?.jump(entry.id);
        panel.querySelector<HTMLElement>("#numero-fx-close")?.click(); // the jump closes the menu — the felt commits under it
      });
      section.appendChild(b);
    }
    dbg.appendChild(section);
  }
  // the promo spawn (the testing tool, ruled 2026-11-07): a $1 copy of any promo onto the shelf
  if (dbg && deps.chips) {
    const section = document.createElement("div");
    section.style.cssText = "margin:0 0 12px;pointer-events:auto;opacity:1;";
    const h = document.createElement("h3");
    h.textContent = "PROMO SPAWN";
    section.appendChild(h);
    const pick = document.createElement("select");
    pick.setAttribute("aria-label", "Pick the promo chip to spawn");
    pick.style.cssText = "display:block;width:100%;margin:4px 0;pointer-events:auto;opacity:1;";
    for (const def of PROMOS) {
      const opt = document.createElement("option");
      opt.value = def.id;
      opt.textContent = `${def.name} (${def.tier})`;
      pick.appendChild(opt);
    }
    section.appendChild(pick);
    const spawn = document.createElement("button");
    spawn.type = "button";
    spawn.style.cssText = "display:block;width:100%;margin:4px 0;text-align:left;";
    spawn.textContent = "Spawn a $1 copy";
    spawn.setAttribute("aria-label", "Spawn a $1 copy of the picked promo chip onto the shelf");
    spawn.addEventListener("click", () => {
      deps.chips?.spawnPromoCopy(pick.value as PromoId);
      panel.querySelector<HTMLElement>("#numero-fx-close")?.click();
    });
    section.appendChild(spawn);
    dbg.appendChild(section);
  }
  // the heat arm (E22): arm the watch — the dials read the threshold, the next settled round mounts the meter (ruled 2026-11-21)
  if (dbg && deps.heatArm) {
    const section = document.createElement("div");
    section.style.cssText = "margin:0 0 12px;pointer-events:auto;opacity:1;";
    const h = document.createElement("h3");
    h.textContent = "HEAT";
    section.appendChild(h);
    const arm = document.createElement("button");
    arm.type = "button";
    arm.style.cssText = "display:block;width:100%;margin:4px 0;text-align:left;";
    arm.textContent = "Activate heat";
    arm.setAttribute("aria-label", "Activate heat — arm the watch, the next settled round mounts the meter");
    arm.addEventListener("click", () => {
      const armed = deps.heatArm?.arm() ?? false;
      panel.querySelector<HTMLElement>("#numero-fx-close")?.click();
      if (!armed) announce("Heat is off at this table — jump to a level first.", { important: true }); // the gate never mystifies (E22)
    });
    section.appendChild(arm);
    if (deps.heatArm.hang) {
      const pick = document.createElement("select");
      pick.setAttribute("aria-label", "Pick the heat effect to hang");
      pick.style.cssText = "display:block;width:100%;margin:4px 0;pointer-events:auto;opacity:1;";
      for (const def of HEAT_EFFECTS) {
        const opt = document.createElement("option");
        opt.value = def.id;
        opt.textContent = `${def.name} (tier ${def.tier})`;
        pick.appendChild(opt);
      }
      section.appendChild(pick);
      const hang = document.createElement("button");
      hang.type = "button";
      hang.style.cssText = "display:block;width:100%;margin:4px 0;text-align:left;";
      hang.textContent = "Hang heat effect";
      hang.setAttribute("aria-label", "Hang the picked heat effect now, through the real fire path");
      hang.addEventListener("click", () => {
        const hung = deps.heatArm?.hang?.(pick.value as HeatEffectId) ?? false;
        panel.querySelector<HTMLElement>("#numero-fx-close")?.click();
        if (!hung) announce("Heat is off at this table, or the effect already hangs.", { important: true }); // the gate never mystifies (E22)
      });
      section.appendChild(hang);
      const clear = document.createElement("button");
      clear.type = "button";
      clear.style.cssText = "display:block;width:100%;margin:4px 0;text-align:left;";
      clear.textContent = "Clear heat effects";
      clear.setAttribute("aria-label", "Clear every hung heat effect — a fresh sitting");
      clear.addEventListener("click", () => {
        deps.heatArm?.clear?.();
        panel.querySelector<HTMLElement>("#numero-fx-close")?.click();
      });
      section.appendChild(clear);
    }
    dbg.appendChild(section);
  }
  if (deps.viz) {
    const row = document.createElement("div");
    row.className = "row";
    const lab = document.createElement("label");
    lab.style.cssText = "display:flex;align-items:center;gap:8px;cursor:pointer;";
    const box = document.createElement("input");
    box.type = "checkbox";
    box.checked = deps.viz.get();
    box.addEventListener("change", () => deps.viz?.set(box.checked));
    lab.append(box, " Count visualizer — tag every exposed card's Hi-Lo value");
    row.appendChild(lab);
    tbl.appendChild(row);
  }
  const applyLock = (): void => {
    const locked = deps.tableLocked?.() ?? false;
    tableBtn.style.display = locked ? "none" : ""; // in a level the Table tab is gone entirely — the house sets the rules (ruled 2026-11-07)
    if (locked && activeTab === "table") setTab(debug ? "debug" : "acc"); // no Debug tab in this build — Accessibility is the safe landing
  };
  applyLock();
  let commitTable: (() => void) | undefined;
  if (deps.table) commitTable = buildTableSection(tbl, deps.table);
  // the reset-credits door (ruled 2026-11-05): under the table menu — the seen-log forgets, every credit shows again
  if (deps.credits) {
    const resetRow = document.createElement("div");
    resetRow.className = "row";
    const resetBtn = document.createElement("button");
    resetBtn.type = "button";
    resetBtn.id = "numero-fx-reset-credits";
    resetBtn.textContent = "Reset credits";
    resetBtn.setAttribute("aria-label", "Reset credits — every credit will show again from now on");
    resetBtn.addEventListener("click", () => deps.credits?.reset());
    resetRow.append(resetBtn);
    tbl.appendChild(resetRow);
  }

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
  aud.appendChild(volumeRow);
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
  aud.appendChild(muteRow);
  // the soundscape masters — the dials live only while the engine is mounted, and persist in the tab's own prefs
  if (deps.soundscape) {
    const scPrefs = localStoragePrefs();
    // the master toggles return: the retired soundscape tab wrote them, and a stored `music: false`
    // must never outlive its only undo (the operator's silent felt, diagnosed 2026-11-07)
    const musicToggle = document.createElement("input");
    musicToggle.type = "checkbox";
    musicToggle.id = "numero-fx-musictoggle";
    musicToggle.checked = deps.soundscape.isMusicEnabled;
    const musicToggleLabel = document.createElement("label");
    musicToggleLabel.htmlFor = "numero-fx-musictoggle";
    musicToggleLabel.textContent = "music on";
    musicToggle.setAttribute("aria-label", "Music master toggle");
    musicToggle.addEventListener("change", () => {
      deps.soundscape?.setMusicEnabled(musicToggle.checked);
      scPrefs.write({ ...scPrefs.read(), music: musicToggle.checked });
    });
    const musicToggleRow = document.createElement("div");
    musicToggleRow.className = "row";
    musicToggleRow.append(musicToggle, musicToggleLabel);
    aud.appendChild(musicToggleRow);
    const ambToggle = document.createElement("input");
    ambToggle.type = "checkbox";
    ambToggle.id = "numero-fx-ambtoggle";
    ambToggle.checked = deps.soundscape.isAmbienceEnabled;
    const ambToggleLabel = document.createElement("label");
    ambToggleLabel.htmlFor = "numero-fx-ambtoggle";
    ambToggleLabel.textContent = "ambience on";
    ambToggle.setAttribute("aria-label", "Ambience master toggle");
    ambToggle.addEventListener("change", () => {
      deps.soundscape?.setAmbienceEnabled(ambToggle.checked, 2);
      scPrefs.write({ ...scPrefs.read(), ambience: ambToggle.checked });
    });
    const ambToggleRow = document.createElement("div");
    ambToggleRow.className = "row";
    ambToggleRow.append(ambToggle, ambToggleLabel);
    aud.appendChild(ambToggleRow);
    const musicRow = document.createElement("div");
    musicRow.className = "row";
    const musicLabel = document.createElement("label");
    musicLabel.textContent = "music";
    musicLabel.htmlFor = "numero-fx-musicvol";
    const musicVol = document.createElement("input");
    musicVol.type = "range";
    musicVol.id = "numero-fx-musicvol";
    musicVol.min = "0";
    musicVol.max = "100";
    musicVol.value = String(Math.round(deps.soundscape.musicVolumeLevel * 100));
    musicVol.setAttribute("aria-label", "Music volume");
    musicVol.addEventListener("input", () => {
      deps.soundscape?.setMusicVolume(Number(musicVol.value) / 100);
      scPrefs.write({ ...scPrefs.read(), musicVol: Number(musicVol.value) / 100 });
    });
    musicRow.append(musicLabel, musicVol);
    aud.appendChild(musicRow);
    const ambRow = document.createElement("div");
    ambRow.className = "row";
    const ambLabel = document.createElement("label");
    ambLabel.textContent = "ambience";
    ambLabel.htmlFor = "numero-fx-ambvol";
    const ambVol = document.createElement("input");
    ambVol.type = "range";
    ambVol.id = "numero-fx-ambvol";
    ambVol.min = "0";
    ambVol.max = "100";
    ambVol.value = String(Math.round(deps.soundscape.ambienceVolumeLevel * 100));
    ambVol.setAttribute("aria-label", "Ambience volume");
    ambVol.addEventListener("input", () => {
      deps.soundscape?.setAmbienceVolume(Number(ambVol.value) / 100);
      scPrefs.write({ ...scPrefs.read(), ambVol: Number(ambVol.value) / 100 });
    });
    ambRow.append(ambLabel, ambVol);
    aud.appendChild(ambRow);
  }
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

  // the accessibility/utility bar's visibility — on, the corner buttons always stand; off,
  // the bar hides and only re-appears while one of its dialogs stands open (ruled 2026-11-03)
  const barRow = document.createElement("div");
  barRow.className = "row";
  const bar = document.createElement("input");
  bar.type = "checkbox";
  bar.id = "numero-fx-utilities";
  bar.checked = utilityBarEnabled();
  const barLabel = document.createElement("label");
  barLabel.htmlFor = bar.id;
  barLabel.textContent = "show accessibility bar";
  bar.setAttribute("aria-label", "Show accessibility bar — Bet, Repeat, Options, and Shortcuts");
  bar.addEventListener("change", () => setUtilityBarEnabled(bar.checked));
  barRow.append(bar, barLabel);
  acc.appendChild(barRow);

  // the chip rows: drag input, the riffle fidget, and the chip art scale — moved table-side here (ruled 2026-11-03)
  if (deps.chips) {
    const chipPrefs = loadChipPrefs();
    const saveChipPrefsNow = (): void => saveChipPrefs(chipPrefs);
    for (const row of chipAccessibilityRows(deps.chips, chipPrefs, saveChipPrefsNow)) acc.appendChild(row);
  }

  // the card scale: mirrors chip scale, for the cards — the felt re-solves on the resize the dial dispatches (ruled 2026-11-03)
  const cardRow = document.createElement("div");
  cardRow.className = "row";
  const cardLabel = document.createElement("label");
  cardLabel.textContent = "card scale";
  cardLabel.htmlFor = "numero-fx-card-scale";
  const cardSlider = document.createElement("input");
  cardSlider.type = "range";
  cardSlider.id = "numero-fx-card-scale";
  cardSlider.min = "50";
  cardSlider.max = "200";
  cardSlider.step = "5";
  cardSlider.value = String(Math.round(cardScale() * 100));
  cardSlider.setAttribute("aria-label", "Card art scale percent");
  const cardReadout = document.createElement("span");
  cardReadout.textContent = `${Math.round(cardScale() * 100)}%`;
  cardSlider.addEventListener("input", () => {
    setCardScale(Number(cardSlider.value) / 100);
    cardReadout.textContent = `${cardSlider.value}%`;
    window.dispatchEvent(new Event("numero-refit")); // the felt re-solves and repaints everything at the new scale
  });
  cardRow.append(cardLabel, cardSlider, cardReadout);
  acc.appendChild(cardRow);

  // the text scale: the felt readouts' dial — the felt re-solves on the resize the dial dispatches (ruled 2026-11-07)
  const textSlider = document.createElement("input");
  textSlider.type = "range";
  textSlider.min = "50";
  textSlider.max = "200";
  textSlider.id = "numero-fx-text-scale";
  textSlider.setAttribute("aria-label", "Text scale percent");
  const textLabel = document.createElement("label");
  textLabel.htmlFor = "numero-fx-text-scale";
  textLabel.textContent = "text scale";
  const textReadout = document.createElement("span");
  textReadout.textContent = `${Math.round(textScale() * 100)}%`;
  textSlider.value = String(Math.round(textScale() * 100));
  textSlider.addEventListener("input", () => {
    setTextScale(Number(textSlider.value) / 100);
    textReadout.textContent = `${textSlider.value}%`;
    window.dispatchEvent(new Event("numero-refit")); // the felt re-solves and repaints everything at the new scale
  });
  const textRow = document.createElement("div");
  textRow.className = "row";
  textRow.append(textLabel, textSlider, textReadout);
  acc.appendChild(textRow);

  // the tray tools: the money layer's operator triggers, table-side (ruled 2026-11-03)
  if (deps.chips) tbl.appendChild(trayToolsSection(deps.chips));

  applyLock();
  return {
    commit: () => commitTable?.(),
    refresh: applyLock,
  };
}

/** The chip prefs, persisted and re-saved — the fidget rows share one book. */
interface ChipPrefs {
  input: boolean;
  riffle: boolean;
}

/** The chip prefs' storage key — defaults stand wherever storage is absent. */
const CHIP_PREFS_KEY = "numero.chip-prefs";

/** Load the chip prefs; storage is a nicety — defaults stand. */
function loadChipPrefs(): ChipPrefs {
  try {
    const raw = localStorage.getItem(CHIP_PREFS_KEY);
    if (raw) return { input: true, riffle: true, ...(JSON.parse(raw) as Partial<ChipPrefs>) };
  } catch {
    // storage is a nicety — defaults stand
  }
  return { input: true, riffle: true };
}

/** Persist the chip prefs (a nicety — defaults stand wherever storage is absent). */
function saveChipPrefs(prefs: ChipPrefs): void {
  try {
    localStorage.setItem(CHIP_PREFS_KEY, JSON.stringify(prefs));
  } catch {
    // same law as load: ignore absent storage
  }
}

/** The tray tools: the money layer's operator triggers, table-side — grant, color-up, sweep, clear slots — a 2×2 grid of full-cell buttons (the phone's thumbs ruled). */
function trayToolsSection(api: ChipMenuApi): HTMLDivElement {
  const section = document.createElement("div");
  section.className = "numero-fx-section";
  const h = document.createElement("h3");
  h.textContent = "TRAY TOOLS";
  section.appendChild(h);
  const grid = document.createElement("div");
  grid.className = "numero-fx-grid";
  grid.setAttribute("role", "group");
  grid.setAttribute("aria-label", "Tray tools");
  const trigger = (label: string, run: () => void): void => {
    const fire = document.createElement("button");
    fire.type = "button";
    fire.textContent = label;
    fire.setAttribute("aria-label", `${label} — trigger now`);
    fire.addEventListener("click", run);
    grid.appendChild(fire);
  };
  trigger("Grant $100 to tray", () => api.grant(100));
  trigger("Color-up now", () => api.colorUpNow());
  trigger("Sweep table to tray", () => api.sweepTable());
  trigger("Sort rack", () => api.sortRack());
  trigger("Clear saved bet slots", () => api.clearSlots());
  section.appendChild(grid);
  return section;
}

/** The chip rows in the Accessibility pane: drag input and the riffle fidget — the chip scale rides the felt's solve now (ruled 2026-11-03). */
function chipAccessibilityRows(api: ChipMenuApi, prefs: ChipPrefs, save: () => void): HTMLDivElement[] {
  api.setInputEnabled(prefs.input);
  api.setRiffleEnabled(prefs.riffle);
  const rows: HTMLDivElement[] = [];
  const row = (children: HTMLElement[]): HTMLDivElement => {
    const el = document.createElement("div");
    el.className = "row";
    el.append(...children);
    rows.push(el);
    return el;
  };
  const drag = document.createElement("input");
  drag.type = "checkbox";
  drag.id = "numero-a11y-chip-drag";
  drag.checked = prefs.input;
  drag.setAttribute("aria-label", "Chip drag input");
  const dragLabel = document.createElement("label");
  dragLabel.htmlFor = drag.id;
  dragLabel.textContent = "chip drag input";
  drag.addEventListener("change", () => {
    prefs.input = drag.checked;
    api.setInputEnabled(drag.checked);
    save();
  });
  row([drag, dragLabel]);
  const riffle = document.createElement("input");
  riffle.type = "checkbox";
  riffle.id = "numero-a11y-riffle";
  riffle.checked = prefs.riffle;
  riffle.setAttribute("aria-label", "Wheel-riffle fidget");
  const riffleLabel = document.createElement("label");
  riffleLabel.htmlFor = riffle.id;
  riffleLabel.textContent = "wheel-riffle fidget";
  riffle.addEventListener("change", () => {
    prefs.riffle = riffle.checked;
    api.setRiffleEnabled(riffle.checked);
    save();
  });
  row([riffle, riffleLabel]);
  const scaleLabel = document.createElement("label");
  scaleLabel.textContent = "chip scale";
  scaleLabel.htmlFor = "numero-a11y-chip-scale";
  const scale = document.createElement("input");
  scale.type = "range";
  scale.id = "numero-a11y-chip-scale";
  scale.min = "50";
  scale.max = "200";
  scale.step = "5";
  scale.value = String(Math.round(chipScale() * 100));
  scale.setAttribute("aria-label", "Chip art scale percent");
  const readout = document.createElement("span");
  readout.textContent = `${Math.round(chipScale() * 100)}%`;
  scale.addEventListener("input", () => {
    setChipScale(Number(scale.value) / 100);
    readout.textContent = `${scale.value}%`;
    window.dispatchEvent(new Event("numero-refit")); // the felt re-solves — chips ride their own dial now (ruled 2026-11-03)
  });
  row([scaleLabel, scale, readout]);
  return rows;
}

/** The table pane: the switchable sandbox's controls — game, decks, rules, pen, stakes. Edits stage locally; closing the menu applies the batch at once (ruled 2026-10-30). */
function buildTableSection(list: HTMLDivElement, api: TableMenuApi): (() => void) | undefined {
  const draft: TableConfig = { ...api.get() };
  let dirty = false;
  /** The staged deck law, in words: the Easy to Read override reads out loud, never silent. */
  const deckPhrase = (): string => {
    if (draft.deckMode === "random") return draft.easyToRead ? "a random Easy to Read deck" : "a random deck every shoe";
    return resolveFixedDeck(draft.deckId, draft.easyToRead).entry.name;
  };
  const summary = document.createElement("div");
  summary.id = "numero-fx-table-summary";
  summary.textContent = `Now dealing: ${describeTable(draft)} — dealing ${deckPhrase()}.`;
  summary.setAttribute("aria-live", "polite");
  list.appendChild(summary);

  /** One field staged: the batch applies when the menu closes — one ceremony, once (ruled 2026-10-30). */
  const stage = (): void => {
    dirty = true;
    summary.textContent = `Staged for the next shoe: ${describeTable(draft)} — dealing ${deckPhrase()}.`;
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

  // the card deck: the roster, or random-per-shoe — Easy to Read on lists only the sublist (ruled 2026-11-04)
  const deck = document.createElement("select");
  deck.id = "numero-fx-deck";
  deck.setAttribute("aria-label", "Card deck — applies at the next shoe");
  /** Rebuild the deck options: Easy to Read on narrows the list and rewrites a non-sublist pick, visibly. */
  const syncDeckOptions = (): void => {
    deck.innerHTML = "";
    const random = document.createElement("option");
    random.value = "random";
    random.textContent = "Random — new deck every shoe";
    deck.appendChild(random);
    const list = draft.easyToRead ? etrEntries() : rosterDecks();
    for (const e of list) {
      const o = document.createElement("option");
      o.value = e.id;
      o.textContent = e.menuName;
      deck.appendChild(o);
    }
    // stale ids and non-sublist picks resolve through the same law the felt runs — the menu mirrors it
    if (draft.deckMode === "fixed" && !rosterDecks().some((e) => e.id === draft.deckId)) draft.deckId = "english";
    if (draft.easyToRead && draft.deckMode === "fixed" && !list.some((e) => e.id === draft.deckId)) {
      draft.deckId = (list[0] as RosterEntry).id;
    }
    deck.value = draft.deckMode === "random" ? "random" : draft.deckId;
  };
  syncDeckOptions();
  deck.addEventListener("change", () => {
    if (deck.value === "random") {
      draft.deckMode = "random";
    } else {
      draft.deckMode = "fixed";
      draft.deckId = deck.value;
    }
    stage();
  });
  row("Card deck (next shoe)", deck, "numero-fx-deck");

  const etr = document.createElement("input");
  etr.type = "checkbox";
  etr.id = "numero-fx-etr";
  etr.checked = draft.easyToRead;
  etr.setAttribute("aria-label", "Easy to Read Cards — only large-number decks, applies at the next shoe");
  etr.addEventListener("change", () => {
    draft.easyToRead = etr.checked;
    syncDeckOptions();
    stage();
  });
  row("Easy to Read Cards", etr, "numero-fx-etr");

  const s17 = document.createElement("input");
  s17.type = "checkbox";
  s17.id = "numero-fx-s17";
  s17.checked = draft.s17;
  s17.setAttribute("aria-label", "Dealer stands on soft 17 — applies at the next shoe");
  s17.addEventListener("change", () => { draft.s17 = s17.checked; stage(); });
  row("Dealer stands on soft 17", s17, "numero-fx-s17");

  const payout = document.createElement("input");
  payout.type = "checkbox";
  payout.id = "numero-fx-payout";
  payout.checked = draft.bjPayout === 1.2;
  payout.setAttribute("aria-label", "Naturals pay 6 to 5 — applies at the next shoe");
  payout.addEventListener("change", () => { draft.bjPayout = payout.checked ? 1.2 : 1.5; stage(); });
  const payoutRow = row("Naturals pay 6:5", payout, "numero-fx-payout");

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

  // the side bets (erratum E21): two slots, the bet TYPES staged with the batch — the felt stakes
  // the money (CTRL/ALT+digits press a saved slot onto an ear; ruled 2026-11-06)
  const roster: { id: string; label: string }[] = [
    { id: "", label: "None" },
    ...Object.values(SIDE_BETS).map((d) => ({ id: d.id, label: d.name })),
  ];
  const sideSelect = (slot: "A" | "B"): HTMLSelectElement => {
    const sel = document.createElement("select");
    sel.id = `numero-fx-side-${slot}`;
    for (const r of roster) {
      const o = document.createElement("option");
      o.value = r.id;
      o.textContent = r.label;
      sel.appendChild(o);
    }
    sel.value = (slot === "A" ? draft.sideA : draft.sideB) ?? "";
    sel.setAttribute("aria-label", `Side bet slot ${slot} — the bet it carries at the next shoe`);
    sel.addEventListener("change", () => {
      const v = sel.value as SideBetId | "";
      if (slot === "A") draft.sideA = v === "" ? undefined : (v as SideBetId);
      else draft.sideB = v === "" ? undefined : (v as SideBetId);
      stage();
    });
    return sel;
  };
  row("Side bet A", sideSelect("A"), "numero-fx-side-a");
  row("Side bet B", sideSelect("B"), "numero-fx-side-b");

  // the drop economy's gate (E21): payouts roll for promos — a sandbox settable, default on
  const drops = document.createElement("input");
  drops.type = "checkbox";
  drops.id = "numero-fx-promo-drops";
  drops.checked = draft.promoDrops !== false;
  drops.setAttribute("aria-label", "Promo chip drops — payouts roll for promo chips at the bet's rate");
  drops.addEventListener("change", () => { draft.promoDrops = drops.checked; stage(); });
  row("Promo chip drops", drops, "numero-fx-promo-drops");

  // the game law: the fixed-rule rows live only under Blackjack, the variable Spanish rules only under Spanish 21
  const bjRows = [payoutRow, dasRow, rsaRow, lsRow];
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

