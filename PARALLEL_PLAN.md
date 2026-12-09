# Round 2 parallel plan

Lead: the main Devin session. Every agent is a separate Devin session on its own VM, with its own clone and branch. This gives the same isolation as a git worktree. Agents push their branch; only the Lead merges into `main`.

## Agents, branches and files

| Agent | Branch                   | Owns (writes)                                                                                                                                                   | Reads / rebases on |
| ----- | ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| F1    | `feat/rocks`             | `src/game/*` (rocks, `rock` outcome, match seed, replay log), `src/ai/*`, `scripts/simulate.ts`, rock tile in `Grid.tsx`                                        | main               |
| F9    | `feat/factions`          | `src/game/faction.ts`, `src/theme/*`, `src/content/endMessages.ts`, `src/hooks/factionStore.ts`, `src/hooks/statsStore.ts`, `FactionSelect.tsx`, `App.tsx` flow | F1                 |
| F4    | `feat/ship-art`          | `src/assets/ships/*`, `src/components/ShipArt.tsx` (no wiring into screens)                                                                                     | main               |
| F2    | `feat/placement-guide`   | `PlacementScreen.tsx` layout and state, `ShipTray.tsx`, `PlacementGuide.tsx`, `ControlsHint.tsx`, `src/game/placement.ts`                                       | F1 + F9            |
| F6    | `feat/projectiles`       | `src/hooks/useShotQueue.ts`, `src/game/shotQueue.ts`, `Projectile.tsx`, `useGame.ts`, new sounds in `src/audio/*`                                               | F1 + F9            |
| F8    | `feat/endscreen`         | `EndScreen.tsx`, shared logo component, end-screen CSS, `src/game/stats.ts`                                                                                     | F1 + F9            |
| F3    | `feat/shuffle`           | Shuffle button and `shuffleFleet()` in placement                                                                                                                | F2                 |
| F5    | `feat/start-battle`      | Start Battle gating in placement                                                                                                                                | F2                 |
| F10   | `feat/placement-cleanup` | Copy in `HowToPlay.tsx`, guide, hint and README                                                                                                                 | F2                 |
| F7    | `feat/sunk-reveal`       | Sunk overlay in `Grid.tsx` / `GameScreen.tsx`                                                                                                                   | F4 + F6            |
| B1    | `fix/triage`             | `BUGS.md`, regression tests, handoff fixes                                                                                                                      | merged main        |

Shared files (`src/game/types.ts`, placement logic, settings, `AudioManager.ts`, the theme object) have one writer at a time. Within a wave, the owner above is the only writer.

## Waves (each wave runs in parallel)

1. **Wave A:** F1, F9, F4. F9 starts from main but must rebase on F1 before merging.
2. **Wave B** (from main with F1 + F9 merged): F2, F6, F8.
3. **Wave C** (from main with F2 merged): F3, F5, F10, F7. F7 also needs F4 and F6.
4. **B1:** reads `bugs-inbox/` plus merged main, triages, fixes handoff bugs test-first, writes the final `BUGS.md`, and runs the full smoke test on the live URL.

## Merge order

F1 → F9 → F4 → F2 → F6 → F8 → F3 → F5 → F10 → F7 → B1 (`fix/triage`). Then redeploy.

This keeps the spec's order except that F4 (art only, no wiring) and F6/F8 move ahead of F3/F5/F10, so Wave C can start from a stable base. F4 still merges before F7, as the spec requires.

## Merge procedure (Lead)

For each branch: rebase on `main` (or ask its agent to), run `npm run lint`, `npm run typecheck`, `npm test`, `npm run e2e` and `npm run simulate -- 500`, wait for CI to pass on the branch, merge with `--no-ff`, and push. If `main` goes red, B1 fixes it or the merge is reverted. No test is ever skipped or disabled.

## Known conflicts

- `PlacementScreen.tsx`: F2 owns it. F3, F5 and F10 branch from F2's merged result, so each one's diff is small.
- `GameScreen.tsx`: F6 (animation layer), F8 (end screen) and F7 (sunk art) all touch it. They merge in that order, and each later agent rebases on the earlier ones.
- `Grid.tsx`: F1 (rock tile), then F7 (sunk overlay).
- `useGame.ts`: F6 is the only writer. F8 reads stats from game state.
- `src/game/types.ts`: F1 in Wave A. F9 adds faction types in a separate file, `faction.ts`.

## Assumptions

- The game has only Easy and Hard AIs, and no turn timer. "Medium probing" and "turn timer" in F1/F6 apply only to what exists.
- "Replay data" means a match record: seed, factions, rocks, and the ordered list of shot/worm events, kept in game state. F1 adds it and F9 adds the factions to it.
- "Stats" means per-match stats (shots, accuracy, ships lost, turns) plus per-faction win/loss counts in localStorage.

---

# Round 2 addendum (F11–F14, amended F1 and F6)

The addendum's rules win where they conflict with the plan above. Amended items get new branches, because `feat/rocks` and `feat/projectiles` are already merged and reusing them would need a force-push.

| Agent                  | Branch                | Owns (files it may change)                                                                                                                                                                                    |
| ---------------------- | --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F1a rocks, amended     | `feat/rocks-v2`       | `src/game/rocks.ts` + new cluster module and tests, `src/assets/rocks/`, `RockMarker` and the rock tile in `Grid.tsx`, rock CSS, rock e2e tests                                                               |
| F12 battle layout      | `feat/battle-layout`  | `GameScreen.tsx` layout JSX, battle-screen CSS, battle log component, an empty weapon-bar slot under the human's board, layout e2e tests                                                                      |
| F14 hit visibility     | `feat/hit-visibility` | `HitMarker`/`MissMarker` in `Grid.tsx`, marker CSS, contrast fields in `src/theme/`, screenshot e2e tests                                                                                                     |
| F6a hit and sink audio | `feat/projectiles-v2` | `src/audio/*` (only writer this wave), shot-sound mapping in `shotQueue.ts`/`useShotQueue.ts`, sink-sound timing in `sunkReveal.ts`, `AUDIO_CREDITS.md`                                                       |
| F13 worm strike        | `feat/worm-strike`    | `src/game/worm.ts`, worm turn flow in `game.ts`, match events, worm animation component, worm sounds, HUD worm text, `scripts/simulate.ts`                                                                    |
| F11 faction powers     | `feat/faction-powers` | new `src/game/powers.ts`, power flow in `game.ts`, AI power targeting in `src/ai/`, `WeaponBar` in F12's slot, power animations and sounds, How to Play and tutorial copy, `DESIGN.md`, `scripts/simulate.ts` |
| B1 triage              | `fix/triage-2`        | `BUGS.md`, regression tests, handoff fixes                                                                                                                                                                    |

## Waves

1. **Wave D** (parallel, from current main): F1a, F12, F14, F6a.
2. **Wave E** (from main with Wave D merged): F13.
3. **Wave F** (from main with F13 merged): F11.
4. **B1:** triage, handoff fixes, addendum smoke test, final BUGS.md.

## Merge order and why it differs from the spec

F1a → F12 → F14 → F6a → F13 → F11 → B1. Then redeploy.

F1, F9, F2, F3, F5, F10, F4, F7 and F8 are already on `main`. The spec puts F14 after F11. F14 merges in Wave D instead, because it touches only the hit/miss markers and theme contrast, not F11's files, and F11's targeting previews should be built against the final markers. F13 and F11 run one after the other, not in parallel, because both rewrite the turn flow in `game.ts`: F11's special attacks count as worm-counter moves, and a worm strike resolves before a power on the same turn.

## Known conflicts

- `Grid.tsx`: F1a (rock tile) and F14 (hit/miss markers) edit different components. F1a merges first and F14 rebases.
- `GameScreen.tsx`: F12 owns the layout. F13 and F11 add their layers later and keep F6's board refs.
- `src/audio/*`: F6a, then F13, then F11, one writer per wave.
- `game.ts` / `worm.ts`: F13, then F11.
- `scripts/simulate.ts`: F1a (8 rocks), F13 (per-team worm), F11 (powers, per difficulty and faction, balance).

## Assumptions

- The game has only Easy and Hard AIs. The Medium power rule does not apply. Hard picks power targets from a probability heatmap that F11 builds.
- Balance means the Fremen-vs-Harkonnen win rate in AI-vs-AI simulation at equal difficulty. F11 records it in `DESIGN.md`.
- The worm counter replaces the global every-5-rounds worm. A team's 5th, 10th, … move calls a strike on the board that team attacks.

---

# Round 4 (F15–F20)

Round 4 rules win where they conflict with earlier rounds. Every earlier feature is already on `main`.

| Agent                      | Branch                        | Owns (files it may change)                                                                                                                                                                        |
| -------------------------- | ----------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F15 sunk presentation      | `feat/sunk-presentation`      | `ShipArt.tsx` and wreck SVGs in `src/assets/ships/`, sunk outline and marker CSS, `src/audio/*` (only writer), `sunkReveal.ts` timing, a new sink-flash overlay component, `AUDIO_CREDITS.md`     |
| F16 special recharge       | `feat/special-recharge`       | `src/game/powers.ts`, the power part of `game.ts`, `src/ai/powers.ts`, `WeaponBar.tsx` and a new tooltip portal, How to Play and tutorial copy, `DESIGN.md`, power parts of `scripts/simulate.ts` |
| F19 worm avoids wrecks     | `feat/worm-avoids-wrecks`     | `src/game/worm.ts`, the worm part of `game.ts`, worm checks in `scripts/simulate.ts`                                                                                                              |
| F18 log setting            | `feat/log-setting`            | `settingsStore.ts`, `VolumeControls.tsx` (settings panel), battle layout in `GameScreen.tsx`/`GameScreen.css`, `BattleLog.tsx`, the hidden live region                                            |
| F17 faction-select weapons | `feat/faction-select-weapons` | `FactionSelect.tsx` and its CSS and tests                                                                                                                                                         |
| F20 background scene       | `feat/background-scene`       | `SandBackground.tsx`, a new background CSS/SVG module, the desert rules in `src/index.css`, panel backings only where contrast fails                                                              |
| B1 triage                  | `fix/triage-3`                | `BUGS.md`, regression tests, handoff fixes                                                                                                                                                        |

## Waves

1. **Wave G** (parallel, from current main): F19, F16, F15, F18.
2. **Wave H** (parallel, from main with Wave G merged): F17, F20.
3. **B1:** triage, handoff fixes, Round 4 smoke test, final BUGS.md. Then redeploy.

## Merge order and why

F19 → F16 → F15 → F18 → F17 → F20 → B1.

This keeps the spec's relative order for the new items. F19 and F16 both edit `game.ts`, in separate parts (worm line choice and power charges), so F19 merges first and F16 rebases. F17 must read F16's constants, and F20 must be checked against F18's final two- and three-column layouts, so both wait for Wave H.

## Known conflicts

- `game.ts`: F19 (worm), then F16 (charges).
- `GameScreen.tsx`: F18 owns the layout. F15 adds only the sink-flash overlay and F16 only the tooltip portal mount.
- `src/audio/*`: F15 only. F16 replays the existing unlock cue and adds no new sounds.
- `scripts/simulate.ts`: F19 (wreck-free worm lines), F16 (charges and balance).

## Assumptions

- There is still no Medium AI, so F16 implements the Easy and Hard charge rules.
- The settings and sound panel is the existing volume panel. F18 adds the Battle log toggle there and to the start screen. Difficulty stays on the start screen.
- If the 7-move recharge pushes either faction past about 55%, F16 reports the numbers and does not change the constant. The Lead then asks you.

---

# Round 5 (F21–F24)

Round 5 rules win where they conflict with earlier rounds. Every earlier feature is on `main`; Round 4's B1 (`fix/triage-3`) merges before any Round 5 branch.

| Agent                    | Branch                      | Owns (files it may change)                                                                                                                                                                                            |
| ------------------------ | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| F24 rotate box           | `fix/rotate-box`            | Placement selection and preview overlay (placement board, tray, drag preview) and its CSS and tests                                                                                                                   |
| F21 worm marks and rocks | `feat/worm-marks-and-rocks` | `src/game/worm.ts`, worm and Thumper-targeting parts of `game.ts` and `powers.ts`, `src/ai`, `WormLayer.tsx`, worm items in `shotQueue.ts`, worm copy, match stats, `DESIGN.md`, worm checks in `scripts/simulate.ts` |
| F23 UI cleanup           | `feat/ui-cleanup`           | `FactionSelect.tsx`, the factions ship note, `ControlsHint.tsx` and its mount and CSS                                                                                                                                 |
| F22 How to Play          | `feat/how-to-play`          | `HowToPlay.tsx`, new help demo components, `src/assets/help`, `PlacementGuide.tsx` and tutorial copy, README How to Play                                                                                              |
| B1 triage                | `fix/triage-4`              | `BUGS.md`, regression tests, handoff fixes                                                                                                                                                                            |

## Waves

1. **Wave I** (parallel, from current main): F24, F21, F23, F22. Each rebases on the latest `main` before its final test run.
2. **B1:** triage, handoff fixes, Round 5 smoke test, final BUGS.md. Then redeploy.

## Merge order and why

F24 → F21 → F23 → F22 → B1.

This is the spec's relative order. All four run at once because they own separate files. F22 merges last so its pictures use the final art and F21's rules; it describes those rules from the spec while F21 builds them.

## Known conflicts

- `GameScreen.tsx`: F23 removes the controls box mount; F24 may touch the placement board. F23 rebases after F24.
- `battleCopy.ts`: F21 (worm and Thumper lines). F22 reads constants but does not edit it.
- How to Play copy: F22 only. F21 and F23 do not edit it.

## Assumptions

- There is still no Medium AI. F21's known-empty rule applies to Easy and Hard.
- "The Thumper's worm" is the Thumper Strike's 3×3 area, so its empty cells already show misses; F21 adds the rock block.
- If the new worm rules push either faction past about 55%, F21 reports the numbers and does not change any constant.

---

# Round 6 (F20 amendment, F25–F29)

Round 6 rules win where they conflict with earlier rounds, including "no backend": multiplayer adds a Cloudflare Worker game server. Single-player must keep working with no server. Every earlier feature is on `main`.

| Agent                    | Branch                      | Owns (files it may change)                                                                                                        |
| ------------------------ | --------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| F20a ornithopter         | `feat/background-scene-v2`  | The background ornithopter in `DesertArt.tsx` / `DesertScene.css` and its e2e screenshots                                         |
| F25 special-ready notice | `feat/special-ready-notice` | A new banner component, the banner item in `shotQueue.ts`, its mount in `GameScreen.tsx`, the copy, tests                         |
| F26 server and protocol  | `feat/mp-server`            | `src/shared/` (protocol, match session interface), `server/` (Worker, Durable Object, wrangler config, tests), the server CI step |
| F27 client               | `feat/mp-client`            | Lobby screens, the local and networked match sessions, `GameScreen.tsx` session wiring, `StartScreen.tsx`, multiplayer stats      |
| F28 reliability          | `feat/mp-reliability`       | Reconnect and edge cases in the client session and server, two-browser e2e against `wrangler dev`                                 |
| F22 How to Play update   | `feat/how-to-play-v2`       | The "Playing a friend" step in `HowToPlay.tsx` and help assets                                                                    |
| F29 newcomer guide       | `feat/newcomer-guide`       | The "New to Dune?" tab, glossary, quick facts, plain-English UI copy review                                                       |
| F8 end screens           | `feat/endscreen-v2`         | "Opponent forfeited" and "Opponent left" end-screen variants and copy                                                             |
| B1 triage                | `fix/triage-5`              | `BUGS.md`, regression tests, handoff fixes                                                                                        |

## Waves

1. **Wave J** (parallel, from current main): F20a, F25, and F26's protocol step. F26 writes `src/shared/protocol.ts` and the match session interface first and pushes them.
2. **Wave J, second half** (parallel): F26 builds the server on its protocol; F27 builds the client against the same protocol.
3. **Wave K** (parallel, after F26 and F27 merge): F28, F22, F8. F29 starts after F22 merges, because both edit the How to Play modal.
4. **B1:** triage, handoff fixes, Round 6 smoke test, final BUGS.md. Then the Lead deploys the Worker and the site and runs the two-browser live smoke test.

## Merge order and why

F20a → F25 → F26 → F27 → F28 → F22 → F29 → F8 → B1.

This is the spec's relative order. F20a and F25 touch separate files from the server, so they run at once. F27 starts from F26's protocol commit instead of waiting for the whole server.

## Known conflicts

- `GameScreen.tsx`: F25 mounts the banner; F27 moves the game flow behind the match session. F27 rebases after F25.
- `shotQueue.ts`: F25 adds the banner item; F27 drives the queue from session events but does not change its items.
- `HowToPlay.tsx`: F22 then F29, one after the other.
- `EndScreen.tsx`: F8 only; F27 passes the ending reason.

## Assumptions

- There is still no Medium AI.
- The Worker uses SQLite-backed Durable Objects, which the Workers Free plan supports.
- The Lead deploys the Worker with a Cloudflare API token from the owner; the site's build reads the server URL from `VITE_MP_URL`.
- If the special-ready banner or multiplayer changes single-player balance, the Lead reports the numbers and changes nothing.
