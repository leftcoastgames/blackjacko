Done! Your chip photos are now a complete blackjack asset pack in download/blackjack-chips/.

What I made from your photos

Each photo pair had two different emblem designs per color, so you get 8 unique chips — every one circle-detected in the macro shots, cut with an antialiased transparent mask, white-balanced against the cardboard, and tone-normalized (whites read white, the washed-out red chip was rescued from your brighter alternate photo):

    White $1 — white-dprk / white-yugoslavia
    Red $5 — red-china / red-star-wreath
    Green $25 — green-mongolia / green-republic
    Black $100 — black-ddr / black-ussr

The half dollar

I searched the web, picked a clean 1964 Kennedy obverse (proof-sharp, fills the frame), and ran it through the same cutout pipeline with a neutral-silver white balance so it visually matches the chips. It's tagged as the $0.50 payout piece — blackjack pays 3:2, so the coin covers the odd 50¢ (see chips.json). Source image URL is noted in the README in case you commercialize the game.

Formats — 512px and 1024px PNGs per asset, color aliases (red.png, black.png…), a 3×3 spritesheet with a Phaser-style atlas JSON, and an assets-preview.jpg contact sheet.

Demo — blackjack-demo.html is a self-contained static page (no build step): tap chips to bet, hit/stand/double, 6-deck shoe, dealer stands on 17, and a natural blackjack pays 3:2 with the coin flying into your bankroll. I playtested it headless at desktop and 375px mobile widths — dealt a natural blackjack, payout credited correctly, no console errors, no horizontal overflow.

Full manifest and usage notes are in README.md. One heads-up: keep blackjack-demo.html next to its assets/ folder, since the demo loads the PNGs by relative path.

# USER NOTE

a couple of the chips as-delivered have visible shadows that will need to be keyed out in order to create a sharp circular edge.  those are black-ussr, green-republic, red-china, red-star-wreath, and white-yugoslavia.
