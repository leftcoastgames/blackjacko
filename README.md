# Numero

A game about card counting.
Fully screen reader accessible.

**Play:** <https://bj21.dunaway.io>

![The Numero felt.](docs/assets/hero.png)

[![Documentation Status](https://readthedocs.org/projects/blackjacko/badge/?version=latest)](https://blackjacko.readthedocs.io/en/latest/)

Status: shipped · live at bj21.dunaway.io: 0.4.0 released, 0.5.0 in flight

## The gate

```sh
npm install
npm run check      # typecheck + tests + map audit + build + a11y lint + credits verify
npm run dev        # the vite dev server
npm run e2e        # run the full Playwright test
```

`npm run check` is the only court: nothing is done until it is green.

## Credits

- **Kenney**, CC0: the deck tilemaps and the card fonts (multiple assets; the full list lives in LICENSE.ASSETS).
- **TJ Free**, Pixabay license: `tjfree-card-7031432.svg` ([Pixabay](https://pixabay.com)).
- **OpenClipart-Vectors**, Pixabay license: the `openclipartvectors/*` set ([Pixabay](https://pixabay.com)).
- **WikimediaImages**, Pixabay license: the `wikimediaimages/*` set ([Pixabay](https://pixabay.com)).

AI tooling: [GLM](https://z.ai) by z-ai: code and tooling assistance throughout.

Special thanks to the card-counting literature; variants of their tables are this game's canonical correct strategy:

- Stanford Wong: *Professional Blackjack*
- Katarina Walker: *The Pro's Guide to Spanish 21 and Australian Pontoon*

## Licenses

All code is GPL-3.0-or-later.  All creative work made by LCG is CC-BY-SA-4.0.

