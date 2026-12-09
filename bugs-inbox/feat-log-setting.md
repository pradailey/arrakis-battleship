# Bugs found by F18 (feat/log-setting)

## F18-1 In-game settings panel covers the enemy board and never closes on its own

- Found by: F18, while writing the mid-match e2e test (Playwright reported the panel intercepting clicks on enemy cells) and confirmed by hand at 1280 px and 390 px.
- Symptom: after opening Settings in game, the panel stays over the top-right cells of the enemy board (and over most of the board on phones). Clicks on those cells hit the panel, so the player has to find the Settings button again to close it.
- Root cause: the header panel had only the toggle button to close it; no Escape or outside-press handling.
- Fix: 43c448f — Escape closes the panel and returns focus to the Settings button; a press outside the panel closes it.
- Test: e2e/log-setting.spec.ts "turning the log on mid-match …" (Escape and focus) and "a press outside the in-game settings panel closes it".
- Severity: minor. Status: fixed.

## F18-2 Sink-sequence e2e recorder reads the battle log, which is now hidden by default

- Found by: F18, full `npm run e2e` run after hiding the log.
- Symptom: "a sinking hit plays the explosion, then the sinking sound as the wreck appears" timed out with "the match ended without the wreck the test needs".
- Root cause: the in-page recorder takes each wreck's cause from `.log li`; with the log off that element no longer exists, so no reveal ever matched.
- Fix: 50eda45 — the spec turns the log on in a `beforeEach` (new `showBattleLog` helper in e2e/helpers.ts), as every other spec that reads the log now does.
- Test: e2e/sink-sequence.spec.ts itself passes again.
- Severity: major (red e2e). Status: fixed.

## F18-3 Weapon hotkeys fire while typing in the in-game settings panel

- Found by: F18, keyboard play: focus the Battle log switch and press 2.
- Symptom: the locked-special tooltip pops up (and, once unlocked, the special would be selected) while focus is on a settings control.
- Root cause: the battle keydown handler skipped only inputs and dialogs; the panel's buttons (mute, the new switch) were not excluded.
- Fix: 0e0ef70 — the handler also ignores keys from inside `#header-volume`.
- Test: e2e/log-setting.spec.ts "weapon keys typed in the settings panel do not pick a weapon".
- Severity: minor. Status: fixed.
