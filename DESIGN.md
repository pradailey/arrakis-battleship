# Arrakis Battleship: design notes

## Weapons and special attacks (F11)

### Rules

|               | Fremen                                                      | House Harkonnen                                                                            |
| ------------- | ----------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Normal weapon | Maula Pistol (dart: fast thin streak, spring-click launch)  | Harkonnen Artillery (shell: slower arc, heavy launch thump)                                |
| Special       | Thumper Strike: 3×3 around the target, clipped at the edges | Lasgun Strike: 9 cells of a row or column through the target, shifted to stay on the board |
| Friendly fire | Yes: the worm hits ship segments on both boards             | No: only the enemy fleet                                                                   |
| Boulders      | Unaffected, not counted as shots                            | Beam passes over, not counted as shots                                                     |

- The normal weapon is always ready and is selected at the start of every turn.
- The special unlocks after the team's 10th move (`POWER_UNLOCK_MOVES`) and is first usable on move 11. Shots and specials both count as moves. Each special works once per match.
- A special is a `Move` with `order: 'after-worm'` played through `playMove`. `recordMove` counts it, so the F13 worm counter keeps running. When a worm strike lands on the same turn, it resolves first and then the special.
- Only cells never fired at count as new shots. Hits and misses add to accuracy. Sunk detection, the F7 reveal and the win check run on every cell the special resolves, and the simultaneous-loss rule applies when a Thumper wipes out both fleets.
- `GameState.powers` records each side's use (move, round, target, hits, friendly hits). Match events and stats carry the same data. The replay re-runs the events from the seed, and `powerRecordErrors` checks it.

Pure logic lives in `src/game/powers.ts` (geometry, unlock, legality) and `src/game/game.ts` (resolution).

### AI targeting (`src/ai/powers.ts`)

Only Easy and Hard exist. Medium is not implemented.

- **Heatmap** (`shipHeatmap`): for every afloat enemy ship size, it counts each placement that fits through unknown or hit cells and is consistent with known hits, giving the expected ship cells per unknown cell. A target's gain is the heat summed over its new cells.
- **Easy** uses its special on its 11th move, at a random legal target. A target is legal when it has at least one unknown cell. Easy prefers targets whose whole area is on the board and, for the Thumper, keeps its own afloat ships out of the area when it can.
- **Hard** picks the target with the highest expected new hits. For the Thumper it takes the best target clear of its own ships, unless one that touches them gains more than its own cells lost plus `FRIENDLY_MARGIN` (1). Hard holds the special until a target is worth `HARD_MIN_GAIN` (2.2) expected hits or until its move `HARD_LATEST_MOVE` (18).

### Simulation and balance

`npm run simulate -- 500` plays 500 games for each difficulty pairing (Easy–Easy, Hard–Hard, Hard–Easy, Easy–Hard) and each faction seating: 4,000 games in all. It fails on illegal moves, hangs, bad worm or special records, early specials, replays that differ, or a faction above 55% at equal difficulty.

Final values (seeds 1–500 per pairing and seating):

| Check                                                                   | Result                                                       |
| ----------------------------------------------------------------------- | ------------------------------------------------------------ |
| Easy vs Easy, Fremen vs Harkonnen                                       | 48.1% / 51.9% of 1,000 decided games, 0 draws                |
| Hard vs Hard, Fremen vs Harkonnen                                       | 50.3% / 49.7% of 1,000 decided games, 0 draws                |
| Thumper                                                                 | used 4,000 times, 1.66 hits per use, 1 own cell hit in total |
| Lasgun                                                                  | used 3,999 times, 1.83 hits per use                          |
| Earliest special                                                        | move 11                                                      |
| Illegal moves, hung games, bad worm/special records, replay differences | 0                                                            |

Before tuning, Easy-vs-Easy stood at about 38.5% Fremen / 61.5% Harkonnen. A blind random Thumper often clipped at an edge or hit its own fleet. Keeping Easy's random choice to full, friendly-free areas fixed the gap without changing what makes a target legal.

### UI

- `WeaponBar` sits in F12's slot under your board and is sticky on phones. Each button shows a name, an original inline SVG icon (dart, shell, thumper, beam) and a key cap (1, 2). Locked or spent specials use `aria-disabled` and `aria-describedby` to point at a tooltip ("Available in N moves", "1 move", "Spent"), which shows on hover, focus and tap.
- Targeting previews the area on the enemy board (and on your own board for the Thumper) under the cursor or the focused cell. Cell labels add "in the … area". A click or Enter fires. On touch, a tap aims and Confirm fires. `R` or the Row/Column button turns the Lasgun. `Escape` or the normal weapon cancels.
- `useGame.play` refuses moves while the queue is busy or it is not the player's turn. A double-tapped Confirm therefore fires once.
- `PowerLayer` plays the queue's `power` item phases (`cinematic`, `charge`, `strike`, `impact`, `sinking`). Each has a vignette, a slow zoom and a title-font banner. The Thumper has the stake, pulses, sand heave, worm, shake and debris. The Lasgun has the ship, charge glow, beam sweep and impact flashes. Reduced motion keeps the banner and flashes and drops zoom, shake and sweep motion.
- Sounds are synthesized (see `AUDIO_CREDITS.md`).
