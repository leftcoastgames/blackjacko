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

| Asset | Author | Source | License |
|:---|:---|:---|:---|
| Deck tilemaps + card fonts | Kenney | https://kenney.nl | CC0 |
| `tjfree-card-7031432.svg` | TJ Free | Pixabay | Pixabay license |
| `openclipartvectors/*` | OpenClipart-Vectors | Pixabay | Pixabay license |
| `wikimediaimages/*` | WikimediaImages | Pixabay | Pixabay license |

## License

All code is GPL-3.0-or-later. All creative work made by LCG is CC-BY-SA-4.0.

