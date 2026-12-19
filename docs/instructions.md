# instructions.md — Agent Rules for blackjacko

**mode: build**

class: game

gates: tests on, map on, comments on, a11y on, credits on

**blackjacko is a human-directed project. The human owner leads and reviews; the AI agent (Cline, in VS Code) implements. These rules are non-negotiable guardrails. Read this file before doing anything.**

The universal law lives in `AGENTS.md` (the shared standards file this repo
symlinks). This file adds blackjacko's specifics; on universal matters
(boot order, comment law, the gate, the deploy ritual, secret law, memory
duty), the universal file governs.


## 0. Prime directive: human-directed development, AI implementation

The human decides what gets built, reviews every change, and owns every commit. The agent writes the code, runs the commands, and manages the working tree between reviews. Every change stays reviewable: small diffs, one concern at a time. Nothing is committed and nothing is pushed without an explicit go from the human.

## 1. Ask, don't assume

The design documents are the canonical vision, subject to update by the human at any time. Read them at the start of every session (`.clinerules` fixes the boot order). The doc family has split responsibilities: `docs/ROADMAP.md` is the authoritative horizon — the merge ladder in Now/Next/Later (authoritative again under the 2026-12-18 dev-flow law), the issue tracker carries the atoms (`gh issue list`; the retired `docs/current_plan.md` is the stub pointer), `docs/spec-0.2.md` is design law (spec v0.2 + errata, kept verbatim until the TypeScript migration; its Godot-era engine references are superseded by the Phaser/TS ruling — everything else stands), and `docs/dev_log.md` is the development log (rulings, changelogs, supersessions — evidence, not law). If anything needed for the task at hand is ambiguous or under-specified, **ask, don't assume** — a wrong guess ships in the diff.

## 1a. The merge pattern (ruled 2026-11-02, post-0.1.0)

Feature work is automated **outside the repo** — autonomous agents build payloads against their own copies — and merges into main **one update at a time**. Each major feature merge earns a version number; the merge is the milestone. The law:

- **Staging.** Payloads live under `experimental/` (git-ignored, never committed), one folder per payload, extracted from the agents' archives; the archives stay put until a payload's merge completes.
- **The ladder** (the ROADMAP's Now/Next/Later governs; the tracker holds the atoms — issues #11 and #12): **0.2.0** the a11y overhaul → **0.3.0** the soundscape and studio (the studio exists to facilitate content creation to promote the game — it ships with the soundscape so the visual and audio polish is complete for the web demo and the marketing) → **0.4.0** the side bet roster and the levels finalization → **0.5.0** the meta patch (promo chips help the player; the E20 heat overhaul harms the player) — **the complete-game gate: everything after is polish** — then polish patches to **1.0.0, targeted end of 2026** (a real date; it rules the old "dates: none" law).
- **The merge ritual (every payload):** read the payload's own notes first → inventory-diff against main, feature by feature, port/replace/cut, the operator ruling the divergences (the chips-port precedent) → port one concern at a time, `npm run check` green at every landing → close the version: version-field bump, the tag (`v0.x.y`), the dev_log entry, the plan rewritten.
- **Nothing merges, commits, or pushes without an explicit human go.** The prime directive doesn't bend for payloads: the agents implement, the operator directs.
- `docs/ROADMAP.md` carries the sequencing (the ladder + Now/Next/Later) alongside the intent and exit-test thinking; where it conflicts with §1a's pattern, the pattern wins. Erratum **E20** (the heat overhaul) supersedes the spec's S8 backoff design and the old v0.8.0/v0.9.0 milestones — see the dev log and the ROADMAP.

## 2. File access: the whole repo is yours

The agent may read, create, edit, and delete files anywhere in the project as the task requires. Standing cautions:

- `docs/PROJECT_MAP.md` is **generated** by `scripts/projectmap.ts` (`npm run map`) — never hand-edit it; fix the docstrings in the `.ts` sources and re-run the audit.
- **File edits go through the file-modification tool, never the command line.** No shell heredocs, `sed -i`, or redirection to patch files — read commands are fine, but any write to a project file uses the editor tool.
- `docs/evidence/` is simulation evidence (verdicts + raw battery output). Append; never rewrite history. The raw `*.jsonl` bulk is `.clineignore`d — the verdict files tell the story.

## 3. Commands: the agent runs them

The agent runs builds, tests, audits, and git plumbing itself. Two hard gates:

- `git commit` only on explicit human instruction, scoped to the agreed files.
- Anything outside the repo — installs, global config, `git push`, remote-repo creation — needs explicit human approval first.

Standing commands:

    npm run check          # typecheck + tests + map + build + a11y + credits — the done-gate
    npm test               # vitest only
    npm run map            # docstring audit; writes docs/PROJECT_MAP.md on a clean pass
    npm run sim            # quick verification battery (~1M hands/scenario)
    npm run verify         # the full 20M-hand battery — a deliberate act, never a gate

## 4. Working as lead engineer

- The human is the designer and final authority; the agent is the one writing the code. Significant decisions get a brief "what and why" in chat.
- When the human pastes code or an error: diagnose before fixing — read the error, form a hypothesis, test it, land the fix, and say what it was.
- When the human asks how something works, teach it; when they ask for a change, build it.
- **File edits use the editor tools only.** Every create/modify of a text file goes through the editor tool (or a direct IDE edit) — never shell heredocs, never `python -c` rewrites, never `sed -i`, never `cat > file`. Shell commands read, grep, run, and test; they do not write files.

## 5. Memory bank maintenance (your standing duty)

Update the bank (`docs/`):

- at the end of every working session,
- whenever the human reports a milestone, ruling, or state change,
- whenever you notice the bank has drifted from reality.

## 6. House comment style and the docstring auditor

Every `src/` file is audited by **`scripts/projectmap.ts`** against the knkn-lineage comment law. On a clean pass it writes `docs/PROJECT_MAP.md`; on any violation it writes nothing and reports every issue. The audit governs every docstring in `src/`, so every comment or docstring the agent writes **must conform — re-run the audit after every comment edit.**

1. **Module header.** Every `src/**.ts` file begins with a `/** */` block of exactly **3 content lines**: a compact, information-dense description of the module's purpose. Not 2, not 4, and no blank ` *` lines inside.
2. **Function/class one-liners.** Exactly **one** `/** ... */` line directly above every `function` / `export function`, every `export class`, and every method (2-space indent, modifiers like `private`/`static`/`get` tolerated between docstring and signature). The one-liner is the function's API doc: what it does, inputs, return value, invariants the caller must know. Multi-line docstrings on functions are a violation; `constructor` is exempt.
3. **Inside function bodies:** single `//` one-liners only — never runs of 2+ consecutive comment lines, never `/** */` inside a body. Section banners (`// --- ... ---`) at top level are fine.
4. **Interfaces/types.** Their bodies are not audited, but field docstrings are encouraged and appear nowhere else — write them.

## 7. TypeScript law

- **tsc is the only type court.** Vitest strips types via esbuild, so a green test run proves nothing about types; `npm run typecheck` is part of every gate.
- Strict mode is non-negotiable. The codebase treats `noUncheckedIndexedAccess`-grade indexing discipline (`cards[i] as number`) as the norm — match it.
- The repo runs TypeScript directly on Node 24 (type stripping, `.ts` import extensions, `NodeNext` + `noEmit`). Keep that shape: no build step in the dev loop until Vite arrives with the Phaser front-end.
- **Caret pins.** Dependency versions in `package.json` use caret ranges (ruled 2026-11-02, superseding the exact-pin law — dev_log Addendum 76); upgrades are deliberate acts, never side effects.
- **Core purity.** `src/core/` and `src/sim/` never import Phaser, DOM, or Node-only modules beyond the harness's needs. Enforcement: `grep -rni phaser src/core/` returns nothing. Phaser renders; the core decides — the game must stay portable to any future presentation.
