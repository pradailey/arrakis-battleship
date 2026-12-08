# Bugs found on feat/hit-visibility (F14)

### F14-1 Hit markers hard to see on Fremen ships and sand

- Found by: F14, desktop and 390 px play in Chromium on the Fremen theme, then computing the marker's contrast against every colour in the ship SVGs.
- Symptom: A hit on a Fremen ship was a pale cream star that nearly vanished on the sand-and-blue ship art, and it looked different from the Harkonnen hit (which sat on an orange disc). Hits were easy to miss on your own fleet.
- Root cause: `.marker--hit` used a fixed light fill (`#fff1cf`) with a 1 px brown stroke. Its luminance was close to the light ship art and sand, and the shape was a thin star rather than a bold mark.
- Fix: 0a4ac42 (shared `HIT_MARKER` red fill, dark outline, glow and scorch in the theme, plus contrast helpers), 7b3e18c (bold filled X), 508be76 (CSS: red X with dark outline and glow on a dark scorch disc, the same on both factions).
- Test: `src/theme/factionTheme.test.ts` "keeps the %s hit marker at 3:1 or more against all sand and ship art" (run for each faction), plus "lists every colour of each faction ship art among its contrast backdrops" and "uses one hit style, a strong red, on both factions"; `e2e/hit-visibility.spec.ts` samples screenshot pixels of a hit on each ship and on the sand, per faction, desktop and 390 px.
- Severity: major. Status: fixed.

### F14-2 Fremen miss ring too faint after the marker change

- Found by: F14, the new theme contrast test.
- Symptom: The first muted brown miss ring (`#6b5038`) measured about 1.73:1 against Fremen sand, so on a phone it was barely visible.
- Root cause: The colour was picked by eye to look "muted" and was too close to the sand's luminance.
- Fix: 0a4ac42. Darker neutral `#574230` (about 2.19:1 on Fremen sand; the Harkonnen ring is about 3.6:1). It stays low-saturation so it never reads as a hit.
- Test: `src/theme/factionTheme.test.ts` "keeps misses a muted, neutral ring that is still visible on its tile".
- Severity: minor. Status: fixed.

### F14-3 Hit screenshot e2e failed on mobile when a sandworm sank a ship

- Found by: F14, first `npx playwright test e2e/hit-visibility.spec.ts` run.
- Symptom: Both 390 px runs failed with "no hit marker for harvester-a". The desktop runs passed.
- Root cause: The test assumed every ship takes a normal hit before the match ends. A sandworm can sink a whole ship at once, so that ship shows the sunk art and never gets a `.cell--hit`. The marker itself rendered correctly.
- Fix: 33a47ac. The spec keeps the screenshots it already has and plays up to four matches until each ship has shown a normal hit.
- Test: `e2e/hit-visibility.spec.ts` (all four faction/viewport cases pass).
- Severity: minor. Status: fixed.

### F14-4 Ship gallery still uses the old pale hit dot (handoff)

- Found by: F14, reading `src/components/ShipGallery.tsx` and `ShipGallery.css` while listing every place a hit is drawn.
- Symptom: The ship gallery draws hits as a cream dot with an orange ring (`.gallery__hit`), which no longer matches the red X used in battle and has the same low contrast on light Fremen art.
- Root cause: The gallery has its own marker instead of reusing `HitMarker`. The gallery is outside F14's files.
- Fix: none on this branch. Suggest rendering `HitMarker` from `src/components/Grid.tsx` in the gallery.
- Test: none yet.
- Severity: minor. Status: open, handoff.
