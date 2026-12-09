# Bugs found by F20 (feat/background-scene)

## F20-1 On phones the moon sits behind the worm countdown and makes it hard to read

- Found by: Lead (known issue), confirmed by F20 at 390x844 on the battle screen.
- Symptom: the bright moon disc was drawn right behind the "Your worm in N moves" line, washing out the muted text.
- Root cause: the old moon was pinned at a fixed spot near the top of the viewport, which on narrow screens is where the battle status line wraps.
- Fix: 709268c — the moon is gone; the new low sun and glow sit on the horizon, below the status bar on every layout.
- Test: e2e/background.spec.ts "scene sits behind every screen at mobile size with readable text" (contrast check of the battle status text over the scene).
- Severity: minor. Status: fixed.

## F20-2 Placement dock message and Start Battle hint unreadable over the sunset sky

- Found by: F20, new contrast check at 1280x800 and by eye.
- Symptom: "Select a ship and drag or click a cell to place it." measured 1.54:1 and "5 ships left to place." 4.01:1 where they crossed the sun glow.
- Root cause: both lines are bare text on the page with no panel behind them; the brighter, more realistic sky shows straight through.
- Fix: c329216 — a semi-opaque dark backing behind `.dock__message` and `.dock__start-hint`.
- Test: e2e/background.spec.ts "scene sits behind every screen at desktop size with readable text" (placement step).
- Severity: major (key instructions unreadable). Status: fixed.

## F20-3 Board row labels near the sun fall below AA contrast in the three-column log layout

- Found by: F20, contrast check on the battle screen with the battle log on (desktop).
- Symptom: enemy board row labels 7 and 8 measured 4.46:1 and 4.14:1 (7.7:1 on a plain backdrop).
- Root cause: the faction board backgrounds (`--theme-board-bg`) are translucent, and in the log layout the enemy board sits right in front of the sun glow.
- Fix: c329216 — a dark base layer under the faction board colour in `.grid-wrap` (theme object untouched).
- Test: e2e/background.spec.ts desktop "battle-log" step.
- Severity: minor. Status: fixed.

## F20-4 Faction-select "vs" label below AA over the scene

- Found by: F20, contrast check at 390x844 with Harkonnen chosen.
- Symptom: the small red "vs" in the footer measured 4.32:1 (5.2:1 on a plain backdrop).
- Root cause: the footer panel is 82% opaque and on phones it sits over the sun glow.
- Fix: c329216 — denser backing on `.faction-select__footer` only (F17's markup untouched).
- Test: e2e/background.spec.ts mobile "faction-harkonnen" step.
- Severity: minor. Status: fixed.

## F20-5 New panel backings lost to index.css because of stylesheet order

- Found by: F20, the backing fixes above did not change the measured contrast.
- Symptom: `.faction-select__footer` and `.grid-wrap` backings in DesertScene.css had no effect.
- Root cause: DesertScene.css loads before index.css, so equal-specificity base rules won.
- Fix: c329216 — the backing rules are scoped under `.app`.
- Test: the contrast steps in e2e/background.spec.ts (they fail without the override).
- Severity: minor. Status: fixed.

## F20-6 Primary button text below AA contrast (handoff)

- Found by: F20, contrast check over the start screen (desktop and mobile).
- Symptom: "Start Match" (light text on the orange primary button) measures about 3.45:1, below 4.5:1 for its size. The button is opaque, so this is not caused by the background.
- Root cause: `.btn--primary` colour pair in the shared button styles.
- Fix: none on this branch (outside F20's files). The background contrast check only judges text the scene shows through, so it does not cover this.
- Test: none yet.
- Severity: minor. Status: open, handoff.

## F20-7 End-screen fleet reveal text below AA contrast (handoff)

- Found by: F20, contrast check on the end screen at 1280x800.
- Symptom: the fleet reveal rows (for example "Carryall: A6 B6 C6 D6") measure about 3.29:1 on their own opaque panel.
- Root cause: the muted text colour on the end-screen panel, not the background.
- Fix: none on this branch (EndScreen.css is outside F20's files).
- Test: none yet.
- Severity: minor. Status: open, handoff.

## F20-8 Troops stay visible behind the end screen after it fades in

- Found by: F20, full `npm run e2e` run (end screen after a loss, 1280x800).
- Symptom: the distant troops stayed shown behind the full-screen end dialog.
- Root cause: the figure fit runs when the DOM changes; the end screen was still at opacity 0 then (0.6 s fade-in), so it was skipped as invisible and nothing triggered a recheck.
- Fix: d728c4e — the fit also reruns on `animationend` and `transitionend` from outside the scene.
- Test: e2e/background.spec.ts "end screen keeps the scene and fits both sizes".
- Severity: minor. Status: fixed.
