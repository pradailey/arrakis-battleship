# Bugs found on feat/battle-layout (F12)

### F12-1 Your board was drawn smaller than the enemy board on phones

- Found by: F12, a Playwright screenshot pass at 390 px comparing the two `.grid-wrap` boxes.
- Symptom: On screens up to 760 px wide your board used 26 px cells while the enemy board used about 32 px, so the two boards were different sizes. The addendum asks for both boards to be the same size.
- Root cause: `src/index.css` on main had a `.board--own { --cell: min(6vw, 26px) }` rule inside the 760 px media query, written for the old side-by-side phone layout.
- Fix: `b70a535` drops the rule when the battle CSS moves into `src/components/GameScreen.css`. Both boards now share one `--cell`.
- Test: `e2e/layout.spec.ts` "phone › stacks the enemy board, your board, then a collapsed log" and "nothing scrolls sideways at <width>px…" (both call `expectSameSizedBoards`, at 320 to 1280 px).
- Severity: minor. Status: fixed.

### F12-2 Screen readers would announce every shot twice

- Found by: F12, a markup review after adding the battle log's live region.
- Symptom: The turn banner (`role="status"`) repeated the newest log line, and the new `role="log"` battle log announces that same line. Each shot would have been read out twice.
- Root cause: The whole `.game__turn` paragraph was the status live region, including the copy of the latest log entry.
- Fix: `d0b1959` keeps the live region on the turn label (`<strong role="status">`) only. The shot text is announced once, by the battle log.
- Test: `src/components/GameScreen.test.ts` "announces only the turn in the status line, leaving shots to the battle log". `src/components/BattleLog.test.ts` "is a polite live log region…".
- Severity: minor. Status: fixed.

### F12-3 Board headings sat off-centre on stacked screens, and the grid poked 1 px off a 320 px page

- Found by: F12, a Playwright pass that measured heading and grid edges at 320, 390, 600, 844 (landscape phone) and 959 px.
- Symptom: On an 844 × 390 landscape phone the "Your fleet" and "Enemy fleet" bars were left-aligned (17-437 px) while their grids were centred (203-641 px). At 320 px the grid was about 9 px wider than its heading and the page scrolled 1 px sideways.
- Root cause: On stacked screens the board was a full-width flex column, and its heading had a fixed 420 px cap while it inherited `align-self: stretch`. The ≤ 760 px cell size (`8.2vw`) did not leave room for the page padding and the coordinate column at 320 px.
- Fix: `4a84151` makes each board as wide as its grid on every screen size (`width: min-content; max-width: 100%`). The phone cell is capped at `calc((100vw - 4.5rem) / 10)`.
- Test: `e2e/layout.spec.ts` "nothing scrolls sideways at <width>px, with the log, volume panel and weapon bar open; headings span their boards" (now also at 844 px). With the old CSS it fails at 320 and 844 px.
- Severity: minor. Status: fixed.

## Checks that found nothing

- Desktop at 1280, 1024 and 960 px: the log, your board and the enemy board appear left to right. Both grids are level and the same size, and the HUD and turn banner line up with the board frame.
- Projectiles: shots fly from your board to the enemy board on desktop (left to right) and upward on a 390 px phone. Enemy shots go the other way. The page logged no errors.
- Resizing mid-battle from 1280 to 700 px and back: the layout re-stacks, the log toggle appears and disappears, and no entries are lost.
- At 390 px, after 20 or more entries: the expanded log scrolls inside a 260 px panel, and the newest entry is at the top.
- At 320 px with House Harkonnen: the long fleet names wrap inside the heading bar, with no sideways scroll.
- The sticky placeholder weapon bar stays on screen while aiming and scrolling, and a tap on the enemy board above it still fires.
