# docs/sidebets.md — the side-bet research record (E16 roster)

**Status:** the ruled reference for every side bet in the simulator and the
felt. Paytables below are the researched rulings; the sources are cited per
bet and the closed-form fractions were hand-verified (and, where marked,
re-derived by exact full-shoe enumeration in `scripts/check-sidebet-ev.ts`)
before the battery targets were locked. The battery: `node src/sim/cli.ts
--suite sidebets`.

## The roster and its levels (E16)

| Level | Game | Side bets |
| --- | --- | --- |
| Tutorial | 1D BJ, S17, 3:2, dealt to completion | Over 13, Under 13 |
| 1 | 2D BJ, S17, 3:2 | Perfect Pairs 25/10, Royal Match v3 |
| 2 | 6D BJ, H17, 3:2 | Lucky Ladies (table A), Buster Blackjack |
| 3 | 6D BJ CSM, H17, 6:5 | Lucky Lucky, 21+3 (flat 9) |
| Bonus | 8D Spanish 21, H17 | Match the Dealer, Buster Spanish |

## Researched rules and paytables

### Over 13 / Under 13 (Tutorial, 1D)

The player's first two cards; **aces count one** (the hard total); both bets
pay even money; **exactly 13 loses both**. Single-deck combinatorics (the
Snyder lineage): over 618/1326 combos, under 596/1326, exactly 13 112/1326.

- Over 13 EV = −90/1326 = **−6.787%**
- Under 13 EV = −134/1326 = **−10.106%**

Source: WoO "Under/Over/Exactly 13" (page id in the side-bet index); the
forum cross-check ("~10% under, ~6% over" at one deck, Wizard of Vegas).

### Perfect Pairs 25/10 (Level 1, 2D)

The player's first two cards. **Suited (perfect) pair 25:1; any other pair
(colored or mixed) 10:1** — the Pair Square "25-10" pay table, which WoO lists
at exactly our 2-deck Level 1 shape.

- EV at 2 decks = −11/103 = **−10.680%** (hand-verified; battery-exact)

Source: WoO "Pair Square" (the 25-10 pay table row; the 2-deck HE is 10.68%).

### Royal Match v3 (Level 1, 2D)

The player's first two cards. **Royal match (suited K-Q) 25:1; suited
blackjack (suited A + ten-value) 5:1; any other suited pair 5:2** — version 3
per WoO (the version with the separate suited-blackjack tier).

- EV at 2 decks = −286/5356 = **−5.340%** (hand-verified; battery-exact)

Source: WoO "Royal Match" version 3 (6D HE 3.70%; the 2D figure derived from
their combination formulas and confirmed by the battery).

### Lucky Ladies, payout table A (Level 2, 6D)

The player's first two cards totaling **20 — aces-high, so A-9 counts**
(hand-total 20). Tiers, top first: **Q♥ pair with dealer blackjack 1000:1;
Q♥ pair 125:1; matched 20 (identical ten-value cards) 19:1; suited 20 9:1;
unsuited 20 4:1.**

- EV at 6 decks ≈ **−24.71%** (our exact reconstruction: −24.70%)

Source: WoO "Lucky Ladies" pay table A (6D 24.71%). The A-9-as-20 and
dealer-blackjack-upgrade conventions were derived by matching the published
HE exactly (both are required to reproduce −24.71%).

### Buster Blackjack (Level 2, 6D H17)

**The dealer busting, tiered by the dealer's busted card count:** 3-4 cards
2:1 · 5 cards 4:1 · 6 cards 12:1 · 7 cards 50:1 · 8+ 250:1 — pay table 1.

- EV at 6D H17 = **−6.214%** (WoO); our battery reads −6.29% ± 0.04 (20M)

Source: WoO "Buster Blackjack" (pay table 1 analysis, 6D H17 dealer
probabilities). Note: WoO's pay-table listing shows "6 → 15" but their own
analysis table, return column, and HE-by-deck table are all computed with
**12** — the internally consistent number is used here. Evolution's variant
(1/2/9/50/100/250) and Mega Blackjack's are recorded on the same page.

**The dealer-completion ruling (ours):** when a Buster bet is staked, the
dealer **always plays the hand out** — including player-natural and
all-lines-busted rounds — so the side bet always gets its resolution and the
felt always gets its demolition moment. This matches WoO's standalone
dealer-probability math (their "dealer doesn't bust" row includes dealer
blackjacks, and the dealer completes in every other state); our battery's
−6.29% sits within noise of their −6.21%. Without the ruling the dealer skips
the draw on ~23% of rounds and the bet collapses to roughly −28%.

### Lucky Lucky, pay table 1 (Level 3, 6D CSM)

The player's first two cards plus the dealer's up card; **aces count 1 or 11**
(the best total). Tiers: suited 777 200:1 · suited 678 100:1 · unsuited 777
50:1 · unsuited 678 30:1 · suited 21 15:1 · any 21 3:1 · any 20 2:1 · any 19
2:1.

- EV at 6 decks = **−2.656%** (exact enumeration of all 5,013,320 combos)

Source: WoO "Lucky Lucky" pay table 1 (6D 2.66%). The exact enumeration via
`scripts/check-sidebet-ev.ts` re-derives −2.6556% through our own resolver —
the sim/battery agree within noise.

### 21+3, version 1 — the flat 9 (Level 3, 6D CSM)

The player's first two cards plus the dealer's up card as a **three-card
poker hand**: flush, straight, three of a kind, straight flush, **and a suited
pair ("pair+flush") all pay a flat 9:1**; unsuited pairs and junk lose. The
suited-pair tier is a flush containing a pair — it only exists multi-deck.

- EV at 6 decks = **−3.239%** (exact: −162,360/5,013,320; hit rate 9.676%)

Source: WoO "21+3" version 1 (the Las Vegas Hilton table; 6D 3.24%). The
suited-pair-as-flush convention comes straight from their combination table
(56,160 pair+flush combos at six decks).

### Match the Dealer (Bonus, 8D Spanish)

The player's first two cards vs the dealer's up card by **rank**, with suited
matches (same suit as the up card) paying more. 8-deck Spanish table: **two
suited matches 24:1 · one suited + one unsuited 15:1 · one suited match 12:1
· two unsuited matches 6:1 · one unsuited match 3:1.**

- EV at 8 Spanish decks = −2184/73153 = **−2.985%** (hand-verified;
  battery-exact; WoO −2.99%)

Source: WoO "Match the Dealer" (the 3/12 eight-deck table). The 6-deck table
is 4/9/13/15/18 (HE −3.06%) — recorded for when a 6D Spanish table appears.

### Buster Spanish (Bonus, 8D Spanish) — OUR derivation

No public Spanish-deck Buster product exists (searched; nothing published).
The ruling: **the Buster Blackjack spine unchanged — 3-4 cards 2:1 · 5 cards
4:1 · 6 cards 12:1 · 7 cards 50:1 · 8+ 250:1 — on the 384-card Spanish
shoe.** The battery measured the result at 8D Spanish H17:

- EV = **−6.72% ± 0.05** (20M hands) — in family with Buster Blackjack's
  −6.21%, a deliberate design landing: the bonus level's Buster is neither a
  trap nor a gift next to its level-2 sibling.

The dealer-completion ruling applies identically. The number is the battery's
own derivation, recorded here as the ruling; re-tuning is a battery act.

## Battery results (quick scale, 1M hands, seed 42 — 2026-10-27)

| Scenario | EV (measured) | Target | Verdict |
| --- | --- | --- | --- |
| sb-over13-1d | −6.815% ± 0.100 | −6.787% | PASS |
| sb-under13-1d | −10.146% ± 0.099 | −10.106% | PASS |
| sb-pairs-2d | −10.993% ± 0.358 | −10.680% | PASS |
| sb-royal-2d | −5.031% ± 0.210 | −5.340% | PASS |
| sb-ladies-6d | −25.724% ± 0.434 | −24.71% | PASS |
| sb-buster-6d-h17 | −6.288% ± 0.190 | −6.214% | PASS |
| sb-lucky-6d | −3.057% ± 0.297 | −2.66% | PASS |
| sb-213-6d | −3.129% ± 0.296 | −3.239% | PASS |
| sb-mtd-8d-sp21 | −2.749% ± 0.275 | −2.985% | PASS |
| sb-buster-spanish-8d | −6.817% ± 0.219 | −6.72% | PASS |

Higher-N confirmations: lucky-lucky −2.593% ± 0.067 at 20M (exact −2.656%);
lucky-ladies −24.777% ± 0.111 at 20M; buster −6.290% ± 0.043 at 20M;
buster-spanish −6.720% ± 0.048 at 20M.

## The felt (the test level)

The debug menu (backquote or the FX button) carries **TABLE — TEST LEVEL
(E16)**: the game toggle (Tony's 1D · BJ 6D H17 · SP21 8D H17), the two
side-bet slots (any two of the ten, duplicates never), and the side stake
($1/$5/$25). The config persists in `localStorage` (`bjfx.table`). Switching
the table restarts the shoe between rounds and the bankroll rides over. Side
stakes land as physical chips on the two gold side spots (solver-derived
`sideBetSpots`, left of the betting circle); losses fly, winnings land beside
the stake, and each settlement emits a `sidebet-settled` round event — the
announcement map phrases it, the chip port flies the money, and the FX tap
emits `sidebet` so every armed side-bet effect fires live.

Spanish 21 on the felt uses the 8D H17 bonus shape (no redouble — the
resolver doubles once; redoubling remains the flagged core gap from E16).
