# Bugs found on feat/worm-strike (F13)

### F13-1 The HUD dropped the worm's target board while the sign or strike played

- Found by: F13, playing a match in Chromium at 1280 px and reading the HUD during the worm sign banner.
- Symptom: While the worm sign banner and the strike animation played, the HUD line stopped saying which dunes the worm was on and fell back to the move countdown, even though the board was trembling.
- Root cause: The HUD took the target from `shownWormSign`, which returns the sign only once its queue item has started drawing the ring, so the active warning or strike item itself was not consulted.
- Fix: `0545391` takes the target from the active worm queue item first (`wormItem.target`), then from the drawn sign.
- Test: `e2e/worm.spec.ts` "your 4th move calls worm sign on the enemy dunes…" (checks the status and sign target during play).
- Severity: minor. Status: fixed.

### F13-2 On a 390 px phone the worm on your dunes played off screen

- Found by: F13, a Playwright play-through at 390 × 844 taking screenshots during the AI's worm sign and strike.
- Symptom: The boards are stacked on phones, with the enemy board on top. When the enemy's worm came for your fleet, the banner, ripples and worm all played on your board below the fold, so the player saw only a locked board and a log line.
- Root cause: The worm layer drew on the target board without checking whether that board was in the viewport.
- Fix: `0545391` scrolls the target grid into view when a worm item starts and it is off screen (instantly under reduced motion), and scrolls the page back once the worm is gone so the enemy board is ready for the next shot.
- Test: `e2e/worm.spec.ts` "on a 390px phone the worm on your dunes is scrolled into view, then the page scrolls back".
- Severity: major. Status: fixed.

### F13-3 Boulder e2e tests timed out on round 5 once both worms animate

- Found by: F13, running `npm run e2e` after adding the animation.
- Symptom: `e2e/rocks.spec.ts` "the AI never fires at a boulder on your dunes" and "the boulder check keeps firing when a sandworm has already struck a cell" failed waiting for "Your turn" after the 5th shot.
- Root cause: On round 5 both teams now get a strike with approach, surface and submerge phases (about 2.5 s each) plus the AI shot, which is longer than the default 5 s expect timeout the tests used.
- Fix: `83e8197` waits up to 15 s for "Your turn" in those tests. What they check (the AI never fires at a boulder, the check keeps going after worm hits) is unchanged.
- Test: the two `e2e/rocks.spec.ts` tests above.
- Severity: minor. Status: fixed.

### F13-4 The worm replay checker named the wrong event

- Found by: F13, a unit test that feeds a tampered match record to `wormRecordErrors`.
- Symptom: Errors said "(event 0)", "(event 1)"… counting errors, not the position of the bad event in the record.
- Root cause: The message used `errors.length` instead of the index of the event being checked.
- Fix: `b168234` tracks the event index separately (caught before the first commit).
- Test: `src/game/game.test.ts` "flags a record whose worm strike landed on the wrong board" (asserts the event index).
- Severity: minor. Status: fixed.
