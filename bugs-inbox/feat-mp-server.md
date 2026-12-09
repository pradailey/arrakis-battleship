# Bugs found on feat/mp-server (F26)

### MPS-1: A room could be reserved under a malformed code, then every message to it failed

- Found by: F26, room-engine unit tests (the test table first used the code `ROOM42`, which has an `O`).
- Symptom: `room-created` and later messages came back as `INTERNAL_ERROR`; the room was stuck.
- Root cause: `RoomEngine.reserve` accepted any string; the outgoing-message schema check then rejected every message carrying the code. The Worker only ever passes generated codes, but nothing enforced it at the room.
- Fix: `reserve` validates the code with `roomCodeSchema` (commit 31d9d18).
- Test: `server/test/room.test.ts` › "only reserves a well-formed room code".
- Severity: minor. Status: fixed.

### MPS-2: Leaving sent `room-closed` to the leaver's already-closed socket; grace forfeits stamped a stale finish time

- Found by: F26, code review while writing the test harness (which throws on any send to a closed socket).
- Symptom: a leave before battle queued a send after the leaver's close; a reconnect-grace forfeit recorded `finishedAt` as the last client message time, shortening the finished-room TTL.
- Root cause: `leave` closed the socket but left the seat bound; `graceExpired` used `lastActivityAt` instead of the alarm time.
- Fix: unbind the seat before closing, and pass the alarm time to `graceExpired` (fixed before the room engine was committed: "Server: authoritative room state machine on the shared game engine").
- Test: `server/test/room.test.ts` › "leaving or dropping before the battle closes the room…" and "holds a dropped seat for 60 s…"; the harness fails on sends to closed sockets.
- Severity: minor. Status: fixed.

### MPS-3: Scripted clients with no think time tripped the rate limiter (handoff, for F27/F28)

- Found by: F26, first run of the 500-match simulation.
- Symptom: 270 of 500 matches failed with `RATE_LIMITED` when bots fired instantly and also pinged.
- Root cause: working as designed (40 messages per 10 s per socket), but a client that resends many queued actions after a reconnect, or pings fast, can hit it.
- Fix: the simulation now waits 0.5–2 s per turn. Clients should keep pings to one every few seconds and resend at most the one unacknowledged action.
- Test: `server/test/simulate.test.ts`; `cd server && npm run simulate -- 500`.
- Severity: minor. Status: handoff (client pacing, F27/F28).

### MPS-4: `replayMatch` in src/game cannot replay a multiplayer record (handoff, for B1/F27)

- Found by: F26, while writing the single-player parity test.
- Symptom: replaying a server match's record with `replayMatches` fails.
- Root cause: `replayMatch` regenerates the AI fleet from the seed and always starts on the player's turn, while a multiplayer record has the guest's own fleet, a coin-flip first turn and server-only `turn-skipped` events. src/game must stay unchanged in this item.
- Fix: none here. The client replay should rebuild from the game-over `fleets`, `firstTurn` and `events`; or B1 can teach `replayMatch` to use `record.fleets.ai` and a first-turn option.
- Test: the server's own parity test (`server/test/parity.test.ts`) replays through `playMove` directly.
- Severity: minor. Status: handoff.

### MPS-5: The round number advances after the guest's opening move when the guest goes first

- Found by: F26, room-engine unit test on public battle state.
- Symptom: with the guest moving first, `state.round` reads 2 after the first move.
- Root cause: the shared engine counts a round as a `player` move then an `ai` move; the guest is the `ai` side.
- Fix: none (src/game unchanged); turn order, worm counters and charges are per team and correct. Documented in DESIGN.md.
- Test: n/a.
- Severity: minor. Status: wontfix (documented deviation); UI should not rely on the round number for whose turn it is.

### MPS-6: Live two-browser smoke test against the deployed Worker not run (handoff, for the Lead)

- Found by: F26 — no Cloudflare credentials in this item, by instruction.
- Symptom: n/a. The server was exercised end to end under `wrangler dev` (create, join, factions, placement, six shots, reconnect with state-sync, leave → forfeit, 403 for a foreign Origin).
- Fix: the Lead deploys (`cd server && npx wrangler deploy`), sets `VITE_MP_URL`, and runs the two-context Playwright smoke test from the spec.
- Severity: major (release check). Status: handoff.

### MPS-7: Multiplayer has no browser UI on this branch yet (handoff, for F27/F28)

- Found by: F26, browser check on desktop and 390 px: the site still offers only single-player, which keeps working with no server.
- Symptom: no create/join flow to play in the browser. Instead, two real Chromium pages (1280 px and 390 px) on the Vite dev site drove `wrangler dev` over WebSockets from the page origin: guest-first faction (`HOST_PICKS_FIRST`), duplicate faction (`FACTION_TAKEN`), overlapping and out-of-bounds fleets (`INVALID_FLEET`), firing during placement (`INVALID_STATE`), out-of-turn (`NOT_YOUR_TURN`), repeat shot (`ALREADY_STRUCK`), stale sequence (`STALE_SEQUENCE`), bad JSON (`INVALID_MESSAGE`), a 9 KB message (`MESSAGE_TOO_LARGE`), no fleet geometry before game over, and leave → forfeit with both fleets in game-over. No console errors and no horizontal overflow at 390 px.
- Fix: F27 (client against `src/shared/protocol.ts`, `roomSocketUrl`, `VITE_MP_URL`) and F28 (reconnect UI).
- Severity: minor (expected in this wave). Status: handoff.

### MPS-8: e2e "Start Battle stays disabled with a ships-left count…" fails now and then (handoff, for B1)

- Found by: F26, full `npm run e2e` run on feat/mp-server (1 of 147 failed; it then passed 5 of 5 with `--repeat-each 5`).
- Symptom: `Error: no clear row for a ship of 3` from `placeNextShip` in `e2e/start-battle.spec.ts`.
- Root cause (likely): the helper only tries cells starting at column 0 of each row; with 8 random boulders and the ships already placed, sometimes no row has `size` clear cells from column 0. Pre-existing; this branch does not touch the frontend or e2e.
- Fix: none here. Let the helper scan every start column (or seed the rocks).
- Severity: minor (flaky test). Status: handoff.
