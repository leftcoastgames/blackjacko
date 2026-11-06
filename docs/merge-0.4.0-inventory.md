# docs/merge-0.4.0-inventory.md — the 0.4.0 merge inventory (ratification pending)

**Payload:** `experimental/numero-sp21-sidebets/` — session 2026-10-27, a
whole-tree fork that predates the a11y overhaul, the soundscape, the
studio, the feature framework, and the entire exchange rewrite.
**The diff:** 78 divergent paths. **The method:** the payload's patterns
land re-derived under main's current laws; wholesale file copies are cut
everywhere except the pure core. **Ruled alongside (E21, 2026-11-05):** the
nine-bet roster is final — no progressives; the drop economy is flat (1/20
main-bet payouts, 1/10 side-bet payouts, 1/20 per buy-in chip, no pity);
promos build in-repo and ship in both builds (E6's 12, E6a/E6b laws); TEST
LEVEL ships local-exclusive; the E16 ladder levels become the game's
levels.

## The inventory (by class)

### Ports clean (new files, pure core, the ruled record)

| Payload path | Lands as | Notes |
|---|---|---|
| `src/core/sidebets.ts` | `src/core/sidebets.ts` | the roster, the pure resolvers, `SideBetTally`; core purity holds as-is |
| `docs/sidebets.md` | `docs/sidebets.md` | the ruled record, WoO-pinned, re-derived EVs cited |
| `tests/sidebets.test.ts` (21) | `tests/sidebets.test.ts` | import paths adapt to main |
| `tests/driver-sidebets.test.ts` (4) | `tests/driver-sidebets.test.ts` | re-derived for main's driver (the studio's onShoePrepared mount rides alongside) |
| `scripts/check-sidebet-ev.ts` | `scripts/check-sidebet-ev.ts` | the exact-enumeration EV checker |

### Seam ports (diff-based onto main's evolved files)

| File | The seam | The divergence to thread |
|---|---|---|
| `src/core/resolver.ts` | `RoundEnv` `sideBets`/`sideLedger`; the initial group settles post-peek (Q♥ 1000:1 on dealer natural); the dealer group at completion; the dealer **always completes when a Buster bet rides**; the `sidebet-settled` event | main's resolver carries the studio's post-double decision emit (E8) and the E21-era shapes — the seam threads both |
| `src/core/player.ts` | the side-wager hooks in the player port | main's player port evolved separately |
| `src/sim/scenarios.ts` / `runner.ts` / `cli.ts` | the side-bets battery group (one bet per scenario at its level's ruleset, fresh shoe, per-bet EV verdict) + the CLI columns | main's sim carries `replay.ts` the payload lacks |
| `src/config.ts` | the side-bet roster / level wiring | merged with main's config (CEREMONY, the soundscape refs, the feature framework) |

### Re-derived under main's laws (the payload's code is cut; its patterns port)

| Concern | The payload's shape | Lands under |
|---|---|---|
| The felt spots | `sideBetSpots` on the layout | the E14 quartered grid (the payload's layout predates several E14 rulings) |
| The chip stakes | `onSideBetStake`/`onSideBetSettle` on a pre-exchange board | **the cage law** — fill-then-color, the exchange lock, `safeShape`; the conservation battery extends over side-bet money |
| The render | spots + labels + settle pulses | the ghost-shoe law, the cut-card laws, the fit law |
| The driver | the side-wager door + the pump events (+ the duplicate-`decision` bug fix) | main's driver (the studio's onShoePrepared mount) |
| The debug menu | TABLE → TEST LEVEL (BJ/SP21 toggle, two side-bet slots, stakes) | **TEST LEVEL ships local-exclusive** — the feature registry line `testLevel`, excluded from the website profile; reconciled with main's menu (the soundscape/audio/table tabs stand) |
| The fx | 9 side-bet VFX, tier-gated sounds, the MTD miss | main's fx registry (main holds a `sidebets.ts` stub — diff) |
| The announcements | the side-bet settle lines | the caption/SR regime |
| The felt | the scene integration | main's boot (the soundscape, the credits, the studio) |

### Cut

- The payload's scaffolding (`package.json`, `tsconfig.json`,
  `vite.config.ts`, `vitest.config.ts`, `index.html`, `package-lock.json`)
  — main's stand.
- `public/assets/decks/english/*` placeholders — main's deck roster stands
  (nine packs, manual imports).
- Every whole-tree copy of pre-overhaul UI — re-derived above.
- All meter/Prize-Wheel content — E21 strikes it from the design.

### Known gaps carried

- **Redouble**: the flagged core gap (the SP21 felt = 8D H17, no redouble)
  — unchanged.
- **Buster Spanish tiers**: battery-derived (−6.72% SP), re-tunable via sim.
- **Rarity**: the battery owns it (E6) — the rarity battery is Phase 5
  (promos).
- **The insurance flow**: inspected end-to-end 2026-11-05 and held (five
  timings on the i18 take); the chaos stall resolved probe-side.

## The levels finalization (Phase 4's shape)

The E16 ladder becomes the game's levels, each with its ruled roster
(`docs/sidebets.md`): **Tutorial** — 1D BJ S17 3:2, dealt to completion —
Over 13 / Under 13; **Level 1** — 2D BJ S17 3:2 — Perfect Pairs, Royal
Match; **Level 2** — 6D BJ H17 3:2 — Lucky Ladies, Buster Blackjack;
**Level 3** — 6D BJ CSM H17 6:5 — Lucky Lucky, 21+3; **Bonus** — 8D Spanish
21 H17 — Match the Dealer, Buster Spanish. The soundscape's four escalation
rooms attach (the mapping ruled at the phase). The website level stays
Corey's Table (E9) — its roster recommendation lands with the phase (the
Tutorial pair fits its 1D table). TEST LEVEL rides the local build.

## The promo system (Phase 5's shape)

- **The chassis** (S4 + E6b): 6 at-risk slots; return on win/push, taken on
  loss; the unlimited plain stack; additive stacking, click-order
  resolution; field scope unless line-bound (Airbag, Mulligan); overflow
  auto-declines with the diegetic reminders; the heat pair (Camouflage,
  Tourist) lands inert.
- **The drop economy** (E21): every payout chip rolls at its bet type's
  rate — 1/20 main-bet payouts, 1/10 side-bet payouts; buy-in chips roll
  1/20 each; no pity. The hit = the minted chip is a promo (rarity
  ~70/25/5 rolled).
- **The roster** (E6): Hot Hand, Airbag, Mulligan, Insurance Scam, Perfect
  Prediction, Martingale's Ghost, Push Power, Deep Pen, Peek, Camouflage,
  Psychic, Tourist — the effects per E6a, the laws per E6b.
- **The batteries**: the rarity battery (bespoke chip-aware strategies for
  Hot Hand, Mulligan, Perfect Prediction, Peek/Psychic before any EV is
  trusted), the conservation battery extended over promo money, the
  drop-rate sim.
- **Both builds**: the 12 ride the web demo (the operator's ruling); the
  full roster arrives later from the operator's off-repo branch as a
  full-game-exclusive merge.

## The exit gates (Phase 6)

The hand-run list one era back; `npm run check` green; the full e2e matrix;
the conservation battery CONSERVED; the sidebet battery PASS; the rarity
battery's verdicts filed; the operator's comb pass over the new surfaces;
version → 0.4.0 → tag → deploy → the 0.5.0 plan rewrite.
