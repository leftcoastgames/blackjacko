# docs/current_plan.md — the active cycle: 0.1.0 THE FELT, amended — COREY'S

**Status:** active. This file is the working plan for the current cycle;
`docs/ROADMAP.md` remains the ladder authority — and its **full text is
preserved verbatim at the bottom of this file** (Addendum 59's docs duty), so
no feature is ever lost to a milestone amendment.

**Amended 2026-10-29:** the 0.1.0 property is **Corey's Backroom** (replacing
Tony's) — a switchable blackjack / Spanish-21 table: deck counts, dealer
rules, table stakes, RSA, and any two side bets, changeable **between shoes,
mid-flight**, with zero desyncs. The full soundscape, the accuracy referee,
and the accessibility suite ship in this release. Deploy target: **corey's
home lab** (the reachable shape pending). After 0.1.0: the levels,
progression, promo chips, and the heat system (operator's rewrite pending).
**Sp21 redoubling is in scope.** **RSA is on.** Errata **E17, E18, E19
RATIFIED** 2026-10-29. **This ain't Casino Verite** — one chart, one I18,
insurance alone is deck-counted (E19).

## The phases (each lands on `experimental`, merges to main green)

- **P0 — paperwork + branch** (this commit): errata ratified; the roadmap's
  0.1.0 scope amended in place; the full roadmap preserved below;
  `experimental` cut from main and pushed.
- **P1 — the table switcher:** a live TableConfig (game BJ/Sp21 · deck count ·
  S17/H17 · DAS/RSA/LS · min/max stakes), applied at the shoe boundary — the
  cut ceremony is the seam. The felt's furniture refreshes with the rules:
  rule tags, the Book, the count HUD, the bet circles, the felt label.
  Persisted in the options **Table** tab.
- **P2 — side bets:** the Numero port — `sidebets.ts` (the ten-bet E16
  roster), its 21+4 tests, the exact-EV checker, the ruled paytables doc
  (`docs/sidebets.md`). Two-at-a-time enablement; felt spots for the enabled
  pair; settle hooks; inventory-law integration (side stakes are inventory
  money); the referee excludes side-bet hands from correctness scoring.
- **P3 — Sp21 + redoubling:** the Spanish deck variant (48 cards) and the
  count-system swap; rescue on the felt; **redoubling** — a ruleset count,
  view legality, the resolver action loop, the felt's Double button legality,
  and the referee's Sp21 handling.
- **P4 — the soundscape:** the blackjack-soundscape bridge — music, ambience
  beds, one-shots, the escalation ladder — through a `SoundAdapter` to the
  SFX director; music/ambience sliders; lazy loading for the 239 MB payload;
  ATTRIBUTION honored (a credits surface).
- **P5 — lower third v2 + card art:** the marquee becomes repeatable (boot +
  every rules change: "Corey's — Spanish 21, 6 decks, $5–$500"); the deck
  pipeline emits one manifest per staged source (`card images/`: kenney,
  openclipartvectors, wikimediaimages, tjfree + license reference); an art
  picker in the options tab.
- **P6 — the gate:** anchor + wong batteries, the replay law proven across a
  mid-flight rules switch, the 50-hand run (including switches), the
  home-lab deploy, the tag.

## The five goals (ruled 2026-10-22)

1. **Any aspect ratio** — 21:9 through 9:21 (widened 2026-10-22). One banded
   layout serves every aspect (spec E11); nothing letterboxes.
2. **Screen-reader compatible** — all information is mirrored to the DOM (aria-live
   announcer + state panel); the game is playable without the canvas.
3. **Distribution-ready** — Steam / itch / Android stay open doors: static builds
   only, pointer events, safe-area insets, no browser-only APIs without guards.
   Tauri 2 / Capacitor come later; no wrapper work in 0.1.0.
4. **Three input modes, equal citizens** — mouse, keyboard, and touch drive one
   command bus; DOM buttons are the keyboard/SR path, the canvas adds drag and
   direct manipulation.
5. **Sharp feel** — composable animation kit (flip and placement are separate,
   mix-and-match functions); snappy, time-driven tweens; nothing dead on screen.

## Presentation law (ruled 2026-10-22)

- **Adaptive layout from day 1:** one pure zone solver drives both the canvas and
  the DOM overlay. One quartered grid at every aspect (spec E14, ruled
  2026-10-23 — the experiment grid): the margin law frames the table (2.5%
  of the window per edge); dealer top, player bottom, always — band 1:
  discard 1/4 | pit 1/2 | shoe 1/4; band 2: count hud 1/4 | dealer 1/2 |
  deck extra 1/4; band 3 (2/5 height): player 3/4 | chip tray 1/4; band 4:
  the full-width control panel. Fully relational: every element sizes from
  its cell, no pixel minimums; the axis option mirrors the horizontal
  anchors only. The one-size law (E14): cards and buttons share exactly the
  same calculated value — the 5:7 fit inside one button's control-panel
  allocation, height fit vs width share, whichever binds; the split trim is
  the only secondary and the buttons follow it. Six buttons: "B Book" alone
  on the left, the five actions on the right. Bankroll rides the chip
  column's floor; table min/max the pit's floor; captions center on the
  band 3/4 border. Procedural wood is a flow-field density (E14, rewritten
  2026-10-23): grain flows along the long axis and swirls around seeded
  knots, colored per-pixel through an asymmetric annual ramp with fiber,
  figure, knot cores, and baked light — wall-to-wall coverage is
  law-tested. The debug overlay (zones, probes, readout) is flag-off: the
  felt renders as its single shade of green. The margin is 1% per window
  edge (E14 amendment). The shoe row's back is the card box rotated —
  card-sized 1:1, never yielding; the cut card reads 75% down the length.
  The credit floats with a per-letter outline; captions sit on the top
  layer; table rules ride deck extra's floor.
- **Vector-first assets:** cards come from the English-pattern SVG (wikimedia,
  CC0, Loren Osborn) first — per-property decks arrive later through a `Deck`
  interface. Chips, bet circles, side-bet spots, the pen bar, and the cut card
  are drawn logically — never image files.
- **Attribution law:** every deck is credited when it appears on screen — a
  lower-third, television-style credit at the start of play naming the current
  deck. (Licensing ruled commercial-safe: the CC0 and Pixabay regimes both
  cover in-game use — no trademarks, no standalone asset distribution.)
- **Animation law:** a card flip = the back lerps full-width → a single line,
  then the front lerps out the same way; placement = fly from the shoe. Flip
  and placement are independent, composable functions.
- **HUD placement (spec E11/E13):** RC/TC in its band-2 cell, right side. Context
  info in the band-5 panel (min/max bet + bankroll while betting; strategy
  card while playing; the deck credit sprouting from its outer top corner).
  The pen bar is cancelled — the count-true deck/shoe graphic carries a red
  rounded cut card riding the pen mark, shifting one sprite per `group`
  cards of pen change; when exposed it slides out and lands by the dealer
  hand: last hand.
- **Chips:** diegetic circles along the bottom, denomination-sorted, promo area
  reserved (empty until 0.3.0). Click+drag plays them; keyboard selects and
  plays them.
- **Aesthetic law:** vector cards and chips, calculated felt, photographic
  artifacts — the strategy and index cards ship as photographs of the human's
  actual card-counter cards, and Corey's Table's chips as photographs of the
  human's actual custom poker chips (spec E9).
- **Accessibility law (spec E8):** every game object, visual event, and player
  control is SR-complete — enforced per commit by the render kit, the a11y
  lint, and the announcement map. Contrast law: every palette pair clears
  WCAG AA, test-enforced; card backs light or white-outlined. Closed captions
  (CEA-style, bottom-center, speaker labels, bracketed sounds) print every
  announcement, on by default — one string, two sinks.

## The patch cycle (done — the pt history lives in the dev log, Addenda 31–59)

The original pt0–pt7 plan (the seam, the shell, the solver, the deck, the
hand, the money, the counter, the gate) is complete — every pt shipped and
its rulings are recorded in `docs/dev_log.md`. The active plan is the P0–P6
phase list at the top of this file.

## Architecture notes

- **One layout solver, two surfaces:** `src/layout/table.ts` computes the zones;
  the Phaser canvas and the DOM overlay both consume it (CSS variables carry the
  DOM side). One home per coordinate.
- **Command bus:** one vocabulary — `bet/unbet/deal/hit/stand/double/split/
  surrender/insurance/rebet/chip-focus/chip-play`. Drivers = DOM buttons,
  keybinds, canvas pointer. `HumanStrategy` resolves its strategy promises from
  bus commands.
- **Deck pipeline:** the 7.8 MB wikimedia SVG never ships to the browser —
  `extract-deck.ts` emits per-card SVGs plus a generated manifest. Kenney PNGs
  stay in the repo as future per-property decks.
- **Core purity holds:** `src/core/` + `src/sim/` stay engine-free (grep law).
  The front end lives in `src/scenes/` + `src/ui/`.
- **Pins:** phaser 4.2.1 · vite 8.2.2 (knkn precedent, exact).

## Open items for this cycle

- **Deploy target:** home lab ruled — the reachable shape (URL/box) to be
  posted at gate close; the build goes there.
- **Redouble indices:** the Sp21 strategy layer's redouble index play stays a
  documented caveat until sourced (E4's derivation path or a pulled table).
- **Soundscape loading:** stream vs preload for the 239 MB payload — ruled
  during P4.
- **Ladder restructure:** RACK/PROMOS/SIDE-ACTION content folded into this
  cycle; the ladder gets re-cut at the gate by ruling.
- ~~**Deploy target ruling**~~ — ruled: home lab (details pending).
- ~~**Card back source**~~ — decided during pt3 (the English deck's preserved
  backs; Kenney's CC0 backs staged in `card images/kenney`).
- ~~**Keybind map**~~ — superseded by ruling: the digit keys bet the saved
  slots, B opens the Book, the action keys play the hand; arrows+Enter drive
  the cut ceremony.
- ~~**Boot distribution vs saved slots (2026-10-28)**~~ — resolved same day
  by ruling (addendum 42; superseded by the cage exchange — addendum 56).
- ~~**Battery-perf contingency**~~ — never triggered; N/A.


---

# THE FULL ROADMAP — preserved verbatim from docs/ROADMAP.md (at cc6abf7, 2026-10-29)

Preserved by ruling (Addendum 59): no feature is ever lost to a milestone
amendment. The roadmap file remains the authority and carries the 0.1.0
amendment (Corey's, this cycle); this copy is the pre-amendment original that
the working plan reads from.

## §3 The ladder

| Version | Codename            | The question it retires                                         |
|---------|---------------------|------------------------------------------------------------------|
| 0.1.0   | THE FELT            | Can you play a hand of blackjack on screen?                      |
| 0.2.0   | THE RACK            | Do chips, stakes and payouts behave like a casino?               |
| 0.3.0   | THE PROMOS          | Do the chips change how you play — and is the stacking law law?  |
| 0.4.0   | THE SHOE            | Does a run survive a restart mid-shoe, mid-hand?                 |
| 0.5.0   | THE SIDE ACTION     | Do the side bets pay, tempt, and fish for promos?                |
| 0.6.0   | THE POC             | Is Tony's Backroom a game? (spec S11, complete)                  |
| 0.7.0   | THE LADDER          | Do eras, properties and bankrolls form a campaign?               |
| 0.8.0   | THE HEAT            | Does the Pit Boss make counting dangerous?                       |
| 0.9.0   | THE COUNTERMEASURES | Can heat punish without barring? (AC, cm1–3)                     |
| 0.10.0  | THE SPANISH TABLES  | Does the swing thesis play? (Sp21 alternates, era 5+)            |
| 0.11.0  | THE METER & WHEEL   | Do the progressives run the late-game economy?                   |
| 0.12.0  | THE MACHINE         | Does the finale fight back? (CSM, era 7)                         |
| 1.0.0   | THE SHIP            | Is the campaign done, balanced, and shippable?                   |

Dependency chain (nothing starts before its parents pass):

    FELT → RACK → PROMOS → SHOE → SIDE ACTION → POC → LADDER → HEAT → COUNTERMEASURES ─┬→ SPANISH ───────┐
                                                                                       └→ METER & WHEEL ──┴→ MACHINE → SHIP

(SHOE and SIDE ACTION may swap by ruling if save design stalls. The two
branches after COUNTERMEASURES are independent and may interleave — both are
era-5 content; MACHINE consumes both.)

## §4 Gates before any tag

1. `npm run check` exits 0 — typecheck (tsc is the only type court), vitest,
   docstring audit. Non-negotiable at every commit, not just gates.
2. Money math touched? The harness battery runs before the tag: the anchors
   always; the promo-EV / side-bet / meter batteries once those systems exist.
   A tuning number without a battery run behind it does not ship.
3. The hand-run list, at every gate, by hand, five minutes:
   - ☐ The count HUD is the engine's count — the UI never recounts (S3
     knowledge rule).
   - ☐ A seeded UI session replays card-for-card against the headless harness.
   - ☐ Every number on screen has exactly one home in `src/core` (no UI-side
     constants).
   - ☐ Settlement is instant; nothing lags the deal.
   - ☐ The fiction teaches: the overflow line, the reminders, the placards
     read like a casino, not like a tutorial.
   - ☐ One era back: every earlier gate's exit tests still pass.

A failed box blocks the tag. No exceptions, including for corey.

## §5 The milestones

### v0.1.0 — THE FELT
**Question:** Can you play a hand of blackjack on screen?
**Scope:** Phaser scaffold (Vite + strict TS + exact pins; Phaser version
pinned here ✎). One static property — Tony's Backroom (1D, 100% pen, S17,
3:2, DAS, no PB). The full resolver on the felt: bet circle, deal, hit /
stand / double / split / surrender, insurance, peek, settlement, splits to
resplitMax. Count HUD: RC, floored TC, penetration bar with cut-card marker
(S3 display). Static strategy-card overlay for the active ruleset. `?seed=`
URL param drives the shoe deterministically. Bankroll is a bare number —
THE RACK is next.
**Exit tests:** ☐ 50 hands by hand, zero desyncs, no dead buttons ☐ a
fixed-seed UI session matches a headless replay card-for-card ☐ HUD RC/TC
equals the engine's at every step ☐ strict TS holds; `grep -rni phaser
src/core/` returns nothing ☐ deploy target ruled ✎ and this build is
reachable at it.

### v0.2.0 — THE RACK
**Question:** Do chips, stakes and payouts behave like a casino?
**Scope:** the chip rack: plain chips by denomination, unlimited; staking to
the main circle pre-deal and the insurance line on an ace up; payouts in new
house chips, largest-denomination-first (D); win/push returns staked chips,
loss takes them; color up / color down at the cage between hands (plain swaps
free); rebet + quick-stake; table min/max; the fail check (holdings below the
cheapest available table min). No promo rolls yet — payouts land plain.
**Exit tests:** ☐ a 100-hand UI session's ledger matches a seeded headless
replay to the cent ☐ color-up math is net-zero, always ☐ payouts land
largest-denomination-first ☐ you can go broke and the fail check fires with
its diegetic line ☐ table limits bind at stake time, min and max.

### v0.3.0 — THE PROMOS
**Question:** Do the chips change how you play — and is the stacking law law?
**Scope:** PromoEngine per S5/S12: hook dispatch (pre-deal, deal, action,
settlement, rule, info, shoe, heat), click-order resolution, additive deltas
over base, field-vs-line scope. The ruled 12-chip roster (spec erratum E6,
ruled 2026-10-22). Rack: 6 promo slots; staking a promo triggers
it immediately; payouts roll promo odds (1/20); pity at 30, persisted,
resetting on award; overflow auto-declines at 6/6 with the dealer's line; the
two dealer reminders; promo color-up (sacrificed at face value, slot freed).
Rarity assignment is this milestone's battery output: every chip that
changes optimal play gets a bespoke chip-aware strategy before its measured
EV is trusted; S4's ~70/25/5 weights govern drop rates only. Results recorded
in the dev log.
**Exit tests:** ☐ vitest stacking-law table: two Insurance Scam II = 6:1 ·
Scam I + III = 6:1 · two Airbags on one line both eaten · PP-then-PP no-ops ·
click order breaks ties (S5's worked consequences as tests) ☐ Hot Hand
removals update the count (knowledge rule) ☐ pity fires on the 30th chip and
resets on award ☐ overflow auto-declines with the dealer line at 6/6 ☐
harness battery: marginal promo EV per chip, isolated and stacked, at 20M
hands — jackpots allowed, equilibriums not ☐ the B3 ablation re-run through
the TS core; Airbag is still the load-bearing chip.

**Ruled 2026-10-22:** the POC roster is the 12-chip table in spec erratum E6 —
four effect changes vs old S6 (Ghost, Push Power, Deep Pen ramp, Peek), two
new chips (Psychic, Tourist), the S6 and B3 dead weight retired. The chip
laws ride along: chips only work while staked; chips bind to their line
through splits; rarities are assigned by this milestone's battery, not by
decree (heat chips wait for the heat model).

### v0.4.0 — THE SHOE
**Question:** Does a run survive a restart mid-shoe, mid-hand?
**Scope:** S12 MODULE Save as JSON: level, property, rack (plain + 6 promos),
shoe queue + discards + rng state, count rc/seen, pity, per-property state.
Save between stakes; auto-save at hand end. Storage ruled at this gate ✎
(localStorage vs downloadable file). The save file doubles as the dev cheat
console — hand-editable on purpose.
**Exit tests:** ☐ save mid-hand → load → the next 100 dealt cards match a
no-restart seeded run exactly ☐ barred / countermeasure / heat / pity state
survives the round-trip ☐ a corrupt or truncated save refuses gracefully ☐
the save is valid hand-editable JSON.

### v0.5.0 — THE SIDE ACTION
**Question:** Do the side bets pay, tempt, and fish for promos?
**Scope:** the side-bet framework (S7): paytable data model, `resolve_on`,
per-property rosters, promo-odds boosts on wins. The POC trio: **Queen Bee**
and **Break the Bank** (the ubiquitous pair) and **Lucky Thirteen** (the
countable one). Heat camouflage (−10 while watched) arrives with THE HEAT —
noted, not built here.
**Exit tests:** ☐ each paytable's EV matches closed-form math via the harness
(20M hands) ☐ a side-bet win's promo roll genuinely beats the 1/20 main roll —
the temptation is real, measured, not asserted ☐ Lucky Thirteen's countability
is measured: player EV swings with TC in the harness ☐ side-bet stakes bind
to the felt cleanly (stake, resolve, settle on one screen).

### v0.6.0 — THE POC
**Question:** Is Tony's Backroom a game? (spec S11, complete)
**Scope:** the polish pass to the "Microsoft Solitaire" ceiling: CC0 card
set, green felt, white bet circles, The Riviera Room placeholder logo (SVG),
text tooltips, tier-ringed chips; the dealer's tutorial beats; a session-
stats screen. No PB, no properties screen, no wheel, no Sp21 — that's the
ceiling, honored on purpose. **Prerequisite:** the assets + licensing plan
exists (✎ due before this gate) — CC0 set chosen, `licenses/` seeded with
source-tagged filenames, attribution recorded (knkn convention).
**Exit tests:** ☐ the S11 scope list checked off item by item, in the open ☐
a non-developer plays start → 2× or bust, unaided ☐ no programmer art in the
shipped slice — the ceiling is met, not apologied for ☐ every third-party
asset claimed in `licenses/` ☐ the full hand-run list (§4) passes in one
sitting.

### v0.7.0 — THE LADDER
**Question:** Do eras, properties and bankrolls form a campaign?
**Scope:** level/property select; era 1–3 property rosters per S9 (Tony's
Backroom; Silver Dollar, Elks Lodge, Pappy's; Sandpiper, Palmetto, Oasis);
buy-in = starting bankroll, seeding 2 promos; the win check (holdings ≥ 2×
at settlement); the fail check; linear unlock; walking between properties
between hands (leaving abandons the shoe — the cost goes live here); per-
attempt persistence. The era-2+ Pit Boss renders and walks (diegetic states)
but heat has no teeth yet — THE HEAT is next; the UI slot exists.
**Exit tests:** ☐ eras 1–3 playable start → 2× or fail, unlock chain linear
☐ bankroll/target table matches S9 (sim-tuned values recorded in the dev
log) ☐ walking abandons the shoe mid-deal and the cost is felt ☐ an
attempt's state (barred, bankroll, rack) survives a restart ☐ you can lose
an attempt and the game says so honestly.

### v0.8.0 — THE HEAT
**Question:** Does the Pit Boss make counting dangerous?
**Scope:** the S8 accrual table goes live — only while watched: split 10s
+25 · insurance +15 (+25 won) · bet jump >2× +10 · big bet at TC ≥ +2 +20 ·
sitting out at TC ≤ −1 +15 · side bet −10 · visible blunder −5 · tip −5 ·
decay −1/hand unwatched. Backoff flow: heat >100 → finish the hand →
diegetic sequence → barred from the property → property-select; placards
persist for the attempt. BAR-as-lives: barred everywhere in eras 2–3 =
attempt failed. The heat chips enable where their eras call for them
(Camouflage, Boring Bob, Team Player).
**Exit tests:** ☐ heat accrues only while watched — provable with a seeded
session (watched vs unwatched runs diverge exactly as the table says) ☐ the
PB's states are legible without a numeric meter (relaxed → watching →
suspicious → phone call) ☐ a backoff fires at >100 and the flow completes ☐
Boring Bob's table-min lock is distinct from the mandate's flat-lock (E2,
next gate) ☐ camouflage math checked in the harness.

### v0.9.0 — THE COUNTERMEASURES
**Question:** Can heat punish without barring? (AC, cm1–3)
**Scope:** era 4 (Garden Pier, The Inlet, Steel Pier — all 8D S17 3:2 LS,
all COUNTERMEASURE). Escalation at heat >100, permanent for the attempt:
cm1 half-shoe (pen × 0.5) → cm2 flat-bet mandate → cm3 both + doubled
patrol. Flat-lock per Errata E2: locked to the shoe's opening wager,
re-armed each shoe — the opening bet becomes a per-shoe commitment. The
safe-harbor pattern begins: every era-4+ level includes one AC-annex.
**Exit tests:** ☐ cm1/2/3 escalate in order and never bar ☐ flat-lock binds
to the opening wager, re-arms each shoe, and the stricter of Bob/mandate
wins ☐ the half-shoe penalty measurably kills the count edge (harness: EV
at cm1 vs fresh) ☐ an era-4 level is winnable at cm2+ — soft-fail, not
hard-fail ☐ the annex funnel: burn the barable properties and the game
routes to the annex.

### v0.10.0 — THE SPANISH TABLES
**Question:** Does the swing thesis play? (Sp21 alternates, era 5+)
**Scope:** Sp21 alternate levels unlock alongside era 5, clearing via either
lane (E3, both tracked): El Cortijo (6D H17), Marquesa (8D S17 + redouble —
the best game in the game). Monkey count in the HUD; the Sp21 promo pool
variants (6-card Charlie, PP's 10-value = J/Q/K, 48-card Hot Hand draws);
Match the Dealer natively; the count-in-hand strategy card ships as-is. The
transcribed Sp21 index set (E7, `docs/sp21-i18.md` — Walker, +4-adjusted,
needs verification) wires into the engine here, alongside E4's empirical
derivation as the perfecting path — by ruling at the gate.
**Exit tests:** ☐ either lane's clear unlocks the next era; both = tracked
completion ☐ the Monkey count display matches the locked tags on-screen ☐
Sp21 promo variants fire correctly in vitest ☐ harness: Sp21 lane EV vs
standard at equal skill (S14 #6) — the swing thesis measured, recorded ☐ the
Marquesa redouble states play per the WoO-derived strategy.

### v0.11.0 — THE METER & WHEEL
**Question:** Do the progressives run the late-game economy?
**Scope:** eras 5–7 slot economy: The Meter (level-shared; marquee suited
777 v 7 starts $10k and grows $0.20 per $1 bet; Grand = the meter, resets on
hit; Major 500; Mini 25) and the Prize Wheel (trigger: player 21 or BJ →
0.5×–50× the side stake; the wheel scene). The availability arc: countable
bets fade by era 5, gone by 6; slot-attached bets dominate 6–7. Full
side-bet rosters per era (Crown Match, Triple Seven, Triple Threat).
**Exit tests:** ☐ meter growth math matches S7 exactly, shared across the
level, persisted in the save ☐ wheel multipliers land in [0.5, 50] and the
trigger never misfires ☐ the era arc is enforced: Lucky Thirteen vanishes by
era 6, slots own 6–7 ☐ harness: side-bet fishing EV per era incl. promo
share (S14 #4) ☐ worse-EV bets are demonstrably more tempting (promo-odds
tier scaling, tuned, recorded).

### v0.12.0 — THE MACHINE
**Question:** Does the finale fight back? (CSM, era 7)
**Scope:** Emporium and Terminus (6D CSM, H17, 3:2) — recycle un-sees
discards (the core has it; the UI must show information rot) — plus Last
Nickel, the gulag: CSM *and* countermeasure policy. The Cold Deck curse
(house-circulated poison, eras 6–7). The finale's economy runs on Queen Bee
/ Break the Bank / The Meter / Prize Wheel — the fishing holes.
**Exit tests:** ☐ CSM recycle visibly rots the count (TC decays as discards
return — verified against the engine) ☐ the Machine is near-zero edge
promo-less and positive with a tuned build (S14 #7) ☐ Last Nickel is
winnable but honest about it ☐ Cold Deck fires only where the era allows
and updates the count (quantified removal) ☐ era 7 clears start-to-finish
in a seeded run.

### v1.0.0 — THE SHIP
**Question:** Is the campaign done, balanced, and shippable?
**Scope:** the full 7-era ladder, all eras 1–7, standard + Sp21 lanes; the
complete S14 balance battery green across every property; exports built;
CREDITS complete (every asset claimed); the spec's ✎ and (D) items resolved
or consciously kept.
**Exit tests:** ☐ a fresh player can finish the campaign without developer
help ☐ every milestone's exit tests re-pass in one sitting ☐ the balance
battery is green and its numbers are in the dev log ☐ CREDITS complete —
nothing unattributed ships ☐ tagged, exported, playable. Done means done.

## §6 Risks & open decisions

**Open decisions (✎) — ruled by the human, recorded in the dev log:**

- **Chip roster** — RESOLVED 2026-10-22, recorded as spec erratum E6.
  Rarities are the 0.3.0 battery's output; Camouflage/Tourist wait for the
  heat model in the harness.
- **Phaser version pin** — due at 0.1.0 (knkn precedent: Phaser 4, TS-native).
- **Deploy target & domain** — due at 0.1.0 (personal infra, knkn shape).
- **Save storage** — due at 0.4.0 (localStorage vs downloadable file).
- **Assets + licensing plan** — due before 0.6.0 (already ruled deferred
  until this plan exists; CC0 card set is the S11 assumption).
- **Sp21 index derivation** (E4) — optional perfecting path, after 0.10.0, by
  ruling. The transcribed Walker set (E7, `docs/sp21-i18.md`) needs
  verification first — its battery is part of 0.10.0.

**The danger list (the project's tripwires):**

1. **UI–core desync** — the project killer. Every gate's seeded-replay exit
   test exists to catch it the day it appears, not the day it ships.
2. **Promo balance runaway** — additive stacking makes 6:1 insurance easy;
   equilibriums are the bug. The marginal-EV battery is the tripwire.
3. **Polish-creep** — "Microsoft Solitaire" is the ceiling, written down. A
   pretty thing that isn't the POC is not the POC.
4. **The transcription slog** — Sp21 indices stay deferred (E4) until the
   exact-engine derivation is explicitly ruled in.
5. **Counting-UX drift** — the HUD is a window onto the engine, never a
   second counter. One home per number, or the game lies.
