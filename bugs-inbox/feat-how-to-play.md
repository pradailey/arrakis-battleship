# Bugs found by F22 (feat/how-to-play)

## F22-1 How to Play changed height on every step, so Back and Next jumped around

- Found by: F22, clicking Next through all eight steps in Chromium at 1280x800 and 390x844.
- Symptom: the modal grew and shrank with each step's content (406 px to 768 px tall at 1280x800), moving the Back/Next/Close row under the pointer between clicks.
- Root cause: the stepped modal had only a max-height, so its height followed the visible step.
- Fix: 9b0defa — the modal has a fixed height (`min(780px, 100dvh - 2rem)`) and only the step body scrolls.
- Test: e2e/how-to-play.spec.ts "390px touch: every step fits the screen, scrolls inside the modal and swipes" (Back, Next and Close in view on every step).
- Severity: minor. Status: fixed.

## F22-2 Step body scrolled sideways at 390 px while a step slid in

- Found by: F22, new 390 px e2e check of `.help__steps` scroll width on every step.
- Symptom: the step body was 8 px wider than its box for the length of the step animation, so a swipe could pan it sideways.
- Root cause: the step-in animation used `translateX(12px)`, and the scroller allowed horizontal overflow.
- Fix: 9b0defa — the animation moves vertically and the scroller clips horizontal overflow.
- Test: e2e/how-to-play.spec.ts "390px touch: every step fits the screen, scrolls inside the modal and swipes" (no sideways overflow on any step).
- Severity: minor. Status: fixed.

## F22-3 Placement picture alt text said five ships, the picture shows four

- Found by: F22, reading the alt text against the rendered step 2 picture.
- Symptom: screen readers heard "five ships placed" while the picture shows four placed and one still to place.
- Root cause: alt text written before the scene was cut to show a ship still waiting in the dock.
- Fix: a75cb94 — the alt text describes four placed ships and one still to place.
- Test: src/components/HowToPlay.test.ts "picture alt text counts the ships each placement scene really shows".
- Severity: minor. Status: fixed.

## F22-4 Step buttons wrapped to a second row at 320 px

- Found by: F22, Chromium at 320x568.
- Symptom: button 8 dropped onto its own row under buttons 1-7, pushing the step content down.
- Root cause: eight 2 rem buttons plus gaps are wider than the modal's content box at 320 px.
- Fix: 067cacd — smaller buttons and gaps at 360 px and below.
- Test: e2e/how-to-play.spec.ts "320px: the step buttons stay on one row" (fails without the fix).
- Severity: minor. Status: fixed.

## F22-5 handoff: README intro and WEAPON_RULES still describe the Round 4 worm and Thumper rules

- Found by: F22, checking every rules surface against the Round 5 spec while writing the tutorial.
- Symptom: the README opening paragraph says the worm passes over boulders, and `WEAPON_RULES` (Thumper line, shown in the README Weapons section) says the Thumper "leaves boulders alone". Round 5 says rocks and wrecks block the worm and the Thumper cannot be aimed where its area covers a rock or a wreck, which is what the new How to Play and README How to Play section say.
- Root cause: these lines belong to F21's rule change (worm.ts, powers.ts and their copy), which runs in parallel with F22; F22 does not own `battleCopy.ts` or the README intro.
- Fix: none on this branch. If F21 has not updated them, B1 should update the intro paragraph and `WEAPON_RULES[3]` to the Round 5 rules.
- Test: none yet; src/components/HowToPlay.test.ts "describes the Round 5 worm and weapon rules" covers the tutorial side only.
- Severity: minor. Status: open (handoff).

## F22-6 handoff: worm reduced-motion e2e timing budget is flaky under a full parallel run

- Found by: F22, full `npm run e2e` after rebasing onto 29e256a (138 passed, 1 failed).
- Symptom: e2e/worm.spec.ts "reduced motion: the worm is a short flash and ripple with no worm drawn or shake" failed with 4143 ms against its 4000 ms budget. The same test passed 3 out of 3 times when run alone (`--repeat-each 3`).
- Root cause (inference): a wall-clock `Date.now()` budget that a loaded machine can exceed while the other e2e workers run. Not caused by F22, which does not touch the worm or the battle screen.
- Fix: none on this branch (pre-existing flake, out of scope).
- Test: the flaky test itself; B1 could time the phases from the in-page recorder instead of the wall clock.
- Severity: minor. Status: open (handoff).
