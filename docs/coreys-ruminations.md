# Corey's Ruminations on Properly Testing the Promo Chips

*(Pinned 2026-11-12. The thinking behind the next phase of promo testing — recorded so the
rabbit hole stays on the page instead of in the harness. Rarity stays **feel-based**; the math
exists to give baselines, never to set the table.)*

## The two degenerate cases (both real, both guarded)

- **Deep Pen explodes the sim.** The ramps accumulate within a sitting — over 200k+ hands the
  machine's return window grows until the drum starves. The sim therefore carries a definition
  of "session": `SESSION_HANDS = 100` (about an hour at a fast table), and both ramps reset
  there — exactly the felt's sitting boundaries (boot, refresh, level change, table change,
  bust re-buy).
- **The unrideable Scam.** A scam chip minted above half the maximum bet can never fit a hedge,
  and a held chip that can never ride has no rider value. Until the **fusion machinery** (chip
  rerolls) exists, the sim plays such a chip as a normal staked chip — its stake-mode scenario
  remains the honest measurement (`promo-scam-rider-oversized` demonstrates the zero). On the
  felt there is no dead chip: manual staking works regardless of fit.

## The not-math-expressible list (sim-only, with reasons)

- **Deep Pen** — cross-shoe accumulation; the math battery enumerates hands, not shoes.
- **Martingale's Ghost** — cross-hand state (the post-loss trigger).
- **The drop economy** — the meta (rates, the cap, minting); not a per-hand quantity.
- **The heat pair (Camouflage / Tourist)** — table-longevity economics. The heat model now
  exists (E22, rebalanced by E23): the dials reset at the session boundary too
  (ruled 2026-11-12), and the measured chip worth rides `results/heat-e23-balance.txt`
  (Camouflage cut 2M-hand fires 24,807 → 11,538 — a feel call on its uncommon stamp).

## The mathematical battery (pinned, not built)

Composition-conditioned exact enumeration as the baseline generator: at a wide range of true
counts, take the conditioned shoe composition, enumerate every player two-card holding × dealer
up × the next ~10 cards' distribution, apply the chip's transform (Mulligan's first-pause rehit
with strategy deviations as applicable, Peek's known-hole deviations, Psychic's known-top
vetoes, Perfect Prediction's forced ten, Airbag / Scam / Push Power as paytable algebra), and
integrate the dealer outcome distribution into win/loss/push rates and EV per chip per count.
These numbers are **baselines only** — the rarity table's final placement is feel, and the
battery's biggest open question (whether to always take a Scam insurance or save the chip
below some EV) is itself answerable only with the drop rates, the offer frequency, and the
rack cap in play — i.e., partially the sim's job.

## Strategy ruminations (the future promo-play strategies for the big-sim phase)

- **Peek** — real hole-carding charts exist; the simplified "Big Pat / Little Pat" system from
  *Million Dollar Blackjack* (p. 206 complete, p. 219 simplified — Sonny's summary on a
  blackjack forum): Big Pat = hard 17–20, 11, A6–A9; Little Pat = hard 7–10, AA, A2; Big
  Stiff = hard 12–16; Little Stiff = hard 4–6, A3–A5. Player: hit Big Pat to hard 17 / soft
  18 (soft 19 vs 9/10-up), no doubles or splits; Little Pat to 17, split A,A and 8,8, double
  10/11; Big Stiff to 12, split and double everything; Little Stiff plays as if the dealer
  shows five.
- **Psychic** — next-carding: draw when the known card moves the hand toward 21; double when
  it takes the player over dealer-up + 10. Real next-card tables may exist — worth a search.
- **Perfect Prediction** — hole-carding with a forced ten: the same charts, a limited
  possibility space.
- **Airbag / Push Power** — deeper than paytable algebra: the reduced cost of loss (or the
  paid push) may flip **borderline basic-strategy decisions** (e.g. a double that becomes
  +EV under a cheaper loss). Needs per-hand win/loss/push/EV math — found or derived in the
  battery pass.
- **Insurance Scam** — pure arithmetic at the offer, except the take-or-save question (is the
  chip better spent at a marginal hedge or held for a better one?), which needs the whole
  battery: drop rate × offer frequency × the rack cap.

## The self-check that pinned this doc

This is the exact rabbit hole the operator declined when the hyper-specific BS/I18/F4 tables
were axed in favor of the shoe table + deck-based insurance. The plan of record: close the
harness gaps (the mulligan/side-bet window, Ghost's outcome arming, Deep Pen + CSM in the
runner, the Scam rider, the rate pins), write this doc, and let the big-sim phase — promo
**play strategies** at scale — ride on top. Rarity by feel. Baselines by math.

---

**Rework note (2026-12-23):** the mulligan's transform above — the first-pause rehit with
strategy deviations — is **superseded** by the standing-window rewind: the chip now rewinds
the round to the last mulligan-enabled decision (full information erasure, the table and
the chips turn back), not a card-rehit at a pause. The enumeration baseline re-measures
under the rewind model when the battery next runs; rarity placement stays feel until then.
