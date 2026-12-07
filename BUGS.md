# Bugs found and fixed

Each bug below was first reproduced by a test that failed, then fixed. The fix commit and the test that guards against a regression are listed with each entry.

## 1. Volume changes jumped instead of ramping (zipper noise while dragging sliders)

- **Symptom:** Dragging the music or effects slider, or toggling mute, made faint clicks ("zipper noise") in the wind and ambient bed instead of a smooth fade.
- **Root cause:** `AudioManager.applyLevels()` scheduled a 40 ms `linearRampToValueAtTime`, then also wrote `gain.value = target`. In Web Audio a direct `.value` write lands as an immediate change and overrides the ramp, so each slider step became an instant jump.
- **Fix:** [`79dfa62`](https://github.com/pradailey/arrakis-battleship/commit/79dfa62). The direct write is gone. The manager now remembers the target level separately, so `gainOf()` still reports the new value right away.
- **Test:** `src/audio/AudioManager.test.ts`, test _"ramps volume changes instead of jumping (no zipper noise while dragging)"_, added in [`833f724`](https://github.com/pradailey/arrakis-battleship/commit/833f724). The fake `AudioParam` logs every automation call, and the test fails if any direct `.value` write follows the ramp.

## 2. In-game volume panel opened off-screen on phones

- **Symptom:** On screens narrower than 760 px, tapping the sliders button in the battle header opened a panel that was mostly off the left edge of the screen. At 375 px it started at x = −196 px, which hid the music slider and the mute button.
- **Root cause:** The panel is absolutely positioned with `right: 0` against its button group. On narrow screens the header wraps and that button group moves to the left edge, so a 300 px panel anchored by its right side spills past the viewport.
- **Fix:** [`416d435`](https://github.com/pradailey/arrakis-battleship/commit/416d435). Below 760 px the panel is anchored to the whole header (`left: 0; right: 0`), so it always spans the visible width wherever the buttons wrap.
- **Test:** `e2e/mobile.spec.ts`, tests _"in-game volume panel is fully on screen at 320/375/600/1280px"_, added in [`826932c`](https://github.com/pradailey/arrakis-battleship/commit/826932c).

## Checks that found nothing

- Placement at edges and overlaps: nothing found. Out-of-bounds and overlapping ships are rejected with an error tone.
- Duplicate shots: nothing found. Already-fired cells are rejected, and rapid double clicks fire once.
- Clicking during the AI's turn: nothing found. The enemy board is locked until the AI has fired.
- Restarting mid-game: nothing found. A pending AI move is cancelled and the new match starts clean at round 1.
- Worm hitting already-hit or sunk cells: nothing found. Those cells take no extra damage and are not re-reported.
- Worm sinking the last ship: nothing found. The game ends right away with the correct winner, or a draw if both fleets go down.
- Mobile layout: only bug 2 above. Boards fit at 320, 375 and 414 px wide with no sideways scrolling.
- No sound before the first click: nothing found. No `AudioContext` is created until the first click or key press.
- Sliders at 0 and 100, and mute then unmute: only bug 1 above. Unmuting restores the previous volume.
- Dragging a slider quickly: nothing found. Wind gusts are throttled to one every 300 ms and fade in and out.
- Reloading keeps settings: nothing found.
- Corrupted localStorage: nothing found. Malformed data falls back to defaults, and out-of-range values are clamped.
- Rapid clicking and audio: nothing found. As hardening, identical sounds within 45 ms are merged ([`639b4e8`](https://github.com/pradailey/arrakis-battleship/commit/639b4e8)).
- Ambient audio on screen changes: nothing found. One ambient loop runs for the whole session.
- 500 AI-vs-AI games: nothing found. There were 0 illegal moves and 0 hangs.

## Summary of testing

**Browser play-through:** I played full games in desktop Chrome, both locally and on the live GitHub Pages build, with mouse, keyboard only (arrows plus Enter/Space) and at phone widths of 320, 375 and 414 px. The checks covered: placement at edges and on top of other ships, repeat shots, clicks during the AI's turn, restarting mid-game, worm warnings and strikes, win and loss screens, sliders at 0 and 100, mute/unmute keeping the old volume, rapid slider dragging, settings surviving a reload, corrupted localStorage, rapid clicking, no sound before the first click, and ambient audio not restarting between screens. Sixteen Playwright tests now repeat these checks automatically on every push. **Unit tests:** 49 Vitest tests cover the pure game rules (placement, shots, turns, seeded worm damage including already-hit cells and a worm sinking the last ship), both AIs, settings validation and the audio manager. **AI simulation:** `npm run simulate -- 500` played 500 AI-vs-AI games across all Easy/Hard pairings in about 3 seconds, averaging 52 rounds, with 0 illegal moves and 0 hung games. Only the two bugs above turned up; both now have tests that fail without their fix.
