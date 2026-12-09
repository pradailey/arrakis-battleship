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

## F21-3 Handoff: on a phone the sticky weapon bar covers the top rows of your fleet while the enemy worm sweeps there

- Found by: F21, browser run at 390x844 during the enemy's worm strike.
- Symptom: the sticky weapon bar sits over rows 1-3 of "Your fleet", so a worm sweeping those rows (and its new miss markers) is hidden until you scroll.
- Root cause: the weapon bar (F12/F11 layout) is sticky to the viewport bottom on phones and the player board scrolls under it; the worm layer has no scroll-into-view.
- Fix: none (layout is outside F21's files).
- Test: none.
- Severity: minor. Status: open, handoff.
