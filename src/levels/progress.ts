/**
 * The campaign's progression state: the felt's current level, the unlocked
 * set, and the current level's shoe count — persisted between sessions, the
 * win gates (erratum E16) decided here, never on the felt.
 */
import { LEVELS, LEVEL_ORDER, type LevelId } from "./levels.ts";

const KEY = "numero.progress";

/** The persisted shape: the level the felt boots, what's opened, the shoes played at this level. */
export interface ProgressState {
  level: LevelId;
  unlocked: LevelId[];
  shoes: number;
  /** The Bonus beaten — the terminus victory, carried by every later transition (ruled 2026-11-14). */
  won?: boolean;
}

/** The fresh felt: Corey's sandbox — the campaign starts when the player jumps into a level from the door (ruled 2026-11-06). */
export function initial(): ProgressState {
  return { level: "sandbox", unlocked: ["sandbox", "tutorial"], shoes: 0 };
}

/** Load the persisted progression — absent or malformed, the fresh campaign stands (storage is a nicety). */
export function load(): ProgressState {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw === null) return initial();
    const parsed = JSON.parse(raw) as Partial<ProgressState>;
    const known = (id: string | undefined): id is LevelId => typeof id === "string" && id in LEVELS;
    if (!known(parsed.level)) return initial();
    const unlocked = Array.isArray(parsed.unlocked) ? parsed.unlocked.filter(known) : [];
    const level = parsed.level as LevelId;
    if (!unlocked.includes(level)) unlocked.push(level);
    for (const must of ["sandbox", "tutorial"] as const) if (!unlocked.includes(must)) unlocked.push(must);
    const state: ProgressState = {
      level,
      unlocked,
      shoes: typeof parsed.shoes === "number" && parsed.shoes >= 0 ? Math.floor(parsed.shoes) : 0,
    };
    if (parsed.won === true) state.won = true;
    return state;
  } catch {
    return initial();
  }
}

/** Persist the progression — a nicety, never a gate. */
export function save(s: ProgressState): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {
    // storage is a nicety, never a gate
  }
}

/** One full shoe played at the current level — E16's minimum before a level can end. */
export function playedShoe(s: ProgressState): ProgressState {
  return { ...s, shoes: s.shoes + 1 };
}

/** The level's win gate (E16): a full shoe played, and the bankroll is buy-in plus the win threshold. */
export function qualified(s: ProgressState, bankroll: number): boolean {
  const win = LEVELS[s.level].winningsToWin;
  if (win === undefined) return false;
  return s.shoes >= 1 && bankroll >= LEVELS[s.level].buyIn + win;
}

/** Advance to the next campaign level — unlocks it, zeroes the shoe count; the Bonus is the terminus, and a won campaign stays won. */
export function advance(s: ProgressState): ProgressState {
  const idx = LEVEL_ORDER.indexOf(s.level);
  const next = LEVEL_ORDER[idx + 1] ?? s.level;
  const unlocked = s.unlocked.includes(next) ? [...s.unlocked] : [...s.unlocked, next];
  return { ...s, level: next, unlocked, shoes: 0 };
}

/** Jump straight to a level (the testLevel door) — the shoe count resets with the table; the win rides along. */
export function setLevel(s: ProgressState, id: LevelId): ProgressState {
  const unlocked = s.unlocked.includes(id) ? [...s.unlocked] : [...s.unlocked, id];
  return { ...s, level: id, unlocked, shoes: 0 };
}

/** The terminus beaten: the campaign is won, forever after (ruled 2026-11-14). */
export function beaten(s: ProgressState): ProgressState {
  return { ...s, won: true };
}