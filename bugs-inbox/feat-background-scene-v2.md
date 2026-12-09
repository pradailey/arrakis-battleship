# Bugs inbox: feat/background-scene-v2

## F20a-1 Parked ornithopter hidden on mobile start screen

- **Found by / how:** F20a (amendment), inspecting the 390×844 mobile Playwright screenshot (`mobile-start.png`).
- **What happened (symptom):** On a 390×844 portrait phone viewport, the parked ornithopter on the left dune was completely hidden on the start screen instead of sitting clear of the menu.
- **Why it happened (root cause):** `.desert__spot` placed both distant figures at `bottom: calc(var(--horizon) - var(--land) * 0.075)`, where the top of the ornithopter box intersected the bottom edge of the Settings button (within the 8 px `FIT_GAP`), causing `fitFigure` to hide it. An initial portrait `@container` override placed earlier in `DesertScene.css` was also overridden by `.desert__spot` later in source order.
- **How it was fixed:** Moved the `@container (orientation: portrait)` `.desert__spot--left` rule after `.desert__spot--left` in `src/components/DesertScene.css` with `bottom: calc(var(--horizon) - var(--land) * 0.25)` so the craft sits on the lower-left dune crest below the start menu (`f852d35`).
- **Regression test:** `e2e/background.spec.ts` ("scene sits behind every screen at mobile size with readable text") asserts the ornithopter is `shown` at the left edge on the mobile start screen with zero control overlaps, while still hiding when Settings opens.
- **Severity / status:** minor / fixed

## F20a-2 Flaky drag-to-move placed ship in `e2e/placement.spec.ts` (handoff)

- **Found by / how:** F20a (amendment), running the full `npm run e2e` suite under 4 workers.
- **What happened (symptom):** `placement.spec.ts:91` ("ship tray shows faction ShipArt, selection state, drag to place, and moving a placed ship") timed out waiting for `cellAt(page, row1, 0)` to become `/empty sand/` after `dragBetween`; the Ornithopter stayed on `A3`. Passed on immediate rerun (9/9).
- **Why it happened (root cause):** Pre-existing drag timing flake under parallel Playwright worker load (out of scope for F20a).
- **How it was fixed:** Not fixed here (handoff to B1).
- **Regression test:** `e2e/placement.spec.ts` ("ship tray shows faction ShipArt, selection state, drag to place, and moving a placed ship").
- **Severity / status:** minor / open (handoff)
