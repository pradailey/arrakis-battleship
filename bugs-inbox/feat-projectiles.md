# Bugs found on feat/projectiles (F6)

### F6-1 12-round rocks e2e test approached Playwright's 30 s timeout with projectile flight animations

- Found by: F6, running `npm run e2e` after wiring missile flight into `useGame.ts`.
- Symptom: `e2e/rocks.spec.ts` ("the AI never fires at a boulder on your dunes") took 28.8 s against Playwright's 30 s default timeout, risking CI flakes on slower runners.
- Root cause: Each of the 12 rounds adds two projectile flights, two impact phases, and an AI aim delay (~1.74 s/round initially), plus worm events and Playwright's retry backoff polling.
- Fix: `f99a175` tightened flight/impact/AI pacing (`FLIGHT_MS = 420`, `IMPACT_MS = 220`, `AI_DELAY_MS = 160`, keeping flight inside 400–700 ms), and `9aa0315` added `test.setTimeout(60_000)` to that 12-round test without removing any assertions.
- Test: `e2e/rocks.spec.ts` ("the AI never fires at a boulder on your dunes") and `src/game/shotQueue.test.ts` ("uses 400-700 ms flight duration normally and a short flash under reduced motion").
- Severity: minor. Status: fixed.

### F6-2 Rock impact e2e assertion missed the 220 ms impact window due to Playwright polling backoff

- Found by: F6, running `npx playwright test e2e/projectiles.spec.ts`.
- Symptom: `firing on a boulder shows rock impact with debris` timed out waiting for `[data-testid="projectile-impact"][data-impact="rock"]` even though the element mounted cleanly in the DOM.
- Root cause: Playwright's `expect().toBeVisible()` and `waitForSelector()` poll at 0, 100, 250, and 500 ms backoff intervals; after a click at t = 0, polls at 350 ms (still in 420 ms flight) and 850 ms (after the 420–640 ms impact window) jumped completely over the impact element.
- Fix: `9aa0315` added a `MutationObserver` helper in `e2e/projectiles.spec.ts` that records every projectile, flash, and impact element the instant it mounts, and checks exact sequence, concurrency, shard count, and mobile overflow.
- Test: `e2e/projectiles.spec.ts` ("firing on a boulder shows rock impact with debris; open cells show ship or sand impact").
- Severity: minor. Status: fixed.

### F6-3 Low-contrast rock debris on Harkonnen tiles, premature last-shot outline, and stale turn label during flight

- Found by: F6, manual desktop (1280×800) and mobile (375×667) Chromium play-through with mid-flight and mid-impact screenshots.
- Symptom: (1) Dark brown rock debris shards (`#7d6a58`) blended into dark Harkonnen grid tiles; (2) the gold `.cell--last` outline appeared on the target cell while the missile was still in flight; (3) the turn banner said "Shot in flight…" during impact and "Enemy is aiming…" while the AI's missile was already flying.
- Root cause: `Projectile.css` used a dark fill for `.impact__shard`; `cellInfo` in `GameScreen.tsx` did not gate `.cell--last` on `!inFlight`; and `turnLabel` did not check `phase === 'flight'` or distinguish AI flight from aiming.
- Fix: `c5d48af` brightened `.impact__shard` to warm sandstone (`#d8be9a` with `#4a3525` stroke), gated `.cell--last` on `!inFlight`, and updated `turnLabel` to show "Shot in flight…" / "Incoming fire…" only during `phase === 'flight'`.
- Test: Checked visually in Chromium at 1280×800 and 375×667; `e2e/projectiles.spec.ts` verifies rock impact shard count (6) and sequential player/AI flight states.
- Severity: minor. Status: fixed.

## Notes on F1 handoffs

- **F1-7 (No unit test for shot-result sounds):** Addressed on this branch. `shotSoundFor()` in `src/game/shotQueue.ts` (`27d902d`) maps `hit -> hit`, `miss -> miss`, `rock -> rock`, and `sunk -> sink`, verified by `src/game/shotQueue.test.ts` and `src/audio/AudioManager.test.ts` (`1332ec6`).
