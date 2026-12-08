# Bugs found on feat/sunk-reveal (F7)

### F7-1 A later harmless worm over an old wreck hid it again and replayed its reveal

- Found by: F7, a Playwright script in real Chromium (fake clock, seeds 1-8) that logged every `.sunk-ship` mount against the battle log.
- Symptom: A ship sunk earlier went back to showing its hit markers while a later worm strike crossed its cells ("swallows only sand"), then the wreck mounted again and replayed its settle-into-sand transition. Seen on both boards, e.g. seed 2 revealed the same harvester three times.
- Root cause: The first version of `isShipSettled` in `src/game/sunkReveal.ts` held back any sunk ship whose cells lay on a queued worm-strike line, even when that strike did no damage to it.
- Fix: `ad9cbd6` reads the unplayed tail of the event log (`unplayedEvents`) and holds a ship only for a shot at its cells on its board or a worm strike whose `hits` include it.
- Test: `src/game/sunkReveal.test.ts` ("a later worm passing over an old wreck does not hide it again"), plus a re-run of the browser script showing one reveal per ship.
- Severity: minor. Status: fixed.

## Checks that found nothing

- Reveal timing: the wreck mounts after the sinking shot's flight and impact, and about 1.1 s after a worm warning-to-strike beat, never before.
- Enemy board: intact and partly hit enemy ships stay hidden; partly hit ships keep their hit markers.
- Last ship sunk by a worm: the wreck is shown before the end screen, which follows after a short hold.
- Factions: Atreides and Harkonnen wrecks use the owning side's art on each board.
- Without colour: the wreck has a striped dark bed and sand drift, so it reads as sunk in greyscale.
- Reduced motion: no settle animation, shorter end hold, input not blocked.
- 375 px phone: wrecks fit their cells, no horizontal overflow, no console errors.
