# BLACKJACK BALATRO — Design Spec v0.2

## Changelog v0.1 → v0.2

- **Properties system (NEW):** each level contains multiple casinos; backoffs are lives; AC-style no-bar properties with escalating countermeasures are the safe harbor / soft-fail state
- **Stacking law (NEW):** duplicates stack, effects add (never multiply), resolution follows click order
- **Insurance Scam** is a field effect — resolves from any line placement
- **Overflow:** full rack = auto-decline new promos + diegetic dealer reminders
- **Side bet catalog (NEW):** fictional non-trademarked bets, countable-early → degenerate-late arc
- **Spanish 21:** full verified ruleset (cited), Monkey count tags locked, era-5 alternate levels
- **Illustrious 18 + Fab 4** sourced and encoded (v0.1 said 21 — corrected)
- **Pseudocode** added for all core modules

## S1. Locked decisions (cumulative)

| Area | Decision |
|---|---|
| Promo lifecycle | At-risk: return on win/push, taken on loss; **6 promo slots**, unlimited plain stack |
| Staking | No promo-count limit; wager bounded by table min/max only |
| Stacking law | Duplicates stack; **additive deltas over base**; click-order resolution; state effects may no-op |
| Effect scope | Promos are **field effects** (global) unless inherently line-bound (Airbag, Mulligan) |
| Level goal | Double starting bankroll; save/resume anytime; level-select, linear unlock, no roguelike |
| Promo source | 1/20 payout chips; buy-in seeds promos; side bets boosted; **30-chip pity, any promo chip** |
| Overflow | **Auto-decline when 6/6** + dealer reminders to stake/color |
| Count UX | RC + TC displayed; Monkey count at Sp21: **2–6 = +1, 10-val = +1, A = −2** |
| CSM | Discards recycle every 2–3 hands; count decays accordingly |
| Heat | PB walks the floor; accrues **only while watched**; >100 → backoff |
| Backoff | Barred from the *property*, not the level; properties = lives; AC-style properties never bar (half-shoe → flat-bet) |
| Side bets | Fictional names; countable early, degenerate late; Queen Bee + Break the Bank ubiquitous |
| Sp21 | Full standard American rules; alternate levels unlocked at era 5; Monkey count |
| Indices | Illustrious 18 + Fab 4 (researched, cited); Sp21 indexes from your book |
| POC | "Microsoft Solitaire" polish ceiling |

## S2. Table rules & data model

```
LevelDef   { era, name, starting_bankroll, win_target = 2×, property_ids[], sp21_level_ids[] }
Property   { name, ruleset, table_min/max, side_bets[], pb_config, policy: BAR | COUNTERMEASURE }
Ruleset    { decks, spanish:Bool, pen, bj_payout, s17, double_on, das, rsa,
             resplit_max, surrender, peek, csm{enabled, recycle_hands} }
PromoDef   { id, tier, rarity, category, hook, scope: GLOBAL|LINE, delta/params, text }
SideBetDef { id, era_availability, paytable, promo_odds, resolve_on }
```

All rules data-driven. US hole-card (peek) throughout. No redoubling except where a property's hook offers it.

## S3. Counting system

- **Standard tables — Hi-Lo:** 2–6 +1, 7–9 0, 10-value −1. Display: RC, TC (**(D)** RC ÷ decks remaining, nearest half-deck), penetration bar with cut-card marker. No side counts shown.
- **Sp21 tables — Monkey count (L):** 2–6 **+1**, 7–9 0, 10-value (J/Q/K only) **+1**, Ace **−2** (dealt aces subtract 2, per your first note — see Q1 to confirm sign/direction). This count is *unbalanced* (per-deck sum +24), so the TC display normalizes drift: **(D)** `TC = (RC − 24 × decks_dealt) ÷ decks_remaining`, with a raw-RC fallback toggle.
- **Knowledge rule (L, generalized):** HUD count updates for anything seen *or quantified* — dealt cards, exposed hole cards, Mulligan discards, revealed burns, Hot Hand/Cold Deck removals.
- **CSM decay:** when the machine recycles discards, those cards return to unknown — their tags are subtracted from RC at recycle time. Information rots; that's what kills the count at The Machine, mechanically.

## S4. Chip economy

- Rack = plain chips (unlimited, by denomination) + **6 promo slots**. Promo = {denomination, ability, tier}; any denomination, same effect.
- Staking: any chips to any open line (main circle pre-deal; insurance line on dealer Ace; split/double lines mid-hand). Promos trigger immediately on staking **(L)**.
- Win/push returns staked chips; loss takes them **(L)**. Payouts pay in new house chips (largest-denomination-first **(D)**), each rolling promo odds.
- **Overflow (L):** promo rolls auto-decline while 6/6. The moment is called out diegetically — *"The dealer slides you plain chips: 'Rack's full, friend. Color up if you want the good ones.'"*
- **Dealer reminders (NEW, diegetic onboarding):** (a) on any overflow decline → color-up nudge; (b) 5 consecutive hands holding promos but staking none → *"You gonna play those or frame 'em?"*; (c) tutorial beats.
- Color up/down at the cage between hands: plain swaps free; a promo may be **colored up** — sacrificed at face value, slot freed. The sell-a-joker move.
- **Pity (L):** 30 consecutive received-without-promo chips → next chip is a guaranteed promo (any chip, rarity rolled normally). Counter saved with the game; resets on award; **(D)** resets on new attempt.
- Rarity: Common / Uncommon / Rare, weights **~70/25/5 — set by simulation (S14)**.

## S5. Stacking law (NEW)

1. Every staked promo triggers on its hook — no exceptions.
2. Within a hook, chips resolve in **stake (click) order**.
3. Numeric effects combine **additively**: `final = base + Σ delta_i`. Never multiply.
4. State effects apply sequentially; a later resolution may overwrite or no-op an earlier one (PP after PP sets a 10-value hole card to a 10-value hole card).
5. Scope is **GLOBAL** ("on the field") unless the ability is inherently line-bound.

Worked consequences: two Insurance Scam II on the field → insurance pays 2 + 2 + 2 = **6:1**. Scam I + Scam III → **6:1**. Hot Hand II + Hot Hand I → 8 lows removed from the next 20. Two Airbags on one line → both eaten on a loss (don't). Insurance Scam works from the main circle, a split line, or the insurance line — the *effect* is a field effect; the *placement* is a risk-allocation decision (main-bet placement is usually the bad play: the chip is at risk every hand while its ability only matters on ~8% of hands).

## S6. Promo catalog v0.2

| Chip | Tier | Cat | Hook | Scope | Effect (deltas vs base) |
|---|---|---|---|---|---|
| Hot Hand I / II / III | C/U/R | Shoe | pre-deal | G | Remove 3 / 5 / 8 lows from next 20; count updates |
| Airbag | C | Money | on-lose | **L** | Line loses only this chip (all staked Airbags) |
| Mulligan I / II | C/U | Action | action | **L** | Rewind to your last decision 1× / 2× per hand — the table turns back, the discards seen |
| Insurance Scam I / II / III | C/U/R | Money | settlement | G | Insurance odds +1 / +2 / +3 (stacks additively) |
| Perfect Prediction | U | Shoe | deal | G | Dealer hole card → random 10-value card |
| Five-Card Charlie | C | Rules | rule | G | 5 cards ≤ 21 auto-wins even money |
| Double Anything | C | Rules | rule | G | Double on 3+ cards, incl. after hitting |
| Surrender Anywhere | C | Rules | rule | G | Late surrender at tables lacking it |
| Burning Question | C | Info | info | G | See the burn card; count updates |
| Ten Density | U | Info | info | G | Live % of 10-value cards remaining |
| The Illustrious | U | Info | info | G | Highlights the index-correct play this hand |
| Martingale's Ghost | U | Money | settlement | G | After 3 straight losses, next main win +1:1 odds |
| Push Power | U | Money | settlement | G | First push each shoe → +1:1 |
| Deep Pen | R | Shoe | shoe | G | Cut card ignored rest of shoe |
| First Base Peek | R | Info | info | G | See dealer hole card when acting first |
| Camouflage | U | Heat | heat | G | Heat gains ×0.5 while staked |
| Boring Bob | R | Heat | heat | G | Zero heat accrual; wager locked to table min while staked |
| Team Player | R | Heat | heat | G | One raise per shoe is heat-free |
| Cold Deck | curse | Shoe | pre-deal | G | Remove 4 highs from next 20; house-circulated fat-denomination poison (eras 6–7) |

At Sp21 tables: Five-Card Charlie becomes **6-card Charlie** (5-card 21 already pays), Perfect Prediction's "10-value" = J/Q/K, Hot Hand/Cold Deck draw from the 48-card composition. `Ruleset.promo_pool` filters per variant.

## S7. Side bet catalog (NEW — all fictional names)

Design triangle per bet: house EV (bad) ↔ promo fishing (boosted odds) ↔ camouflage (−10 heat while watched). Ubiquitous pair: **Queen Bee** and **Break the Bank** at every property, every era.

| Name | Eras | Resolves on | Paytable sketch | HE (tune) | Promo odds |
|---|---|---|---|---|---|
| Queen Bee | 1–7 | Player first 2 cards | Q♥-Q♥ 200:1 · suited QQ 25:1 · any QQ 12:1 · any 20 4:1 · heart-20 9:1 | ~20% | 1/6 |
| Break the Bank | 1–7 | Dealer bust | Bust 3:2 · bust total ≥ 24: 3:1 · bust exactly 26: 10:1 | ~8% | 1/8 |
| Lucky Thirteen | 1–4 | Player first 2 cards | Over 13 or under 13, 1:1; exactly 13 pushes | ~6%, **countable** | 1/10 |
| Crown Match | 2–5 | Player first 2 cards | Suited K-Q 25:1 · any two suited 3:1 | ~8% | 1/8 |
| Triple Seven | 2–6 | First card(s) | First 7: 3:1 · two 7s 40:1 · suited 150:1 · 777 500:1 | ~10% | 1/8 |
| Triple Threat | 3–7 | Player 2 + dealer up | Flush 9:1 · trips 30:1 · straight flush 40:1 · suited trips 100:1 | ~5% | 1/8 |
| The Meter | 5–7 | Progressive | $1 flat: suited 777 vs 7 = marquee meter (starts $10k, grows per bet, shared across the level) · Q♥Q♥ $500 · suited pair $25 | 15–25% | **1/5** |
| The Prize Wheel | 5–7 | Trigger | Player 21 or BJ → spin wheel, 0.5×–50× the side stake | ~15% | 1/6 (POC2: wheel scene) |

Availability arc (L): countable bets (Lucky Thirteen) fade by era 5 and vanish by 6; slot-attached bets (The Meter, Prize Wheel) dominate eras 6–7. Era 7's economy runs on Queen Bee / Break the Bank / The Meter / Prize Wheel — the fishing holes of The Machine. Worse EV → better promo odds, so the siren bets are genuinely tempting **(D — tier scaling, tune in sim)**. Sp21 tables carry **Match the Dealer** natively (6-deck pays per WoO: 4:1/8:1... encode at build).

## S8. Properties, heat & backoff (NEW)

- Each level = a small roster of **properties**; each has its own ruleset, limits, side bets, PB behavior, and backoff policy. You walk between them between hands (leaving abandons the shoe — a real cost). Bankroll, promo slots, and pity travel with you; heat and barred status are per-property.
- **Backoff flow (L):** heat >100 → diegetic sequence (phone call → the look → walks over; you finish the hand) → barred from that property → property-select screen. Barred placards persist for the attempt (and in the save).
- **BAR properties = lives.** Eras 2–3: barred everywhere = attempt failed (restart from starting bankroll).
- **COUNTERMEASURE properties never bar** (Uston v. Resorts world — the design's history lesson): at heat >100 they escalate instead, permanently for the attempt: **cm1 = half-shoe** (pen × 0.5) → **cm2 = flat-bet mandate** (wager locked to table min) → **cm3 = both + doubled patrol**. Era 4 (Atlantic City) is *all* countermeasure properties — an endurance level where heat degrades your game instead of ending it.
- **The safe harbor (L):** from era 4 onward every level includes one AC-annex property (COUNTERMEASURE policy) — you can *always* continue the level. Burn every barable property and you're funneled into the annex at cm2+: the **soft fail state** — count edge nearly dead, promo-dependent, still beatable.
- PB is diegetic, no numeric meter: relaxed → watching → suspicious (lingers) → phone call. Heat accrual table (only while watched, per **(D)** values): split 10-values +25 · insurance taken +15 (+25 if won) · bet jump > 2× +10 · big bet (≥ half max) at TC ≥ +2 +20 · sitting out at TC ≤ −1 +15 · side bet played −10 · visible blunder −5 · dealer tip −5. Decay −1/hand unwatched.

## S9. Campaign & properties

All limits/bankrolls **(D)**, sim-tuned. Buy-in = starting bankroll, seeds 2 promos **(D)**.

| # | Era | Properties (ruleset deltas) | Bankroll → Target |
|---|---|---|---|
| 1 | The Backroom ('50s) | **Tony's Backroom** — 1D, 100% pen, S17, 3:2, DAS, no PB | $200 → $400 |
| 2 | Downtown ('60s) | **Silver Dollar** (1D 75% S17, mild PB) · **Elks Lodge** (1D 80%, double 10–11 only, no PB) · **Pappy's** (1D 85% H17, hot PB — best game, guarded) | $300 → $600 |
| 3 | Four-Deck Scare ('70s) | **Sandpiper** (4D 75% S17 LS) · **Palmetto** (4D 66% H17, lenient) · **Oasis** (4D 80% S17 LS, hot PB) | $500 → $1000 |
| 4 | The Boardwalk (AC '80s) | **Garden Pier** · **The Inlet** · **Steel Pier** — all 8D S17 3:2 LS, all COUNTERMEASURE (no bars, escalating heat pain) | $1000 → $2000 |
| 5 | Corporate Takeover ('90s) | **Meridian** (6D 66% H17) · **Casa Grande** (6D 75%, hot PB) · **Boardwalk Bus** (AC annex, S17 LS) · *Sp21 alternates: El Cortijo (6D H17), Marquesa (8D S17 + redouble — best game in the game)* | $1500 → $3000 |
| 6 | The 6:5 Trap ('00s) | **Gilded Lily** (1D 6:5, loose PB — the bait house) · **Casa Verde** (6D 6:5, Meter palace) · **Old Timer** (6D 66% 3:2 LS — the last good game, brutal PB) · **Boardwalk Express** (annex) | $2000 → $4000 |
| 7 | The Machine | **Emporium** (6D CSM, H17, 3:2, PB hovering) · **Terminus** (CSM, high limits, Meter/Wheel paradise) · **Last Nickel** (annex — CSM *and* countermeasure policy: the gulag of the finale) | $5000 → $10000 |

Sp21 alternate levels unlock alongside era 5 **(L)**, one per era 5–7, own property lists, marked complete independently **(D)**. Side-bet rosters per property follow S7's arc.

## S10. Spanish 21 (verified)

Per Wizard of Odds (wizardofodds.com/games/spanish-21), encoded exactly:

- 48-card Spanish decks (tens removed; J/Q/K are 10-value), 6 or 8 decks, dealer peeks.
- Late surrender; DAS; resplit aces; **may hit and double after splitting aces**; double on any number of cards.
- **Player 21 always wins. Player BJ beats dealer BJ, pays 3:2.**
- **Double down rescue:** after doubling, surrender by forfeiting an amount equal to the original bet (retrieve the doubled portion).
- Bonus 21s (void after doubling; **(D)** void after split, matching most houses, ~0.01% effect): 5-card 3:2 · 6-card 2:1 · 7+ 3:1 · 6-7-8 / 7-7-7 mixed 3:2 · suited 2:1 · spades 3:1.
- **Super Bonus:** suited 7-7-7 vs dealer 7 → $1000 (stake under $25) / $5000 (stake ≥ $25); no envy (single player); void after double/split. (~1/668k per hand at 6D.)
- House edge ~0.76% H17 / ~0.40% S17 before counting and promos — the swing thesis (promo synergy out-earning standard tables) is a first-class sim measurement.
- Monkey count display (S3). Strategy card is the Sp21 chart — note its structure is **card-count-in-hand dependent** (D3/D4/S# notation), which the resolver must honor (S12).
- No redouble except The Marquesa's hook (strategy for the redouble states exists at WoO).

## S11. POC scope (unchanged ceiling)

Level 1 (Tony's Backroom) fully playable: full hand rules incl. splits/doubles/insurance; 12 chips (rows 1–12 of S6 minus Deep Pen); economy with pity, reminders, overflow; Queen Bee, Break the Bank, Lucky Thirteen; count HUD; static per-ruleset strategy card; save/resume mid-shoe; rebet + quick-stake. Visual ceiling: CC0 card set, green felt, white bet circles, one fake logo SVG (*The Riviera Room* placeholder **(D)**), text tooltips, tier-ringed chips. No PB, no properties screen (one property), no wheel, no Sp21.

## S12. Pseudocode

```text
MODULE Shoe
  state: queue[], discards[], rng(seed), ruleset
  draw() -> Card                     # queue.pop; CountEngine.on_seen when exposed
  cut_card_reached() -> Bool         # dealt >= decks × 48|52 × pen
  remove_known(n, klass):            # Hot Hand / Cold Deck
      picks = n cards of klass in queue[0:20]
      queue.remove(picks)
      CountEngine.on_known_removal(picks)      # NOT into discards: face-down, out of play
  recycle_discards():                # CSM, every recycle_hands (2–3)
      CountEngine.on_recycle(discards)         # un-see: subtract tags
      queue.shuffle_in(rng, discards); discards.clear()

MODULE CountEngine
  config: tags (HILO | MONKEY), deck_size (52 | 48)
  state: rc, cards_seen
  on_seen(cards):         rc += Σ tag[c]
  on_known_removal(cards):rc += Σ tag[c]
  on_recycle(cards):      rc -= Σ tag[c]
  true_count():
      if MONKEY: return (rc − 24 × decks_dealt) / decks_remaining     # unbalanced drift
      return rc / max(0.5, decks_remaining)

MODULE PromoEngine                       # STACKING LAW (S5)
  dispatch(hook, ctx):
      for chip in staked_in_click_order() where chip.def.hook == hook:
          chip.def.resolve(ctx)          # ctx.mods accumulate: e.g. ctx.odds.insurance += delta
  # two Scam II staked → insurance odds = 2(base) + 2 + 2 = 6:1
  # PP then PP → hole := random 10-value; hole := random 10-value (no-op); both at risk

MODULE HandResolver
  play_hand():
      dispatch(PRE_DEAL)                 # Hot Hand removals, Deep Pen
      deal(); dispatch(DEAL)             # Perfect Prediction swaps hole
      if up == ACE: insurance_phase()    # stake insurance line (Scam boosts odds from field)
      if peek and dealer_BJ: settle_all(); return
      player_turn():                     # rule chips active while staked (Charlie, Double Anything,
          hit | stand | double | split | surrender   #  Surrender Anywhere)
          mulligan window: checkpoint at every mulligan-enabled decision — a press rewinds
          to it: the window's cards discard (seen and counted), the chips un-book, re-ask
      dealer_turn() per s17
      for line in lines: settle_line(line)
  settle_line(line):
      odds = base_odds(line) + Σ ctx.odds_mods[line]     # BJ 3:2|1.2, Sp21 bonuses, Ghost, PushPower
      outcome = resolve(line)
      ChipRack.settle(line, outcome)     # on LOSE: Airbag(LINE scope) → take only Airbags, return rest
      PayoutLedger.pay(line.stake × odds)   # new house chips → promo rolls + pity

MODULE ChipRack & PityLedger
  on_chips_received(chips, source):      # MAIN | INSURANCE | SIDEBET | BUYIN
      for chip in chips:
          odds = PROMO_ODDS[source]      # 1/20 base; side bets 1/5..1/10 by HE tier
          pity += 1; forced = pity >= 30
          if promos.count < 6 and (forced or rng.randf() < odds):
              promos.add(chip.with_promo(weighted_pick(rarity))); pity = 0
          elif forced or roll_hit:
              chip.lands_plain(); Dealer.say(RACK_FULL)    # auto-decline + reminder (L)
  reminders(): 5 hands no promo staked while holding ≥1 → Dealer.say(PLAY_THEM)

MODULE PitBoss & Properties
  loop: PB.state ∈ {PATROL, AT_TABLE(2–4 hands)}
  heat accrues only while AT_TABLE (table in S8)
  on hand_end and heat > 100:
      if property.policy == BAR:
          cinematic_backoff(); property.barred = true
          if no unbarred BAR property and annex exists: open_property_select()
          elif no unbarred property at all: FAIL_ATTEMPT()          # eras 2–3
      else:  # COUNTERMEASURE (AC world)
          property.cm_level += 1        # cm1 pen×0.5 → cm2 wager locked table_min → cm3 both + patrol×2
  win_check(at settlement): holdings ≥ 2 × starting_bankroll → LEVEL_CLEAR
  fail_check(new hand): holdings < cheapest available table_min → FAIL_ATTEMPT

MODULE SideBets
  resolve(sidebet, ctx): pay = paytable.match(ctx)
      if pay > 0: PayoutLedger.pay(stake × pay, source=SIDEBET)
      if PB.watching: heat −= 10
  TheMeter: level_shared_meter += 0.20 per $1; Grand = meter (resets on hit), Major 500, Mini 25
  PrizeWheel [POC2]: trigger = player 21 | BJ → spin(multipliers 0.5–50)

MODULE SpanishMode (flag on Ruleset)
  deck 48s; count = MONKEY
  player 21 always wins; player BJ beats dealer BJ (3:2)
  double any #cards; hit/double/resplit aces; DAS; LS
  bonus21(hand): 5c 3:2 | 6c 2:1 | 7c+ 3:1 | 678/777 mixed 3:2 suited 2:1 spades 3:1 (void post-double/split)
  rescue(): forfeit original stake, retrieve doubled portion
  strategy lookups honor card-count-in-hand (D3/S4 notation)

MODULE Save (JSON, mid-shoe)
  {level, property_id, rack{plain, promos[6]}, shoe{queue, discards, rng_state},
   count{rc, cards_seen}, pity, per_property{barred, cm_level, heat},
   meter_pool, session_stats}
```

## S13. Strategy card data (researched)

- **Basic strategy:** encoded per-ruleset (1D vs multi-deck and S17/H17 charts differ; the card overlay renders the *active property's* chart). Source: published charts (Wizard of Odds); single-deck and shoe tables both encoded.
- **Illustrious 18** (Hi-Lo TC thresholds; H17 / S17 where they differ) — ranked by value:

| # | Play | Index | # | Play | Index |
|---|---|---|---|---|---|
| 1 | Insurance | ≥ +3 | 10 | 9 v 2 — double | ≥ +1 |
| 2 | 16 v 10 — stand | ≥ 0 | 11 | 10 v A — double | ≥ +3 / +4 |
| 3 | 15 v 10 — stand | ≥ +4 | 12 | 9 v 7 — double | ≥ +3 |
| 4 | 10,10 v 5 — split | ≥ +5 | 13 | 16 v 9 — stand | ≥ +5 |
| 5 | 10,10 v 6 — split | ≥ +4 | 14 | 13 v 2 — stand | ≥ −1 |
| 6 | 10 v 10 — double | ≥ +4 | 15 | 12 v 4 — stand | ≥ 0 |
| 7 | 12 v 3 — stand | ≥ +2 | 16 | 12 v 5 — stand | ≥ −2 |
| 8 | 12 v 2 — stand | ≥ +3 | 17 | 12 v 6 — stand | ≥ −3 / −1 |
| 9 | 11 v A — double | ≥ −1 / +1 | 18 | 13 v 3 — stand | ≥ −2 |

- **Fab 4 surrenders:** 14 v 10 ≥ +3 · 15 v 9 ≥ +2 · 15 v 10 ≥ 0 · 15 v A ≥ −1 (S17) / +1 (H17). (Some published tables add a fifth row, 16 v 8 ≥ +4 — encode the canonical four, keep the fifth as a variant flag.)
- Sources: blackjacktrainer.fyi's rendered I18 list, Zender/BJA lineage (Schlesinger, "Attacking the Shoe," *Blackjack Forum*, 1986 → *Blackjack Attack*). Indices shift ±1 by rules/deck count — the engine keys index tables per ruleset, exactly like the base charts.
- **Sp21:** basic strategy from WoO (H17 and S17 charts; card-count-in-hand dependent). **Indexes: not publicly published** — WoO's FAQ explicitly notes the gap. When we build the Sp21 level, I encode from your book notes.

Deliberate teaching interaction, worth calling out: the card shows *Insurance: never (take at +3)* — which is exactly wrong the moment a Scam is on the field (3:1 flips it to always-take at any count, 6:1 is a license to print). The static card and the dynamic chips are designed to disagree; noticing *why* is the mastery moment.

## S14. Simulation & balance plan

Headless harness over the pure-logic core: (1) baseline EV/RoR/hands-to-2× per property; (2) marginal promo EV per chip and tier, isolated and stacked — hunt additive-delta breakage (6:1 insurance etc. is *allowed* to be a jackpot; it shouldn't be an equilibrium); (3) economy rates — promo arrivals/hour, slot pressure, pity frequency, overflow/decline rate; (4) side-bet fishing EV per era incl. promo share; meter growth rate; (5) properties — expected backs-off per level, annex-gulag win rate at cm2+; (6) Sp21 lane EV vs standard at equal skill; (7) The Machine: near-zero edge promo-less, positive with a tuned build. Outputs tune rarity weights, promo odds tiers, pity, limits, bankrolls.

All eight processed — and your Monkey count correction is quietly beautiful: with the sign flipped, the tags **perfectly balance over the 48-card Spanish deck**:

```
2-6:   20 cards × +1  = +20
7-9:   12 cards ×  0  =   0
J/Q/K: 12 cards × −1  = −12
A:      4 cards × −2  =  −8
                    Σ =   0
```

So it’s a proper balanced count — TC is plain `RC ÷ decks remaining`, identical machinery to Hi-Lo, no drift correction needed. The v0.2 unbalanced-workaround gets deleted. And the double-weight on aces is exactly right for Sp21, where aces carry the bonuses, the soft doubles, and the rescue plays. Nice system.

## Errata v0.2 → v0.3 (spec is now fully ratified)

**E1 — S3 Monkey count (final):** 2–6 = +1 · 7–9 = 0 · 10-value (J/Q/K) = **−1** · A = **−2**. Balanced; standard TC division. Delete the `(RC – 24 × decks_dealt)` normalization from S3 and from `CountEngine.true_count()` in S12 — both count systems now share one formula.

**E2 — S8 flat-bet mandate (final):** cm2 locks your wager to **whatever your first wager of the shoe was**. Encode as `flat_lock`: set by the shoe’s opening wager (including the shoe in progress when the mandate lands), re-armed each new shoe. Note the emergent decision this creates — at a mandated property, your opening bet is a per-shoe commitment decision, which is a much more interesting rule than a min-lock. Boring Bob stays distinct: Bob = table-min lock *while staked* (player-timed), mandate = first-wager lock (house-imposed); if both apply, the stricter wins.

**E3 — S9 Sp21 alternates (final):** era-5+ nodes clear via the standard level **or** the Sp21 level — either unlocks the next era; both are tracked independently (both = completion **(D)**).

**E4 — S13 Sp21 indexes:** deferred. Era-5 Sp21 strategy card ships with basic strategy only, no deviation rows. One offer for later since transcription is a slog: once the sim harness is running, we can *derive* Sp21 indices empirically — sweep each decision’s EV across TC thresholds and find the crossovers, machine-generated like Schlesinger did it. Optional, when we get there.

**E5 — S12 pseudocode:** two touch-ups — `true_count()` drops the MONKEY special case; `PitBoss` cm2 line becomes `flat_lock = first_wager_of_current_shoe`.

**E7 — Sp21 index transcription exists (extends E4, ruling 2026-10-22):** the
human transcribed a Spanish 21 I18 + Fab 4 set into `docs/sp21-i18.md`.
Source: Katarina Walker's *The Pro's Guide to Spanish 21 and Australian
Pontoon*, adjusted **+4** to the game's balanced Monkey count; specific to
**8-deck games with redoubling** (the only ruleset the human has personally
seen in person); simmed in Casino Verite; marked **needs verification** —
perfecting them is a possible future research task (E4's empirical-derivation
offer stands as the perfecting path). Conventions: every index is "and
above"; X = any 10-value; one rescue row ("FORFEIT A DD 12 VS 8 AT 1"); the
"STAND 17 VS A AT 2" row is the post-hit hard-17 rule (surrender 17 v A is
otherwise standard). Until wired into the engine, E4's basic-strategy-only
deferral holds; wiring + verifying these rows is 0.10.0 THE SPANISH TABLES
work.

**E8 — Accessibility law + options menu (ruled with FELT pt2):**

1. **The hard law:** every game object, every visual event, and every player
   control is screen-reader complete — no gaps, ever. Enforced from the first
   visual commit: the render kit (no Phaser object exists undescribed — the
   kit's creators require an SR string, type-checked), the a11y lint (grep
   law: object creation and interactivity live only in the kit; `npm run
   check` fails on violations), and the announcement bridge (every
   RoundEvent kind produces an announcement — a missed kind is a compile
   error, and a test asserts every phrase is non-empty).
2. **Contrast law:** every palette fg/bg pair clears WCAG AA (4.5:1),
   test-enforced (`tests/contrast.test.ts`). White card face on the felt
   (`#0b5d3b`) measures ≈7.9:1 (AAA). Card backs must be light or
   white-outlined: the English-pattern deck's four backs (blue, purple, red,
   yellow — all white-outlined; the SVG's green background makes the outline
   trivial to preserve on extraction) pass by design.
3. **The accessibility menu** (options ship with their systems):
   - **Large number cards** — the key option: rank/number art and face art
     separately swappable. Arrives with swappable card art (the Deck
     interface, pt3 onward; per-property decks later). The extraction
     pipeline keeps number and face layers separable for exactly this.
   - **Four-color suits** — spades black, hearts red, diamonds blue, clubs
     green: shape redundancy stays, color becomes a second channel. Vector
     recolor; seeded with deck rendering.
   - **High contrast mode** — felt, backs, and HUD recolored at runtime.
   - **Starting true count** — pacing made visible: speeds the game up by
     removing low cards from the shoe, or slows it down by removing high
     cards from it. Range **−20** (all tens/aces removed) through **+20**
     (all 2s–6s removed); the removed cards are chosen randomly. The removal
     math uses each count system's tags — at Sp21 tables an ace counts as 2
     (the Monkey tag), which the feature must handle. **Needs verification**
     that the behavior matches intent.
   - (Standing with these: hand-location axis flip; mouse/keyboard/touch
     parity — goal 4.)
4. **Closed captions:** every announcement prints as a visible caption,
   CEA-style — bottom-center band, white on translucent dark, speaker labels
   ("Dealer: ..."), bracketed sounds ("[shuffle]") — **on by default**. The
   caption text and the SR announcement are the same string by construction:
   one bridge, two sinks.

**E9 — Corey's Table: free play (ruled 2026-10-22):** the practice mode.
Promo chips on or off; per-shoe summary stats at the end of every shoe;
shoe size settable; alternate rules settable; the count visualizer
toggleable. The table's chips are not generated art — they are photographs
of the human's actual custom poker chips, a personal artifact no one else
can hope to fake (the aesthetic law's photographic layer, made personal).
Corey's Table is also the **embedded website demo**: published to the
human's personal site with promo chips disabled and every other feature
live (the deploy ruling's web target). Amended 2026-11-05 (the 0.3.0
stamp): the credit lower-third renders felt-native — anchored to the player
zone's bottom-left, sprouting up, no DOM box, scaling to about a
deck-of-cards height. The roadmap-placement ✎ resolves: Corey's Table is
the website level and the full game's sandbox mode (the sandbox wiring
rides 0.4.0).

**E11 — the relational grid (ruled 2026-10-22, FELT pt4):** one banded layout
serves every aspect ratio from 21:9 through 9:21 — the two-orientation solver
is retired. Dealer top, player bottom, always (the classic table view); every
zone is a viewport fraction and every element sizes from its cell — no pixel
constants, no minimums; cards resize live when splits subdivide the slots.
The bands, top to bottom: shoe (1/8 width) | dealer (7/8); pit (3/4) | count
hud (1/4); player (full width, hand slots side by side); context panel (1/4)
| controls (3/4); chip tray (full width, 1/8 of safe height). The axis
option mirrors the horizontal anchors only — dealer and player never move.

- **The pen bar is cancelled.** Penetration is read from the count-true
  deck/shoe graphic itself: a red rounded cut card, card-footprint, rides
  the pen mark inside the stack — the never-dealt tail below it, the
  dealable remaining above. Deterministic sprite law: the sprite containing
  the pen card's position goes red (the 26th card marks the 7th sprite at
  4-card grouping); every 4 cards of pen change shifts the red sprite
  exactly one step, re-derived identically on every pen update (half-shoeing
  by the pit, the Deep Pen chip). When the dealable run empties, the cut
  card is exposed — it slides out and lands by the dealer hand: last hand.
- **Lower thirds live at the context panel** — the panel is a static spot
  (click for the strategy card); the credit sprouts up from its bottom-
  outer corner (amended 2026-10-23 from the top corner), auto-sized, once
  per session, SR-panel-only (never a caption).
- **Insurance spots move into the player zone** — one per hand slot: the bet
  bottom-center, insurance top-center.
- **The five buttons are always visible** — fixed order D H S P R, positions
  never move; context changes labels and enabled state only (unbound =
  disabled at the base label). Button sizing is fully relative, driven by
  the controls cell.

**E12 — the fifths grid (ruled 2026-10-22, amends E11's band structure):**
the tray grows to **1/5** of safe height and the four content bands each
hold **1/5** — five clean fifths, top to bottom. The dealer zone and the pit
swap: band 1 is the table's back row — **shoe 1/3 | pit 1/3 | discard tray
1/3** (the discard tray is the new zone; empty until the round driver gives
settled cards somewhere to go) — and band 2 carries the dealer's cards at
**3/4** width beside the count hud (1/4).

- **The stack fits its cell (E12):** the deck/shoe graphic's back footprint
  yields to its stripe run — footprint = fit(cell minus the run) — so the
  whole graphic lives inside the shoe cell at any pen; only when the run
  alone cannot fit does the shift-clamp take over (shift, never shrink).
- **The five action buttons are cards (E12):** card-sized and card-shaped,
  driven straight from the solver's card metrics — placeholder art (white
  paper, black ink), the human's vector art to replace it later; five fit
  the controls cell with the shape held (uniform downscale, ratio kept).

**E13 — the deck's double band, the margin, the rail (ruled 2026-10-23,
amends E11/E12):**

- **The margin law:** the play field shrinks **2.5% of the window per edge**
  (95% in use — halved 2026-10-23 for a roomier felt), applied after device
  insets compose — nothing draws on the window border again. Law-tested:
  safe = 95% centered; insets shrink it further on the notched side.
- **Band order:** the chip tray moves to **band 4, directly beside the
  player band** (no dragging chips past the buttons); **band 5 is context
  panel (1/4) | controls (3/4)**, the bottom row.
- **The deck's double band:** band 1 is **deck/shoe 1/4 | pit 5/12 |
  discard 1/3**; band 2 is **deck extra 1/4** (the deck stack's vertical
  bleed room, directly under the shoe cell) **| dealer 1/2 | count hud 1/4**.
- **The stack laws, v3 (deck re-anchored + depth law fixed 2026-10-23):**
  the deck's **first card centers in the shoe cell, the run descending into
  deck extra** (superseding the floor-plant and the ceiling-hang before
  it), and the **first card renders on top** — the depth law was inverted
  for the vertical form, painting the tail card over the dealable and
  reading upside-down. The shoe runs **right into the pit**, left-planted.
  The graphic is **drawn once and sticks in place**: dealt sprites vanish
  from the dealt end (hidden = floor(dealt/group)), the planted end never
  moves. The footprint is **card-size first**, yields to the run only on
  true overflow, and the shift-clamp stays the last resort — stripes never
  shrink. The cut card still rides the pen mark measured from the planted
  end (one sprite per `group` cards of pen change) and is exposed exactly
  when the dealable empties.
- **The dealer bleed:** the dealer row grows in its cell, then may bleed
  right into the count-hud cell on excessive draws (the player isn't making
  a decision while the dealer hits); the squash policy remains the last
  resort. `dealerFits` measures the cell-plus-hud extent.
- **Buttons are cards, by metrics:** a tested `buttonMetrics` law — the five
  buttons are **card-shaped (5:7) and fill the controls band vertically**
  (96% of the cell height), width-capped with the shape held only when five
  cannot fit across; sizing rides explicit CSS vars from the solver, never
  derived CSS. (The "buttons look small" report traced to an oversized proof
  A♠ plus band-filling, not the bar — both fixed 2026-10-23.)
- **The wood rail:** procedural growth-ring wood fills the whole window —
  6-12 squished knots oversample the window and the packing trims them (the
  felt trims the middle; amended 2026-10-23 from a rail-only seeding that
  starved the far side), warped ring grains growing
  from each (coherent warp phase per family, geometric spacing) under
  circle-envelope collision packing; **rings are few and thick** (half as
  many, three times the stroke, 2026-10-23), and **meeting families merge**
  — the survivor embraces both and keeps growing — so the frame fills to
  its edges. **The felt insets on top**, cut clean — overlap is structurally
  impossible. Its RNG is a **child stream of the session seed** (`?seed=`),
  so the same seed draws the same table: visual verification that can never
  perturb the shuffle stream.
- **Card sizing** rides the button law (2026-10-23): cards fill **96% of
  their band** exactly as the buttons fill theirs — one size law on the
  felt; the slot-reservation constants are retired (spots ride their own
  0.12 + 0.02 fractions, stack bias 0.07). At 720p the box is 88.9×124.4 —
  buttons and cards identical.

**E6 — S6 chip catalog superseded (roster ruling 2026-10-22):** the S6 table
above is replaced by the ruled 12-chip POC roster below. All rarities are
SPECULATIVE — a per-chip battery assigns each chip to Common / Uncommon /
Rare from measured EV (S14 #2 extended: the battery owns rarity assignment;
S4's ~70/25/5 weights govern drop rates only). Dropped from the catalog:
Five-Card Charlie, Double Anything, Surrender Anywhere, Burning Question, Ten
Density, The Illustrious, Boring Bob, Team Player, Cold Deck. The B3
battery's Godot-era chips (New Shoe Who Dis, Housekeeping, The Inside Job,
Golden Chip, Room Service, Baker's Dozen, Bolt Cutter) are confirmed retired.

| # | Chip | Tier | Cat | Hook | Scope | Effect |
|---|---|---|---|---|---|---|
| 1 | Hot Hand | I/II/III (C/U/R) | Shoe | pre-deal | G | Remove 3 / 5 / 8 lows from next 20; count updates |
| 2 | Airbag | C | Money | on-lose | L | Line loses only this chip (all staked Airbags) |
| 3 | Mulligan | I/II (C/U) | Action | action | L | Rewind to your last decision 1× / 2× per hand — the table turns back, the discards seen |
| 4 | Insurance Scam | I/II/III (C/U/R) | Money | settlement | G | Insurance odds +1 / +2 / +3 (additive) |
| 5 | Perfect Prediction | U | Shoe | deal | G | Dealer hole card → random 10-value card |
| 6 | Martingale's Ghost | U | Money | settlement | G | If you lost your last hand and win this one, double your winnings |
| 7 | Push Power | U | Money | settlement | G | If you push this hand, win instead |
| 8 | Deep Pen | R | Shoe | shoe | G | Every hand you win with this chip increases penetration by 1% |
| 9 | Peek | R | Info | info | G | See dealer hole card |
| 10 | Camouflage | U | Heat | heat | G | Heat gains ×0.5 while staked |
| 11 | Psychic | R | Info | info | G | See the top card of the shoe as long as this chip is staked |
| 12 | Tourist | R | Heat | heat | G | Heat resets to 0 when you lose this chip |

**E6a — effect changes vs old S6:** Martingale's Ghost trigger loosened (any
lost hand → the next win doubles; was a 3-loss streak) · Push Power loses the
per-shoe cap (any push converts to a win) · Deep Pen redesigned from "cut
card ignored" to the +1%-per-won-hand ramp · First Base Peek renamed **Peek**
and made unconditional.

**E6b — general chip laws (ruled with the roster):**
- **Chips only have their effect while staked.** An unstaked promo is
  inventory; a staked promo is live and at risk every hand — the economy's
  self-balancer (Push Power's strength is rented, not owned).
- **Split hands resolve separately; chips bind to their line.** Deep Pen
  ramps only on the winning half carrying it; Ghost doubles only its own
  line's settlement; Tourist only fires when its line loses.
- **Psychic quantifies on sight:** the visible top card updates the count and
  cardsSeen (S3 knowledge rule) for every new top card while staked.
- **Deep Pen ramp:** +1% penetration per hand won with it staked (split
  halves independent), caps at 100%, persists after the chip is lost or
  unstaked.
- **Martingale's Ghost** doubles the entire settlement of its line (3:2 →
  3:1, even wins → 2:1, Sp21 bonus payouts ×2); split siblings unaffected.
- **Tourist** fires only when its line loses in a regular hand: chip
  consumed, heat → 0.
- **Peek × Perfect Prediction** — both staked pre-deal, the combo teaches
  nothing; the live play is Peek pre-deal → see the hole → stake PP on a
  double or split to act on it.
- **Heat chips (Camouflage, Tourist)** are inert until heat exists; their
  rarities stay speculative until the harness has a heat model.
- **Battery methodology:** any chip that changes optimal play gets a bespoke
  chip-aware strategy before its measured EV is trusted — basic-strategy
  measurement can show *lost* EV for genuinely good chips.

**E6c — the mulligan's standing window (ruled 2026-12-23, superseding the
first-pause interrupt of 2026-11-10/12):** a staked Mulligan never pauses
the game. A checkpoint cuts at every player decision where a use is
available; the button lives on the felt while the window is open; a press
**rewinds the round to that decision** — every card dealt since discards
(seen and counted), every chip movement un-books, and play resumes at the
re-asked decision with the choice changed if the player wills it. The
window survives one non-enabled decision (the chip-loss survival — the
player rewinds the very loss that ate the chip) and dies at the next
hand's deal. The dealer's draws inside the window rewind with everything
else; the count keeps their knowledge (the discard law). The shoe pointer
never rewinds. Engineering and the drop-tape/resync laws:
`docs/mulligan-rewind.md`.

**E14 — the experiment grid: quarters, the one-size law, the Book (ruled
2026-10-23, amends E11/E12/E13; marked EXPERIMENTAL pending eyeball):**

- **The quartered grid:** band 1 is **discard 1/4 | pit 1/2 | shoe 1/4**;
  band 2 is **count hud 1/4 | dealer 1/2 | deck extra 1/4** (under the
  shoe); band 3 is **player 3/4 | chip tray 1/4** at **double height (2/5)**;
  band 4 is the **full-width control panel**. Everything lines up in
  quarters — the 1/3 and 5/12 cells are superseded. The context panel ceases
  to exist (merged into the control panel); `lowerThird` is no longer a
  zone (the credit anchors to the player zone's bottom-left, sprouting up).
- **The one-size law:** cards and buttons share **exactly the same
  calculated value** — the 5:7 fit inside one button's control-panel
  allocation (height fit = 96% of the band; width fit = the six-share with
  self-consistent 6% gaps; whichever binds). The control panel is the
  limiting factor by ruling. The only secondary is the ruled split trim
  (slot / 1.2), and the buttons follow it — the two can never diverge. At
  1280×720 the box is 93.8×131.3; at 720×1600 portrait, 108.6×152.0.
- **The six-button panel:** a sixth button, **"B Book"** (the strategy
  card), sits alone on the panel's left; the five action buttons hold the
  right. Always enabled, key B, `book` on the bus; the card itself arrives
  in pt6. The gap between buttons shrinks itself (6% of the shared width)
  instead of the size ever yielding.
- **The shoe row reflects:** it plants at the shoe cell's **window-side
  edge and grows toward the pit** (eroding from the far end; the cut card
  still measured from the planted end). The vertical deck law is unchanged.
  Chip stacks (pt5) may **bleed upward into deck extra** from the chip
  column. The dealer's overflow bleeds into the **count hud cell** (its
  neighbor in band 2).
- **Readout placements:** **bankroll centered at the chip column's floor**;
  **table min/max centered at the pit's floor** (a small backing plate keeps
  it legible over the row at shoe tables). **Closed captions center on the
  border between bands 3 and 4** — horizontally and vertically.
- **The wood's material model (rewritten 2026-10-23 as a flow-field
  density):** seeded knots disturb a **stream function**
  `ψ(p) = flow(p) + Σ Sᵢ·ln(|p − cᵢ|)` — the grain flows along the window's
  long axis and *swirls around each knot* (potential flow), converging
  automatically as it nears the center. Every pixel colors from the annual
  phase through an **asymmetric ramp** (thin dark latewood, gradual
  earlywood spring-back, sharp year edge), modulated by **8:1 stretched
  fiber noise**, **ring-width years**, **figure bands**, a **knot core**
  (red-shifted near-black), and **baked light** (vignette + a top-left
  biased rim highlight along the felt). Placement stays seeded
  (rejection-sampled) with the **inverse-knot pass** filling the largest
  blank regions until **no blank 2-cell square remains** (law-tested:
  wall-to-wall grain, deterministic per seed). Rendered per-pixel at ½
  resolution and upscaled — soft, never aliased.
- **Nits of 2026-10-23 (amending E14):** the margin tightens to **1% per
  edge** (98% felt; the margin is one home — the solver's constant, which
  the cut-in shadow imports). The **shoe row's back is the card box
  rotated — card-sized 1:1 at every window, never yielding** (the old
  avail-driven yield shrank it at ~3× the card's rate); overflow shifts,
  never shrinks. The **cut sprite and erosion directions are uniform across
  horizontal rows** (the cut-th sprite from the plant, eroding from the far
  end) — the pen-0.75 mark reads 75% down the length. The **credit floats**
  — no box, a thick per-letter black outline — and **captions sit on the
  top DOM layer** (z 90). **Table rules ("S17 · Blackjacks Pay 3:2")
  center on deck extra's floor** — the third floor readout, config-driven
  until batch 2 derives them from the live ruleset.

**E15 — The cut, the shuffle, and the player's hand (ruled with FELT pt4
batch 2b):**

1. **The cut card is the pen made physical.** The cut card sits at
   `cutIndex = round(pen × total)` — the house's insertion, never the player's
   to choose. The shoe ends when the cut card surfaces; a round in flight
   completes first.
2. **The player's cut is rotation only.** `Shoe.cut(at)` moves the `at` cards
   in front of the cut to the back, in order; the card directly after the cut
   card deals first. The cut chooses *which* cards play, never *how many*.
   Clamped to 10–90% of the shoe; a fresh-shoe act; player input, not
   randomness — the seeded replay law holds (a replay includes the cut).
3. **The flow on the felt:** the cut surfaces → "last hand" announced, the red
   card slides sideways to the bottom of deck extra → after the final settle:
   the shuffle animation (seeded arcs, Z reshuffled, ~1s) → the deck draws to
   center-screen enlarged → the player carries the red cut card (top edge on
   the pointer, bottom-center on the cursor; arrows step it, each step
   announced) → click/Enter sinks it down into the stack → the front part
   lifts out, drops, and slides underneath —
   the rotation applied to the sim as it settles → the dealer slides the cut
   card out, tracks it to the pen mark, seats it → the deck returns to its
   zone at true size → dealing resumes.
4. **Skip tiers:** the generic skip ends one piece; D (Standard Cut) skips the
   entire sequence and applies the halfway cut.
5. **The standard cut is exactly 50%.** Deterministic.

   *Amended (batch 2b.4, 2026-10-24): the carried card rides **bottom-center**
   on the pointer and **sinks** into the deck at the seat; the seat interleaves
   into the deck's depth order; the cut card is a baked texture in an Image —
   center-origin, moved by the same law as every card. Nothing that moves is a
   Graphics.*

## Erratum E16 — the campaign ladder's parameters (ruled 2026-10-25, sim-informed)

The final game's level mechanics, settled by simulation. Constants:

- Promo chip drop rate: **1/20** on main bets, **1/10** on side bets.
- Playing multiple spots: **+1 minimum bet for each spot past the first.**

Levels (shoe, penetration, rules):

| Level | Shoe | Pen | Rules |
|---|---|---|---|
| Tutorial | 1 deck, dealt to completion | 100% | S17, 3:2 blackjack |
| 1 | 2 decks | 50% | S17, 3:2 blackjack |
| 2 | 6 decks | 75% | H17, 3:2 blackjack |
| 3 | Continuous Shuffling Machine | — | H17, 6:5 blackjack |
| Bonus | 8-deck Spanish 21 | 75% | H17, redoubling |

Side bets (trademarked names replaced with generic equivalents — game
mechanics cannot be copyrighted):

- Tutorial: Over 13, Under 13
- Level 1: Perfect Pairs 25/10, Royal Match v3
- Level 2: Lucky Ladies (payout table A), Buster Blackjack
- Level 3: Lucky Lucky, 21+3 (payout flat 9)
- Bonus: Match the Dealer, Buster Spanish

Buy-ins and win conditions (win = winnings **above** the buy-in — total
bankroll at a win is buy-in + winnings, minimum; a minimum of **one full
deck/shoe** must be played before a level can end):

| Level | Buy-in | Winnings to win |
|---|---|---|
| Tutorial | $75 | $40 |
| 1 | $500 | $200 |
| 2 | $2,000 | $1,500 |
| 3 | $5,000 | $6,000 |
| Bonus | $8,000 | $12,500 |

*Flags: the CSM belongs to the machine era (roadmap 0.12.0); **redoubling is a
core gap** — the resolver doubles once, and the bonus level's 8D-redouble
Walker indexes require it before 0.10.0; multi-spot play confirms the
multi-hand engine feature on the roadmap.*

## Erratum E17 — the money law (ruled 2026-10-27/28, the money rework — RATIFIED 2026-10-29)

1. **The inventory is the single source of truth.** Every chip on the felt has
   exactly one place (`rack | slot 1–6 | bet line | winnings | insurance |
   held`); bankroll is *derived* — the sum over all places, money at risk
   included — and game-over derives (bankroll below the table minimum while
   idle). No other ledger exists; the driver owns no count. Minting happens
   only on house payouts, burning only on losses; the house never fronts
   money. Underfunded doubles, splits, and insurance are refused by a funds
   gate — the rack **plus the saved slots** — before the core sees them,
   captioned when it bites, and the gate is re-read live while a prompt is
   open. A shortfall the rack can't cover is **auto-drafted from the saved
   slots**: chips fly from the bay, announced.
2. **Six saved bet slots.** Physical chip staging at the tray's floor (2×3). A
   slot holds a chip **multiset**, never a dollar amount: drag-in adds,
   drag-out returns to the rack, right-click break works everywhere. Keys 1–6
   are **set-only** bets: the standing bet flies home, the slot's chips take
   the circle, and the slot restages its exact multiset from the rack — by
   **cage exchange** (fill-then-color-up) whenever the rack lacks the
   denominations. A slot **remembers its worth**: player edits rewrite the
   memory, drains never do — and when the rack recovers, the bay restages by
   cage exchange, quietly. Slot contents persist between sessions (the
   memory is the persisted truth) and refill after the buy-in by the same
   exchange.
3. **No auto-bet.** The game never assumes a wager: no repeat logic, no ramp
   helpers. An empty circle refuses the deal, announced. Repeat is pressing
   the same key. Table min/max enforce at the deal as ever.
4. **Chip actions.** Right-click breaks a stack's top chip; double-click
   color-ups a stack of two or more (a lone piece stays a fidget); clicking
   the bankroll readout sorts the rack denomination-first, highest back to
   lowest front. Coins flip true (`Math.random` — decoration RNG, outside the
   seeded streams), park where they lie, and are found by the sort.

## Erratum E18 — the felt law (ruled 2026-10-27/28, the nit sessions — RATIFIED 2026-10-29)

1. **The boot ceremony is one beat.** Buy-in rain and saved-slot fills fly
   together; slots fill by cage exchange; the rest of the rack keeps its dealt
   shape — the rack never color-ups at boot.
2. **The cut ceremony holds the felt.** The driver stays busy through the
   whole ritual; Deal during it skips the animation and queues the hand, which
   fires the moment the ritual lands. A fresh shoe opens **idle** — no
   automatic first hand: the player bets, then deals.
3. **The tray sort, from first principles.** Count the slots (the tray
   lattice in reading order, extended downward a row at a time as needed);
   count the stacks (every loose chip — parked coins included — grouped by
   denomination descending, capped at twenty); assign stack *i* to slot *i*.
   Cells are the bottom chip's footprint; tall stacks overlay upward freely.
   No spill runs during a sort — overlap is impossible by construction.
   Organic (non-sort) merges keep a collision-checked fallback.
4. **Stacks re-seat on composition change.** Every merge, landing, or zone
   adoption re-seats the pile denomination-descending, pieces crowning. The
   riffle's deliberate interleave is exempt until the next real change.
5. **The bet circle sits on the border.** Every betting circle centers on the
   player/controls border line; chips center in it; the player's cards rest on
   its top with a small felt margin.
6. **Speech rides the count hand-by-hand.** The count speaks after each
   settle (the betting number) and inside every play prompt (the index
   number) — and never at shoe break, where it is 0/0 by definition. One
   string, two sinks (E8 stands); the caption toggle silences only the band.

## Erratum E19 — one chart, one I18, deck-counted insurance (ruled 2026-10-29 — RATIFIED 2026-10-29)

1. **The shoe chart is law for every deck count.** Basic strategy (hard, soft,
   pairs), the late-surrender overlay, the Illustrious 18, and the Fab 4 are
   the canonical multi-deck (shoe) sets — used unchanged for gameplay, the
   referee, the Book, and every simulation, at every deck count. Per-deck-count
   strategy tables and index sets are out of scope. ("This ain't Casino
   Verite.")
2. **Insurance alone is deck-counted**, judged on the **floored true count**
   against the **ruled integer indices — 1 (one deck), 2 (two), 3 (six and
   eight)** — the practical rounding of Wong's exact indices (1.4 / 2.4 /
   3.0 / 3.1), so the judgment and the mistake line print the same number.
   (Amended by ruling 2026-10-29; the exact values are the provenance.)
3. **RSA (resplit aces) is a level ruleset toggle** — a pure player bonus for
   the easy levels. Strategy never changes for it: resplitting aces is
   legality only, and the pair chart already splits aces.

**E21 — the side-bet catalog is final; no progressives; the drop economy is flat (ruled 2026-11-05):** the merge payload's nine real-generic bets are the final roster — the ruled record with the Wizard-of-Odds-pinned paytables is `docs/sidebets.md`: Over 13/Under 13 (Tutorial, 1D, aces count one, exactly 13 loses), Perfect Pairs 25/10, Royal Match v3, Lucky Ladies (table A), Buster Blackjack (v1), Lucky Lucky (PT1), 21+3 (flat 9), Match the Dealer, Buster Spanish. **Superseded:** S1's "fictional names; countable early, degenerate late; Queen Bee + Break the Bank ubiquitous"; S7's whole fictional catalog — Queen Bee, Break the Bank, Lucky Thirteen, The Meter, The Prize Wheel, the per-bet promo-odds tiers, the era 5–7 slot economy, the camouflage −10-heat hook; S11's "Queen Bee, Break the Bank, Lucky Thirteen"; TheMeter's pseudocode; and the save shape's `meter_pool`. **No progressives exist in the game design** — no meter bets, no wheel scene, no shared meters, no grand/major/mini tiers. **The drop economy is flat:** every payout chip rolls at its bet type's rate — **1/20 on main-bet payouts, 1/10 on side-bet payouts** — and **buy-in chips roll 1/20 each**; **there is no pity**. On a hit the minted chip is a promo chip (rarity rolled by S4's ~70/25/5). The fishing law survives in one line: the worse the EV, the better the drop rate — the siren bets are genuinely tempting, and the temptation is exactly the design. The heat accrual's "side bet played −10" hook is unaffected.

**E22 — the two-dial heat system (ruled 2026-11-16, the prototype branch `heat-system-poc`):** the heat model is two dials plus a decision, superseding E20's "design-pending" roster question and S8's accrual table. **Dial 1, the Streak Watch:** count-blind, bet-blind — the pit boss's eyes know only that you are winning. Four consecutive won rounds (pushes neutral) turn the eyes on: "The Pit Boss is Watching," and the meter appears. **Dial 2, the Heat Gauge:** count-aware and bet-aware — the eye in the back room correlates your play against the shoe. Suspicion gains: a raise made while the floored TC ≥ +1 (**+15**; **+20** at 2× or more — S8's big-bet line, retained), each correct I18/F4 deviation (**+8** — the crime is being right), the loud reads (**+20** — index insurance, the at-index 10-10 split; S8's loudest values, retained). **The gauge starts at 50 and accrues silently before the first watch at half rate** (the reveal's horror: the file was open the whole time); coolers run full rate always — any side wager **−10** (E21's kept hook), each visible blunder **−5** (non-basic non-index acts and off-index insurance takes — the fish hedge cools), lowering the bet while TC ≥ +1 **−6**, a loss streak (3+ consecutive losses) **−3** per further loss (**+3** more when the streak's lost wager was a big raise), a lost staked Tourist tears the file to zero, a staked Camouflage halves gains. **The Decision:** gauge ≥ 100 fires the next placard in ladder order (no repeats within a session) and re-arms at 50 — E20's escalating stack; gauge 0 held 12 rounds while watched returns the player to normal (the gauge stays where it fell — the clean file banks). **The watch's minimum run (ruled 2026-11-21):** the mount holds at least 20 rounds before any return — the pit's attention never evaporates in a turn; the zero-hold counts only once the floor is served. Everything dies at the session boundary (ruled 2026-11-12). **The no-absence law:** the player plays every hand — no effect may resolve through sitting out, breaks, or leaving the shoe; heat is answered only by playing worse on purpose, which makes the cooler menu the only pressure valve. **The marketing law:** every placard ships announced as a favor, corporate-marketing energy. **The pit never rigs** — every effect is a rules, information, or economics change; never a stacked deck.

**The ruled 12-effect roster** (draw order = the escalation ladder; the pitch is the placard's line): **Tier 1 courtesy** — New Player Orientation Pamphlet (covers the RC/TC HUD; the felt counts blind — antidote Hot Hand), California Rules ($1/round collection — Insurance Scam prints it back), The Side Bet Renaissance (all side wagers suspended, insurance exempt — Scam again, the surviving channel); **Tier 2 rules** — Push 22 (a dealer 22 pushes main wagers; side bets read the raw total — Push Power converts it back), European Rules (ENHC, standard tables only: no hole card, a dealer natural takes doubled/split wagers in full, Peek and Perfect Prediction see nothing, insurance offered and settles at the dealer's second card — Airbag), The Promotion (table min ×5; against the Mandate the higher floor wins, E2's stricter-wins — antidote open); **Tier 3 count war** — The Half-Shoe (pen × 0.5 immediately via Deep Pen's own session dial inverted; no shuffle, the count survives — Deep Pen claws it back), Fresh Setup (wash at pre-deal TC ≥ +2 — Psychic's sight survives the wash), The Mandate (E2's flat-lock, re-armed each shoe — Martingale's Ghost), We're an Eight-Deck House (decks +2 with a fresh setup — Perfect Prediction); **Tier 4 the human game** — Company at Third Base (one extra unseen, uncounted burn before every player-requested draw — antidote open, Camouflage flagged), The Machine (CSM, refill every hand — Peek survives it).

**The 2M-hand measurement** (`npm run sim -- --suite heat`, 6D S17 DAS LS 75% pen, I18+F4 ramp 1-12, EV% of initial bet vs the +0.703% no-heat baseline): Push 22 **−7.09** (the sledgehammer — a feel check for tier 2), Fresh Setup **−1.45**, Pamphlet **−1.10**, the Machine **−1.03**, Half-Shoe **−0.96**, California **−2.49** (the $1/round arithmetic at $25 units), the Mandate **−0.78**, the Promotion **−0.83** (avg bet 5.24 — the floor is the tax), Eight-Deck **−0.27**, the shill **−0.19**, European **−0.01** (the doubled-line exposure washes against surrender-before-natural for this profile — its teeth are killing the hole-card chips, exactly its role); the Renaissance **+1.75** against its side-bet control (the leak's price, paid back). Live dynamics at 2M hands: the pure counter maxes **0.55 placards/session** (EV +0.17%, the arms race's price −0.53) and never cools (531 zero-returns in 20,000 sessions); the leaking counter (one Lucky Lucky every round) pins the gauge at 1.5 and fires once in 20,000 sessions at the leak's −1.75 EV price; the flat-bet tourist watches at 61% (dial 1's jurisdiction) and fires **zero** placards with a 0.0% tell rate — the dial separation is measured; a staked Camouflage quarters the placard count (10,950 → 2,504) and pays +0.46% EV.

**Superseded by E22:** S8's PB accrual table and its "only while watched" gate (re-ruled by silent accrual — the pit builds the file before it looks); the v0.8.0 exit test "heat accrues only while watched"; the S8 tell values survive only as the E22 gains' lineage. E20's "diegetic presentation (no numeric meter)" is scoped: the number is law in `src/core/heat.ts` and the harness; the felt's presentation stays diegetic (the post-PoC skin — heat lamps, the spotlight, the PB's states). **Open, ruled with feel after the PoC:** the Promotion's and the shill's antidote pairings; diagnostic placard selection (the current draw is the fixed ladder — the measured counter's placards are all pamphlet, because a session maxes once); Push 22's tier-2 magnitude; Boring Bob and Team Player stay retired with E6's roster (Camouflage and Tourist are the heat pair).

**E23 — the heat rebalance and the balance-ordering law (ruled 2026-11-23, the 0.5.0 pre-merge pass):** E22's first draft was too forgiving — the measured counter's gauge sat at its opening value (the ambient mercy canceled the tells) and the ladder never escalated past rung one (a sitting maxed once, the re-arm sitting at the start value). The rebalance, in `HEAT_TABLE`: **the ledger law** — a won round while the meter is on the table gains **+2 per unit staked** (the big win under the boss's nose reads loudest; gated on the watch — the room must see it — and the watch-firing round's own win counts, dial 1 mounting before dial 2 reads); the Decision **re-arms at 60** (the arms race accelerates within a sitting); the loss-streak mercy slashed to **−1** per further loss and the raised-loss extra **cut entirely** (the house no longer relaxes for free); the blunder cooler **capped at the first blunder of the round** (a string of blunders reads as drunk, not as camouflage). **The balance law is a test target, not a feel claim** — `tests/heat-balance.test.ts` pins the ruled ordering at the fixed seed (150k hands per persona, inside the `npm run check` gate), and every deliberate heat run prints the ORDERING verdicts: **the ignoring counter is nailed in ≥ 90% of up-sittings** (measured 96% at 2M — 1.46 placards per up-sitting, the ladder climbing into tier 2), **the tactical leaker — sparing leaks (one Lucky Lucky) while watched at gauge ≥ 95 — fires under 80% of the counter's rate** (measured 0.88), **the basic tourist draws less than either counter yet still draws on the streaks** (measured 0.76, cover 72%), and the purely random persona is **measured, never ruled** (uniform legal play and uniform 1-12 wagers; it lands coldest — 0.25 placards per sitting — because a −43%-EV random rarely strings the four wins that mount the watch, yet fires at counter-rate when up, on accidental hot-count raises at whale-sized wagers). Evidence: `results/heat-e23-balance.txt`. **Known tensions, ruled open:** Push 22's tier-2 magnitude (the −7.09% isolate outlier, unchanged this pass); the coward's paradox (the always-leaking cooler's EV now beats the counter's — the placard tax exceeds the leak tax); the Camouflage chip's measured worth (~0.66% EV over the naked counter — a feel call on its uncommon stamp); and the E22 measurement paragraph above records the first-draft dynamics (0.55 placards per session, ladder depth one) — superseded by this erratum's numbers.

**E24 — the settle law, the placard title, and the rulecard law (ruled 2026-11-23, the heat FX suite):** Three laws ride one ruling. **The settle law:** after a placard fires, the Decision is locked for **20 rounds** (`placardCooldownRounds`) — the gauge parks at cap while the previous effect settles (the file can't get fuller while the house executes) and the next placard hangs at the expiry settle if the gauge still sits at cap; a drop below the cap during the lock is honest (the gauge sits where it fell); the session boundary clears the lock with everything else. The measured cost is nil — the counters' natural inter-fire gaps already exceeded 20 rounds (counter 1.44 fires/up-sitting unchanged at 150k, lock-blocked rounds: 1), and the E23 balance order held 4/4 untouched. **The arrival law:** every placard ships with a big center-felt title — the diegetic name bloomed over a dark wash, the marketing line beneath, tier-scaled ink, hold, and shake (tier 4 arrives with the full dread) — plus a synthesized sting per tier (`heat-tier-1..4`, the side-bet motif family's shape, zero assets); the meter pins full and breathes while the lock holds, the acting state. The rules window names them **heat effects** — "placard" is house jargon and left the player's vocabulary. **The rulecard law:** every player-facing rules string is terse casino tenor — "Blackjacks pay 3:2" is the ruler; no padding sentences; no em dashes anywhere in display text. The rules window's effect blocks show name + the new `plain` rulecard line only (the dev-note `note`, the `Attacks:` line, and the chip answer left the window); the standing rules prose de-padded; "THE PIT'S PLACARDS — NONE HANG" is gone (the empty state reads "None."). The debug door grew the hang: any of the twelve effects hangs through the real fire path (`forcePlacardDebug` — the announce, the ledger, the surgery, and the title all fire), with a clear door (the sitting boundary). **Amended 2026-11-23 (Addendum 162): the pamphlet made flesh** — the paper physically parks over the count HUD (tap it for the house's myth window, the `Guide` button is its keyboard/SR door), and the covered count never speaks: the settle's count line skips and the play prompt is phrased count-blind while the pamphlet hangs. The fire chain was repaired the same session: `chipPort` had never forwarded `heatPlacard`, so the E24 title played nowhere until the link landed. Gates: the E23 balance gate 4/4 at 150k under the cooldown; `npm run check` green (736 tests, map 109 modules, a11y lint 68 files, credits 0 FAIL; the axe trio's standing load note applies — 8/8 in isolation).


