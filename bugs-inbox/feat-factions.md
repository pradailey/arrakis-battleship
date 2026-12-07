# Bugs found on `feat/factions` (F9)

## F9-1. Harkonnen faction card and ship cells clipped keyboard focus outlines

- **Found by:** F9, during desktop Chromium (1280×800) keyboard playtest of the faction select screen (`ArrowRight` to focus House Harkonnen).
- **Symptom:** When navigating to the House Harkonnen faction card via keyboard, the `:focus-visible` outline and the `.is-selected` outer glow were clipped away at the card boundary, making keyboard focus invisible on that option. The same `clip-path` on Harkonnen ship cells would clip focus rings during keyboard grid navigation.
- **Root cause:** `.faction-card--harkonnen` and `[data-faction='harkonnen'] .cell--ship` used CSS `clip-path: polygon(...)`, which clips outlines and outer box shadows painted outside the clipped polygon.
- **Fix:** `22ecbda`. Replaced `clip-path` with angular `border-radius: 2px` plus a corner diagonal accent gradient on `.faction-card--harkonnen`, and crisp inset industrial bevel shadows on Harkonnen ship cells, preserving the angular visual language without clipping focus rings or glows.
- **Test:** `e2e/factions.spec.ts`, test _"faction select supports keyboard, Back navigation, persistence, and corruption fallback"_, asserts both faction cards have computed `clip-path: none`.
- **Severity:** major
- **Status:** fixed

## F9-2. Board fleet labels had low contrast over the orange desert dunes on mobile

- **Found by:** F9, during mobile Chromium (375×667) battle playtest as House Harkonnen.
- **Symptom:** On narrow viewports where boards stack vertically, the second board's heading (`Your fleet: House Harkonnen` in dull red and `5 ships left` in muted tan) sat directly over the warm orange desert dune backdrop, making the label hard to read.
- **Root cause:** `.board h3` rendered transparent text directly over the fixed `.desert` background rather than on a themed surface container.
- **Fix:** `22ecbda`. Styled `[data-faction] .board h3` / `.board[data-faction] h3` with the faction's dark translucent `--theme-surface` background, `--theme-border`, and padding so both faction labels and ship counts stay high-contrast over any part of the sky or dunes.
- **Test:** `e2e/factions.spec.ts`, test _"themes and labels apply to the right boards for both factions"_, asserts both `.board--own h3` and `.board--enemy h3` render with a non-transparent backing surface.
- **Severity:** major
- **Status:** fixed
