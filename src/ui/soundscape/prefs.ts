/**
 * The soundscape tab's persisted prefs — the music and ambience toggles and
 * the per-category switches. localStorage under `numero.soundscape` today;
 * the 0.4.0 save ruling absorbs it with the rest of the numero.* family.
 */

/** The persisted soundscape prefs — absent booleans mean "unset; the engine default holds". */
export interface SoundscapePrefs {
  music?: boolean;
  ambience?: boolean;
  categories?: Record<string, boolean>;
  /** The music master volume 0..1 — absent means the 0.5 default (ruled 2026-11-05). */
  musicVol?: number;
  /** The ambience master volume 0..1 — absent means full. */
  ambVol?: number;
}

/** The storage seam: read the prefs, write them back. Injected so tests run headless. */
export interface PrefsStore {
  read(): SoundscapePrefs;
  write(prefs: SoundscapePrefs): void;
}

/** The felt's store: localStorage under `numero.soundscape`, failure-tolerant (private mode keeps prefs in memory only). */
export function localStoragePrefs(key = "numero.soundscape"): PrefsStore {
  return {
    read: () => {
      try {
        const raw = localStorage.getItem(key);
        return raw === null ? {} : (JSON.parse(raw) as SoundscapePrefs);
      } catch {
        return {};
      }
    },
    write: (prefs) => {
      try {
        localStorage.setItem(key, JSON.stringify(prefs));
      } catch {
        // storage unavailable — the prefs just won't survive the session
      }
    },
  };
}