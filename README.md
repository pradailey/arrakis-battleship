# Arrakis Battleship

Classic 10×10 Battleship on the dunes of Arrakis, played in the browser against an AI. Your fleet is a Sandcrawler, a Carryall, two Spice Harvesters and an Ornithopter. Each team's 5th, 10th, 15th... move (shots and special attacks both count) calls a sandworm onto the board that team is attacking: it swallows a line of three cells, hitting any ship segment in it and passing over boulders. Worm sign (a tremor, a banner and the row in the log) comes one move before it strikes.

**Play it live:** https://pradailey.github.io/arrakis-battleship/

- Two AI levels: Easy fires at random legal cells. Hard hunts on a checkerboard and finishes ships off once it finds them, and aims its special attack with a probability heatmap.
- A weapon bar with each faction's normal weapon and a rechargeable special attack (one charge every 7 moves, up to 2 stored): the Fremen Thumper Strike (a 3×3 worm on the enemy board) or the Harkonnen Lasgun Strike (a 9-cell beam). Neither special has friendly fire.
- Click, keyboard (arrows + Enter/Space, click or `R` to rotate) and touch play. Layout works down to 320 px wide.
- Separate music and effects volume plus mute. Settings and difficulty are saved in your browser.
- No backend. Static React + Vite + TypeScript (strict) with plain CSS.

## Placing your fleet

- Select a ship, then drag it onto the grid or click a cell to place it.
- Click a placed ship, or press `R`, to rotate it.
- On a touch screen: Tap to select, drag to move, and tap again to rotate.
- Short on time? Press **Shuffle** to scatter the whole fleet clear of the boulders.
- Press **Start Battle** when all ships are placed.
- Keyboard only: the arrow keys move between cells, Enter or Space places the selected ship, and `R` rotates it.
- **Start Battle** stays locked until every ship is on the grid. The match never starts on its own; it begins only when you press the button.

### Boulders

- Every match scatters 8 rocks as boulders, in the same cells on both boards.
- Rocks that touch side by side merge into one big boulder of up to 4 cells. Each cell is still its own target.
- Ships cannot sit on a boulder.
- A shot that lands on a boulder is wasted, and your turn passes.

## Factions

- Pick **Fremen** or **House Harkonnen** after Start Match. The AI always commands the other side.
- Each faction has its own ship art, board colours, fleet name and set of end messages. Your choice is saved for the next match.

## Battle

- On desktop the battle log, your board and the enemy board sit left to right, with your weapon bar under your board. On phones they stack (enemy board first, then your board and a collapsible log), the weapon bar sticks to the bottom of the screen, and nothing scrolls sideways.
- Every shot flies as a projectile from your board to the target, then lands with its own effect and sound: a burst for a hit, a sand puff for a miss, and a stone crack for a wasted boulder shot. The AI's shots fly back the same way.
- Hits show as a bold red X on a dark scorch, the same on both factions, so they stand out on ship art and sand. A hit plays a heavy explosion; a hit that sinks a ship plays the explosion first, then a sinking rumble as the wreck appears. The log and status line announce each shot only once its animation lands.
- When a ship sinks, its hit markers give way to greyed-out ship art settled into the sand, on both boards. Your own ships afloat show their art on your board too.
- Reduced motion (from your system setting) swaps the flights for short flashes.

## Weapons and special attacks

- Your weapon bar sits under your board. The normal weapon (key 1) is always ready and is selected at the start of every turn. The Fremen fire the Maula Pistol, House Harkonnen the Harkonnen Artillery.
- Your faction's special attack (key 2) earns one charge on every 7th move you make (moves 7, 14, 21 and so on). Shots and special attacks both count as moves, but the move that fires a special never earns a charge. You can store up to 2 charges; the button shows how many you hold and glows softly while one is ready.
- Firing a special spends one charge and takes your turn. With no charge it is greyed out and its tooltip counts the moves to the next one. Picking a weapon is free: press Esc or pick the normal weapon again to stop aiming without using it.
- Thumper Strike (Fremen): a thumper is planted and a worm erupts over the 3×3 area around it on the enemy board, cut off at the edge. It hits every enemy ship there and leaves boulders alone. The worm will not rise over a sunken ship: if the area touches a wreck you see “A sunken wreck blocks the worm”, unless every spot does, when the strike simply skips the wreck.
- Lasgun Strike (House Harkonnen): a beam sweeps 9 cells of a row or column through your target. Press R or the Row/Column button to switch. It passes over boulders.
- Neither special ever damages your own fleet. Aim with the mouse or the arrow keys, then click or press Enter. On a touch screen, tap to aim, then tap Confirm. Cells already fired at are not hit again.
- The AI earns and stores charges for its own faction's special under the same rules.
- Hovering, focusing or tapping either weapon button shows a tooltip in front of the boards with the weapon's name, a one-line description, its area and its availability.
- Specials have their own short cinematic and sounds; reduced motion keeps the banner and impact flashes but drops the zoom, shake and sweep. See [DESIGN.md](DESIGN.md) for the rules, AI targeting and balance numbers.

## End screens

- Winning shows a sunrise over the dunes; losing (or a draw, when the worm takes both last ships) shows a sandworm rising.
- The headline comes from a pool for your faction and result, never the same one twice in a row, carved in the title font.
- Match stats (shots, accuracy, ships lost, turns) sit under the headline, with Play again and Main menu buttons.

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
src/game        Pure game rules: board, fleet, shots, turns, seeded sandworm, faction powers (no React/DOM)
src/ai          Easy and Hard AI, special-attack heatmap targeting, AI-vs-AI simulator
src/audio       AudioManager (Web Audio, music/SFX channels) and synthesized sounds
src/hooks       Settings persistence, game loop, audio unlock, grid keyboard navigation
src/components  Start screen, placement, battle screen, modals, volume controls
src/assets      CC0 sound files
e2e             Playwright browser tests
```

## Credits

- Sound effects by [Kenney](https://www.kenney.nl), released under [CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/). Files come from the [Interface Sounds](https://kenney.nl/assets/interface-sounds) and [Sci-Fi Sounds](https://kenney.nl/assets/sci-fi-sounds) packs. Credit is optional, and given with thanks.
- The wind, ambient drone, sand, sandworm, weapon launch, Thumper, Lasgun and win/lose sounds are synthesized at runtime with the Web Audio API.
- See [AUDIO_CREDITS.md](AUDIO_CREDITS.md) for the full per-file list.

## More

- [BUGS.md](BUGS.md): bugs found during testing, how each was fixed, and the test that guards it.
- [DESIGN.md](DESIGN.md): weapon and special-attack rules, AI power targeting, simulation balance.
- [AUDIO_CREDITS.md](AUDIO_CREDITS.md): every sound file with author, source and license.
