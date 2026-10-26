# The Effects Catalog — the `effects-testing` branch

> **What this is:** the full inventory of the juice harness built on the
> `effects-testing` branch — every VFX and SFX, its menu id, whether it fires
> live during play, and one line on what it does. Built for the pare-down
> review: play the game, open the harness, trigger everything, and cut what
> doesn't earn its keep.

## How to review

1. `npm run dev`, open the felt.
2. Press **` (backquote)** or the **FX** button (top right) — the harness panel opens.
3. Every row: **checkbox** arms/disarms the effect for live play; **▶ / ♪** triggers it immediately in isolation (works even when disarmed).
4. Section headers carry **all on / all off**; the filter box searches ids and labels; **PANIC** destroys every live transient and stops ambient loops.
5. Master **mute** and **volume** ride at the top of the panel.
6. Arming persists in `localStorage` (`bjfx.vfx`, `bjfx.sfx`) across sessions.

**Notes for the eyeball pass:**

- Camera filters (vignette pulses, desaturation) require WebGL — they no-op on canvas fallbacks.
- Audio wakes on the first pointer/keystroke (browser autoplay law); the harness resumes it on any trigger too.
- The dealer-bust glass fires on a heuristic: a player win over a four-plus-card dealer row. Rare false positive: a player 21 against a four-card dealer 17–20.
- VFX rows trigger with **demo actors** (a card at the pit, chips at the bet spot) when the real table is empty — that's the isolated-review mode. During live play the same effects run on the real sprites.
- One new devDependency: `jsdom` (pinned 27.4.0) — the registry test needs a DOM to import Phaser under vitest.

## Live wiring

The driver's render port is wrapped by a tap (`src/ui/fx/tap.ts`): every port
call forwards untouched, then emits an FX event once its animation lands. The
director routes events to every armed, wired effect. Wired moments:

| Event | Fires on |
| --- | --- |
| `deal` | every card landing (dest, line, role, card byte) |
| `hole-revealed` | the hole flip |
| `line-created` | splits |
| `settle` | each line's outcome (win/lose/push/bust/blackjack/21/super/rescue/surrender) |
| `burn` | the burned card |
| `round-start` / `round-end` / `shuffle` | the round and shoe boundaries |
| `counts` | every count update (rc, tc, dealt, cutAt) |
| `bankroll` | bankroll changes (units, prev) |

Promo-chip and side-bet effects are **debug-trigger only** until those
mechanics land — their `play()` closures are written against the same live
table surfaces so wiring later is one emit away.

## VFX inventory (72)

### Cards (10)

| id | live | does |
| --- | --- | --- |
| `card-land-snap` | deal | squash-and-stretch landing + micro camera drop + snap |
| `card-felt-ripple` | deal | expanding ring from the landing point |
| `card-motion-streak` | deal | glow dots streak from shoe to landing |
| `hole-thunk-fx` | deal (hole) | heavy squash, dark pulse, low thud |
| `shoe-glint` | deal | spark flash at the shoe's mouth |
| `flip-shine-fx` | hole-revealed | light-streak sweep across the hole card + camera blink |
| `burn-whisk` | burn | streak to the discard tray |
| `card-settle-tap` | line-created | cards reseat-bounce on a split |
| `dealer-ace-menace` | deal (dealer ace up) | rotating red sigil halo + drone |
| `dealer-ten-thud-fx` | deal (dealer ten up) | camera drop + dark flash + sub boom |

### Settlement (16)

| id | live | does |
| --- | --- | --- |
| `result-stamp` | settle | WIN/LOSE/PUSH/… rubber stamp slam |
| `win-hop` | settle (wins) | staggered card hop |
| `loss-droop` | settle (lose/surrender) | grey tint + droop angle |
| `push-shrug` | settle (push) | synchronized left-right tilt |
| `bust-scatter` | settle (bust) | slam + hand flings off the table |
| `blackjack-cascade` | settle (blackjack) | backflips + gold ring burst + flash |
| `win-coin-shower` | settle (wins) | coin eruption scaled by tier |
| `confetti-burst` | settle (dealer bust / super) | shard rain from above |
| `dealer-bust-glass-fx` | settle (heuristic) | white flash + shard explosion + big shake |
| `player-21-shield` | settle (21/super) | gold sheen pulse + shield ting |
| `split-mirror-zip` | line-created | two glow streaks fly apart |
| `payout-odometer` | bankroll (+) | rolling +N count-up |
| `bankroll-delta` | bankroll | green/red delta float |
| `streak-flames` | settle | fire at 2+ win streak, frost at 2+ losses |
| `slow-mo-reveal` | hole-revealed | zoom pulse + audio bend |
| `all-in-desaturate-fx` | round-start | grayscale breath + hush/release |

### Chips & payouts (9) — debug-trigger on demo stacks

`chip-place-pop`, `stack-ladder-fx`, `payout-cascade-fx` (also bankroll-wired),
`loss-rake-fx` (also bankroll-wired), `push-nudge-fx`, `chip-tremble-fx`,
`bet-spot-swirl`, `coin-rain`, `smoke-puff`.

### Tension overlays (13)

| id | live | does |
| --- | --- | --- |
| `thermal-grade` | counts | persistent wash: icy blue ↔ gold with the true count |
| `count-seismograph` | counts | corner sparkline of the running count |
| `shoe-glow-hot` | counts | the shoe glints when TC ≥ +2 |
| `cut-card-banner` | counts (edge) | LAST HAND stamp at the cut crossing |
| `letterbox-pressure` | manual | cinematic bars + zoom + heartbeat |
| `heartbeat-fx` | manual | camera double-thump + vignette breath |
| `vignette-pulse-fx` | round-start | edge darkening pulse |
| `dust-motes` | round-start | drifting dust in the spotlight |
| `spotlight-focus` | manual | darkness with one held circle on the bet |
| `camera-creep` | manual | drift toward the dealer and back |
| `crowd-hush-fx` | manual | dim + murmur duck |
| `fuse-fizz-fx` | manual | spark trickle at the bet spot |
| `dealer-menace-fx` | deal (dealer hits) | tick + ripple per dealer draw |

### Promo chips (15) — debug-trigger, demo actors

`promo-beam-drop`, `promo-shockwave`, `promo-sigil-hologram`,
`promo-palette-possession`, `promo-burning-stake`, `promo-heartbeat-chip`,
`promo-shatter-fountain`, `promo-porcelain-snap`, `promo-void-stamp`,
`promo-quicksand-sink`, `promo-moment-silence`, `promo-scorch-mark`,
`promo-mitosis`, `promo-expiry-poof`, `promo-binary-orbit`.

### Side bets (9) — debug-trigger, demo actors

`sb-over-under-mirror`, `sb-pairs-unison`, `sb-royal-match`, `sb-lucky-ladies`,
`sb-buster-demolition`, `sb-lucky-well`, `sb-213-poker-kit`,
`sb-match-dealer-echo`, `sb-flamenco`.

## SFX inventory (115)

All synthesized live through Web Audio — no sample files anywhere. One master
bus (gain → lowpass → compressor), one shared pentatonic ladder, ~14-voice cap,
and a test seam (inject a fake engine; the whole book runs headless).

- **Cards (11):** `card-flit`, `card-snap`, `card-slide`, `card-flip`, `hole-thunk`, `bust-slam`, `shoe-chik`, `riffle-shuffle`, `peek-hiss`, `settle-tk`, `cut-slice`
- **Chips (9):** `chip-place`, `chip-stack-ladder`, `chip-toss`, `payout-cascade`, `loss-rake`, `push-bump`, `chip-topple`, `chip-tremble`, `tray-refill`
- **Actions (7):** `act-hit`, `act-stand`, `act-double-echo`, `act-split-zip`, `act-surrender`, `act-insurance`, `act-bet-lock`
- **Dealer (10):** `dealer-flit`, `dealer-bust-glass`, `dealer-bust-glass-big`, `dealer-bj-sting`, `dealer-exhale`, `ace-menace`, `ten-thud`, `dealer-draw-tick`, `held-breath`, `dealer-ack`
- **Resolution (14):** `win-s`, `win-m`, `win-l`, `lose-muffled`, `lose-wah`, `blackjack-fanfare`, `player-bust-splat`, `21-ting`, `streak-note`, `odometer-ticks`, `kaching`, `all-in-hush`, `hush-release`, `lowbank-heartbeat`
- **Tension (10):** `heartbeat-tension`, `count-drone`, `vignette-sub`, `letterbox-whumm`, `crowd-hush`, `crowd-rush`, `slowmo-duck`, `fuse-fizz`, `cap-creak`, `split-pingpong`
- **Spanish 21 (8):** `sp21-five-card`, `sp21-678-reels`, `sp21-777-bells`, `sp21-super-bonus`, `sp21-unbeatable`, `sp21-redouble`, `sp21-rescue`, `sp21-paytable-zap`
- **Side bets (26):** the Over/Under mirror (`sb-over`/`sb-under`/`sb-teeter`), the Pairs unison (`sb-pairs-perfect`/`-colored`/`-mixed`), Royal Match (`sb-royal-fanfare`/`sb-royal-full`), Lucky Ladies (`sb-ladies-flutter`), Buster tiers (`sb-buster-1`/`-2`/`-3`, `sb-buster-creak`), Lucky Lucky (`sb-lucky-well`, `sb-lucky-777`), the 21+3 kit (`sb-213-flush`/`-straight`/`-trips`/`-sf`/`-suited`), Match the Dealer (`sb-mtd-echo`/`-suited`/`-double`/`-miss`), Buster Spanish (`sb-busterspanish`, `sb-busterspanish-ole`)
- **Promo (14):** `promo-activate`, the family motifs (`promo-motif-void`/`-gold`/`-mirage`), `promo-win`, `promo-loss`, `promo-crackle`, `promo-heartbeat`, `promo-shatter`, `promo-porcelain`, `promo-silence`, `promo-poof`, `promo-orbit`, `promo-house-drone`
- **UI (6):** `ui-hover`, `ui-press`, `ui-unlock`, `ui-menu-open`, `ui-menu-close`, `session-tally`

## Architecture (one screen)

```
src/ui/fx/            the VFX system
  types.ts            FxEvent / FxDef / FxContext — the vocabulary
  director.ts         registry, routing, persistence, panic, shake budget
  tap.ts              the render-port wrapper that emits events
  helpers.ts          stamps, bursts, washes, floats, vignette, desaturation
  textures.ts         every texture drawn on a canvas at runtime
  effects/            six batches: cards, settle, chips, tension, promo, sidebets
src/ui/sfx/           the SFX system
  engine.ts           Web Audio primitives (tone/sweep/noise/chime/thud/pluck/arp)
  recipes.ts          the 115-sound book on one pentatonic ladder
  director.ts         registry, arming, master bus, persistence, test seam
src/ui/debug/menu.ts  the DOM harness: toggles, triggers, sections, panic
```

The whole system hangs off two objects built in `feltscene.create()`; the
driver's only change is receiving `tapPort(renderer, …)` instead of the raw
renderer. `npm run check` gates the branch (typecheck + 206 tests + docstring
audit + a11y lint); the new suites are `tests/fx-registry.test.ts` and
`tests/sfx-recipes.test.ts`.
