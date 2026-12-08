# Bugs found on feat/projectiles-v2 (F6a, hit and sink audio)

## F6a-1: Hit and sink sounds had no headroom and could clip

- Found by: F6a, measuring the decoded explosion files (ffmpeg `astats`) and rendering the old recipes in an `OfflineAudioContext` in Chromium.
- Symptom: the old hit and sink played `lowFrequency_explosion_000/001.mp3` at unity gain, peaking at 0 dBFS. Any layer added on top (the sand pour in the old sink, or the new thump and debris) pushed the mix past full scale.
- Root cause: the Kenney files are mastered to full scale and recipes had no per-layer or per-sound gain.
- Fix: 16ed6fe. Recipes now set a gain for each file layer and for the whole sound, the hit peaks near -1.5 dBFS at full SFX volume, and a limiter follows the master gain.
- Test: `e2e/audio-levels.spec.ts` "a hit is louder and longer than a miss or a rock shot, and stays under full scale" and "a sinking hit plays the explosion, then the sinking sound, without clipping".
- Severity: minor. Status: fixed.

## F6a-2: Rapid hits stacked their explosions and clipped

- Found by: F6a, rendering six hits 60 ms apart in Chromium with the choke disabled.
- Symptom: with the new, longer hit, back-to-back hits played over each other. The mix rose about 5 dB and peaked at +0.2 dBFS.
- Root cause: the 45 ms same-sound retrigger guard only drops near-simultaneous repeats; a 0.9 s explosion retriggered after 60 ms still overlapped the one before.
- Fix: 16ed6fe. Long sounds have a choke time: retriggering fades the voice still playing out over 30 ms before the new one starts.
- Test: `e2e/audio-levels.spec.ts` "rapid hits fade out the previous explosion instead of stacking into clipping" (fails without the choke), and the rapid-hit choke tests in `src/audio/AudioManager.test.ts`.
- Severity: minor. Status: fixed.

## F6a-3 (handoff): Status line and battle log announce a sinking before the explosion and the wreck

- Found by: F6a, playing on desktop (1280 px) and at 390 px and watching the status line during a sinking shot.
- Symptom: right after the player clicks, the status line and battle log already say the ship is "Lost to the desert", about 1.5 s before the explosion ends and the sunk reveal and sinking sound start. The text spoils the sequenced reveal.
- Root cause: `GameScreen.tsx` builds `log` and `latest` from all of `state.events`, not from the events the shot queue has played (`unplayedEvents`). This predates this branch; the longer explosion only makes the gap more noticeable.
- Fix: none on this branch. `GameScreen.tsx` layout and status belong to F12. Suggested fix: leave the queue's unplayed events out of `log` and `latest`.
- Test: none yet. A regression test could assert that the status text has no "Lost to the desert" until a `.cell--revealed` appears.
- Severity: minor. Status: open (handoff).
