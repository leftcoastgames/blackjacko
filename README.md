# Blackjacko

A card-counter blackjack campaign game — Balatro-shaped, accessibility-first.
A pure-logic core (blackjack + Spanish 21) with a verification harness behind
it, and a Phaser 4 front-end in front. Count cards, take the side bets,
survive the heat, and climb the campaign.

**Play:** <https://bj21.dunaway.io>

![The blackjacko table](docs/assets/hero.png)

[![Documentation Status](https://readthedocs.org/projects/blackjacko/badge/?version=latest)](https://blackjacko.readthedocs.io/en/latest/)

Status: shipped · live at bj21.dunaway.io — 0.4.0 released, 0.5.0 in flight

## The gate

```sh
npm install
npm run check      # typecheck + tests + map audit + build + a11y lint + credits verify
npm run dev        # the vite dev server
npm run e2e        # the Playwright tier (a deliberate act, never a gate)
```

`npm run check` is the only court: nothing is done until it is green.

## Layout

- `src/core/`, `src/sim/` — the engine-free pure logic (Phaser never enters)
- `src/scenes/`, `src/ui/` — the Phaser presentation
- `docs/` — `instructions.md` (the rules), `current_plan.md`, `spec-0.2.md`
  (design law), `dev_log.md`, and the generated `PROJECT_MAP.md`
- `scripts/` — build, projectmap, deploy, probes

## Deploy

`deploy.sh` runs the ritual (sourcing `standards/deploy/deploy-lib.sh`):
gate → build → rsync → verify. Targets live in git-ignored config:
`deploy.local.json` (see `deploy.local.example.json` for the schema), or
the machine-shared `~/projects/shared/deploy.local.json`.

## Credits

Blackjacko is built by Corey Dunaway (corey@dunaway.io). Asset
attribution lives in [`LICENSE.ASSETS`](LICENSE.ASSETS) and
`card-images/license_reference.txt`; the fleet conventions live in the
[standards repo](https://github.com/leftcoastgames/standards).

## License

- **Code**: GPL-3.0-or-later — see [`LICENSE`](LICENSE)
- **Original art** (the chip set): CC-BY-SA-4.0 — see [`LICENSE.ASSETS`](LICENSE.ASSETS)
- **Deck art**: Kenney (CC0) + Pixabay contributors (Pixabay license) —
  attributions in [`LICENSE.ASSETS`](LICENSE.ASSETS)
