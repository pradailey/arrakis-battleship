# Bugs found on feat/rocks-v2 (F1a, amended rocks)

## F1a-1: Shuffle e2e stopped seeing merged boulder cells

- Found by: F1a, while updating the e2e specs for 8 rocks in boulders.
- What happened: `e2e/shuffle.spec.ts` matched rock cells with `/, boulder, blocked$/`. Cells in a merged boulder are now labelled `..., boulder, blocked, joined with ...`, so the spec silently skipped them and its "no ship on a boulder" check covered only single rocks.
- Why: the regex was anchored to the old label, which ended at "blocked".
- Fixed in: 18d2a4f (regex matches the base label wherever it ends).
- Test that prevents it: `e2e/shuffle.spec.ts` "each Shuffle places the whole fleet in a new layout clear of boulders", plus `e2e/rocks.spec.ts` "placement shows 8 boulder cells...", which asserts that all 8 rock cells are found.
- Severity: minor (test gap). Status: fixed.

## F1a-2: Light-debris e2e could not find a boulder when every rock was merged

- Found by: F1a, auditing e2e selectors against the new labels.
- What happened: `e2e/projectiles.spec.ts` (light debris check) clicked `button[aria-label$="boulder, blocked"]`. On a seed where every rock belongs to a boulder of 2 or more (seed 22 has two squares of 4), nothing matches and the test times out.
- Why: the CSS suffix selector assumed the label ends at "blocked".
- Fixed in: 18d2a4f (uses the accessible-name regex `/, boulder, blocked/`).
- Test that prevents it: `e2e/projectiles.spec.ts` "the last-shot outline waits for the impact, the banner tracks the flight, and debris is light".
- Severity: minor (flaky test). Status: fixed.

## F1a-3: Rock fallback unit test timed out

- Found by: F1a, running `npm test` after the new generator landed.
- What happened: the fallback test (a fleet that cannot fit with any rocks) ran past Vitest's 5 s limit.
- Why: with 8 rocks, 4 cluster caps and 50 tries per step, an impossible fleet tries every combination before falling back to no rocks.
- Fixed in: 4c6fcb5 (`generateRocks` takes an `attempts` option; the test uses 2 tries per step and a 20 s limit; real matches keep 50).
- Test that prevents it: `src/game/rocks.test.ts` "falls back to fewer rocks, then none, when the fleet cannot fit".
- Severity: minor (test). Status: fixed.

## Testing summary

Played on desktop (1280 px) and a 390 px touch viewport with reduced motion, as Fremen and Harkonnen, on seeds 22, 23 and 42 and random seeds. Checked: 8 rock cells and identical boulders on both boards, merged art with no seams (square, line of 3, L of 3, single), red blocked preview and aim outline over boulders, keyboard focus ring on a boulder cell, a shot on one cell bursting then leaving a scorch and cracks on only that cell, repeat shots blocked, a sandworm line crossing a square boulder (A7-B7 on seed 22) leaving both cells untouched, the AI never firing at a boulder, and no horizontal overflow at 390 px. No other bugs found.
