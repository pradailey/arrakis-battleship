# Arrakis Battleship

Classic 10×10 Battleship on the dunes of Arrakis, played in the browser against an AI. Your fleet is a Sandcrawler, a Carryall, two Spice Harvesters and an Ornithopter. Every five rounds a sandworm rises and swallows a line of three cells on **both** fleets, with a one-turn warning.

**Play it live:** https://pradailey.github.io/arrakis-battleship/

- Two AI levels: Easy fires at random legal cells. Hard hunts on a checkerboard and finishes ships off once it finds them.
- Click, keyboard (arrows + Enter/Space, click or `R` to rotate) and touch play. Layout works down to 320 px wide.
- Separate music and effects volume plus mute. Settings and difficulty are saved in your browser.
- No backend. Static React + Vite + TypeScript (strict) with plain CSS.

## Placing your fleet

- Select a ship, then drag it onto the grid or click a cell to place it.
- Click a placed ship, or press `R`, to rotate it.
- On a touch screen: Tap to select, drag to move, and tap again to rotate.
- Short on time? Press **Shuffle** to scatter the whole fleet clear of the boulders.
- Press **Start Battle** when all ships are placed.

### Boulders

- Every match scatters 4 to 6 boulders, in the same cells on both boards.
- Ships cannot sit on a boulder.
- A shot that lands on a boulder is wasted, and your turn passes.

## Run it locally

Requires Node 20 or newer.

```sh
git clone https://github.com/pradailey/arrakis-battleship.git
cd arrakis-battleship
npm ci
npm run dev        # http://localhost:5173
```

| Command                                          | What it does                                                  |
| ------------------------------------------------ | ------------------------------------------------------------- |
| `npm run build`                                  | Type-check and build the static site into `dist/`             |
| `npm run preview`                                | Serve the production build                                    |
| `npm test`                                       | Vitest unit tests (game logic, AI, settings, audio)           |
| `npm run simulate -- 500`                        | Play 500 AI-vs-AI games and check for illegal moves/hangs     |
| `npx playwright install chromium && npm run e2e` | Browser tests (audio unlock, input locking, settings, mobile) |
| `npm run lint`                                   | ESLint + Prettier check                                       |

CI runs lint, type-check, unit tests, the 500-game simulation and the browser tests on every push. Every push to `main` also deploys to GitHub Pages.

## Project layout

```
src/game        Pure game rules: board, fleet, shots, turns, seeded sandworm (no React/DOM)
src/ai          Easy and Hard AI, AI-vs-AI simulator
src/audio       AudioManager (Web Audio, music/SFX channels) and synthesized sounds
src/hooks       Settings persistence, game loop, audio unlock, grid keyboard navigation
src/components  Start screen, placement, battle screen, modals, volume controls
src/assets      CC0 sound files
e2e             Playwright browser tests
```

## Credits

- Sound effects by [Kenney](https://www.kenney.nl), released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Files come from the [Interface Sounds](https://kenney.nl/assets/interface-sounds) and [Sci-Fi Sounds](https://kenney.nl/assets/sci-fi-sounds) packs. Credit is optional, and given with thanks.
- The wind, ambient drone, sand, sandworm and win/lose sounds are synthesized at runtime with the Web Audio API.
- See [AUDIO_CREDITS.md](AUDIO_CREDITS.md) for the full per-file list.

## More

- [BUGS.md](BUGS.md): bugs found during testing, how each was fixed, and the test that guards it.
- [AUDIO_CREDITS.md](AUDIO_CREDITS.md): every sound file with author, source and license.
