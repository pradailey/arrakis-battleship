# Bugs found by F24 (fix/rotate-box)

## F24-1 Opaque box covers ship art when rotating with R (or while dragging)

- Found by: Owner report, reproduced by F24 in Chromium at 1280x800 and 390x844 across Fremen and House Harkonnen, with ship selected and while dragging.
- Symptom: pressing `R` to rotate a placed ship (or while dragging a ship) painted a solid opaque brown/slate square directly over the focused ship cell, hiding the ship art underneath.
- Root cause: `.placement__grid .cell:focus-visible` set `z-index: 4` directly on the `<button class="cell">` element. Because `button.cell` carries an opaque `.cell--ship` / `.cell` gradient background, elevating it to `z-index: 4` created a stacking context above `.placement__ship-layer` (`z-index: 1`) whenever keyboard input triggered `:focus-visible`.
- Fix: 66ec57c — removed `z-index: 4` from `.placement__grid .cell:focus-visible`, set `outline: none` on the cell itself, and moved the focus ring to `.placement__grid .cell:focus-visible::before` (`background: transparent; z-index: 4`), keeping the opaque cell background below `.placement__ship-layer` while the transparent outline sits on top. Also added `.placement__selection-outline` (`background: transparent`) matched to `shipGridArea` so the selection outline always frames the rotated ship's exact footprint.
- Test: `src/components/PlacementScreen.test.ts` ("PlacementShipLayer selection outline & rotation regression (F24)") and `e2e/rotate-box.spec.ts` (pixel-level screenshot comparison of focused vs unfocused ship cells across all 5 ship sizes, both orientations, both factions, desktop and 390 px mobile, and mid-drag `R`).
- Severity: major. Status: fixed.

## F24-2 Stale filled preview boxes and duplicate ghost ship linger over placed ships after rotation

- Found by: F24, browser reproduction at 1280x800 and 390x844 (click rotation, mid-ship click rotation, and mobile tap-to-select/tap-to-rotate).
- Symptom: clicking or tapping a placed ship to rotate it left tinted green/red per-cell preview boxes (`background: rgb(126 224 138 / 18%)` / `rgb(232 70 30 / 28%)`) and a second ghost `ShipArt` stacked on top of the ship (or at the old clicked segment when clicking a non-origin cell).
- Root cause: `.placement__grid .cell--preview::after` and `.cell--preview-bad::after` painted translucent fills over the ship layer, and `activePreview` continued computing a move preview from the stale `hover` coordinate even when `selectedId` was an already-placed ship whose own cell was hovered or just rotated.
- Fix: 66ec57c — changed preview `::after` overlays to `background: transparent` (outline and glow only), suppressed non-drag hover previews over the selected placed ship's own cells, cleared stale `hover` after rotating a placed ship, and recomputed drag origin from the cursor cell when pressing `R` mid-drag.
- Test: `src/components/PlacementScreen.test.ts` ("hides the static selection outline while dragging and keeps overlays outline-only in CSS") and `e2e/rotate-box.spec.ts` (`expectCleanSelectionOutline` asserting zero lingering `.cell--preview`/`.cell--preview-bad`/`.placement__ship--ghost` and transparent preview `::after` fills).
- Severity: minor. Status: fixed.

## F24-3 Clicking a rock- or edge-blocked placed ship showed a different unplaced ship's red preview over it

- Found by: F24, browser reproduction of rock-blocked rotation (Ornithopter at A1–A2 next to boulder at B1 on `?seed=42`).
- Symptom: clicking an already-placed ship whose rotation was blocked left the previously auto-selected unplaced ship active and drew that other ship's red blocked preview across the clicked ship.
- Root cause: `onCellClick` returned early after `rotatePlacedShip` failed without selecting the clicked ship or clearing `hover`.
- Fix: 66ec57c — on blocked click-rotation of a placed ship, select the clicked ship and clear `hover` so its own selection outline stays cleanly visible while the error message explains the block.
- Test: `e2e/rotate-box.spec.ts` ("rotation blocked by a rock or at the edge keeps ship art uncovered and outline accurate").
- Severity: minor. Status: fixed.
