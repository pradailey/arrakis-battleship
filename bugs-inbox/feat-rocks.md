# Bugs found on feat/rocks (F1)

### F1-1 Boulder click near the edge reports "runs off the edge" instead of the boulder

- Found by: F1, manual desktop play in Chromium (Sandcrawler selected, clicked a boulder in column H).
- Symptom: The dock said "That runs off the edge of the dunes." when the ship also sat on a boulder, so the player was not told the boulder blocked the spot.
- Root cause: `validatePlacement` checked bounds before rocks.
- Fix: b77f04d. Rocks are checked first.
- Test: `src/game/board.test.ts` "rejects a ship placed on a rock, including when rotated onto one" (edge-plus-boulder case).
- Severity: minor. Status: fixed.

### F1-2 Wasted rock shot marker unreadable on phones and colour-dependent

- Found by: F1, manual play at a 375 px viewport and in a forced grayscale view.
- Symptom: After firing on a boulder, the "shot wasted" marker was a couple of thin chip lines that could not be told apart from an untouched boulder at phone size or without colour.
- Root cause: The first `RockMarker` drew the wasted state as tiny strokes in a colour close to the rock fill.
- Fix: 9e49863. A wasted boulder now shows a miss ring on the tile; the ARIA label also gains "shot wasted".
- Test: `e2e/rocks.spec.ts` "both boards show the placement boulders; a rock shot is wasted and cannot repeat" (checks the "shot wasted" label; the ring itself was checked by screenshot).
- Severity: minor. Status: fixed.

### F1-3 Red "blocked" preview and target hover outline hidden on boulder tiles

- Found by: F1, manual desktop play (hovering a ship preview over a boulder, hovering enemy boulders).
- Symptom: The invalid-preview red outline and the aim hover outline did not appear on boulder cells, so the preview looked partly valid.
- Root cause: The `.cell--rock` box-shadow overrode the preview and hover box-shadows.
- Fix: 9e49863. Rock preview/hover states have their own rules after the rock tile rule.
- Test: none automated (visual only); checked by screenshot at 1280 px and 375 px.
- Severity: minor. Status: fixed.

### F1-4 Keyboard e2e test fails whenever A1 is a boulder

- Found by: F1, `npm run e2e` after adding rocks.
- Symptom: `keyboard only: arrows move and Enter fires` timed out looking for the enemy cell "A1, unknown".
- Root cause: The test located A1 by its full label; with rocks A1 can be labelled "A1, boulder, blocked".
- Fix: f661a56. The test finds A1 by coordinate and still checks arrows plus Enter fire at B2.
- Test: `e2e/game.spec.ts` "keyboard only: arrows move and Enter fires".
- Severity: minor. Status: fixed.

### F1-5 Play again could start a match with the remembered fleet sitting on new boulders

- Found by: F1, reviewing the restart flow while running "restarting mid-game starts a clean match".
- Symptom: A new seed brings new rocks; the remembered fleet from the last match could overlap them, and `newGame` rejects a fleet on rocks.
- Root cause: The restart path reused the old fleet without knowing about rock layouts.
- Fix: decd19d. `seedClearOf()` picks a seed whose rocks leave the fleet in place; any ship that still collides goes back to the dock with a message.
- Test: `src/game/rocks.test.ts` "seedClearOf picks a seed whose rocks leave a remembered fleet in place" and "newGame refuses a player fleet that sits on a rock"; `e2e/game.spec.ts` "restarting mid-game starts a clean match".
- Severity: major. Status: fixed.

### F1-6 Rock shot would play the sinking sound

- Found by: F1, reading `soundsFor` in `src/hooks/useGame.ts` while adding the 'rock' result.
- Symptom: Any result that was not 'miss' or 'hit' played 'sink', so a boulder shot would sound like a sunk ship.
- Root cause: A two-way ternary with 'sink' as the fallback.
- Fix: decd19d. An exhaustive result-to-sound map; 'rock' plays 'miss'. Typecheck fails if a new ShotResult is missing.
- Test: `npm run typecheck` (exhaustive map). No unit test, because `soundsFor` is private to the hook (see F1-7).
- Severity: minor. Status: fixed.

### F1-7 handoff: No unit test for shot-result sounds

- Found by: F1, while fixing F1-6.
- Symptom: Nothing at runtime checks which sound each shot result plays.
- Root cause: `soundsFor` is not exported, and the audio files belong to F6.
- Fix: open. Suggest exporting `soundsFor` and testing it for 'miss', 'rock', 'hit', 'sunk'.
- Test: none yet.
- Severity: minor. Status: open (handoff to F6/B1).

### F1-8 handoff: How to Play does not mention boulders

- Found by: F1, reading the How to Play modal during desktop play.
- Symptom: The rules text covers hits, misses and the worm, but not boulders or wasted shots.
- Root cause: `HowToPlay.tsx` is outside F1's files.
- Fix: open. Add a line using `ROCK_TEXT` from `src/game/messages.ts`.
- Test: none yet.
- Severity: minor. Status: open (handoff to F10/B1).
