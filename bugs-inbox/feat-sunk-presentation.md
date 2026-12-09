# Bugs found on feat/sunk-presentation (F15)

Format: ID and short title; found by, how; symptom; root cause; fix (commit); regression test; severity / status.

## F15-1 Wreck art failed the hit-marker contrast check

- Found by: F15, `npm test` after adding the wreck SVGs.
- Symptom: `factionTheme.test.ts` "lists every colour of each faction ship art among its contrast backdrops" failed on `#2a1a0d` (and the other wreck shading colours).
- Root cause: the test read every `<faction>-*.svg` in `src/assets/ships`, so it picked up the new `-wreck.svg` files. Wrecks never sit under a hit marker (markers are removed once a ship sinks), so their colours are not hit-marker backdrops.
- Fix: `9ef27e2` (the test now reads healthy hulls only; the theme's contrast lists are unchanged).
- Regression test: `factionTheme.test.ts` "lists every colour of each faction ship art among its contrast backdrops" plus `ShipArt.test.ts` wreck SVG checks.
- Severity / status: minor / fixed.

## F15-2 Sunk ships drawn as a side view over top-down art

- Found by: F15, checking the Round 4 spec against main (desktop and 390 px play).
- Symptom: a sunk ship showed its healthy top-down hull greyed out under a side-view sand drift, which read as a different camera angle from the grid. No outline or centre marker, so wrecks were hard to spot at a glance.
- Root cause: `ShipArt` state `'sunk'` reused the healthy SVG and added the `SandDrift` side-view overlay; there was no wreck art.
- Fix: `5e42ee5` (8 top-down wreck SVGs, a two-tone dashed outline and a broken-hull marker on every sunk ship).
- Regression test: `ShipArt.test.ts` "draws sunk $ship.id / $faction as an aerial wreck with a dashed outline and a centre marker" (every fleet ship, faction and orientation) and "%s is a cracked, half-buried, sand-drifted top-down wreck".
- Severity / status: major / fixed.

## F15-3 Worm and special-attack sinkings had no sink explosion

- Found by: F15, code review of `advanceQueue` against the spec.
- Symptom: a ship sunk by the worm or a special weapon only played the sand sound (the worm's even started while the roar was still ringing); a sinking shot used the normal hit explosion.
- Root cause: `SHOT_RESULT_SOUND.sunk` mapped to `'hit'`, and the worm/power transitions emitted `sink` directly with no blast before it.
- Fix: `0141d6c` (new `sinkExplosion` sound, `SINK_DELAY_MS` 1600) and `c8b0d6d` (every cause plays it first; the worm gets a `'sinking'` phase).
- Regression test: `shotQueue.test.ts` "sink effects for every cause" and "a sinking hit plays the sink explosion first, then the sinking sound once it ends"; `sunkReveal.test.ts` "a worm kill reveals the ship once the worm has submerged and its sink explosion ends"; `e2e/audio-levels.spec.ts` "the sink explosion is bigger and longer than a plain hit, with a long debris tail".
- Severity / status: minor / fixed.

## F15-4 Queue items did not say which ship sank

- Found by: F15, building the sink flash.
- Symptom: nothing downstream could name the ship a worm strike or special attack sank (only a `sinks: boolean`), so a "LOST TO THE DESERT" flash could not be shown for them, or once per ship when two sank together.
- Root cause: `toQueueItem` dropped the `sunk` ship list from the game events.
- Fix: `c8b0d6d` (items carry `sunk: SunkShip[]`), used by the flash in `0bed9d2`.
- Regression test: `sinkFlash.test.ts` "a worm strike that sinks two ships flashes both, in order, on the struck board" and "a special attack flashes each ship it sinks on the board that ship was on".
- Severity / status: minor / fixed.

## F15-5 Same-name flashes would not be re-announced

- Found by: F15, screen-reader review of the live region while two Spice Harvesters sank in one turn.
- Symptom: back-to-back flashes with identical text ("Enemy Spice Harvester lost to the desert.") leave the live region text unchanged, so the second is not read.
- Root cause: the next queued flash replaced the first in the same render.
- Fix: `0bed9d2` (a 120 ms gap with an empty region between queued flashes).
- Regression test: `sinkFlash.test.ts` "shows the first flash at once and queues the rest one after the other, with a gap".
- Severity / status: minor / fixed.

## F15-6 A sinking worm now lingers longer as it submerges (handoff)

- Found by: F15, desktop play of worm kills.
- Symptom: when the worm sinks a ship, its submerge animation now stretches over the 1.6 s sink explosion instead of 0.5 s, so the worm sinks back slowly.
- Root cause: `WormLayer` scales its submerge animation by `durationForItem`, and the submerge phase of a sinking strike now lasts `SINK_DELAY_MS` so the sand sound waits for the blast. `WormLayer.tsx` is outside F15's files.
- Fix: none yet. Suggested: cap the submerge animation at `WORM_SUBMERGE_MS` in `WormLayer`.
- Regression test: none yet.
- Severity / status: minor / open (handoff).

## F15-7 The three-match end-screen test times out under load

- Found by: F15, full `npm run e2e` locally and on GitHub Actions CI for this branch.
- Symptom: "the headline never repeats in back-to-back matches, even across a reload" failed with "Test timeout of 180000ms exceeded", twice on CI (with its retry) and twice locally in the full parallel suite. Run alone it passes.
- Root cause: the test plays three whole matches; each 500 ms fake-clock step costs about 110 ms of real time, so the body takes about 150 s on an idle machine on both this branch and `origin/main` (measured: 378-418 steps, 46-53 s per match here; 407-433 steps, 49-50 s per match on main). With 180 s it had little room, and this branch's longer sink e2e tests running in parallel pushed it over.
- Fix: `090dcd8` raises this test's timeout to 300 s. It still plays and checks all three matches. Handoff: making the fake-clock match loop cheaper (or fewer matches) would speed up the whole suite.
- Regression test: the same test, now green in the full suite and on CI.
- Severity / status: minor / fixed here, speed-up open (handoff).
