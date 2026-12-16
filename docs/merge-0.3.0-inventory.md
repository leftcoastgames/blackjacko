# docs/merge-0.3.0-inventory.md — the 0.3.0 inventory memo (Phase A)

**Status:** RATIFIED 2026-11-04 — the operator ruled the four ✎ items the
same day; the stamps below carry the answers. Written 2026-11-04 against
main @ `0f52f61` (`v0.2.0`). The scope ruling of 2026-11-04 expanded 0.3.0
into five arcs: the build seam, the credits system, the deck roster, the
soundscape, the studio — sequenced in that order in `docs/current_plan.md`.
Landing 1 (the build seam) is the first port off this memo.

## 1. The soundscape payload — `experimental/blackjack-soundscape/`

A standalone drop-in library: engine MIT, assets licensed per-file. 11 TS
files (~2,988 lines), 144 audio files (228 MB; every file ships ogg + mp3),
`manifest.json` (per-file source/license/loudness, machine-readable) and
`ATTRIBUTION.md` (51 CC0, 14 CC-BY 4.0 — credit required; 7 Mixkit —
in-game use permitted, no standalone redistribution). Built for Phaser
4.x; its README says verified against 4.2.1 (main's exact pin).

| Area | Call | Notes |
|---|---|---|
| `SoundscapeManager.ts` (420) | **port** | the facade: duck bus, profiles, the escalation ladder, autoplay unlock, tab-suspend |
| `MusicChannel.ts` (406) | **port** | shuffled playlist, A/B crossfades, gaps, live swaps |
| `AmbienceBed.ts` (346) | **port** | 2–4 layered crowd loops, drift, ~90s rotation |
| `AmbientEventSpawner.ts` (346) | **port** | per-category random timers, pitch/pan variance, overlap caps, ducking |
| `SoundAdapter.ts` (163) | **port** | the single seam to Phaser's sound API |
| `levels.ts` (385) | **port** | the 4-level escalation ladder — pure data |
| `config.ts` (290) | **port, modified** | `preloadCasinoSoundscape` loads everything at boot — replaced by the lazy-load loader (below) |
| `types.ts` / `util.ts` / `index.ts` | **port** | unchanged roles |
| `SoundscapeDebugPanel.ts` (247) | **port, re-homed** | ruled 2026-11-04: not a floating DOM panel — the capability becomes an Options tab named `soundscape` (shipped): every sound toggleable individually with a play button each (the trimming tool for cutting sounds from the final soundscape), plus a level switcher so all four levels tune separately; soundscape objects only — the synth `src/ui/sfx/` layer keeps its own existing surface |
| `audio/` — level 1 assets | **port** | into `public/audio/`, committed to the repo |
| `audio/` — levels 2–4 assets | **port, committed, web-excluded** | ruled 2026-11-04: all 144 files commit; `npm run dev` serves everything (the tuning pass needs every level), the web demo build prunes `dist/audio` to level 1, the full builds carry all — the operator walks every level through the options tab's level switcher before the tag |
| `manifest.json`, `ATTRIBUTION.md` | **port** | the manifest drives the credits registry and the loader; attribution feeds the credits system |

**Ruled divergences (2026-11-04):**

- **Loading.** The payload's preload-everything is replaced: the engine
  retrofits to lazy-load per level (the active level's playlist, beds,
  and event keys; the rest fetch on `setLevel`). The **web demo ships
  level 1's assets only** — the first feature to discriminate demo from
  full game.
- **Layer split.** The existing synth `src/ui/sfx/` director stays the
  gameplay-feedback voice (deterministic, headless-testable, a11y-wired).
  Sampled audio is atmosphere: music, beds, one-shot flavor. No gameplay
  recipe is replaced by a sample — confirmed by the ruling's line: the
  options `soundscape` tab covers new soundscape objects only; the synth
  layer stands.
- **Placement.** The engine lands at `src/ui/soundscape/` — presentation
  edge, Phaser allowed there, core purity untouched.
- **Conformance.** Every ported file gets the 3-line module header and
  function one-liners (the docstring law), `.ts` import extensions, and
  passes the a11y-lint where it renders DOM.
- **Boot.** Level 1 ("The Quiet Card Room" — single deck, S17, 3:2)
  matches `COREYS_DEFAULT` exactly; the felt boots at level 1 and the
  audio unlock unifies with the existing first-gesture sfx wake
  (`feltscene.ts`'s pointer/key `wake`). Ladder→rules wiring is deferred
  to the 0.4.0 levels merge; the ladder stays demoable from the debug
  menu.

## 2. The studio payload — `experimental/numero-0.2.0-studio/`

A full fork on a stale base — Phaser 3.90 / TS 5.7 / Vite 6 / Vitest 2 /
jsdom 25, against main's 4.2.1 / 7 / 8 / 5 / 27. **The fork's `src/ui/`,
`src/core/`, `src/sim/`, `e2e/`, and `package.json` are cut wholesale**:
main is strictly ahead (the a11y shell, the chip rack, the mobile law,
Phaser 4). Port the studio, not the fork. The studio feature itself is
~1,371 lines (7 modules + the dry-run script), plus 3 test files
(36 tests), plus four small engine deltas — diffed precisely against
main @ `0f52f61`:

| Area | Call | Notes |
|---|---|---|
| `src/studio/take.ts` (69) | **port** | the take format types |
| `src/studio/takes.ts` (151) | **port** | the five demo takes (pure data) |
| `src/studio/compile.ts` (392) | **port** | compile-time validation against the live ruleset |
| `src/studio/scripted-shoe.ts` (180) | **port** | `ScriptedShoe` + the per-hand count restage |
| `src/studio/director.ts` (223) | **port** | the studio director, `?studio=1` mounting, the console API |
| `src/studio/cue-bar.ts` (88) | **port, modified** | re-framed onto main's dialog law (anchored to the felt's bottom-left, tops below the utility bar, mobile-safe); stays `aria-hidden` — a visual teleprompter, the SR layer already speaks the game |
| `src/studio/dry-run.ts` (215) + `scripts/dry-run-take.ts` (53) | **port, modified** | runs on plain `node` (type stripping) per house style, not vite-node |
| `tests/studio-{compile,shoe,takes}.test.ts` | **port** | 36 tests onto Vitest 5 |
| `results/replay-verdicts.txt` | **note** | the payload's own battery proof; superseded by a fresh main run at landing |

**The engine deltas:**

1. **`src/core/shoe.ts` — the widening only.** `pos`, `ruleset`,
   `deadCards` widen `private` → `protected` (3 lines, no behavior
   change) so `ScriptedShoe` can subclass. The payload's Shoe is
   otherwise *older* than main's — see the correction below.
2. **`src/core/resolver.ts` — one line.** The post-double re-prompt emits
   its `decision` event (`emit({ kind: 'decision', line: idx, action:
   post })`) so a redouble/rescue is spoken like every other action —
   the a11y layer, captions, the dry-run, and the cue bar all hear it.
3. **`src/ui/round/driver.ts` — the hook, minus the payload's count
   move.** `onShoePrepared?: (shoe) => void` joins the driver deps,
   invoked in `runCutCeremony` after `shuffle()` + `cut()`, before the
   burn. The payload's own `updateCounts` placement (pre-burn) is
   **rejected** — main's 2026-11-02 ruling stands (the shoe's truth lands
   at the ceremony's close, after the burn).
4. **`src/scenes/feltscene.ts` — the wiring.** `createStudio()` runs
   first (a take's table override and speed land before any readout or
   ruleset derives); `makeShoe` builds a `ScriptedShoe` when a take
   rides; the take's count applies in `onShoePrepared` — the take wins
   over the table's `startTc` (replaces, never stacks), with
   `forceTcExcluding` keeping the take's pinned cards out of the removal
   walk; `window.__numero.studio` slots into main's existing namespace;
   the cue bar mounts only while a take is live. A bad `?take=` must not
   brick the felt — boot studioless and say why (the payload's own law).

**The correction the diff surfaced:** STUDIO.md presents `onShoePrepared`
as also fixing a regular-game bug — the ceremony's shuffle wiping a
`makeShoe`-applied forced count. **That bug does not exist in main**: the
post-fork S12 ruling added `forcedRemovals` to `Shoe`, and `shuffle()`
re-sees them (`src/core/shoe.ts` line 54), so main's makeShoe placement
already survives the ceremony. The hook still ports — as the studio's
mount point, not as a bug fix — and the felt's `startTc` application stays
where it works today unless the port gives a reason to move it.

**Port order** (one concern per landing; `npm run check` and the seeded
replays green each time — this is exactly the UI–core desync class the
replay tests exist for): shoe widening → resolver event line → driver
hook → felt wiring + studio modules → dry-run script → the 36 tests.

## 3. The deck roster — `card-images/`

**The packs** (license trail in `card-images/license_reference.txt`):

| Pack | Contents | License | Port shape |
|---|---|---|---|
| `kenney/` | `playingCards.svg` (vector sheet) + backs; 6 tilemap PNGs — small/medium/large, plain + packed (small packed is 224×96, 4-bit) | CC0 | **cardsSmall pilots** — ruled 2026-11-04: the pixel aesthetic is IN as an option, handled properly by the graphics system — clean pixels (nearest-neighbor, never smoothed) scaled up to card size, playing the same squash/stretch and placement animations as vector art; B3 plans the pixel deck mode around this law |
| `openclipartvectors/` | 3 full-deck SVG sheets | Pixabay (credit appreciated, not required — credited anyway) | slice |
| `wikimediaimages/` | 2 full-deck SVG sheets (the English deck's origin pack; the sheet is a 5109×2883 Inkscape file with per-card groups) | Pixabay | slice |
| `tjfree-card-7031432.svg` | 1 full-deck sheet | Pixabay | slice |

**Tooling.** `scripts/build-deck.ts` is English-specific today: it
validates *pre-separated* files, moves them into
`public/assets/decks/<id>/`, and emits the runtime manifest (the source
folder is consumed on success — the English individuals are gone, so the
new pipeline must not eat the packs it slices). It generalizes to
per-pack slicers; **Inkscape CLI and ImageMagick are installed**, so SVG
sheets slice by object id or region export, and tilemaps frame directly.
`DeckManifest` grows an `easyToRead: boolean` (the large-number sublist
flag) beside `id`/`name`/`credit`/`aspect`/`faces`/`backs`. The operator's
Inkscape large-text variants land as made — the roster is data, they
absorb without rework.

**The surface.** The table settings tab (`src/ui/debug/menu.ts` — already
tabbed) grows: the deck selector (any ported deck), **randomize every
shoe**, and **Easy to Read Cards** (default off) — when on, the
randomizer draws only from the `easyToRead` sublist. Deck choice persists
with the table config (`blackjacko.table` in localStorage). The felt
already mounts decks through `deckFromManifest` (`src/ui/decks/deck.ts`) —
per-property decks were designed for; this is that door opening.

**Credits.** Each deck's `DeckCredit` (name/author/license/source — the
four-line law, already in the contract) fires through the credits system
on the shoe's first card.

## 4. The credits system — spec sheet

- **The registry.** Every non-generated asset registers: id, kind
  (`deck` / `song` / `sound` / `asset`), the four credit lines, and its
  trigger. Generated assets are excluded by definition (the procedural
  wood, the synth sfx recipes, generated chip art). Everything sourced is
  credited **even where its license doesn't require it** — the Pixabay
  packs, the Mixkit sounds; the CC-BY songs are where the system is
  legally load-bearing.
- **The triggers.** Deck credit on a shoe's first card; song credit when
  a song starts; sound credit on a sound's first play.
- **The collision law (verbatim ruling).** If multiple credits hit at
  once, only the first shows and the second is **not logged** — it shows
  the next time that credit's trigger fires.
- **The tracking.** Per-save seen-log — localStorage until the 0.4.0 save
  ruling lands; migrates then.
- **The display.** The lower-third credit (spec E9; currently show-once at
  boot via `domshell.ts`) scales to about a deck-of-cards height; credits
  queue through it under the collision law.
- **Ruled 2026-11-04.** No browsable credits surface this merge — the
  registry + lower-third only; a credits browser is deferred until the
  title menu lands. (The static CREDITS page remains required at the 1.0.0
  ship gate regardless.)

## 5. The landing order and gates

1. Build seam (vite modes, deploy split) → 2. credits core → 3. deck
   roster (cardsSmall pilot first) → 4. soundscape → 5. studio → close.
2. Every landing: `npm run check` green (typecheck, vitest, docstring
   audit, a11y-lint); core purity (`grep -rni phaser src/core/ src/sim/`
   returns nothing); the seeded-replay tests green on any core touch; the
   e2e tier before the tag; the hand-run list one era back at the close.
3. Before the tag: the operator's fine-toothed-comb pass over the whole
   soundscape — every level heard through the options tab's switcher,
   every sound auditioned and trimmed (ruled 2026-11-04).
4. Close 0.3.0: version bump → `v0.3.0` → `npm run deploy` → the dev_log
   addendum → `current_plan.md` rewritten for 0.4.0 → payload retirement
   per the Addendum-75 precedent.
