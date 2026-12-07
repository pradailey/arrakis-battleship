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
