# Bugs found on feat/shuffle (F3)

## F3-1. Randomize could produce the same layout again

- **Found by:** F3, while reviewing the old Randomize handler before replacing it (code review, then checked against the spec's "clicking again produces a new layout").
- **Symptom:** Clicking Randomize twice had no guarantee of a new layout. Each click drew a fresh `randomFleet()` with no comparison to the fleet on the board, so a repeat layout was possible. This is rare on an open board and more likely when boulders leave few legal spots.
- **Root cause:** The button called `randomFleet(createRng(randomSeed()), FLEET, rocks)` and applied the result directly. Nothing checked whether it matched the current ships.
- **Fix:** [`4bd5a64`](https://github.com/pradailey/arrakis-battleship/commit/4bd5a64) adds `shuffleFleet()` in `src/game/placement.ts`. It redraws, up to 20 times, while the layout matches the current one, and returns the only legal layout when no other exists. [`32fcb4b`](https://github.com/pradailey/arrakis-battleship/commit/32fcb4b) wires the Shuffle button to it.
- **Test:** `src/game/placement.test.ts`, _"shuffleFleet › produces a new layout on every consecutive shuffle"_ and _"still returns the only legal layout when no other exists"_. `e2e/shuffle.spec.ts`, _"each Shuffle places the whole fleet in a new layout clear of boulders"_.
- **Severity / status:** minor, fixed.

## F3-2. Repeated Randomize clicks were not announced to screen readers

- **Found by:** F3, keyboard and screen-reader review of the placement dock on desktop Chromium.
- **Symptom:** Every Randomize click set the same status text, "Fleet scattered across the dunes." The status line is an `aria-live="polite"` region, and screen readers do not re-announce unchanged text. A screen-reader user got no feedback after the first click.
- **Root cause:** The message was a fixed string.
- **Fix:** [`32fcb4b`](https://github.com/pradailey/arrakis-battleship/commit/32fcb4b). After a shuffle the message names the Sandcrawler's new cell, for example "Fleet shuffled. Sandcrawler now at E4.", so it usually changes between clicks. The text can still repeat when two shuffles in a row leave the Sandcrawler on the same cell. This is uncommon and stays minor.
- **Test:** `e2e/shuffle.spec.ts`, _"each Shuffle places the whole fleet in a new layout clear of boulders"_ (checks the "Fleet shuffled." message) and _"Shuffle works from the keyboard with Enter and Space and plays a click"_.
- **Severity / status:** minor, fixed.

## F3-3. After Shuffle no ship is selected, so R and the arrow keys do nothing — handoff

- **Found by:** F3, play-testing on desktop Chromium: Shuffle, then press `R` and `→`.
- **Symptom:** After Shuffle (and Randomize before it) the tray shows no selected ship. Pressing `R` or an arrow key changes nothing on screen and shows no message. The controls hint says these keys rotate and move "the selected ship", but the hint does not say a ship must be selected first.
- **Root cause:** `applyFleet()` sets `selectedId` to `firstUnplacedId()`, which is `null` when the whole fleet is placed. With no selection, `rotateSelected()` only flips the hidden default orientation and the arrow handler has no ship to move. Both fail silently.
- **Fix:** Not fixed on this branch. Placement selection state and the keyboard flow belong to F2 (`PlacementScreen.tsx` state, `src/game/placement.ts`). Possible fixes: keep the previous selection after Shuffle, or show "Select a ship first." when `R` or an arrow key is pressed with nothing selected.
- **Test:** None yet. Suggested: an e2e test that runs Shuffle, presses `R`, and expects a ship to rotate or a hint message.
- **Severity / status:** minor, open, **handoff**.
