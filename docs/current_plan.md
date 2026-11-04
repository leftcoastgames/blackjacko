# docs/current_plan.md — the active cycle: the merge campaign

**Status:** active. **0.2.0 THE ACCESSIBILITY OVERHAUL is closed** — tagged
`v0.2.0` (the web export; bj21.dunaway.io live), repo version field at
0.2.0. The merge pattern continues (ruled 2026-11-02,
`docs/instructions.md` §1a): feature work is automated outside the repo by
autonomous agents, staged as payloads under `experimental/` (git-ignored,
never committed), and merged into main **one update at a time** — each
major feature merge earning a version number and a tag.
`docs/ROADMAP.md` is retained as the guide (intent, exit-test thinking, the
long ladder); it no longer sequences the future.

**The next merge: 0.3.0 — the soundscape and studio.** Both payloads are
staged and waiting (`blackjack-soundscape/`, `numero-0.2.0-studio/`). The
open rulings at the merge's start: the soundscape's loading strategy (the
old P4 intent: lazy-load + ATTRIBUTION honored) and the studio's role in
the content pipeline.

## The ladder (authoritative)

| Version | The merge | Payload(s) staged in `experimental/` |
| --- | --- | --- |
| **0.2.0** | the a11y overhaul — **CLOSED** | `numero-0.2.0-a11y/` — retired (the Addendum-75 precedent: full absorption proven, every port obligation carried into the dev_log addenda 76–95) |
| **0.3.0** | the soundscape and studio | `blackjack-soundscape/` (the ~229 MB bridge — music, ambience beds, one-shots, the escalation ladder, manifests) + `numero-0.2.0-studio/` (from `numero-0.2.0-studio.tar.gz`). The studio exists to facilitate content creation to promote the game; it ships with the soundscape so the visual and audio polish is complete for the web demo and the marketing. |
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

- The 0.1.0 hand-run list (ROADMAP §4) re-runs at every merge — one era
  back, always.
- The old plan's preserved-roadmap copy is retired with this rewrite; the
  full ladder text lives on in `docs/ROADMAP.md`, now the retained guide.
- The soundscape payload is ~229 MB extracted — it stages under
  `experimental/`; its loading strategy is ruled at the 0.3.0 merge (the
  old P4 intent: lazy-load + ATTRIBUTION honored).
- Open items carried: soundscape loading (ruled at 0.3.0); redouble indices
  (E4's derivation path or a sourced table); save storage (ruled at the
  merge that lands the save).
