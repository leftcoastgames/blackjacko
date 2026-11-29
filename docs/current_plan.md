# docs/current_plan.md — the active cycle: the merge campaign

**Status:** active. **0.4.0 THE SIDE BET ROSTER AND THE LEVELS
FINALIZATION is closed** — tagged `v0.4.0` (deployed to bj21.dunaway.io,
verify 200, 2026-11-21), repo version field at 0.4.0. The merge pattern
continues (ruled 2026-11-02, `docs/instructions.md` §1a): feature work is
automated outside the repo by autonomous agents, staged as payloads under
`experimental/` (git-ignored, never committed), and merged into main
**one update at a time** — each major feature merge earning a version
number and a tag. `docs/ROADMAP.md` is retained as the guide (intent,
exit-test thinking, the long ladder); it no longer sequences the future.

**The next merge: 0.5.0 — the meta patch.** The promo chips help the
player; the **E20 heat overhaul** harms the player. **The complete-game
gate: the game must feel like a complete game — everything after is
polish.** The design is pending — the heat-effect roster, the mitigation
mechanics, and the stacking order are ruled by the operator as the merge
begins. No payload is staged yet; when one lands under `experimental/`,
the ritual's first law applies: read its `MERGE_NOTES.md` before
anything ports. Standing with it (ruled 2026-11-21): **the money-math
battery is deferred permanently** — rarity stays feel-based per
`docs/coreys-ruminations.md`; the Addendum-142 retraction stands final;
no battery gates a merge.

## The ladder (authoritative)

| Version | The merge | Payload(s) staged in `experimental/` |
| --- | --- | --- |
| **0.2.0** | the a11y overhaul — **CLOSED** | `numero-0.2.0-a11y/` — retired (the Addendum-75 precedent: full absorption proven, every port obligation carried into the dev_log addenda 76–95) |
| **0.3.0** | the soundscape, studio, credits, decks, the demo/full build seam — **CLOSED 2026-11-05** | `blackjack-soundscape/` + `numero-0.2.0-studio/` — absorbed: four escalation levels live, the studio ships behind `?studio=1`, the credits system rides every asset, the deck roster holds nine packs (moon lounge cut from the rotation 2026-11-05), the website level is Corey's Table |
| **0.4.0** | the side bet roster and the levels finalization — **CLOSED 2026-11-21** | `numero-sp21-sidebets/` — absorbed: the roster rides the felt end-to-end (the core's side-wager door and `paytableFor`, the spots and the stakes, the nine VFX, the a11y journeys, the rules window), the levels finalize (the E16 ladder live, the mode machine with the sandbox default, the terminus victory and the pit re-ask law), the sandbox wiring lands (E9's stamp — Corey's Table is the website level's live behavior), and the promo chip campaign rides the cycle (Landings 2–7, the umbrella law, the bet placement workflow — Addenda 122–158) |
| **0.5.0** | **the meta patch** — promo chips help the player; the **E20 heat overhaul** harms the player. **The complete-game gate: the game must feel like a complete game. Everything after is polish.** | design pending — the heat-effect roster and the mitigation mechanics land with the merge, ruled as it begins |
| → **1.0.0** | polish patches — shipped | **target end of 2026 (~1 month)** — a real date; it rules the old "dates: none" law |

## Erratum E20 — the heat overhaul (ratified 2026-11-02)

The spec's S8 backoff design is superseded:

- **Dropped:** the backoff flow entirely — no barring-from-property, no
  BAR-as-lives, no property-select fail state, no COUNTERMEASURE-property
  policy track as separate architecture.
- **Replaced:** every time the heat meter maxes out, a **heat effect stacks
  onto the player** — an escalating series of stacked effects that can
  **softlock a level from being possible** if the player doesn't mitigate
  them effectively.
- **Mitigation is the promo chips' job** — the meta's help-the-player half
  answers the heat effects' harm-the-player half.
- **Retained unless re-ruled:** the PB accrual table (heat only while
  watched), the heat chips (Camouflage, Boring Bob, Team Player), the
  diegetic presentation (no numeric meter).
- **Design-pending:** the heat-effect roster, the mitigation mechanics, the
  stacking order — ruled by the operator as the 0.5.0 merge begins.

## The merge ritual (every payload, every version)

1. **Read the payload's own notes first** (MERGE_NOTES.md / docs inside) —
   the agent's intent, its diff basis, its known edges.
2. **Inventory before porting** — diff the payload against main, list every
   feature area, mark each port / replace / cut; the operator rules the
   divergences (the chips-port precedent, Addendum 47).
3. **Port one concern at a time** — `npm run check` green at every landing;
   core purity holds (`src/core/` and `src/sim/` stay engine-free); the
   docstring audit holds.
4. **Close the version** — version-field bump, the tag (`v0.x.y`), the
   dev_log entry, this file rewritten for the next merge.
5. **Nothing merges, commits, or pushes without an explicit human go.**

## Standing notes

- **E24 landed (2026-11-23): the settle law, the title, and the rulecard
  law.** The placard cooldown (20 rounds, hold-at-cap — measured nil-cost:
  the counters' natural gaps already ran longer), the center-felt placard
  title with four synthesized tier stings, the meter's acting pulse, the
  debug hang door (any effect, the real fire path), and the rulecard law
  (player-facing rules text: terse casino tenor, no em dashes; the rules
  window shows name + `plain` only; "placard" left the player vocabulary).
  The E23 balance gate held 4/4 under the cooldown; the axe trio retired
  (the scans serialize with 30s budgets — green under the full suite).
- **E23 landed (2026-11-23): the heat rebalance is the 0.5.0 opener's
  measured ground.** The ledger law (+2/unit won while watched), re-arm 60,
  the ambient mercy slashed, the blunder cooler capped — and the
  balance-ordering law as a hard gate (`tests/heat-balance.test.ts`, inside
  `npm run check`): the ignoring counter nailed ≥ 90% of up-sittings, the
  tactical leaker under 80% of its rate, the basic tourist below both,
  random measured ungated. The ORDERING verdicts print in every deliberate
  heat run; the 2M evidence is `results/heat-e23-balance.txt`. Open feel
  items carried to the merge: Push 22's magnitude, the coward's paradox
  (always-leak EV now beats the counter's), the Camouflage uncommon stamp,
  placard selection.
- **0.4.0 closed 2026-11-21** — tagged `v0.4.0`, deployed to
  bj21.dunaway.io (verify 200). The gate's evidence: the operator's comb
  pass and the hand-run list one era back (ruled clean 2026-11-21),
  `npm run check` green (669 tests / 50 files, map 102 modules, credits
  0 FAIL), the full e2e matrix 24 passed / 48 declared project skips /
  0 failed. The money-math battery is deferred permanently (rarity is
  feel — `docs/coreys-ruminations.md`; the Addendum-142 retraction stands
  final). The `__numero` census doors stayed their ditching: the e2e
  aims and reads by them — re-home the e2e before any ditch.
- **0.3.0 closed 2026-11-05** — tagged `v0.3.0`, deployed (verify 200).
  Its evidence stands in the dev log: the fine-toothed-comb pass (moon
  lounge cut from the rotation), the e2e matrix 19 passed / 0 failed,
  conservation CONSERVED on seeds 5 and 7, the auto-exchange rewrite, the
  chip bake gate, and the cut card flown with the fan. Its TEMP ditch
  (the diag surface and the session probes, Addenda 119–121) retired dev
  instruments with the evidence filed — the 0.4.0 census doors are
  different: they are the e2e's own instrumentation.
- The 0.1.0 hand-run list (ROADMAP §4) re-runs at every merge — one era
  back, always.
- The soundscape payload is ~229 MB extracted: the engine lazy-loads per
  level, the demo build ships level 1's assets only, and the repo carries
  the full set — `npm run dev` serves every level, the web demo build
  prunes them out, the full builds carry all. The staggered load laws
  (ruled 2026-11-10, Addendum 150) govern the wake: the ambience set plus
  the queue's head; each track ensures itself resident at its own
  spin-up; the boot waits on one deck, not the roster.
- Deck imports are manual (ruled 2026-11-04, Addendum 106): english-style
  separated per-card SVGs plus a hand-written manifest, calibrated by the
  operator's eyes. The roster holds nine decks; lazy deck residency keeps
  memory flat; the untuned vector decks ride the transposed english stack
  pair (0.7/1.15).
- The feature framework (`src/features.ts`, two profiles): `npm run
  build` is the local door (everything rides); `build:website` excludes
  the ladder and trims audio to the website ambience; the Debug tab is
  gated out of the website profile (Addendum 151). Future features join
  the registry one line each. **The studio's website exclusion is still
  an open ruling** — it ships inert behind `?studio=1` in both builds
  until ruled.
- Open items carried: redouble indices (E4's derivation path or a
  sourced table); save storage (the save law ruled 2026-11-10 — promos
  are session state, saved slots persist the amounts, never the
  composition; the storage-mechanism ruling rides the merge that lands a
  real save, and the credits seen-log rides localStorage until then).
