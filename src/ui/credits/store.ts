/**
 * The credits seen-log's storage — the per-save record of what has already
 * been credited. localStorage today (key `blackjacko.credits`); it migrates
 * into the save when the 0.4.0 save ruling lands.
 */

/** The storage seam: read the seen ids, write them back, clear them on demand. Injected so tests run headless. */
export interface CreditsStore {
  /** The seen ids (order is best-effort, not law). */
  read(): readonly string[];
  /** Replace the seen set. */
  write(ids: readonly string[]): void;
  /** Forget every seen id — the reset-credits door. */
  clear(): void;
}

/** The felt's store: localStorage under `numero.credits`, failure-tolerant (private mode keeps the log in memory only). */
export function localStorageStore(key = "numero.credits"): CreditsStore {
  return {
    read: () => {
      try {
        const raw = localStorage.getItem(key);
        return raw === null ? [] : (JSON.parse(raw) as string[]);
      } catch {
        return [];
      }
    },
    write: (ids) => {
      try {
        localStorage.setItem(key, JSON.stringify([...ids]));
      } catch {
        // storage unavailable — the seen-log just won't survive the session
      }
    },
    clear: () => {
      try {
        localStorage.removeItem(key);
      } catch {
        // storage unavailable — nothing to clear
      }
    },
  };
}
