# Contributing to blackjacko

The fleet contributor guide lives in the standards repo and applies here
unchanged:
[standards/templates/CONTRIBUTING.md](https://github.com/leftcoastgames/standards/blob/main/templates/CONTRIBUTING.md).

Short version: read `docs/instructions.md` first (mode: build —
human-directed, AI-implemented), ride a feature branch, keep
`npm run check` green, use conventional commits, no secrets.

Repo specifics:

- **Stack**: TypeScript on Node 24 (`type: module`, caret-pinned
  dependencies), Phaser 4 front end, vitest + Playwright.
- **The gate**: `npm run check` — typecheck, tests, the docstring audit
  (`npm run map`), the build, the a11y lint, and the credit check.
- **Core purity**: `src/core/` and `src/sim/` never import Phaser, the
  DOM, or Node-only modules (`docs/instructions.md` §7).
- **Merges**: payload work lands one merge at a time under the merge
  pattern (`docs/instructions.md` §1a); the human owns every commit.