# Bugs found on feat/faction-powers (F11)

### F11-1 The worm record check rejected a special played on a worm turn

- Found by: F11, the unit test for a worm strike and a special on the same turn.
- Symptom: `wormRecordErrors` reported a fault for a valid match in which a team's 5th or 10th move was a special. The strike event comes before the special in the record, and the checker expected it after.
- Root cause: F13's checker only knew `shot` moves, and expected each earned strike right after the move that earned it. Specials resolve after the worm (`order: 'after-worm'`), so their strike is recorded first.
- Fix: `ce9f038` counts `power` events as moves and accepts a strike that comes just before the special that earned it.
- Test: `src/game/powers.test.ts` "worm strike on the same turn" and "replay" (`wormRecordErrors` returns `[]`). `npm run simulate` reports 0 bad worm records.
- Severity: major. Status: fixed.

### F11-2 Easy Harkonnen beat Easy Fremen about 61% to 39%

- Found by: F11, `npm run simulate -- 500` balance check.
- Symptom: With both AIs on Easy, Harkonnen won about 61.5% of Fremen-vs-Harkonnen games. The limit is about 55%.
- Root cause: A purely random Thumper often landed on an edge, where it covers only 4 or 6 cells, or on the AI's own fleet. The Lasgun always covers 9 cells and never hits its own side.
- Fix: `6fd58ec`: Easy still picks at random, but only among legal targets whose area lies fully on the board and, for the Thumper, keeps its own afloat ships out of the area when it can. Final Easy figures: 48.1% / 51.9%.
- Test: `scripts/simulate.ts` fails above 55% at equal difficulty. `src/ai/powers.test.ts` covers Easy's target choice.
- Severity: major. Status: fixed.

### F11-3 Aiming widened the board column on desktop

- Found by: F11, playing in Chromium at 1280 px.
- Symptom: Selecting the special added the aim row (hint, Cancel) to the weapon bar. That pushed the middle grid column about 310 px wider, and the enemy board slid partly off screen.
- Root cause: The bar's content took part in the auto-sized grid column, so the aim hint's unwrapped width set the column width.
- Fix: `98979da` gives `.weapon-bar` `contain: inline-size`, so the bar takes the board's width and never sets it.
- Test: `e2e/powers.spec.ts` "the special stays locked for 10 moves, then Thumper fires once and is spent" checks that the bar matches the board width while aiming. It fails by 310 px without the fix.
- Severity: major. Status: fixed.

### F11-4 Power log lines had a lowercase sentence and awkward friendly-fire wording

- Found by: F11, reading the battle log while playing in the browser.
- Symptom: Lines read "Enemy thumper planted at C3: the worm answers. no cells hit." and "It also takes 1 of your own cell."
- Root cause: The cell tally was written for mid-sentence use, and the friendly-hit phrase made the plural agree with the wrong noun.
- Fix: `9df237e` capitalises the tally after "the worm answers." and reads "It also hits 1 cell of your own fleet."
- Test: `src/game/powers.test.ts` "logs powers differently for each side" (adds the no-hit case).
- Severity: minor. Status: fixed.

### F11-5 The enemy's special was announced as if it were yours

- Found by: F11, playing a Harkonnen match in the browser and watching the AI's Thumper.
- Symptom: During the AI's special, the status line said "Thumper Strike!" with nothing to mark it as the enemy's.
- Root cause: The status label was built from the power name alone, ignoring the queue item's `by`.
- Fix: `508660f` prefixes "Enemy" when the playing power item is the AI's.
- Test: No automated test. The status label is inline JSX in `GameScreen`. Checked by hand in the browser at 1280 px and 390 px.
- Severity: minor. Status: fixed.

### F11-6 The unlocked special's tooltip scrolled phones sideways

- Found by: F11, full `npm run e2e`: the 375 px end-screen test saw the panel's right edge at 401 px, and a full-page screenshot showed the whole page 36 px wider than the screen.
- Symptom: After the special unlocked on a phone, the page could be scrolled sideways, and the end screen panel did not fit the screen.
- Root cause: The tooltip is centred on its button. The special sits on the right half of the bar, and once unlocked its tooltip shows a longer description (up to 260 px). That overhung the right edge, and a hidden tooltip still counts toward the page's scroll width.
- Fix: `9a8668f` anchors the special's tooltip to the right edge of its button and caps the width at the screen width minus 2 rem.
- Test: `e2e/powers.spec.ts` "phone › tap shows the locked tooltip; tap to aim, then a double-tapped Confirm fires once" checks that the page does not scroll sideways after unlock. It fails by 32 px without the fix. `e2e/endscreen.spec.ts` "the end screen fits a 375px phone" passes again.
- Severity: major. Status: fixed.

### F11-7 Existing e2e tests depended on the old shot wording and on cells the weapon bar now covers

- Found by: F11, full `npm run e2e` (11 failures in earlier specs).
- Symptom: Tests looked for "You fire at …" and "Enemy fires at …". The boulder test expected 12 AI shots after 12 rounds. On phones, the hit-marker colour check saw 0% red.
- Root cause: F11 names the weapon in the log, as the spec requires ("Maula dart strikes …", "Artillery shell lands on …"). The AI's 11th move can be its special, which is not a normal shot. The real weapon bar sticks to the bottom of a phone screen and covered the own-board cell that Playwright scrolled to its edge.
- Fix: `33f5ba2` adds `MY_SHOT`, `ENEMY_SHOT` and `myShotAt` to `e2e/helpers.ts` and uses them in the old specs. The boulder test counts the AI special as a move. The hit check scrolls the cell to the centre before sampling. Every original assertion is kept.
- Test: the updated `game`, `mobile`, `projectiles`, `rocks`, `worm`, `endscreen` and `hit-visibility` specs.
- Severity: minor (test-only). Status: fixed.

## Checks that found nothing

- Double-tapping Confirm on a 390 px touch screen fires the special once (`useGame.play` refuses moves while the queue is busy). Covered by `e2e/powers.spec.ts` "phone › … a double-tapped Confirm fires once".
- Locked click, Enter and key 2 do nothing except show the tooltip. Switching weapons and cancelling do not use the turn.
- Lasgun at the board edge always previews and resolves 9 cells, and the Thumper at a corner clips to 2×2.
- Replays match for 4,000 simulated games covering every difficulty pairing and faction seating.
