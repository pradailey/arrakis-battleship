# Bugs found on feat/ship-art (F4)

## F4-1. Sunk ships were buried too deep to tell apart

- **Found by:** F4, reviewing every variant in the `?gallery=1` page in Chrome at 16, 24, 32 and 38 px cells, desktop and 375 px.
- **Symptom:** In the sunk state every ship looked like the same grey bar at 16-24 px. The Sandcrawler and Spice Harvester could only be told apart by length.
- **Root cause:** The sand drift covered the lower 42% of the hull, a dashed crest crossed the top, and the hull was darkened to 65%, so the silhouette was mostly hidden.
- **Fix:** [`6198949`](https://github.com/pradailey/arrakis-battleship/commit/6198949). The drift starts at 70% of the frame and the hull keeps more brightness.
- **Test:** `src/components/ShipArt.test.ts`, _"keeps the upper hull of a sunk ship clear of sand so its silhouette stays readable"_.
- **Severity / status:** major, fixed.

## F4-2. Dark Harkonnen hulls vanished on the dark tray panel

- **Found by:** F4, in the gallery's tray demo (16 px cells on the dock panel colour), desktop and 375 px.
- **Symptom:** The Harkonnen Ornithopter and Carryall were barely visible against the dark panel.
- **Root cause:** Gunmetal hulls with near-black outlines have very low contrast with the dark panel background, and the art had no rim.
- **Fix:** [`83e8765`](https://github.com/pradailey/arrakis-battleship/commit/83e8765). A 1.5 px warm drop-shadow rim now outlines every hull in every state.
- **Test:** `src/components/ShipArt.test.ts`, _"rims the normal/damaged/sunk hull with a light halo so dark hulls read on dark trays"_.
- **Severity / status:** minor, fixed.

## F4-3. Invalid ship length produced a NaN viewBox

- **Found by:** F4, trying to break the component with edge-case props (length 0, negative, fractional, NaN, Infinity).
- **Symptom:** `length={NaN}` rendered `viewBox="0 0 NaN 100"` with NaN px sizes, so the art disappeared. Lengths of 0 or less silently became 1 cell.
- **Root cause:** `Math.max(1, Math.round(NaN))` is `NaN`, and there was no fallback for invalid lengths.
- **Fix:** [`515e2c0`](https://github.com/pradailey/arrakis-battleship/commit/515e2c0). Non-finite or sub-1 lengths fall back to the design's own length, and fractions round.
- **Test:** `src/components/ShipArt.test.ts`, _"falls back to a valid whole-cell frame for length %s"_ (0, -3, 2.6, NaN, Infinity).
- **Severity / status:** minor, fixed.

## F4-4. Ship type on the boards is shown by colour alone (handoff)

- **Found by:** F4, reading `src/index.css` and `PlacementScreen.tsx` / `GameScreen.tsx` while checking where the art will go.
- **Symptom:** On the placement and battle grids, the only visual cue for which ship sits in a cell is the `.cell--ship.ship--<type>` background colour. Colour-blind players cannot tell the ships apart by sight. Screen readers are fine, because cell labels name the ship.
- **Root cause:** The boards have no per-ship shapes yet. This is the gap `ShipArt` is meant to fill.
- **Fix:** none on this branch (F4 must not wire the art into screens). Handoff to F2 (placement grid and tray) and F7 (game grid / sunk overlay): render `ShipArt` over the ship's cells, below the hit markers.
- **Test:** none yet. Suggested: an e2e check that each placed ship cell span contains an `svg.ship-art` with the matching `data-ship`.
- **Severity / status:** minor, open, **handoff**.
