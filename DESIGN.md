# Arrakis Battleship: design notes

## Weapons and special attacks (F11, recharge rules F16)

### Rules

|               | Fremen                                                        | House Harkonnen                                                                            |
| ------------- | ------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| Normal weapon | Maula Pistol (dart: fast thin streak, spring-click launch)    | Harkonnen Artillery (shell: slower arc, heavy launch thump)                                |
| Special       | Thumper Strike: 3×3 around the target, clipped at the edges   | Lasgun Strike: 9 cells of a row or column through the target, shifted to stay on the board |
| Friendly fire | No: only the enemy fleet                                      | No: only the enemy fleet                                                                   |
| Wrecks        | The 3×3 may not overlap a sunk ship, unless every centre does | Unaffected                                                                                 |
| Boulders      | Unaffected, not counted as shots                              | Beam passes over, not counted as shots                                                     |

- The normal weapon is always ready and is selected at the start of every turn.
- Specials recharge. A team earns one charge on every 7th move it makes (moves 7, 14, 21…; `POWER_RECHARGE_MOVES` = 7) and stores at most 2 (`POWER_MAX_CHARGES`). Shots and specials both count as moves. A charge earned at the cap is lost.
- Firing a special spends one charge. The move that spends a charge never earns one, even on a 7th move, so a special on move 14 leaves one charge fewer, not the same count. The first special is possible on move 8.
- `GameState.charges` holds each side's stored charges; `powerBlocked` returns `power-locked` at 0. With 0 the button is greyed and `aria-disabled`, and its tooltip reads "Available in N moves" (N = `movesUntilCharge`, 7 down to 1, "1 move" for one).
- Neither special touches the attacker's own board. The Thumper's area is still the 3×3 clipped at the edge, the Lasgun's the 9×1 shifted onto the board.
- No worm over wrecks: a Thumper centre whose clipped 3×3 overlaps any cell of an already-sunk enemy ship is rejected (`wreck-blocked`, "A sunken wreck blocks the worm") and costs nothing. If every centre on the board overlaps a wreck, any centre is allowed and the strike skips the wreck cells (they are already fired on). `wreckBlocks` in `src/game/powers.ts` decides both.
- A special is a `Move` with `order: 'after-worm'` played through `playMove`. `recordMove` counts it, so the F13 worm counter keeps running. When a worm strike lands on the same turn, it resolves first and then the special.
- Only cells never fired at count as new shots. Hits and misses add to accuracy. Sunk detection, the F7 reveal and the win check run on every cell the special resolves, and the simultaneous-loss rule applies when a Thumper wipes out both fleets.
- `GameState.powers` records every use per side (move, round, target, hits). Match events and stats carry the same data. The replay re-runs the events from the seed, and `powerRecordErrors` checks it.

Pure logic lives in `src/game/powers.ts` (geometry, charges, wreck rule, legality) and `src/game/game.ts` (resolution).

### AI targeting (`src/ai/powers.ts`)

Only Easy and Hard exist. Medium is not implemented.

- **Heatmap** (`shipHeatmap`): for every afloat enemy ship size, it counts each placement that fits through unknown or hit cells and is consistent with known hits, giving the expected ship cells per unknown cell. A target's gain is the heat summed over its new cells.
- Both levels earn and spend charges under the player's rules. A target is legal when it has at least one unknown cell and, for the Thumper, is not wreck-blocked (`legalPowerTargets`). There is no own-ship check any more: specials cannot hurt the AI's fleet.
- **Easy** fires as soon as it holds a charge, at a random legal target, preferring areas fully on the board.
- **Hard** picks the legal target with the highest expected new hits. It holds a charge until a target is worth `HARD_MIN_GAIN` (2.2) expected hits, but fires its best target when it holds the maximum and the next move would earn a charge that would be lost (`holdWastesCharge`).

### Simulation and balance

`npm run simulate -- 500` plays 500 games for each difficulty pairing (Easy–Easy, Hard–Hard, Hard–Easy, Easy–Hard) and each faction seating: 4,000 games in all. It fails on illegal moves, hangs, bad worm or special records, early specials, replays that differ, or a faction above 55% at equal difficulty.

Final values with the 7-move recharge, on top of F19's wreck-avoiding worm (seeds 1–500 per pairing and seating, F16):

| Check                                                                   | Result                                                       |
| ----------------------------------------------------------------------- | ------------------------------------------------------------ |
| Easy vs Easy, Fremen vs Harkonnen                                       | 50.5% / 49.5% of 1,000 decided games, 0 draws                |
| Hard vs Hard, Fremen vs Harkonnen                                       | 50.1% / 49.9% of 1,000 decided games, 0 draws                |
| Thumper                                                                 | used 15,500 times, 1.24 hits per use, never on its own fleet |
| Lasgun                                                                  | used 15,492 times, 1.24 hits per use                         |
| Recharged specials (a team firing more than once)                       | in 3,919 of 4,000 games, at most 9 uses by one team          |
| Earliest special                                                        | move 8                                                       |
| Illegal moves, hung games, bad worm/special records, replay differences | 0                                                            |

Neither faction passes 55%, so the interval stays at 7 and the cap at 2. Earlier (one use per match, unlocked after move 10) the figures were 48.1% / 51.9% (Easy) and 50.3% / 49.7% (Hard). Before F11's tuning, Easy-vs-Easy stood at about 38.5% Fremen / 61.5% Harkonnen because a blind random Thumper often clipped an edge or hit its own fleet; with no friendly fire that cause is gone.

### UI

- `WeaponBar` sits in F12's slot under your board and is sticky on phones. Each button shows a name, an original inline SVG icon (dart, shell, thumper, beam) and a key cap (1, 2). The special also shows its stored charges as pips and a "×N" count. With no charge it uses `aria-disabled`; `aria-describedby` points at its tooltip in every state.
- Tooltips (`WeaponTooltip`) render in a portal on `document.body` with `position: fixed` and `z-index: 1000`, above the boards, the power layer and the end overlay. They are placed above the button (below if there is no room) and clamped 8 px inside the viewport. Each gives the weapon's name, one-line description, area (single cell, 3x3, 9x1) and availability ("Always ready", "Available in N moves" or "N charges ready (max 2)"). They show on hover, keyboard focus and tap.
- While a charge waits and the special is not selected, it pulses softly (a 2 s glow cycle). The pulse stops on hover and focus, when selected, while the bar is disabled (the bot's turn and every animation) and at 0 charges. Under reduced motion it is a static outline. The charged state also has a double border and the count, so it never relies on colour alone.
- The unlock cue (`audio.play('powerUnlocked')`) and a short highlight play each time a charge is earned, once the bar is active again.
- Targeting previews the area on the enemy board only, under the cursor or the focused cell. Cell labels add "in the … area". A wreck-blocked Thumper area is drawn hatched red, its cells say "A sunken wreck blocks the worm", the aim hint shows the same text, and neither click nor Confirm fires it. A click or Enter fires. On touch, a tap aims and Confirm fires. `R` or the Row/Column button turns the Lasgun. `Escape` or the normal weapon cancels.
- `useGame.play` refuses moves while the queue is busy or it is not the player's turn. A double-tapped Confirm therefore fires once.
- `PowerLayer` plays the queue's `power` item phases (`cinematic`, `charge`, `strike`, `impact`, `sinking`). Each has a vignette, a slow zoom and a title-font banner. The Thumper has the stake, pulses, sand heave, worm, shake and debris. The Lasgun has the ship, charge glow, beam sweep and impact flashes. Reduced motion keeps the banner and flashes and drops zoom, shake and sweep motion.
- Sounds are synthesized (see `AUDIO_CREDITS.md`).
