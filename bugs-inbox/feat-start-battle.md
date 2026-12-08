# Bugs found on feat/start-battle (F5)

### F5-1 Start Battle gave no ships-left count, and its refusal message ignored how many ships were missing

- Found by: F5, reading the placement screen on `main` before starting and clicking Start Battle with 0-4 ships placed in Chromium at 1280x720 and 375x667.
- Symptom: The button was dimmed but nothing said how many ships were still missing. Clicking it always said "Place all five ships first.", even with four ships on the board.
- Root cause: The button only checked `isFleetComplete()` and had a fixed refusal string. There was no count of the remaining ships.
- Fix: 650399a. `shipsRemaining()` and `startBattleHint()` in `src/game/startBattle.ts` drive a hint under the button ("3 ships left to place."), linked with `aria-describedby`. The refusal now says "Place N more ships first."
- Test: `src/game/startBattle.test.ts` (shipsRemaining, startBattleHint), `src/components/StartBattleButton.test.ts`, and `e2e/start-battle.spec.ts` "Start Battle stays disabled with a ships-left count until the fleet is complete".
- Severity: minor. Status: fixed.

### F5-2 The hint still invited a click after the battle had started

- Found by: F5, screenshots of the placement screen 100 ms after clicking Start Battle at 1280x720 and 375x667.
- Symptom: During the short lock before the battle screen opens, the hint still read "Fleet ready. Start the battle when you are." under a dimmed button.
- Root cause: `startBattleHint()` only knew the remaining count, not that the start was already under way.
- Fix: 4f4d160. `startBattleHint(remaining, starting)` returns "Fleet locked. Starting the battle…" while the screen is locked.
- Test: `src/game/startBattle.test.ts` "stops inviting a click once the battle is starting", and `e2e/start-battle.spec.ts` "placing the last ship does not start the match; only the click does".
- Severity: minor. Status: fixed.

### F5-3 Existing e2e specs read the battle boards before the battle screen had opened

- Found by: F5, running the full `npm run e2e` after adding the Start Battle lock.
- Symptom: `e2e/rocks.spec.ts` "both boards show the placement boulders; a rock shot is wasted and cannot repeat" failed: it read zero boulders on the enemy board. The mobile layout spec still passed, but it was checking nothing (see F5-4).
- Root cause: Start Battle now locks placement for `START_BATTLE_DELAY_MS` (450 ms) before it opens the battle, so a double-click can't reach the new screen. The specs used `evaluateAll` reads, which don't retry, right after the click.
- Fix: c022ba3. `waitForBattle()` in `e2e/helpers.ts` waits for `.game__status`. `startBattle()`, `rocks.spec.ts` and `mobile.spec.ts` call it after clicking Start Battle. The assertions are unchanged.
- Test: `e2e/rocks.spec.ts` and `e2e/mobile.spec.ts` (all three viewports) pass with the wait.
- Severity: major (it would have turned main red). Status: fixed.

### F5-4 handoff: `expectInsideViewport` in mobile.spec passes when the selector matches nothing

- Found by: F5, while looking into F5-3.
- Symptom: Without a wait, the "boards and header fit a Npx wide screen" checks for `.game__header > *` and `.board h3 small` ran against the placement screen, where those elements do not exist, and passed.
- Root cause: `expectInsideViewport` loops over `evaluateAll` results and never asserts that at least one element matched.
- Fix: none on this branch (`e2e/mobile.spec.ts` helper, outside F5's scope). F5-3 adds the missing wait, but the helper should also `expect(count).toBeGreaterThan(0)` so it can't pass on nothing.
- Test: none yet. Suggested: make the helper assert at least one match.
- Severity: minor. Status: open, handoff.
