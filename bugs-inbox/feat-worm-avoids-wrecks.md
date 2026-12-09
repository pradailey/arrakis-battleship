# Bugs found on feat/worm-avoids-wrecks (F19)

### F19-1 The natural worm could strike a line that crosses a sunk ship

- Found by: F19, reading `pickWormLine` against the Round 4 spec, then confirmed with a seeded test that sinks ships before worm turns.
- Symptom: A worm sign, and the strike that followed it, could fall on the cells of a ship that was already sunk. The worm "struck" a wreck and wasted its turn. If a ship sank under the sign between the warning and the strike, the worm still hit the warned line.
- Root cause: F13's `pickWormLine(rng)` drew orientation and start cell from the RNG alone and never looked at the target board. `resolveWormStrike` struck the warned line without rechecking it.
- Fix: `0b18b30`. `pickWormLine(rng, board)` draws only among the 160 lines that cross no wreck (rocks and afloat ships are allowed) and returns `null` when none is clear, without drawing. With no clear line no sign is called and the strike is skipped with a `worm-skip` event ("The worm finds nothing to take"). The move count still restarts. Before the strike the warned line is rechecked: if a ship sank on it, the worm turns to a new clear line drawn with the seeded RNG, or the strike is cancelled. The log says which happened.
- Test: `src/game/worm.test.ts`: "never picks a line that crosses a wreck, across 1,000 seeds with random wrecks", "in 1,000 seeded matches no worm sign or strike line ever crosses a wreck", "calls no sign, logs that the worm finds nothing, and still starts a fresh 5-move count", "the warned line is rechecked: the worm turns to a clear line and the log says so", "cancels the strike when the new wreck leaves no clear line, and the log says so".
- Severity: major. Status: fixed.

### F19-2 The worm record check accepted a strike over a wreck

- Found by: F19, tampering with a recorded match in a unit test: a strike line moved onto a wreck still passed `wormRecordErrors`.
- Symptom: `npm run simulate` and the replay checks could not catch a worm sign or strike that crossed a sunk ship, or a turned or skipped strike that had no reason to turn or skip.
- Root cause: F13's `wormRecordErrors` only checked the order of signs and strikes per team. It never rebuilt the boards, so it could not see wrecks.
- Fix: `94d285e`. The checker rebuilds both boards from the record and flags any sign or strike line that crosses a wreck, a turn or cancel while the warned line was still clear, and a skip or missing sign while a clear line existed. `simulate` reports how many strikes turned and how many were skipped.
- Test: `src/game/worm.test.ts` "a turned strike in a real match replays exactly, and the record checker accepts it" (tampered records are rejected). `npm run simulate -- 500` reports 0 bad worm records.
- Severity: minor. Status: fixed.

Browser check (Chromium, 1280 px and 390 px, seeds 7, 11 and 23): sank an enemy ship with the 5th move while the worm sign lay over it. The log read "A wreck now lies under the worm sign near row N, so the worm turns away and rises near row M". The sign then moved to the new line, and the worm struck there, away from the wreck. On the phone the worm's board scrolled into view. No other bugs found. A real skip or cancel cannot happen in play: a 17-cell fleet cannot cover every 3-cell line, which needs at least 30 wreck cells. So those paths are covered by unit tests only.
