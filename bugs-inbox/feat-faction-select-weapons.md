# Bugs found by F17 (feat/faction-select-weapons)

## F17-1 Special weapon icons invisible on the faction cards

- Found by: F17, playing the new weapon panels in Chrome at 1280 px (screenshots of both themes).
- Symptom: the Thumper Strike and Lasgun Strike icons showed as plain filled squares in the Fremen blue and Harkonnen red, with no glyph.
- Root cause: the global `.weapon__icon` rule in GameScreen.css colours the icon `--theme-accent-strong`, the same colour as the special weapon's icon tile on the card.
- Fix: 6ef9c51 — the card's icon tile sets the colour and `--weapon-icon-cut`, and the icon inherits them.
- Test: e2e/faction-weapons.spec.ts checks the special icon colour differs from its tile background on both cards and at 1280 and 390 px.
- Severity: minor. Status: fixed.

## F17-2 Card description read "Maula Pistol ." with stray spaces

- Found by: F17, `toHaveAccessibleDescription` in the new e2e spec.
- Symptom: the screen-reader description of each card had spaces before punctuation ("Normal weapon : Maula Pistol . …").
- Root cause: the punctuation was in absolutely positioned visually-hidden spans, which accessible-name computation treats as blocks and pads with spaces.
- Fix: 0ac4d33 — the punctuation spans stay inline with `font-size: 0`.
- Test: e2e/faction-weapons.spec.ts expects "Special weapon: <name>. …" in each card's accessible description.
- Severity: minor. Status: fixed.

## F17-3 Unselected Fremen card looks selected (handoff)

- Found by: F17, comparing the cards with House Harkonnen selected at 1280 px and 390 px.
- Symptom: the unselected Fremen card keeps a bright blue 2 px border, so it looks nearly the same as the selected card. Only the "Selected" badge and a faint glow tell them apart. The unselected Harkonnen card is dim, as expected.
- Root cause (likely): `.faction-card` uses the card's own `--theme-border`, and the Fremen theme border is bright. The rule is in the faction-select block of src/index.css, which F20 is editing in Wave H, so F17 left it alone.
- Fix: not fixed in F17. Suggest dimming the border of unselected cards (for example `.faction-card:not(.is-selected)`) after F20 merges.
- Test: none yet.
- Severity: minor. Status: open, handoff.

## F17-4 main CI red: settings-panel hotkey e2e checks a tooltip class that no longer exists (handoff)

- Found by: F17, full `npm run e2e` on this branch; the same test fails in the CI run for the F18 merge on main (run 48213108282).
- Symptom: "weapon keys typed in the settings panel do not pick a weapon" times out waiting for class `weapon__tip--shown`; the tooltip has `weapon-tip weapon-tip--shown`.
- Root cause: F18 wrote the test against the old tooltip class; F16's tooltip portal (merged first) renamed it to `weapon-tip--shown`. The `not.toHaveClass` check on the same old name also always passed, so it checked nothing.
- Fix: 7a51d03 on this branch — both checks in e2e/log-setting.spec.ts use `/weapon-tip--shown/`. If B1 fixes it on main first, keep either copy; the change is the same.
- Test: e2e/log-setting.spec.ts "weapon keys typed in the settings panel do not pick a weapon" passes again.
- Severity: major (main CI red). Status: fixed on feat/faction-select-weapons, handoff to B1/Lead.
