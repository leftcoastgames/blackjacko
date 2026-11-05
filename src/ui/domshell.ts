/**
 * The DOM bridge — one side of the two-surface layout, and the home of the
 * accessibility registry: zones, the registry, the announcer and captions,
 * and the modal stack whose one law every dialog obeys (APG pattern, 2.1.4).
 */
import type { Rect, TableLayout } from "../layout/table.ts";
import { CAPTIONS, LOWER_THIRD } from "../config.ts";

interface Entry {
  role: string;
  sr: string;
}

const state = {
  announcer: null as HTMLElement | null,
  announcerA: null as HTMLElement | null,
  announcerB: null as HTMLElement | null,
  statePanel: null as HTMLElement | null,
  captions: null as HTMLElement | null,
  probes: null as HTMLElement | null,
  lowerThird: null as HTMLElement | null,
  objects: new Map<string, Entry>(),
  captionTimer: undefined as ReturnType<typeof setTimeout> | undefined,
  /** whether the caption sink prints — the SR announcer always speaks */
  captionsOn: true as boolean,
  /** the paced SR queue: pending lines and their importance, released one per beat */
  queue: [] as { text: string; important: boolean }[],
  /** a line is in its pacer beat — new arrivals coalesce or jump */
  speaking: false,
  pacerTimer: undefined as ReturnType<typeof setTimeout> | undefined,
  /** the SR verbosity: full narrates everything, concise keeps decision-relevant lines */
  verbose: true,
  /** the lower-third's pending hide timeout — a new show cancels it (the director owns the timeline) */
  creditHideTimer: undefined as ReturnType<typeof setTimeout> | undefined,
  /** the state panel's rebuild coalescing — the pending macrotask's timer id, undefined when idle */
  stateTimer: undefined as ReturnType<typeof setTimeout> | undefined,
  /** the dual-region flip: alternating children defeat reader diffing (S6) */
  announceFlip: false,
  /** the last spoken lines — the repeat key's ring (Z / the Repeat button) */
  recent: [] as string[],
};

/** The cumulative spoken transcript — e2e journeys and debugging read it; capped, never a leak. */
const spokenLog: string[] = [];

/** The transcript so far, oldest first. */
export function spokenTranscript(): readonly string[] {
  return spokenLog;
}

/** The pacer's beat length — one spoken line per interval, bursts collapse. */
const PACER_MS = 600;

/** The app's one landmark: every mounted surface lands inside main (axe's region law). */
export function appRoot(): HTMLElement {
  return document.getElementById("numero-app") ?? document.body;
}

/** How many recent lines the repeat key re-speaks. */
const REPEAT_DEPTH = 3;

// --- the storage law: numero.* keys, one-time migration from the retired names ---

/** The caption sink's persistence key — on is the default. */
const CAPTIONS_KEY = "numero.captions";
/** The SR verbosity persistence key — full narration is the default. */
const VERBOSITY_KEY = "numero.verbosity";
/** The game speed persistence key — 1 (max) is the default. */
const SPEED_KEY = "numero.speed";
/** The single-key shortcuts persistence key — on is the default (2.1.4's turn-off exception). */
const SINGLE_KEYS_KEY = "numero.single-keys";
/** The haptic ticks persistence key — on is the default. */
const HAPTICS_KEY = "numero.haptics";

/** The retired storage names and their numero homes — the one-time sweep. */
const STORAGE_MIGRATIONS: readonly (readonly [string, string])[] = [
  ["blackjacko.captions", CAPTIONS_KEY],
  ["blackjacko.verbosity", VERBOSITY_KEY],
  ["blackjacko.speed", SPEED_KEY],
  ["blackjacko.table", "numero.table"],
  ["blackjacko.chips.slots", "numero.chips.slots"],
  ["blackjacko.credits", "numero.credits"],
  ["bjfx.vfx", "numero.vfx"],
  ["bjfx.sfx", "numero.sfx"],
  ["bjfx.sfx.muted", "numero.sfx.muted"],
  ["bjfx.sfx.volume", "numero.sfx.volume"],
  ["bjfx.chips", "numero.chip-prefs"],
];

/** One-time storage migration: blackjacko is retired — saved settings, slots, and tables survive the rename. */
export function migrateStorage(): void {
  try {
    for (const [oldKey, newKey] of STORAGE_MIGRATIONS) {
      const old = localStorage.getItem(oldKey);
      if (old === null) continue;
      if (localStorage.getItem(newKey) === null) localStorage.setItem(newKey, old);
      localStorage.removeItem(oldKey);
    }
  } catch {
    // storage is a nicety — migration is too
  }
}

/** Read a persisted flag whose default is on. */
function flagOn(key: string): boolean {
  try {
    return localStorage.getItem(key) !== "0";
  } catch {
    return true;
  }
}

/** Persist a flag without throwing where storage is absent. */
function setFlag(key: string, on: boolean): void {
  try {
    localStorage.setItem(key, on ? "1" : "0");
  } catch {
    // storage is a nicety, never a gate
  }
}

/** Grab the shell elements and create the captions band; safe to re-call — a re-mount is a fresh shell (tests re-mount freely). */
export function mountDomShell(): void {
  migrateStorage();
  // the fresh-shell law: no pacing, ring, or modal state survives a re-mount
  if (state.pacerTimer) clearTimeout(state.pacerTimer);
  state.queue = [];
  state.speaking = false;
  state.recent = [];
  if (state.stateTimer) clearTimeout(state.stateTimer);
  state.stateTimer = undefined;
  if (modals.length > 0) {
    window.removeEventListener("keydown", onModalKey, true);
    modals.length = 0;
  }
  state.announcer = document.getElementById("sr-announcer");
  state.announcerA = document.getElementById("sr-announcer-a");
  state.announcerB = document.getElementById("sr-announcer-b");
  state.statePanel = document.getElementById("sr-state");
  // the transcript rides on window for the e2e journeys and live debugging — same array, read-only by convention
  (window as unknown as { __numeroSpoken?: readonly string[] }).__numeroSpoken = spokenLog;
  try {
    state.captionsOn = flagOn(CAPTIONS_KEY);
    state.verbose = flagOn(VERBOSITY_KEY);
    singleKeys = flagOn(SINGLE_KEYS_KEY);
    haptics = flagOn(HAPTICS_KEY);
    utilitiesOn = flagOn(UTILITIES_KEY);
    try {
      const rawScale = localStorage.getItem(CARD_SCALE_KEY);
      if (rawScale !== null) {
        const v = Number(rawScale);
        if (Number.isFinite(v) && v > 0) cardScalePref = Math.max(0.5, Math.min(2, v));
      }
      const rawChipScale = localStorage.getItem(CHIP_SCALE_KEY);
      if (rawChipScale !== null) {
        const v = Number(rawChipScale);
        if (Number.isFinite(v) && v > 0) chipScalePref = Math.max(0.5, Math.min(2, v));
      }
    } catch {
      // storage is a nicety — the default stands
    }
    const rawSpeed = localStorage.getItem(SPEED_KEY);
    if (rawSpeed !== null) {
      const v = Number(rawSpeed);
      if (Number.isFinite(v) && v > 0) gameSpeed = Math.min(1, Math.max(0.01, v));
    }
  } catch {
    // storage is a nicety — on is the default
  }
  // the SR utilities: X drops pending narration, Z re-speaks the recent ring
  // (reader utilities, not table commands — they ride above the felt's muting)
  window.addEventListener("keydown", (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT")) return;
    if (!singleKeys) return; // the 2.1.4 turn-off covers every single-key shortcut
    if (e.key === "x" || e.key === "X") flushAnnouncements();
    else if (e.key === "z" || e.key === "Z") repeatAnnouncements();
  });
  if (!state.captions) {
    state.captions = document.createElement("div");
    state.captions.id = "numero-captions";
    state.captions.setAttribute("aria-hidden", "true");
    Object.assign(state.captions.style, {
      position: "fixed",
      left: "50%",
      top: "50%",
      transform: "translate(-50%, -50%)",
      maxWidth: `${CAPTIONS.maxWidthPct * 100}%`,
      background: CAPTIONS.background,
      color: CAPTIONS.color,
      font: "600 16px/1.35 system-ui, sans-serif",
      textAlign: "center",
      padding: "6px 14px",
      borderRadius: "6px",
      display: "none",
      pointerEvents: "none",
      zIndex: "90",
    });
    appRoot().appendChild(state.captions);
  }
}

/** Every named zone of a layout, as a plain map for var/probe iteration. */
function zoneMap(l: TableLayout): Record<string, Rect> {
  return {
    safe: l.safe,
    pit: l.pit,
    discard: l.discard,
    shoe: l.shoe,
    deckExtra: l.deckExtra,
    dealer: l.dealer,
    player: l.player,
    countHud: l.countHud,
    controls: l.controls,
    chipTray: l.chipTray,
  };
}

/** Apply the solved zones to CSS custom properties on the root element. */
export function applyZones(l: TableLayout): void {
  const root = document.documentElement.style;
  root.setProperty("--numero-orientation", l.orientation);
  root.setProperty("--numero-card-w", `${l.metrics.cardW}px`);
  root.setProperty("--numero-card-h", `${l.metrics.cardH}px`);
  root.setProperty("--numero-chip-r", `${l.metrics.chipR}px`);
  for (const [name, r] of Object.entries(zoneMap(l))) {
    root.setProperty(`--numero-${name}-x`, `${r.x}px`);
    root.setProperty(`--numero-${name}-y`, `${r.y}px`);
    root.setProperty(`--numero-${name}-w`, `${r.w}px`);
    root.setProperty(`--numero-${name}-h`, `${r.h}px`);
  }
  l.lineSlots.forEach((s, i) => {
    root.setProperty(`--numero-slot${i + 1}-x`, `${s.x}px`);
    root.setProperty(`--numero-slot${i + 1}-y`, `${s.y}px`);
    root.setProperty(`--numero-slot${i + 1}-w`, `${s.w}px`);
    root.setProperty(`--numero-slot${i + 1}-h`, `${s.h}px`);
  });
  // the captions clear the control bar: their center rides one control band
  // above the player/controls border, so a focused button is never obscured
  // (WCAG 2.4.11 Focus Not Obscured)
  if (state.captions) {
    state.captions.style.left = `${l.captionPoint.x}px`;
    state.captions.style.top = `${Math.max(l.safe.y, l.captionPoint.y - l.controls.h)}px`;
  }
}

/** Print a caption only — an on-screen label that is not a game event (no speech). */
export function caption(text: string): void {
  if (!state.captionsOn) return;
  if (!state.captions) return;
  state.captions.textContent = text;
  state.captions.style.display = "block";
  if (state.captionTimer) clearTimeout(state.captionTimer);
  state.captionTimer = setTimeout(() => {
    if (state.captions) state.captions.style.display = "none";
  }, CAPTIONS.displayMs);
}

/** Turn the caption sink on or off — the SR announcer keeps speaking either way. */
export function setCaptionsEnabled(on: boolean): void {
  state.captionsOn = on;
  if (!on && state.captions) state.captions.style.display = "none";
  if (state.captionTimer) clearTimeout(state.captionTimer);
  setFlag(CAPTIONS_KEY, on);
}

/** Whether the caption sink is printing. */
export function captionsEnabled(): boolean {
  return state.captionsOn;
}

/** Register a game object's SR description; the kit calls this on creation. */
export function registerObject(id: string, role: string, sr: string): void {
  state.objects.set(id, { role, sr });
  scheduleRenderState();
}

/** Drop a game object from the registry. */
export function unregisterObject(id: string): void {
  state.objects.delete(id);
  scheduleRenderState();
}

/** The state panel is a browsed map, not a live region — rebuilds coalesce to the next macrotask, so a burst of registrations costs one rebuild, not one per call (the end-of-hand sweep re-registers dozens at once). */
function scheduleRenderState(): void {
  if (state.stateTimer !== undefined) return;
  state.stateTimer = setTimeout(() => {
    state.stateTimer = undefined;
    renderState();
  }, 0);
}

/** Write one line into the dual live regions — the flip makes every line a fresh mutation. */
function speakToRegions(line: string): void {
  state.announceFlip = !state.announceFlip;
  const active = state.announceFlip ? state.announcerB : state.announcerA;
  const other = state.announceFlip ? state.announcerA : state.announcerB;
  if (other) other.textContent = "";
  if (active) active.textContent = line;
  else if (state.announcer) state.announcer.textContent = line; // pre-HTML fallback
  spokenLog.push(line); // logged when spoken, not when queued — the pacer's release re-enters here once
  if (spokenLog.length > 400) spokenLog.splice(0, spokenLog.length - 400);
}

/** Announce to the SR layer (paced, coalescing, importance-aware) and print the caption immediately. */
export function announce(text: string, opts: { speaker?: string; important?: boolean; record?: boolean } = {}): void {
  if (text.length === 0) return;
  const line = opts.speaker ? `${opts.speaker}: ${text}` : text;
  if (opts.record !== false) {
    state.recent.push(line);
    if (state.recent.length > REPEAT_DEPTH) state.recent.shift();
  }
  if (state.captions && state.captionsOn) {
    state.captions.textContent = line;
    state.captions.style.display = "block";
    if (state.captionTimer) clearTimeout(state.captionTimer);
    state.captionTimer = setTimeout(() => {
      if (state.captions) state.captions.style.display = "none";
    }, CAPTIONS.displayMs);
  }
  if (!state.announcer && !state.announcerA && !state.announcerB) return;
  if (!state.verbose && !opts.important) return; // concise: decision-relevant lines only
  if (state.speaking) {
    // a line is mid-beat: important jumps (dropping pending chatter), chatter coalesces
    if (opts.important) {
      state.queue = state.queue.filter((q) => q.important);
      speakToRegions(line);
    } else {
      const tail = state.queue.length ? state.queue[state.queue.length - 1]! : undefined;
      if (tail && !tail.important) tail.text = line;
      else state.queue.push({ text: line, important: false });
    }
    return;
  }
  speakToRegions(line);
  state.speaking = true;
  armPacer();
}

/** The pace beat: after it fires, the next queued line (if any) speaks. */
function armPacer(): void {
  if (state.pacerTimer) clearTimeout(state.pacerTimer);
  state.pacerTimer = setTimeout(() => {
    state.speaking = false;
    const next = state.queue.shift();
    if (next) announce(next.text, { important: next.important });
  }, PACER_MS);
}

/** The SR flush (the X key): drop everything pending — nothing speaks until the next line arrives. */
export function flushAnnouncements(): void {
  state.queue = [];
  if (state.pacerTimer) clearTimeout(state.pacerTimer);
  state.speaking = false;
}

/** The repeat (the Z key / the Repeat button): re-speak the last few lines — never recorded twice. */
export function repeatAnnouncements(): void {
  if (state.recent.length === 0) return;
  announce(state.recent.join(" "), { important: true, record: false });
}

/** The recent ring's current contents — tests and the help panel read it. */
export function recentAnnouncements(): readonly string[] {
  return state.recent;
}

/** The verbosity persistence: concise keeps only the decision-relevant narration. */
export function setVerbose(full: boolean): void {
  state.verbose = full;
  setFlag(VERBOSITY_KEY, full);
}

/** Whether the SR layer narrates everything (true) or only decision-relevant lines. */
export function isVerbose(): boolean {
  return state.verbose;
}

/** The single-key shortcuts law (2.1.4's turn-off): off stands down every bare-letter shortcut; buttons keep working. */
let singleKeys = true;

/** Whether single-key shortcuts are on. */
export function singleKeysEnabled(): boolean {
  return singleKeys;
}

/** Turn the single-key shortcuts on or off — persisted. */
export function setSingleKeysEnabled(on: boolean): void {
  singleKeys = on;
  setFlag(SINGLE_KEYS_KEY, on);
}

/** The haptic tick dial — touch feedback on chip grabs and drops. */
let haptics = true;

/** Whether haptic ticks are on. */
export function hapticsEnabled(): boolean {
  return haptics;
}

/** Turn haptic ticks on or off — persisted. */
export function setHapticsEnabled(on: boolean): void {
  haptics = on;
  setFlag(HAPTICS_KEY, on);
}

/** One haptic tick — a short buzz where the platform supports it, silence elsewhere. */
export function hapticTick(ms = 12): void {
  if (!haptics) return;
  try {
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") navigator.vibrate(ms);
  } catch {
    // no vibration API — the tick is a nicety
  }
}

/** The game speed's persistence and subscribers — 1 is max, 0.01 is the 1/100 crawl. */
let gameSpeed = 1;
const speedSubs: ((v: number) => void)[] = [];

/** The current game speed multiplier. */
export function getGameSpeed(): number {
  return gameSpeed;
}

/** Set the game speed (clamped 0.01–1), persist it, and tell the felt's clocks. */
export function setGameSpeed(v: number): void {
  gameSpeed = Math.min(1, Math.max(0.01, v));
  try {
    localStorage.setItem(SPEED_KEY, String(gameSpeed));
  } catch {
    // storage is a nicety, never a gate
  }
  for (const fn of speedSubs) fn(gameSpeed);
}

/** Subscribe to game-speed changes; the felt applies them to its clocks. */
export function onGameSpeed(fn: (v: number) => void): void {
  speedSubs.push(fn);
}

// --- the modal stack: one law for every dialog (APG pattern + 2.1.4 scoping) ---

interface ModalEntry {
  el: HTMLElement;
  /** where focus returns on close — captured at open */
  invoker: HTMLElement | null;
  onClose?: () => void;
}

const modals: ModalEntry[] = [];

// --- the utility cluster: the always-addressable corner buttons ---

/** Mount the top-right utility cluster with its Repeat button; Options and Shortcuts join it from their owners. Returns the cluster element. */
export function mountUtilityButtons(): HTMLElement {
  const existing = document.getElementById("numero-utilities");
  if (existing) return existing;
  const style = document.createElement("style");
  style.id = "numero-utilities-style";
  style.textContent = `
#numero-utilities { position: fixed; top: 8px; right: 8px; z-index: 80; display: flex; gap: 6px; }
#numero-utilities button { font: 700 12px monospace; background: #1a1a1a; color: #e8f5ee;
  border: 1px solid #e8f5ee; border-radius: 6px; padding: 6px 10px; cursor: pointer; min-height: 36px;
  touch-action: manipulation; }
#numero-utilities button:hover { background: #14381f; }
#numero-utilities button:focus-visible { outline: 3px solid #ffd700; outline-offset: 2px; }
`;
  document.head.appendChild(style);
  const cluster = document.createElement("div");
  cluster.id = "numero-utilities";
  cluster.setAttribute("role", "group");
  cluster.setAttribute("aria-label", "Utility buttons");
  // the Repeat button — the Z key's button path, always addressable by voice and switch (2.1.4)
  const repeatBtn = document.createElement("button");
  repeatBtn.type = "button";
  repeatBtn.id = "numero-repeat-btn";
  repeatBtn.textContent = "Repeat";
  repeatBtn.setAttribute("aria-label", "Repeat — re-speak the last announcements (Z)");
  repeatBtn.addEventListener("click", () => repeatAnnouncements());
  cluster.appendChild(repeatBtn);
  appRoot().appendChild(cluster);
  syncUtilityBar();
  return cluster;
}

/** The utility cluster, when mounted. */
export function utilityCluster(): HTMLElement | null {
  return document.getElementById("numero-utilities");
}

/** The accessibility/utility bar's persisted visibility option — on is the default (the bar always stands). */
const UTILITIES_KEY = "numero.utilities";
let utilitiesOn = true;

/** The card art's persisted scale — 1 renders the solved layout untouched; the dial lives in the Accessibility tab. */
const CARD_SCALE_KEY = "numero.card-scale";
let cardScalePref = 1;

/** The chip art's persisted scale — independent of the card dial (ruled 2026-11-03); the dial lives in the Accessibility tab. */
const CHIP_SCALE_KEY = "numero.chip-scale";
let chipScalePref = 1;

/** The chip art's scale multiplier (0.5–2, clamped). */
export function chipScale(): number {
  return chipScalePref;
}

/** Set the chip art scale, persist it, and let the felt re-solve on its next resize/flow. */
export function setChipScale(v: number): void {
  chipScalePref = Math.max(0.5, Math.min(2, v));
  try {
    localStorage.setItem(CHIP_SCALE_KEY, String(chipScale));
  } catch {
    // storage is a nicety — the default stands
  }
}

/** The card art's scale multiplier (0.5–2, clamped). */
export function cardScale(): number {
  return cardScalePref;
}

/** Set the card art scale, persist it, and let the felt re-solve on its next resize/flow. */
export function setCardScale(v: number): void {
  cardScalePref = Math.max(0.5, Math.min(2, v));
  try {
    localStorage.setItem(CARD_SCALE_KEY, String(cardScale));
  } catch {
    // storage is a nicety — the default stands
  }
}

/** Whether the accessibility/utility bar shows: with the option on, always; off, only while one of its dialogs stands open. */
export function utilityBarEnabled(): boolean {
  return utilitiesOn;
}

/** Set the bar's visibility option, persist it, and re-sync the cluster (hidden while its dialogs are closed). */
export function setUtilityBarEnabled(on: boolean): void {
  utilitiesOn = on;
  setFlag(UTILITIES_KEY, on);
  syncUtilityBar();
}

/** The felt's standing mute (the options menu's legacy door). */
let feltMuted = false;

/** True when the key landed in a form field, not the felt. */
export function isFormTarget(e: KeyboardEvent): boolean {
  const t = e.target as HTMLElement | null;
  return !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT");
}

/** True when the felt's key listeners must stand down: a dialog is open, the menu mutes, or the key landed in a form field. */
export function feltKeysMuted(e: KeyboardEvent): boolean {
  return feltMuted || modals.length > 0 || isFormTarget(e);
}

/** Flip the menu's mute of the felt's key listeners. */
export function setFeltMuted(m: boolean): void {
  feltMuted = m;
}

/** True while any dialog is open — the felt's single-key scoping (2.1.4). */
export function anyModalOpen(): boolean {
  return modals.length > 0;
}

/** The dialog currently on top, if any. */
export function topModal(): HTMLElement | undefined {
  return modals[modals.length - 1]?.el;
}

/** Every focusable element inside a dialog, in reading order. */
function focusablesOf(el: HTMLElement): HTMLElement[] {
  const nodes = el.querySelectorAll<HTMLElement>("button, [href], input, select, textarea, [tabindex]:not([tabindex='-1'])");
  return [...nodes].filter((n) => {
    if (n.hasAttribute("disabled")) return false;
    if (n.getAttribute("aria-hidden") === "true") return false;
    return true;
  });
}

/** The modal stack's one keyboard law: Escape closes the top dialog, Tab never escapes it. */
function onModalKey(e: KeyboardEvent): void {
  const top = modals[modals.length - 1];
  if (!top) return;
  if (e.key === "Escape") {
    e.preventDefault();
    e.stopPropagation();
    if (top.onClose) top.onClose();
    else closeModal(top.el);
    return;
  }
  if (e.key !== "Tab") return;
  const focusables = focusablesOf(top.el);
  if (focusables.length === 0) {
    e.preventDefault();
    top.el.focus();
    return;
  }
  const first = focusables[0] as HTMLElement;
  const last = focusables[focusables.length - 1] as HTMLElement;
  const active = document.activeElement as HTMLElement | null;
  const inside = !!active && top.el.contains(active);
  if (e.shiftKey) {
    if (!inside || active === first) {
      e.preventDefault();
      last.focus();
    }
  } else {
    if (!inside || active === last) {
      e.preventDefault();
      first.focus();
    }
  }
}

/** The utility-bar dialogs — the four whose reveals ride the bar: Options, Shortcuts, the bet builder, and the Book. */
const UTILITY_DIALOG_IDS = new Set(["numero-fx-panel", "numero-help", "numero-wager", "numero-book"]);

/** True while one of the utility bar's own dialogs sits on the stack — the bar's visibility rides it when the bar option is off. */
function utilityDialogOpen(): boolean {
  return modals.some((m) => UTILITY_DIALOG_IDS.has(m.el.id));
}

/** The visibility law: the option on means always visible; off means visible only while a utility dialog stands open. */
function syncUtilityBar(): void {
  const cluster = document.getElementById("numero-utilities");
  if (!cluster) return;
  cluster.style.display = utilitiesOn || utilityDialogOpen() ? "flex" : "none";
}

/** The dialogs' one framing law: the felt's box, exactly — except the top, which sits 8px below the utility bar when the bar dips into the felt. Window-anchored, so the bar's strip stays clear and clickable under every dialog (ruled 2026-11-03). */
export function frameDialogPanel(panel: HTMLElement, l: TableLayout): void {
  const s = l.safe;
  const bar = document.getElementById("numero-utilities")?.getBoundingClientRect();
  const barBottom = bar && bar.height > 0 ? bar.bottom : 8 + 36; // hidden: the cluster's own top offset + its button height
  const top = Math.max(s.y, barBottom + 8);
  const bottomEdge = window.innerHeight - (s.y + s.h);
  const height = Math.max(120, window.innerHeight - bottomEdge - top);
  panel.style.left = `${s.x}px`;
  panel.style.width = `${s.w}px`;
  panel.style.maxWidth = `${s.w}px`;
  panel.style.height = `${height}px`;
  panel.style.maxHeight = `${height}px`;
  panel.style.bottom = `${bottomEdge}px`;
  panel.style.top = `${top}px`;
  panel.style.right = "auto";
  panel.style.transform = "none";
}

/** Open a dialog the sanctioned way: push the stack (the felt's keys stand down), arm Escape/Tab, remember the invoker; the caller owns aria and initial focus. One dialog at a time — opening a second closes the first (its onClose fires), so the dialogs switch like tabs (ruled 2026-11-03). */
export function openModal(el: HTMLElement, opts: { onClose?: () => void } = {}): void {
  if (modals.some((m) => m.el === el)) return;
  while (modals.length > 0) {
    const top = modals[modals.length - 1];
    if (!top) break;
    if (top.onClose) top.onClose();
    else closeModal(top.el);
  }
  if (modals.length === 0) window.addEventListener("keydown", onModalKey, true);
  modals.push({ el, invoker: document.activeElement as HTMLElement | null, onClose: opts.onClose });
  syncUtilityBar();
}

/** Close a dialog: pop it, restore its invoker's focus, disarm when the stack empties. */
export function closeModal(el: HTMLElement): void {
  const idx = modals.findIndex((m) => m.el === el);
  if (idx < 0) return;
  const [entry] = modals.splice(idx, 1);
  if (modals.length === 0) window.removeEventListener("keydown", onModalKey, true);
  const invoker = entry?.invoker;
  if (invoker && document.contains(invoker)) invoker.focus();
  syncUtilityBar();
}

/** Replace the SR state panel summary text (the legacy one-line door). */
export function setStateSummary(text: string): void {
  if (state.statePanel) state.statePanel.textContent = text;
}

/** (Debug) Draw dashed probe divs for every zone, proving the shared solve. */
export function showProbes(l: TableLayout): void {
  clearProbes();
  state.probes = document.createElement("div");
  state.probes.id = "numero-probes";
  for (const [name, r] of Object.entries(zoneMap(l))) {
    if (r.w <= 0 || r.h <= 0) continue;
    const d = document.createElement("div");
    d.textContent = name;
    Object.assign(d.style, {
      position: "fixed",
      left: `${r.x}px`,
      top: `${r.y}px`,
      width: `${r.w}px`,
      height: `${r.h}px`,
      border: "1px dashed rgba(255,255,255,0.55)",
      color: "rgba(255,255,255,0.75)",
      font: "10px monospace",
      pointerEvents: "none",
      zIndex: "30",
    });
    state.probes.appendChild(d);
  }
  appRoot().appendChild(state.probes);
}

/** Remove the debug probe divs. */
export function clearProbes(): void {
  state.probes?.remove();
  state.probes = null;
}

/** Show one lower-third credit: content, position, fade-in — repeatable per call; the credits director owns the timeline. */
export function showLowerThird(text: string, l: TableLayout): void {
  if (!state.lowerThird) {
    state.lowerThird = document.createElement("div");
    state.lowerThird.id = "numero-lower-third";
    state.lowerThird.setAttribute("aria-hidden", "true"); // the SR state panel carries the credit — the div is sighted flavor
    Object.assign(state.lowerThird.style, {
      position: "fixed",
      display: "flex",
      alignItems: "flex-start",
      justifyContent: "flex-start",
      color: "#f5f0e1",
      font: "italic 600 20px/1.4 Georgia, serif",
      textAlign: "left",
      whiteSpace: "pre-line",
      WebkitTextStroke: "max(1.5px, 0.16em) #000",
      paintOrder: "stroke fill",
      textShadow:
        "-1px -1px 0 #000, 1px -1px 0 #000, -1px 1px 0 #000, 1px 1px 0 #000, -2px 0 0 #000, 2px 0 0 #000, 0 -2px 0 #000, 0 2px 0 #000",
      zIndex: "45",
      opacity: "0",
      transition: `opacity ${LOWER_THIRD.inMs}ms ease`,
      pointerEvents: "none",
    });
    appRoot().appendChild(state.lowerThird);
  }
  // the credit sprouts up from the player zone's bottom-outer corner (spec E14)
  const p = l.player;
  const anchorX = l.axisFlip ? p.x + p.w : p.x;
  Object.assign(state.lowerThird.style, {
    left: l.axisFlip ? "auto" : `${anchorX}px`,
    right: l.axisFlip ? `${window.innerWidth - anchorX}px` : "auto",
    bottom: `${window.innerHeight - (p.y + p.h)}px`,
    maxWidth: `${l.axisFlip ? anchorX - l.safe.x : l.safe.x + l.safe.w - anchorX}px`,
    // the block stands about one deck-of-cards tall (ruled 2026-11-04): four lines of the pre-dial card height
    fontSize: `${Math.max(12, Math.min(40, Math.round(l.metrics.baseCardH * 0.18)))}px`,
  });
  if (state.creditHideTimer !== undefined) {
    clearTimeout(state.creditHideTimer);
    state.creditHideTimer = undefined;
  }
  state.lowerThird.style.transition = `opacity ${LOWER_THIRD.inMs}ms ease`;
  state.lowerThird.style.display = "flex";
  state.lowerThird.textContent = text;
  requestAnimationFrame(reveal);
}

/** The fade-in half of the television credit. */
function reveal(): void {
  if (state.lowerThird) state.lowerThird.style.opacity = "1";
}

/** The fade-out half: after the hold, the credit leaves the screen. */
/** The fade-out half: the director calls it at in+hold; the element leaves after the out fade. */
export function hideLowerThird(): void {
  if (!state.lowerThird) return;
  state.lowerThird.style.transition = `opacity ${LOWER_THIRD.outMs}ms ease`;
  state.lowerThird.style.opacity = "0";
  state.creditHideTimer = setTimeout(() => {
    if (state.lowerThird) state.lowerThird.style.display = "none";
  }, LOWER_THIRD.outMs);
}

/** One registry entry's section — heading navigation for the state panel (S8). */
function sectionOf(id: string, role: string): "Money" | "Controls" | "Table" {
  if (role === "button" || id.startsWith("control")) return "Controls";
  if (/bankroll|bet slot|bet circle|chip|hedge|wager/i.test(id)) return "Money";
  return "Table";
}

/** The section order — money first: it is the decision the player is weighing. */
const SECTION_ORDER: readonly ("Money" | "Controls" | "Table")[] = ["Money", "Table", "Controls"];

/** Re-render the SR state panel from the registry: navigable sections instead of one run-on line (S8) — a browsed map, not live; the announcer owns the changes. */
function renderState(): void {
  const panel = state.statePanel;
  if (!panel) return;
  const sections = new Map<string, { id: string; role: string; sr: string }[]>();
  for (const [id, e] of state.objects) {
    if (e.role === "debug") continue;
    const key = sectionOf(id, e.role);
    const list = sections.get(key) ?? [];
    list.push({ id, role: e.role, sr: e.sr });
    sections.set(key, list);
  }
  panel.textContent = "";
  if (sections.size === 0) {
    panel.textContent = "Table ready.";
    return;
  }
  for (const name of SECTION_ORDER) {
    const entries = sections.get(name);
    if (!entries || entries.length === 0) continue;
    const h = document.createElement("h2");
    h.textContent = name;
    panel.appendChild(h);
    for (const entry of entries) {
      const p = document.createElement("p");
      p.textContent = `${entry.id} (${entry.role}): ${entry.sr}`;
      panel.appendChild(p);
    }
  }
}
