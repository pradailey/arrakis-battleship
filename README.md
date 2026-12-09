# Dune Battleship

Classic 10×10 Battleship on the dunes of Arrakis, played in the browser against an AI. Your fleet is a Sandcrawler, a Carryall, two Spice Harvesters and an Ornithopter. Each team's 5th, 10th, 15th... move (shots and special attacks both count) calls a sandworm onto the board that team is attacking: it swallows a line of three cells clear of boulders and wrecks, hitting any ship segment in it and marking the empty sand as a miss. Worm sign (a tremor, a banner and the row or column in the log) comes one move before it strikes.

**Play it live:** https://pradailey.github.io/dune-battleship/

- Two AI levels: Easy fires at random legal cells. Hard hunts on a checkerboard and finishes ships off once it finds them, and aims its special attack with a probability heatmap.
- A weapon bar with each faction's normal weapon and a rechargeable special attack (one charge every 7 moves, up to 2 stored): the Fremen Thumper Strike (a 3×3 worm on the enemy board) or the Harkonnen Lasgun Strike (a 9-cell beam). Neither special has friendly fire.
- Click, keyboard (arrows + Enter/Space, click or `R` to rotate) and touch play. Layout works down to 320 px wide.
- Separate music and effects volume plus mute. Settings and difficulty are saved in your browser.
- No backend. Static React + Vite + TypeScript (strict) with plain CSS.

## How to Play

The in-game **How to Play** button walks through these nine steps, with pictures drawn by the real board and lobby.

1. **Choose your faction.** Press Start Match and pick the Fremen or House Harkonnen. The AI commands the other side.
2. **Place your ships.** Drag a ship onto the grid to place it, drag it again to move it, and click it or press R to rotate it. Ships cannot sit on a boulder.
3. **Press Start Battle.** It unlocks when every ship is on the board.
4. **Fire at the enemy board.** A red X is a hit, a small ring is a miss, and a shot on a boulder is wasted.
5. **Sink all enemy ships to win.** A ship sinks when every one of its cells is hit, and its wreck turns grey.
6. **The sandworm.** Every 5 of your moves, a sandworm strikes the enemy board. You get a one-move warning: the board shakes and 3 cells pulse. It marks every empty cell in its path as a miss. Rocks and wrecks block the worm. Its line never covers a boulder or a wreck.
7. **Your special weapon.** You earn a charge every 7 moves. You can store up to 2. Thumper Strike (Fremen) hits a 3x3 area. You cannot aim it where that area covers a boulder or a wreck. Lasgun Strike (Harkonnen) hits a 9x1 line in a row or column. The Lasgun passes over boulders.
8. **Winning and losing.** You win when every enemy ship is sunk and lose when all of yours are. If a worm takes the last ship of both fleets at once, it is a draw.
9. **Playing a friend.** Press Start Match, then Play a Friend. Create Match opens a private room with a 5–6 character code and a share link; your friend opens the link or picks Join Match. The host picks a faction first, both place their fleets, and the server picks who fires first. Idle turns skip after 2 minutes (3 skips in a row forfeits), with 60 seconds to reconnect.

### New to Dune? Quick Guide

Never read or watched Dune? Open **How to Play** (from the start screen, the faction select screen, or the in-game `?` button) and switch to the **New to Dune? Quick Guide** tab. It explains the whole game in plain English in about a minute, with static board pictures, a Quick Facts box, and a one-line glossary of every Dune term used in the game.

## Placing your fleet

- Select a ship, then drag it onto the grid or click a cell to place it.
- Click a placed ship, or press `R`, to rotate it. The selection box is outline-only and follows the ship's rotated footprint so it never covers the ship art.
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
- Each faction card lists both of its weapons: the normal weapon ("Always available") and the special attack with a small diagram of its area (3×3 for the Thumper, a 9-cell line for the Lasgun) and its charge rule ("Earn a charge every 7 moves. Store up to 2.").

## Battle

- On desktop the battle log, your board and the enemy board sit left to right, with your weapon bar under your board. On phones they stack (enemy board first, then your board and a collapsible log), the weapon bar sticks to the bottom of the screen, and nothing scrolls sideways.
- Every shot flies as a projectile from your board to the target, then lands with its own effect and sound: a burst for a hit, a sand puff for a miss, and a stone crack for a wasted boulder shot. The AI's shots fly back the same way.
- Hits show as a bold red X on a dark scorch, the same on both factions, so they stand out on ship art and sand. A hit plays a heavy explosion; a hit that sinks a ship plays the explosion first, then a sinking rumble as the wreck appears. The log and status line announce each shot only once its animation lands.
- When a ship sinks, on either board, its hit markers give way to a top-down wreck: a cracked, half-buried hull drawn from above, ringed by a dashed outline with a broken-hull marker in its middle. Every sinking (by a shot, the worm or a special) plays a bigger sink explosion, then the sand swallowing sound, and flashes "<SHIP> LOST TO THE DESERT" over that board. Two ships sunk in one turn flash one after the other. Your own ships afloat show their art on your board too.
- The sandworm never strikes a boulder or a wreck: its line of three cells is drawn only among lines clear of both, hitting any ship segment and marking empty sand as a miss (without changing your shot accuracy). If a ship sinks under worm sign before the strike, the worm turns to a clear line (or, with none left, the strike is skipped) and the log says so.
- The battle log is off by default. Turn it on or off with the **Battle log** switch in Settings, on the start screen or mid-match; the choice is saved. With the log on, desktop shows three columns (log, your board, enemy board); with it off, two.
- Reduced motion (from your system setting) swaps the flights for short flashes.

## Weapons and special attacks

- Your weapon bar sits under your board. The normal weapon (key 1) is always ready and is selected at the start of every turn. The Fremen fire the Maula Pistol, House Harkonnen the Harkonnen Artillery.
- Your faction's special attack (key 2) earns one charge on every 7th move you make (moves 7, 14, 21 and so on). Shots and special attacks both count as moves, but the move that fires a special never earns a charge. You can store up to 2 charges; the button shows how many you hold and glows softly while one is ready.
- Firing a special spends one charge and takes your turn. With no charge it is greyed out and its tooltip counts the moves to the next one. Picking a weapon is free: press Esc or pick the normal weapon again to stop aiming without using it.
- Thumper Strike (Fremen): a thumper is planted and a worm erupts over the 3×3 area around it on the enemy board, cut off at the edge. It hits every enemy ship there and marks the empty sand as a miss. The worm will not rise over a boulder or a sunken ship: if the area touches one you see “Rock blocks the worm” or “A sunken wreck blocks the worm”, unless every spot does, when the strike simply skips those cells.
- Lasgun Strike (House Harkonnen): a beam sweeps 9 cells of a row or column through your target. Press R or the Row/Column button to switch. It passes over boulders.
- Neither special ever damages your own fleet. Aim with the mouse or the arrow keys, then click or press Enter. On a touch screen, tap to aim, then tap Confirm. Cells already fired at are not hit again.
- The AI earns and stores charges for its own faction's special under the same rules.
- Hovering, focusing or tapping either weapon button shows a tooltip in front of the boards with the weapon's name, a one-line description, its area and its availability.
- Specials have their own short cinematic and sounds; reduced motion keeps the banner and impact flashes but drops the zoom, shake and sweep. See [DESIGN.md](DESIGN.md) for the rules, AI targeting and balance numbers.

## Background

- Every screen sits over a layered twilight desert: dunes, a low sun on the horizon and drifting sand, with an ornithopter on the left and two or three distant troops on the right. The figures hide whenever they would sit behind a board, panel or control, and text keeps its contrast over the scene.
- With reduced motion the scene is a still image.

## End screens

- Winning shows a sunrise over the dunes; losing (or a draw, when the worm takes both last ships) shows a sandworm rising.
- The headline comes from a pool for your faction and result, never the same one twice in a row, carved in the title font.
- Match stats (shots, accuracy, ships lost, turns) sit under the headline, with Play again and Main menu buttons.

## Run it locally

Requires Node 20 or newer.

```sh
git clone https://github.com/pradailey/dune-battleship.git
cd dune-battleship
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

CI runs lint, type-check, unit tests, the 500-game simulation and the browser tests on every push, plus the game server's type-check, unit tests and 500-match simulation. Every push to `main` also deploys to GitHub Pages.

## Playing a friend

- On the start screen, press **Start Match** and choose **Play vs AI** or **Play a Friend**. When `VITE_MP_URL` is unset or the server is unreachable, **Play a Friend** shows as unavailable and single-player keeps working.
- **Create Match** opens a room code and a **Copy Link** button (`/?room=CODE`) that takes your friend straight to the join screen with the code filled in.
- **Join Match** trims spaces, auto-uppercases pasted codes, and reports invalid, full, expired, or unreachable rooms.
- Once both players are in, the host picks a faction first (the guest sees the host's choice taken), both place fleets and press **Start Battle**, and the server picks who goes first.
- Multiplayer wins, losses, and accuracy are stored separately from single-player stats, and finished multiplayer matches support replay from the move list sent at game over.

## Multiplayer server

Online matches run on a small Cloudflare Worker in `server/` (`dune-battleship-mp`): one SQLite-backed Durable Object per room, named by the room code, talking to both players over WebSockets. The server is authoritative: it picks the seed, rocks, worm lines and first turn, validates every fleet and move with the same `src/game` rules as single-player, and never sends a ship's position before it sinks (full fleets arrive only at game over). Single-player needs no server.

```sh
npm ci                       # root deps (the server imports src/game and src/shared)
cd server
npm ci
npm run dev                  # wrangler dev: ws://localhost:8787/ws (create) and /ws/<CODE> (join)
npm run typecheck && npm test
npm run simulate -- 500      # 500 server-run matches between two scripted clients
```

Point the frontend at a server with the build-time variable `VITE_MP_URL` (the base URL, without `/ws`), for example `VITE_MP_URL=ws://localhost:8787 npm run dev`. Without it the client falls back to the deployed server, `wss://dune-battleship-mp.<account>.workers.dev` (the Lead fills in the account subdomain after the first deploy).

Settings are Worker variables in `server/wrangler.jsonc` (override per environment with `wrangler deploy --var` or the dashboard):

| Variable               | Default                                                                   | Meaning                                      |
| ---------------------- | ------------------------------------------------------------------------- | -------------------------------------------- |
| `ALLOWED_ORIGINS`      | `http://localhost:5173,http://localhost:4173,https://pradailey.github.io` | Sites allowed to open a socket (exact)       |
| `MAX_MESSAGE_BYTES`    | `8192`                                                                    | Largest client message                       |
| `RATE_LIMIT_MESSAGES`  | `40` per `RATE_LIMIT_WINDOW_MS` (`10000`)                                 | Messages per socket per window               |
| `ROOM_IDLE_TTL_MS`     | `900000` (15 min)                                                         | Unused rooms expire                          |
| `FINISHED_ROOM_TTL_MS` | `300000` (5 min)                                                          | Finished rooms are deleted                   |
| `TURN_TIMEOUT_MS`      | `120000`                                                                  | Idle turn is skipped; 3 in a row forfeits    |
| `RECONNECT_GRACE_MS`   | `60000`                                                                   | Seat held for a dropped player, then forfeit |

Deploy (needs `npx wrangler login` with the owner's Cloudflare account; works on the Workers Free plan):

```sh
cd server
npx wrangler deploy          # prints https://dune-battleship-mp.<account>.workers.dev
```

Then build the site with `VITE_MP_URL=wss://dune-battleship-mp.<account>.workers.dev` (a repository variable for the Pages workflow) and keep `ALLOWED_ORIGINS` in step with every site URL that serves the game.

## Project layout

```
src/game        Pure game rules: board, fleet, shots, turns, seeded sandworm, faction powers (no React/DOM)
src/ai          Easy and Hard AI, special-attack heatmap targeting, AI-vs-AI simulator
src/audio       AudioManager (Web Audio, music/SFX channels) and synthesized sounds
src/hooks       Settings persistence, game loop, audio unlock, grid keyboard navigation
src/components  Start screen, lobby, placement, battle screen, modals, volume controls
src/mp          Local and networked MatchSession implementations, WebSocket transport, room client, MP replay
src/assets      CC0 sound files
src/shared      Multiplayer wire protocol (zod schemas) and the match session interface
server          Cloudflare Worker + Durable Object game server, its tests and match simulation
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
