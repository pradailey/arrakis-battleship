# Bugs found on feat/placement-cleanup (F10)

## F10-1. How to Play did not mention boulders

- **Found by:** F1 (handoff to F10), confirmed by F10 reading the How to Play modal at 1280 px and 375 px in Chromium.
- **Symptom:** The modal listed the fleet, shots and the sandworm, but said nothing about the 4 to 6 boulders on the boards, that ships cannot sit on them, or that a shot on one is wasted.
- **Root cause:** F1 added boulders to the game rules and boards but did not own `HowToPlay.tsx`, so the modal copy was never updated.
- **Fix:** [`a06854c`](https://github.com/pradailey/arrakis-battleship/commit/a06854c). A new "Boulders" section uses the shared `BOULDER_RULES` lines from `src/content/placementCopy.ts`, which take the count from `MIN_ROCKS`/`MAX_ROCKS`.
- **Test:** `src/content/placementCopy.test.ts`, _"How to Play explains placement and boulders with the shared lines"_; `e2e/copy.spec.ts`, both tests.
- **Severity / status:** minor, fixed.

## F10-2. Placement guide told touch players to "Click it or press R"

- **Found by:** F10, playing the placement screen at a 375 px touch viewport (`hasTouch`, `isMobile`) in Chromium.
- **Symptom:** On a phone the guide's third step read "Click it or press R to rotate." There is no R key there, and the first tap on a placed ship only selects it, while the controls hint below said "tap again to rotate".
- **Root cause:** `PlacementGuide` had one hard-coded list of steps written for mouse and keyboard. Only `ControlsHint` checked for touch input.
- **Fix:** [`ce8df7e`](https://github.com/pradailey/arrakis-battleship/commit/ce8df7e). Touch detection moved into `useTouchInput` ([`a21e6c8`](https://github.com/pradailey/arrakis-battleship/commit/a21e6c8)). The guide now shows tap steps on touch devices ("Tap it again to rotate.") and click-or-R steps otherwise.
- **Test:** `src/content/placementCopy.test.ts`, _"touch copy never tells the player to click or press R"_; `e2e/copy.spec.ts`, _"375px touch: How to Play, guide and hint use tap wording and Shuffle, with no toggle"_.
- **Severity / status:** minor, fixed.

## F10-3. Placement copy disagreed across guide, hint and How to Play, and never mentioned Shuffle

- **Found by:** F10, reading all three surfaces side by side on desktop and at 375 px.
- **Symptom:** How to Play said "pick a ship, then click a cell" (no drag) and "Press R to turn the ship you are placing", while the guide and hint said drag, and click or R to rotate. None of them mentioned the random-placement button.
- **Root cause:** Each component had its own hand-written copy, and the "turn" wording was left over from before F2 replaced the orientation toggle with click-or-R rotation.
- **Fix:** Shared copy in `src/content/placementCopy.ts` ([`a21e6c8`](https://github.com/pradailey/arrakis-battleship/commit/a21e6c8)), used by the controls hint ([`e212300`](https://github.com/pradailey/arrakis-battleship/commit/e212300)), the guide ([`ce8df7e`](https://github.com/pradailey/arrakis-battleship/commit/ce8df7e)) and How to Play ([`a06854c`](https://github.com/pradailey/arrakis-battleship/commit/a06854c)). All three now describe click-or-R (or tap) rotation and a Shuffle tip.
- **Test:** `src/content/placementCopy.test.ts`, _"%s mentions Shuffle and no retired control (Randomize, Turn:, orientation toggle)"_ (5 cases) and _"pointer copy rotates with a click or R everywhere"_; `e2e/copy.spec.ts`, both tests.
- **Severity / status:** minor, fixed.

## F10-4. README did not describe placement or boulders

- **Found by:** F10, reading README.md against the game.
- **Symptom:** The README listed only "`R` to rotate" in a feature bullet. It said nothing about drag placement, click rotation, touch controls, Shuffle or boulders.
- **Root cause:** The README predates F1's boulders and F2's placement rework.
- **Fix:** [`6183470`](https://github.com/pradailey/arrakis-battleship/commit/6183470). New "Placing your fleet" and "Boulders" sections use the same sentences as the in-game copy.
- **Test:** `src/content/placementCopy.test.ts`, _"README placement section matches the in-game copy"_, which also fails if the README mentions Randomize, Turn: or an orientation toggle.
- **Severity / status:** minor, fixed.

## F10-5. Dock status messages say "click or press R" on touch screens (handoff)

- **Found by:** F10, tapping a placed ship in the tray at a 375 px touch viewport in Chromium.
- **Symptom:** The dock message read "Sandcrawler selected. Drag to move, click or press R to rotate." on a phone. Tapping an empty cell when all ships are placed shows "All ships are placed. Click a ship to rotate it or drag to move." These contradict the touch guide and hint ("tap again to rotate").
- **Root cause:** `handleSelectShip` and `onCellClick` in `PlacementScreen.tsx` build their messages from fixed mouse/keyboard strings. Only the grid-tap path checks `lastPointerTypeRef` for touch.
- **Fix:** Not fixed here: `PlacementScreen.tsx` messages are F2's state code and F3/F5 are editing the file in Wave C. Suggested fix: pick the touch wording when the input is touch (for example via `useTouchInput` or `lastPointerTypeRef`), reusing `HINT_TOUCH` from `src/content/placementCopy.ts`.
- **Test:** None yet. Suggested: extend `e2e/placement.spec.ts` _"touch devices show the touch controls hint…"_ to tap a tray ship and assert the message does not match `/click|press R/i`.
- **Severity / status:** minor, open, **handoff**.

## F10-6. Copy says Shuffle while the button still reads Randomize (handoff, clears when F3 merges)

- **Found by:** F10, on the placement screen at 1280 px and 375 px.
- **Symptom:** On this branch alone, the guide, hint, How to Play and README tell players to "Press Shuffle", but the dock button is still labelled "Randomize".
- **Root cause:** By plan, F3 (`feat/shuffle`) renames the button in parallel, and F10 does not touch the button code.
- **Fix:** F3's merge. Once it lands, the placement-wide e2e check in `e2e/copy.spec.ts` (which now checks only Turn:/Horizontal/Vertical) can also assert that no "Randomize" text is left on the placement screen.
- **Test:** `e2e/copy.spec.ts` already checks that the copy F10 owns says Shuffle and never Randomize.
- **Severity / status:** minor, open, **handoff** (F3 / Lead).

## F10-7. Hybrid touch laptops get the touch wording even when using a mouse

- **Found by:** F10, reviewing `useTouchInput` (lifted from `ControlsHint`) while making the guide touch-aware.
- **Symptom:** On a device with a touchscreen whose primary pointer is a mouse (`pointer: fine`, `maxTouchPoints > 0`), the guide and hint show tap wording instead of click-or-R.
- **Root cause:** The `ontouchstart`/`maxTouchPoints` fallback that F2 added for F2-1 treats any touch-capable device as touch-first.
- **Fix:** None. The fallback is deliberate (F2-1), and the How to Play modal lists both the click-or-R and the tap controls, so mouse users on these devices still have the instructions.
- **Test:** n/a.
- **Severity / status:** minor, wontfix.
