# Bugs found by F21 (feat/worm-marks-and-rocks)

## F21-1 The worm froze on its first cell, and the game never handed back the turn

- Found by: F21, playing seed 4242 in Chromium at 1280x900 and 390x844 (scripted browser run sampling the worm layer every 100 ms).
- Symptom: after the 5th move the worm surfaced, revealed its first cell, then stopped; the board stayed locked and "Your turn" never came back.
- Root cause: F21 split the worm's surface phase into one queue step per line cell, but `useShotQueue` keyed its timer on `id:phase` only, so the second and third steps kept the same key and no timer was re-armed.
- Fix: 045a37d — `queueStepKey` in `src/game/shotQueue.ts` adds the sweep step for worm items, and the hook keys its timer on it. Re-tested in both viewports: the sweep reveals one cell per step and the turn returns.
- Test: src/game/shotQueue.test.ts "gives every sweep step its own timer key, so the hook re-arms its timer per cell"; e2e/worm.spec.ts plays full worm strikes.
- Severity: blocker. Status: fixed.

## F21-2 Worm sign names a row even when the worm will sweep a column

- Found by: F21, same browser run on desktop.
- Symptom: the warning read "Worm sign near row 4 on the enemy dunes" and the highlighted line was D3-D5 (vertical). The highlight is right; only the wording is loose ("near row 4" is the middle cell's row).
- Root cause: the worm-sign copy (F13) always names the middle cell's row, before lines could be vertical in the log text.
- Fix: none yet. Changing it touches the e2e regex `/Worm sign\s*near row \d+/` and F22's How to Play wording, so it was left for triage.
- Test: none.
- Severity: minor. Status: open.

## F21-3 Phone screenshot seemed to show the weapon bar covering the worm on your fleet (not a bug)

- Found by: F21, full-page screenshot at 390x844 after the enemy's worm strike.
- Symptom: in the full-page capture the sticky weapon bar sat over rows 1-3 of "Your fleet", where the worm had swept.
- Root cause: a full-page screenshot artefact. In the live viewport the worm on your dunes is scrolled into view and the page scrolls back afterwards.
- Fix: none needed.
- Test: e2e/worm.spec.ts "on a 390px phone the worm on your dunes is scrolled into view, then the page scrolls back".
- Severity: minor. Status: wontfix (not a bug).

## F21-4 Handoff: projectile debris test flakes when the random layout puts a boulder on A1

- Found by: F21, `npm run e2e` (one run of 131).
- Symptom: e2e/projectiles.spec.ts "the last-shot outline waits for the impact, the banner tracks the flight, and debris is light" timed out clicking the first boulder.
- Root cause: the test loads `./` with no `?seed=`, fires at the first enemy cell (A1), then clicks the first boulder for the debris check. When the random rocks include A1, that boulder was already shot (`aria-disabled`), so the click never lands. Pre-existing, not caused by F21.
- Fix: already fixed on main by B1 in ddd8013 ("fire the debris shot at an unshot boulder"); seen only before F21 rebased onto 29e256a.
- Test: the same spec, now clicking an unshot boulder.
- Severity: minor. Status: fixed (by B1), handoff closed.

## F21-5 Seeded end-screen win test lost after worms began marking sand

- Found by: F21, `npm run e2e` after rebasing onto 29e256a.
- Symptom: e2e/endscreen.spec.ts "winning shows the sunrise screen with stats, focus on the headline and an announcement" ended on the lose screen.
- Root cause: the test seeds Math.random (11) and relies on that match being a win. Worm marks give both sides new known-empty cells, so the same seed now plays out differently and the AI won. Not a product bug.
- Fix: aad0522. Seed 12 wins under F21 (checked against seeds 11-22: only 11 loses).
- Test: the same spec, still checking the win screen, stats, focus and announcement.
- Severity: minor. Status: fixed.

## F21-6 Handoff: unseeded end-screen background test can sample the Victory headline mid-fade

- Found by: F21, one `npm run e2e` run of 134 (passed on the rerun and in the run before).
- Symptom: e2e/background.spec.ts "end screen keeps the scene and fits both sizes" reported "Victory. DAWN OVER THE SIETCH..." at 1.52:1 contrast, with the same ratio on a plain backing.
- Root cause (likely): the match is unseeded, so it ends in a win or a loss at random; on a win the headline's CSS fade (real time, while the test runs a fake clock) can still be partway in when contrast is sampled. Not caused by F21's files; not chased per the brief.
- Fix: none. Suggested: seed the match, or wait for the headline's animation to finish before sampling.
- Test: none.
- Severity: minor. Status: open, handoff.
