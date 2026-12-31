/**
 * The regime matrix — WCAG-EM's accessibility-support baseline made
 * executable: one row per player-facing feature, four regime cells
 * (keyboard, touch, sr, voice) each naming the exact tests that prove it.
 */

export const REGIMES = ["keyboard", "touch", "sr", "voice"] as const;
export type Regime = (typeof REGIMES)[number];

export type Cell =
  | { tests: readonly string[]; note?: string }
  | { na: string };

export interface FeatureRow {
  /** Stable slug — never rename; the walker checks uniqueness. */
  id: string;
  /** The player-facing capability, in plain words. */
  feature: string;
  /** The APX-style player-experience claim: "The player can …" */
  claim: string;
  /** WCAG 2.2 success criteria (and other standards) this row carries. */
  wcag: readonly string[];
  /** One cell per regime — `Record` typing makes a missing column a compile error. */
  cells: Record<Regime, Cell>;
}

export const FEATURE_MATRIX: readonly FeatureRow[] = [
  {
    id: "boot",
    feature: "boot into a known place",
    claim:
      "The player can start the game and learn its name, their bankroll, and what to do next — no sight, no pointer, no mouse required.",
    wcag: ["4.1.3", "1.3.1"],
    cells: {
      keyboard: { tests: ["e2e: golden journey — keyboard"] },
      touch: { tests: ["e2e: golden journey — touch"] },
      sr: {
        tests: [
          "speaks every control bar button with its accessible name",
          "the state panel's headings navigate — Money and Controls are speakable sections",
        ],
      },
      voice: { tests: ["e2e: hands-free — every control is name-addressable (2.5.3)"] },
    },
  },
  {
    id: "cut",
    feature: "the cut ceremony",
    claim:
      "The player can choose the cut position — arrow keys, a tap on the row, or the Standard Cut button — and the cut never seats before the release.",
    wcag: ["2.5.2", "2.1.1", "2.5.1"],
    cells: {
      keyboard: { tests: ["e2e: golden journey — keyboard"] },
      touch: {
        tests: [
          "e2e: the tap-to-cut waits for the release (WCAG 2.5.2, T1)",
          "e2e: golden journey — touch",
        ],
      },
      sr: {
        tests: ["e2e: golden journey — screen-reader structure"],
        note: "asserts the D button's spoken name flips to Standard Cut in cut mode; the position speech rides the transcript assertions of the keyboard and touch journeys",
      },
      voice: { tests: ["e2e: hands-free — every control is name-addressable (2.5.3)"] },
    },
  },
  {
    id: "build-bet",
    feature: "build a wager without dragging",
    claim:
      "Any legal bet can be staged from named buttons alone — no drag, no hover, no gesture — with pool counts and totals spoken into the button names.",
    wcag: ["2.1.1", "2.5.7", "2.5.8"],
    cells: {
      keyboard: { tests: ["e2e: golden journey — keyboard"] },
      touch: { tests: ["e2e: golden journey — touch"] },
      sr: {
        tests: [
          "the wager workflow's buttons speak their names — slots, custom amount, continue, sweep",
          "the workflow commits through the board: amount in, Continue, Done",
        ],
      },
      voice: { tests: ["e2e: hands-free — every control is name-addressable (2.5.3)"] },
    },
  },
  {
    id: "saved-slots",
    feature: "save and bet a slot",
    claim:
      "A built bet can be saved to a named slot and replayed later — digit key, named slot button, or tap; empty slots open the slot builder instead of scolding.",
    wcag: ["2.1.1", "2.5.8", "4.1.2"],
    cells: {
      keyboard: { tests: ["e2e: golden journey — keyboard"] },
      touch: { tests: ["e2e: golden journey — touch"] },
      sr: { tests: ["slot mode saves the typed amount to the named slot, then chains"] },
      voice: { tests: ["e2e: hands-free — every control is name-addressable (2.5.3)"] },
    },
  },
  {
    id: "sidebets",
    feature: "side bets — pick, stake, read",
    claim:
      "A side bet is picked from named controls, staked from a saved slot by modifier keys or staged onto its spot from the builder's buttons or a chip drag, its spot and pay table speak, every settlement — win or loss — is announced, and a pay-table click or the Side Bets button opens the bet's rules — which cards it reads and its ace law.",
    wcag: ["2.1.1", "2.5.8", "4.1.3"],
    cells: {
      keyboard: {
        tests: [
          "e2e: the side-bet journey — stake, settle, conserve",
          "e2e: the side-bet rules window — the pay-table click teaches, the Side Bets button reaches it",
        ],
      },
      touch: { tests: ["e2e: the side bet stakes through the builder's buttons"] },
      sr: {
        tests: [
          "phrases side-bet settlement for speech and captions, never empty",
          "a staked ear's spoken name carries its standing value",
        ],
      },
      voice: { tests: ["e2e: hands-free — every control is name-addressable (2.5.3)"] },
    },
  },
  {
    id: "promos",
    feature: "promo chips — stake, ride, read",
    claim:
      "A held promo chip is listed in the workflow's promo step with its name, tier, and law: it rides the main bet through a named toggle or the felt's drag, every drop and settlement is announced, and promo money obeys the conservation law.",
    wcag: ["2.1.1", "2.5.8", "4.1.3"],
    cells: {
      keyboard: { tests: ["e2e: the promo journey — ride, settle, conserve", "e2e: the standing window — the mulligan never pauses", "e2e: the bet-door rewind — the finished round re-asks", "e2e: the split rewind — the moved card walks back to its lane"] },
      touch: { tests: ["e2e: the promo journey — ride, settle, conserve"] },
      sr: {
        tests: [
          "the promo step's buttons carry the chip's name and tier, with the law beside",
          "phrases promo settlements and drops for speech and captions, never empty",
        ],
      },
      voice: { tests: ["e2e: hands-free — every control is name-addressable (2.5.3)"] },
    },
  },
  {
    id: "rack-tools",
    feature: "the rack's shape — automatic now",
    claim:
      "The cage composes any legal bet automatically — make-change and sort stopped being menu acts when the workflow landed (ruled 2026-11-12); the sweep keeps its named button.",
    wcag: ["2.1.1", "2.5.8"],
    cells: {
      keyboard: { tests: ["e2e: the workflow stakes by name — amount, continue, done"] },
      touch: { tests: ["e2e: golden journey — touch"] },
      sr: { tests: ["the sweep fires through the board from the workflow's foot"] },
      voice: { tests: ["e2e: hands-free — every control is name-addressable (2.5.3)"] },
    },
  },
  {
    id: "play-loop",
    feature: "the play loop — hit, stand, double, split, surrender",
    claim:
      "Every play prompt speaks the hand first, then takes an answer by key or by named button — splits included, and every command always has a button.",
    wcag: ["2.1.1", "4.1.3"],
    cells: {
      keyboard: {
        tests: [
          "e2e: the split journey",
          "the command contract — no command without a button (2.1.1)",
        ],
      },
      touch: { tests: ["e2e: golden journey — touch"] },
      sr: {
        tests: [
          "phrases every RoundEvent kind, non-empty",
          "e2e: golden journey — screen-reader structure",
        ],
      },
      voice: { tests: ["e2e: hands-free — every control is name-addressable (2.5.3)"] },
    },
  },
  {
    id: "insurance",
    feature: "the insurance and even-money question",
    claim:
      "The question itself is spoken — not just 'insurance is offered' — answerable by key or by button, and an unaffordable yes is refused aloud, never a silent no-op.",
    wcag: ["4.1.3", "3.3.1", "2.1.1"],
    cells: {
      keyboard: { tests: ["e2e: the insurance question is spoken and answerable"] },
      touch: { tests: ["e2e: golden journey — touch"] },
      sr: {
        tests: [
          "an unaffordable insurance Y speaks its refusal and never resolves the prompt",
          "insurance without the funds: Yes disabled and its refusal speaks (S7, 3.3.1)",
          "even money renames the Yes pair's spoken name (ruled 2c.6)",
        ],
      },
      voice: { tests: ["e2e: hands-free — every control is name-addressable (2.5.3)"] },
    },
  },
  {
    id: "settle",
    feature: "settle, and the bankroll truth",
    claim:
      "Each hand's result and the round's net are spoken, and the spoken state's bankroll never goes stale against the felt.",
    wcag: ["4.1.3", "4.1.2"],
    cells: {
      keyboard: { tests: ["e2e: golden journey — keyboard"] },
      touch: { tests: ["e2e: golden journey — touch"] },
      sr: { tests: ["speaks the settled outcome with its net"] },
      voice: {
        tests: ["speaks the settled outcome with its net"],
        note: "passive narration — the voice column shares the sr guarantee",
      },
    },
  },
  {
    id: "repeat",
    feature: "repeat the last announcements",
    claim:
      "The last few lines can be re-spoken at any time — the Z key, or the named Repeat button in the corner cluster.",
    wcag: ["2.1.1", "2.5.8"],
    cells: {
      keyboard: { tests: ["e2e: repeat-last re-speaks through the button path"] },
      touch: { tests: ["e2e: golden journey — touch"] },
      sr: { tests: ["Z re-speaks the last lines without re-recording them"] },
      voice: {
        tests: [
          "the Repeat button rides the utility cluster — voice and switch can name it",
          "e2e: hands-free — every control is name-addressable (2.5.3)",
        ],
      },
    },
  },
  {
    id: "book",
    feature: "the strategy Book",
    claim:
      "The Book opens as a true modal — focus trapped, the felt's keys stood down, focus returned on close — by key, or by its named button.",
    wcag: ["2.1.2", "2.4.3", "2.1.4"],
    cells: {
      keyboard: {
        tests: [
          "e2e: the Book opens as a modal and stands the felt's keys down",
          "the book opens as a modal and stands the felt's keys down",
        ],
      },
      touch: { tests: ["e2e: golden journey — touch"] },
      sr: { tests: ["the Book, open: clean"] },
      voice: { tests: ["e2e: hands-free — every control is name-addressable (2.5.3)"] },
    },
  },
  {
    id: "shortcuts-card",
    feature: "the shortcuts card",
    claim:
      "Every key and its button path is discoverable in the game itself — the ? key or the named Shortcuts button.",
    wcag: ["2.1.4"],
    cells: {
      keyboard: { tests: ["e2e: the shortcuts card opens by key and by button"] },
      touch: { tests: ["e2e: golden journey — touch"] },
      sr: { tests: ["the shortcuts card, open: clean"] },
      voice: { tests: ["e2e: hands-free — every control is name-addressable (2.5.3)"] },
    },
  },
  {
    id: "options",
    feature: "options, the single-key turn-off, and persistence",
    claim:
      "Verbosity, speed, captions, haptics, and the single-key turn-off are settable from named controls; settings survive a reload; retired storage keys migrate under the new name.",
    wcag: ["2.1.4", "2.1.1"],
    cells: {
      keyboard: {
        tests: [
          "off: bare letters do nothing, buttons keep commanding",
          "off persists, and the bar's handles() follows",
          "retired blackjacko.* and bjfx.* keys survive as numero.* — once, and the old names die",
        ],
      },
      touch: { tests: ["e2e: golden journey — touch"] },
      sr: { tests: ["e2e: axe scans the live states (wcag 2.x A/AA + 2.2 AA)"] },
      voice: { tests: ["e2e: hands-free — every control is name-addressable (2.5.3)"] },
    },
  },
  {
    id: "retry",
    feature: "session bust — the New Buy-In door",
    claim:
      "Bankruptcy is a door, not a dead end: the retry hands back the $200 buy-in in red chips, resets the accuracy ledger, and keeps the player's saved slots.",
    wcag: ["2.1.1"],
    cells: {
      keyboard: {
        tests: [
          "e2e: the bust retry — the New Buy-In door (C1)",
          "bust: New Buy-In is the only live action — the retry door (C1)",
        ],
      },
      touch: { tests: ["e2e: the bust retry door by touch"] },
      sr: {
        tests: [
          "bust bar (the retry door): clean",
          "bust: New Buy-In is the only live action — the retry door (C1)",
        ],
      },
      voice: { tests: ["e2e: hands-free — every control is name-addressable (2.5.3)"] },
    },
  },
  {
    id: "announcer",
    feature: "the announcer's reliability",
    claim:
      "Every status change reaches the player through paced, alternating live regions — even the same line twice in a row, even a burst, and every event kind has its phrase.",
    wcag: ["4.1.3"],
    cells: {
      keyboard: { tests: ["e2e: golden journey — keyboard"] },
      touch: { tests: ["e2e: golden journey — touch"] },
      sr: {
        tests: [
          "speaks by alternating children — the same line twice still mutates",
          "paces a burst: one line per beat, in order",
          "the command contract — no command without a phrase (spec E8)",
        ],
      },
      voice: {
        tests: ["speaks by alternating children — the same line twice still mutates"],
        note: "passive narration — the voice column shares the sr guarantee",
      },
    },
  },
  {
    id: "state-panel",
    feature: "the spoken state panel",
    claim:
      "Bankroll, table, and controls live in navigable sections a screen reader can jump between — never one stale run-on line.",
    wcag: ["1.3.1", "4.1.2"],
    cells: {
      keyboard: { tests: ["e2e: golden journey — keyboard"] },
      touch: { tests: ["e2e: golden journey — touch"] },
      sr: {
        tests: [
          "the state panel's headings navigate — Money and Controls are speakable sections",
          "renders navigable headings — Money, Table, Controls — never one run-on line",
        ],
      },
      voice: {
        tests: ["the state panel's headings navigate — Money and Controls are speakable sections"],
        note: "passive structure — the voice column shares the sr guarantee",
      },
    },
  },
];
