# Bugs found on feat/endscreen (F8)

### F8-1 Sun and sandworm hidden behind the end panel on desktop

- Found by: F8, manual desktop play in Chromium at 1280x800 (screenshots of a won and a lost match, then the same scene with the panel hidden).
- Symptom: The win screen showed a sunset-coloured sky with no visible sun, and the lose screen showed only a sliver of the worm. Both were drawn but sat under the centred panel.
- Root cause: The first `EndScene` layout centred the sun (`left: 50%`) and the worm (`translateX(-38%)` from centre), which is exactly where the panel is.
- Fix: b563317. The sun rises on the right, and the worm is mirrored and placed on the left so its maw faces away from the panel.
- Test: `src/components/EndScreen.test.ts` "shows a sunrise for a win and a sandworm over shifting sand for a loss or draw" checks that each scene renders the right parts; the placement itself was checked by screenshot at 1280 px.
- Severity: minor. Status: fixed.

### F8-2 Vertical seams in the shifting sand on the lose screen

- Found by: F8, manual desktop play (screenshot of the lose scene with the panel hidden).
- Symptom: The diagonal sand ripples broke into visible vertical bands about every 400 px.
- Root cause: The ripple layers were angled `repeating-linear-gradient`s scrolled with a fixed `background-size` tile that did not match the stripe period, so each tile edge cut the stripes.
- Fix: b563317. The layer is now wider than the screen, uses its own size, and sways with `transform` instead of scrolling the tile.
- Test: none automated (visual only); checked by screenshot at 1280 px and 375 px.
- Severity: minor. Status: fixed.

### F8-3 End-screen e2e run could not start: the e2e type check failed on a src import

- Found by: F8, running `npx playwright test e2e/endscreen.spec.ts`.
- Symptom: Playwright stopped with "Process from config.webServer was not able to start. Exit code: 2" before any test ran.
- Root cause: The first draft of `e2e/endscreen.spec.ts` imported `END_MESSAGES` from `src/content/endMessages.ts`. The e2e project is type-checked with `node16` module resolution, which rejects the extensionless imports in `src`, so `tsc -b` (part of `npm run build`, which the web server runs) failed.
- Fix: ac24c54. The e2e spec no longer imports app code; the pool membership check moved to the unit test `src/components/EndScreen.test.ts`.
- Test: `npm run typecheck` and `npm run e2e` on the branch; `src/components/EndScreen.test.ts` "shows a headline from the pool for the faction and result".
- Severity: minor. Status: fixed.

### F8-4 Phone end-screen test could not tap the Main menu button

- Found by: F8, running the 375 px e2e check.
- Symptom: `locator.tap` failed with "The page does not support tap".
- Root cause: The test only resized the viewport; touch input was not enabled for that page.
- Fix: ac24c54. The phone test runs in a `test.describe` with `viewport: 375x667`, `hasTouch` and `isMobile`, so it really taps.
- Test: `e2e/endscreen.spec.ts` "on a phone › the end screen fits a 375px phone and its buttons work by tap".
- Severity: minor (test only). Status: fixed.

### F8-5 Fast Refresh lint warning from a helper exported by EndScreen.tsx

- Found by: F8, `npx eslint src`.
- Symptom: `react-refresh/only-export-components` warned that `EndScreen.tsx` exported a non-component, which would break hot reload of the end screen.
- Root cause: The `resultOf(winner)` helper was exported next to the component.
- Fix: af9ede9. The helper is module-private.
- Test: `npm run lint` (ESLint with `--max-warnings 0`).
- Severity: minor. Status: fixed.

### F8-6 Sandworm mostly hidden on phones

- Found by: F8, manual play at a 375x667 viewport.
- Symptom: On a phone the end panel fills the screen, so the worm and the sun are behind it. Only the drifting sand and the sky colours show around the edges.
- Root cause: Layout trade-off. The headline, four stats and two buttons need the full height of a small phone.
- Fix: b563317 makes the panel translucent so the scene shows through faintly. A fuller fix (for example a short scene strip above the panel on tall phones) is left open.
- Test: none automated (visual only); checked by screenshot at 375 px.
- Severity: minor. Status: open.

### F8-7 End-screen e2e tests timed out on GitHub Actions

- Found by: F8, GitHub Actions CI on the first push of `feat/endscreen` (run 47947570876).
- Symptom: The win and lose e2e tests passed locally but hit Playwright's 30 s timeout on CI, including the retry.
- Root cause: Each test plays a whole match, and every shot took several Playwright round trips (read the board, an actionability-checked click, advance the clock). On the slower CI runner a full match took over 30 s.
- Fix: 5e54e15. Each step now picks and fires in one `page.evaluate`, and the spec allows 90 s per test (180 s for the three-match test), since each test still plays complete matches.
- Test: `e2e/endscreen.spec.ts` (all four tests) on CI.
- Severity: minor (test only). Status: fixed.

### F8-8 handoff: rocks e2e "the AI never fires at a boulder" is flaky on CI

- Found by: F8, GitHub Actions CI on `feat/endscreen` (run 47948442116). It failed once and passed on retry, so the run was green but marked flaky.
- Symptom: `locator.click` timed out after 30 s waiting on enemy cell 48 ("I5, spice spilled", `aria-disabled="true"`). The test tried to fire at a cell that had already been hit.
- Root cause: Not confirmed. The test is owned by F1 (`e2e/rocks.spec.ts`) and this branch does not change it. It looks like the test picks its next target from a board read taken before the previous shot finished on the slow runner, then waits on a disabled cell until the timeout.
- Fix: none on this branch (out of scope).
- Test: `e2e/rocks.spec.ts` "the AI never fires at a boulder on your dunes".
- Severity: minor. Status: open, handoff.

## Checks that found nothing

- Headline never repeats: three wins in a row, including one after a page reload, gave three different headlines in sequence (`e2e/endscreen.spec.ts`).
- Fallback pools: a missing or empty faction pool falls back to the default pool, and a one-message pool is still shown (`src/content/endMessages.test.ts`).
- Blocked localStorage: the last headline is kept in memory for the visit instead (`src/hooks/endMessageStore.test.ts`).
- Rock shots: counted as misses in accuracy (`src/game/stats.test.ts`), and the on-screen note says so.
- Ships finished by a sandworm count as lost or sunk (`src/game/stats.test.ts`, plus 40 seeded AI-vs-AI matches compared with the final boards).
- Focus and keyboard: focus lands on the headline when the screen opens. Tab and Shift+Tab stay inside the dialog. Enter on "Play again" and Space on "Main menu" both work (`e2e/endscreen.spec.ts`). Escape and clicks on the backdrop do not close it, so the result cannot be dismissed by accident.
- Live region: the result, headline and subline are announced in one assertive status message.
- Double-clicking "Play again": goes to deployment once, with no errors.
- No horizontal scrolling at 375 px or 1280 px, and no console errors.
- The start-screen logo looks the same as the live site after moving to the shared `CarvedText` style (screenshot comparison at 1280 px).
