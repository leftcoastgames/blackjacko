# The heat placard bugtest — the per-effect feel-pass ladder

**What this is:** the focused, one-at-a-time bugtest of each heat effect,
ruled part of the 0.5.0 feel pass (issue #20 §2, the operator's
amendment 2026-12-22). The sim evidence (the 2M isolate table) says each
placard is *arithmetically* sound; this ladder says each one is *felt*
correct on the real felt. Nothing here replaces the battery — it is the
human eyeball pass, placard by placard.

**How to hang one:** Options → Debug → *Pick the heat effect to hang* →
select the id → *Hang the picked heat effect now*. The hang is the E24
debug door; the roster's dedupe keeps the law (one placard, never two).
Play a short seeded sitting (`?seed=46` deals soft-ish v seven early;
any seed works) and walk the checklist.

**The per-placard checklist (every row):**

- [ ] the placard hangs and *reads* — art, title, body legible in the pit
- [ ] the transcript names it at the hang (the arrival law)
- [ ] the effect's table delta is live and announced (the rules print, the
      pay tables, the pen bar — whichever the placard touches)
- [ ] a win settles honestly under it; a loss settles honestly under it
- [ ] the placard's special mechanic fires at least once (the row's
      "watch for" below)
- [ ] a session end (walk away / buy-in fail) clears the placard —
      the die-with-the-sitting law

**The roster (12, in the isolate table's order — ΔEV from the 2M battery,
`docs/evidence/heat-random-draw.txt`):**

| # | id | placard | ΔEV | watch for |
|---|----|---------|-----|-----------|
| 1 | `pamphlet` | New Player Orientation Pamphlet | −1.098% | the strategy overlay serves the *basic* chart, not the counter's |
| 2 | `california` | California Rules | −2.491% | the mandatory ante drafts at the hang, is taken at Deal, never stacks (the e2e journey pins this — watch it live) |
| 3 | `renaissance` | The Side Bet Renaissance | +1.752% | the shutter: side bets suspend — the builder's side targets stand down and refuse aloud; the +ΔEV is the side-bet drain gone |
| 4 | `push-22` | Push 22 | −7.094% | the monster: a dealer 22 pushes instead of busts — feel whether −7% lands as cruel-but-fair |
| 5 | `european` | European Rules | −0.011% | no peek: the dealer's hole card plays out on a ten — the "even money?" door stands down |
| 6 | `promotion` | The Promotion | −0.825% | a player blackjack auto-promotes — watch the automatic exchange and its announcement |
| 7 | `half-shoe` | The Half-Shoe | −0.960% | the cut card moves to half penetration — the pen bar should show it |
| 8 | `fresh-setup` | Fresh Setup | −1.449% | the table re-rules between shoes — the rules print re-renders |
| 9 | `mandate` | The Mandate | −0.779% | the flat-lock: staking above the locked amount refuses aloud (E2's law) |
| 10 | `eight-deck` | We're an Eight-Deck House | −0.274% | the shoe rebuilds to eight decks — the ceremony, the count reset, the HUD |
| 11 | `shill` | Company at Third Base | −0.193% | the shill's hand plays at third base — the deal order visibly shifts |
| 12 | `machine` | The Machine | −1.033% | the CSM face: discards recycle mid-sitting — the count HUD's information rot |

**The carried feel verdicts (issue #11's open items, ruled here):**

- [ ] Push 22's magnitude feels right in play (the sim says −7%; the eye says?)
- [ ] the coward paradox stays dissolved (the battery: leaker −0.446% ≈
      counter −0.437% — the tactical leak no longer wins)
- [ ] the Machine as placard #1 of a sitting (pure random draw) feels right
- [ ] the Camouflage uncommon stamp — retired with the persona
      (ruled unrealistic 2026-12-20); confirm no ghost of it remains in
      the roster UI

**Provenance:** the 2026-12-22 0.5.0 session; the numbers are the 2M
deliberate battery (`docs/evidence/heat-random-draw.txt`, seed 7).
