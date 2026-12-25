# Mulligan Rewind — the standing-window rework

**Status: spec for human review — no code lands until it is approved.**
**Supersedes:** the first-pause interrupt model (spec E6, the 2026-11-10/12 rulings).
**Ruled:** 2026-12-23 (the model and the window's end by the operator).

---

## 1. The complaint

The mulligan chip's offers **interrupt** the game. Five await sites pause play at
every landing — the pre-decision beat after the initial draw, the split-aces
landing, busting hits, busting rehits, and every double-card landing — and each
offer holds the resolver until the player answers. A player who stakes Mulligan
lives a stop-and-go felt. The fix reworks the mechanic into something that never
touches the game's pace: a standing button and a time rewind.

## 2. The new model (ruled 2026-12-23)

The game **never pauses**. The mulligan button lives on the felt; play flows
underneath it at full speed. The button's press rewinds:

- Every player decision where the acting line has a use available cuts a
  **checkpoint** — before the answer is taken. Every enabled decision re-cuts:
  the anchor is always the *latest* mulligan-enabled decision (the initial
  decision, a hit, a double's post-decision, a split's, an insurance prompt, a
  rescue/redouble post — any player decision).
- Pressing the button (or **M**):
  1. consumes one use;
  2. discards **every card dealt since the checkpoint decision** — the player's,
     the dealer's, the revealed hole — seen and counted (the knowledge stays,
     the existing discard law), the shoe pointer **never rewinds**;
  3. un-books everything the window booked — settles, losses, insurance, side
     bets, payouts, sweeps — and, at the bet door, the new hand's placed bets
     (they refund; the pending round cancels, nothing deals);
  4. resumes play **at the checkpoint decision** — the player re-decides with
     fresh shoe cards and may change their choice.

## 3. The window laws

- **Open** at the checkpoint cut; the button shows from that moment.
- The window survives **one** non-enabled player decision — the chip-loss
  survival: the player can rewind the very loss that ate the chip — and closes
  after the **second**.
- No player decisions occur during the dealer's play, the settle, the sweep, or
  the bet door — so the window naturally survives all of them to the **next
  hand's deal**, where it dies (the commit point; the bet-door press is the
  last chance).
- **Uses at cut time** govern: a use reads from the checkpoint's ledger, so a
  lost chip's use still spends — the restore brings the chip back, then the
  press spends one.
- The press during a live decision prompt answers **M**; the press outside one
  (dealer phase, settle animations, bet door) queues the rewind intent, and the
  next gate consumes it.

---

## 4. The engineering core

### 4.1 The checkpoint

A full round-state snapshot cut at the enabled decision, before the answer:
lines (cards, phases, stakes, doubles, nets, staked promos), the dealer cards
**plus the hole's revealed state**, net/atRisk, `mulligansUsed`, the side
wagers and their settle flags (including `preSettled`), the insurance state,
the round-scoped tally counters, the dealt-since card list (the discard
manifest), the checkpoint's line index and prompt state, and the journal
cursor.

### 4.2 The rewind journal

Every **external** booking inside the window appends its inverse entry: the
bankroll/money layer, the side-bet ledger, the session tallies, the promo
shelf (window-minted chips). The rewind drains the journal backwards; the
restore of engine-internal state comes free from the snapshot.

### 4.3 The drop tape

Promo mints inside the window (settle payouts) roll drops — RNG. The rewind
discards those chips; the replay re-mints. The rolls are recorded per
(round, payout site) in a **drop tape**, so the replay mints the *same* chips —
no re-roll scumming by rewinding a bad payout.

### 4.4 The resume

`resolveRound` gains a `resumeFrom(checkpoint)` entry: the deal/initial phases
skip; the player-turn loop enters at the checkpointed line's decision. A
`RewindSignal` thrown from gates — at every decision, the round end, the
bet-door boundary — unwinds the async stack to the player phase's catch, which
restores the snapshot and resumes. The dealer's play and the settle re-run
naturally on fresh shoe cards.

### 4.5 The enabler refactor

The bust/21/made-hand landing blocks are copy-pasted across the hit, M-rehit,
double, and split sites. They consolidate into one `landPlayerCard()` — the
precondition for resume-by-restoration, and a cleanup the codebase wants
regardless.

### 4.6 The UI law

- Button liveness rides **`mulligan-window` events** (open/close + the anchor
  line), not views — the window must speak during the dealer's phase and the
  bet door, where no views flow.
- The discard flight: all window cards fly to the tray; the hole flips back
  down; the discard narration speaks the manifest.
- The chips resync from the restored engine state — un-sweep, un-pay, the
  insurance/bet-door refunds return to the rack.
- The M key stays: it answers M at a live prompt, queues the intent outside
  one. One press, one use.

## 5. The count law

The discards are seen and counted — the count readout **never rewinds**. The
window's cards were exposed at their deals; their knowledge is permanent
(`doMulligan`'s precedent: "already counted at exposure — the tray takes it,
the knowledge stays"). Peek's quantified hole, Psychic's sights, and Hot
Hand's burned lows ride the same law: knowledge taken stays taken; the burn
is a shoe advance. The Shill's pre-draw burn **re-fires** on the checkpoint's
re-deal (the original burn card stays unseen; the re-burn takes the next) —
the shoe drains an extra card per press.

## 6. The EV note

The first-pause enumeration baseline (`docs/coreys-ruminations.md`) is
superseded for the rewind model: the chip's value changes shape — a
decision-rewind with full information erasure, not a card-rehit. Rarity
placement was feel anyway; the battery re-measures when the rework lands.

## 7. The slices (each lands `check`-green)

1. `landPlayerCard` consolidation — behavior-identical refactor.
2. Checkpoint cutting + journal skeleton — cut-only, test-visible, no rewind.
3. The rewind core — gates, restore, discard-all, resume-at-decision;
   headless resolver tests.
4. The external journal + drop tape — settle-spanning rewinds.
5. The window laws + the `mulligan-window`/`rewind` events.
6. Driver + felt UI — the standing button, the discard flights, the un-reveal,
   the chip resync, the queue flush.
7. Canon — `spec-0.2.md` E6 rewrite, the promo `describe` texts, the a11y
   feature matrix, dev_log; e2e — the no-pause law, the mid-settle rewind,
   the bet-door rewind, the chip-loss survival.

*As built (2026-12-23): slice 1 = cut-only checkpoints + the window events;
slice 2 folded the landing consolidation into the `doubledPostDecision` hoist
the resume needed — the mid-flow rewind core landed there (gates, the
`RewindSignal` catch-wrap, the restore, the M interception, the interrupt
pair's retirement). The mid-settle/bet-door resume, the ledger retraction's
driver wiring, and the felt ride the later slices.*

## 7b. The canon consequences (the supersessions)

- **The natural-chase rulings die** (2026-11-10/12): no player decision
  precedes the dealer-blackjack moment (except the insurance anchor on an
  ace up), so a ten-up dealer natural is unrewindable. The pre-decision
  beat's re-made pair — and with it the mulligan-made natural — are gone.
- **The side bets settle on the dealt pair** — the "first-pause re-make"
  settlement law (2026-11-12) is void; the rewind restores whole rounds,
  never re-deals the initial pair.
- **`clampAction`'s refused-M law survives**: a press with the window closed
  stands, as before.
- **The heat stays silent on a resumed round** (slice 3 pin): the pit judged
  the original timeline; the resumed round reports no heat — double-judging
  would inflate the gauge. The felt's `heatReads` stat restore rides slice 4;
  whether the resumed result should re-judge is a slice-5 question.
- **The CSM `reclaim` re-inserts at the dealt prefix's end** — the prefix's
  internal order is not load-bearing; the count is the seen-set
  (pinned 2026-12-23).

## 8. Open rulings for the review

- **The distance reading:** "survives one non-enabled decision, dies at the
  second" is my reconciliation of the two rules given on 2026-12-23 — veto if
  the intent differs.
- **Insurance prompts count** as player decisions (they cut checkpoints when
  enabled) — needed for the refund clause to cover the insurance bet.
- **The bet-door press refunds placed bets** and cancels the pending round —
  nothing deals; the felt steps back to the checkpoint decision of the
  previous hand.

---

*Written 2026-12-23, branch `11-the-0-5-0-meta-merge-the-e20-heat-overha` —
the implementation rides its own feature branch off the spec issue.*
