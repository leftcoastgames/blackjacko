# decisions.md — blackjacko

Rulings with dates and the why. Append-only; supersessions noted inline.

| Date | Decision | Why |
|:---|:---|:---|
| 2026-12-16 | Adopt the shared LCG standards | one law across every repo; the portfolio goes public |
| 2026-12-16 | Deploy via the shared deploy-lib — a thin `deploy.sh`; `scripts/deploy.ts` retired | the ritual is a library; bespoke deploy code forks the ritual |
| 2026-12-23 | The mulligan's **standing window** replaces the first-pause interrupt (spec E6c; `docs/mulligan-rewind.md`) | the interrupt paused the game at every landing — the window never stops play: checkpoints at the decisions, a press rewinds the round to the last one, and the close waits for the operator's live feel-check |