# Bugs found on feat/special-recharge (F16)

### BUG-F16-01: Special's name and charge count overlap on a 390 px phone

- Found by: F16, from the Playwright z-order screenshot at a 390×844 touch viewport.
- What happened: on the phone weapon bar, the new "○○ ×0" charge count sat on top of the "Thumper Strike" / "Lasgun Strike" label.
- Why: the name (`flex: 1; min-width: 0`) and the new non-shrinking charge span shared one row; on a narrow bar the unbreakable word "Thumper" overflowed its box into the count.
- Fix: the name and the charge count stack in a `.weapon__label` column (commit 2663d28).
- Test: `e2e/powers.spec.ts` › phone › "weapon tooltips stay on screen and in front of the boards" asserts the name and count boxes do not overlap and the name does not overflow.
- Severity: minor. Status: fixed.

### BUG-F16-02: Weapon tooltips never appeared on a tap (touch screens)

- Found by: F16, exploratory Playwright play at 390 px with touch (tapping the normal weapon and the charged special).
- What happened: tapping the normal weapon, or the special once charged, showed no tooltip; only the locked special did.
- Why: tooltips opened on hover (ignored for touch), `:focus-visible` focus (not set by a tap) or a ping that was only sent for a locked special.
- Fix: a touch `pointerdown` on either button pings its tooltip for a moment (commit 001e726).
- Test: `e2e/powers.spec.ts` › phone › "weapon tooltips stay on screen and in front of the boards" taps the normal weapon and checks its tooltip is on screen and on top.
- Severity: minor. Status: fixed.

### BUG-F16-03: Seeded end-screen e2e matches lost after the recharge change

- Found by: F16, running `npm run e2e`.
- What happened: "the win scene stays in view above the panel on a phone" and "the headline never repeats in back-to-back matches" ended in a loss (`data-result="lose"`) instead of a win; the three-match test also ran past its 180 s limit under parallel load.
- Why: the seeds were picked when each AI fired one special per match. With a charge every 7 moves the AI fires several, so the scripted matches play out differently and take longer.
- Fix: new seeds that still give wins under the recharge rules (12 for the phone win scene, 34 for three wins in a row) and a 300 s limit for the three-match test (commit 74fa6c4). What each test checks is unchanged.
- Test: `e2e/endscreen.spec.ts` (the two tests above).
- Severity: minor (test fixtures). Status: fixed.

### BUG-F16-04: Worm e2e test misses the short "approach" phase under load (handoff)

- Found by: F16, running the full `npm run e2e` (passes when `e2e/worm.spec.ts` runs alone).
- What happened: "your 4th move calls worm sign on the enemy dunes, and your 5th sends the worm across it" failed once with `data-phase="surface"` where it waited for `"approach"`.
- Why: the test polls a phase that lasts well under a second; with many workers busy, the layer moves on to `surface` before the assertion samples it. Not caused by the special rules.
- Fix: none on this branch (worm code and its tests belong to F19).
- Test: `e2e/worm.spec.ts`.
- Severity: minor (flaky test). Status: open, handoff.

### BUG-F16-05: Seeded end-screen e2e matches still vary with machine load (handoff)

- Found by: F16, running the same seeds once with the default worker count and again with 8 workers, with Web Audio switched off in both runs.
- What happened: the same seed gave different results under heavier load (seed 2: win, win, win, then a loss on the first match). On a loaded machine, "the headline never repeats in back-to-back matches" can lose a match and fail. It passed on its own and in CI.
- Why (suspected): the scripted player in `e2e/endscreen.spec.ts` reads the board between fake-clock steps. Some updates seem to finish on real time, so under load the player sometimes reads the board before it has updated and picks a different cell. Switching off sound did not help, so the shared random numbers are not the cause.
- Fix: none on this branch. Possible fix: have the scripted player wait until no shot or animation is pending before it fires.
- Test: `e2e/endscreen.spec.ts`.
- Severity: minor (flaky test). Status: open, handoff.

### BUG-F16-06: After rebasing on F19, the worm record check read the removed friendly hits

- Found by: F16, running `npm run typecheck` and `npm run simulate -- 500` after rebasing on main (F19 merged).
- What happened: `tsc` reported that `friendly` does not exist on power events in `src/game/worm.ts`, and the simulation crashed with "Cannot read properties of undefined (reading 'map')" in `applyRecordEvent`.
- Why: F19's new `wormRecordErrors` replayed each power event's `friendly` hits onto the firing side's board. F16 removed friendly fire, and that field went with it.
- Fix: power events in the record check now strike only the opposing board (commit f7e4365).
- Test: `npm run typecheck`, the `wormRecordErrors` checks in `src/game/worm.test.ts`, and the record checks in `scripts/simulate.ts`.
- Severity: blocker (integration). Status: fixed.
