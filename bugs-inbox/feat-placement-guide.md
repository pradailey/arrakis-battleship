# Bugs found on feat/placement-guide (F2)

## F2-1. ControlsHint reverted from touch copy to keyboard copy on mount

- **Found by:** F2, play-testing the placement screen at a 375 px touch viewport (`hasTouch: true`) in Chromium.
- **Symptom:** On a touch-capable browser where `matchMedia('(pointer: coarse)')` is `false`, `ControlsHint` rendered the desktop keyboard instructions (`R`, arrow keys, `Enter`) instead of the touch copy ("Tap to select, drag to move, and tap again to rotate.").
- **Root cause:** `ControlsHint` initialized state with `detectTouchDevice()` (which checks both `(pointer: coarse)` and `ontouchstart` / `maxTouchPoints`), but its `useEffect` immediately called `setDetectedTouch(mq.matches)`, overwriting the touch-capability fallback with `false`.
- **Fix:** [`812c5dd`](https://github.com/pradailey/arrakis-battleship/commit/812c5dd). The media-query listener now calls `setDetectedTouch(detectTouchDevice())` so touch detection stays consistent.
- **Test:** `e2e/placement.spec.ts`, _"touch devices show the touch controls hint and support tap-to-select then tap-to-rotate"_.
- **Severity / status:** major, fixed.
