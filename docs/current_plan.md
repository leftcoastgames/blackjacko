# docs/current_plan.md — the active cycle: the merge campaign

**Status:** active. **0.3.0 THE SOUNDSCAPE AND STUDIO is closed** — tagged
`v0.3.0` (deployed to bj21.dunaway.io, verify 200), repo version field at
0.3.0. The merge pattern continues (ruled 2026-11-02,
`docs/instructions.md` §1a): feature work is automated outside the repo by
autonomous agents, staged as payloads under `experimental/` (git-ignored,
never committed), and merged into main **one update at a time** — each
major feature merge earning a version number and a tag.
`docs/ROADMAP.md` is retained as the guide (intent, exit-test thinking, the
long ladder); it no longer sequences the future.

**The next merge: 0.4.0 — the side bet roster and the levels finalization.**
The payload `numero-sp21-sidebets/` (from
`numero-sp21-sidebets-branch.zip`) is staged in `experimental/`. The
ritual's first law: read its `MERGE_NOTES.md` before anything ports. The
scope: the side bet roster ports onto the felt's wager surfaces, and the
escalation levels finalize (the per-level content, the hostility dial, the
level gates). Riding this merge per the E9 stamp: **the sandbox wiring** —
Corey's Table's free-play mode (the practice rules: promo chips on or off,
per-shoe stats, settable shoes and rules, the count visualizer) becomes the
website level's live behavior instead of the default table's shadow.

The inventory memo (diff the payload against main, feature by feature)
awaits the operator's ratification before any porting lands.

## The ladder (authoritative)

| Version | The merge | Payload(s) staged in `experimental/` |
| --- | --- | --- |
| **0.2.0** | the a11y overhaul — **CLOSED** | `numero-0.2.0-a11y/` — retired (the Addendum-75 precedent: full absorption proven, every port obligation carried into the dev_log addenda 76–95) |
| **0.3.0** | the soundscape, studio, credits, decks, the demo/full build seam — **CLOSED 2026-11-05** | `blackjack-soundscape/` + `numero-0.2.0-studio/` — absorbed: four escalation levels live, the studio ships behind `?studio=1`, the credits system rides every asset, the deck roster holds nine packs (moon lounge cut from the rotation 2026-11-05), the website level is Corey's Table |
| **0.4.0** | the side bet roster and the levels finalization | `numero-sp21-sidebets/` (from `numero-sp21-sidebets-branch.zip` — read its `MERGE_NOTES.md` first) |
| **0.5.0** | **the meta patch** — promo chips help the player; the **E20 heat overhaul** harms the player. **The complete-game gate: the game must feel like a complete game. Everything after is polish.** | design pending — the heat-effect roster and the mitigation mechanics land with the merge, ruled as it begins |
| → **1.0.0** | polish patches — shipped | **target end of 2026 (~2 months)** — a real date; it rules the old "dates: none" law |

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

- **0.3.0 closed 2026-11-05** — tagged `v0.3.0`, deployed to bj21.dunaway.io
  (verify 200). The gate's evidence: the operator's fine-toothed-comb pass
  (every level, every sound — moon lounge cut from the rotation by ruling),
  the hand-run list one era back, the full e2e matrix 19 passed / 0 failed,
  the conservation chaos battery CONSERVED on seeds 5 and 7, and the
  insurance flow inspected end-to-end on the i18-top-five take (five answer
  timings, the taken hedge paid at +3). The round's fixes ride the tag: the
  auto-exchange rewrite (the cage's fill-then-color law on every stake, the
  round-end winnings homecoming, the whole-wager funds read, the exchange
  lock's return, `safeShape`'s value law), the chip bake gate (the
  vector/pixel swap's error texture), and the cut card matched to the deck
  and flown with the fan.
- **The TEMP tools are ditched** (ruled 2026-11-05): the `__numero.diag()`
  surface, the pending-prompt getter, board's `debugProbeAt` wedge probe
  and its `__numero.debugAt` door, and the five session probes — their
  evidence filed in the dev log Addenda 119–121. A future stall hunt
  re-adds the instrument per Addendum 120's pattern.
- The 0.1.0 hand-run list (ROADMAP §4) re-runs at every merge — one era
  back, always.
- The old plan's preserved-roadmap copy is retired with this rewrite; the
  full ladder text lives on in `docs/ROADMAP.md`, now the retained guide.
- The soundscape payload is ~229 MB extracted; ruled 2026-11-04: the
  engine lazy-loads per level, the demo build ships level 1's assets only,
  and the repo carries the full set — `npm run dev` serves every level,
  the web demo build prunes them out, the full builds carry all.
- Ruled 2026-11-04 (the memo's ✎ stamps): the credits browser is deferred
  until the title menu; the soundscape's tuning surface is an Options tab
  named `soundscape` — per-sound toggles, a play button each, a level
  switcher for all four levels (soundscape objects only; the synth layer
  stands); the pixel decks render clean — nearest-neighbor pixels scaled
  to card size, animation parity with vector art. Before the tag: the
  operator's fine-toothed-comb pass over every level and every sound.
- Ruled 2026-11-04 (Addendum 106): **deck imports are manual** —
  english-style separated per-card SVGs plus a hand-written manifest,
  calibrated by the operator's eyes. The automated sheet pipeline is
  retired (three laws, three calibration rejections); the OCA packs,
  kenney-vector, atlasnye, and the tjfree back park in `card images/`
  staging; the large-text variants ride the manual path when they land.
  The kenney tiling pipeline stays proven; the roster holds nine decks
  (english + three K Pixel + five manual vector imports), lazy deck
  residency keeps memory flat as manual decks join, and the untuned
  vector decks ride the transposed english stack pair (0.7/1.15 — the
  Debug offsets rig is closed "for now", living in git history).
- Open items carried: full-game packaging for Itch/Steam/Google Play (the
  seam landed with Landing 1 and grew 2026-11-05 into the **feature
  framework**: `src/features.ts` + the two profiles — `npm run build` is the
  **local door** (everything rides), `build:website` excludes the ladder and
  trims audio to the website ambience; **the website level is Corey's Table,
  the full game's sandbox mode, sharing level 1's ambience — not ladder level
  1** (ruled 2026-11-05; the sandbox wiring is 0.4.0's); future features join
  the registry one line each, the website profile by one word — the studio
  joins its excludes when it lands); redouble indices
  (E4's derivation path or a sourced table); save storage (ruled at the
  merge that lands the save — the credits seen-log rides localStorage
  until then).
- **The studio landed 2026-11-05 (arc C closed)**: the three engine deltas
  (Shoe protected widening, the resolver's one-line post-double decision
  emit, the RoundDriver onShoePrepared mount — the payload's startTc
  relocation stays rejected), all seven `src/studio/` modules house-lawed,
  the ?studio=1 mount with the cue bar and the __numero.studio console
  surface, `npm run dry-run` on plain node, and the six studio-take tests
  headless. The studio ships in both builds (gated on ?studio=1 — inert
  without it); it joins the website excludes only if the operator rules it.
- **Remaining before the 0.3.0 tag**: the operator's fine-toothed-comb pass
  (every soundscape level, every sound — the trimming surface is the
  pre-audit toggles), the hand-run list one era back, the E9 amendment stamp
  (the felt-native lower-third law), the full e2e matrix, the version bump →
  `v0.3.0` → deploy → the 0.4.0 plan rewrite.
