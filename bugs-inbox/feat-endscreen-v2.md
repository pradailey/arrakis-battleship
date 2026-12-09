# Bugs inbox — `feat/endscreen-v2` (F8)

## BUG-F8-1 — Rematch offered after the opponent left, then stuck on "Waiting for opponent…"

- **Found by**: F8, reading `server/src/room.ts` `rematch()` and playing an opponent-left match in two browsers against `wrangler dev`
- **What happened**: After "Opponent left" (or a disconnect forfeit while the opponent is still away) the end screen showed an active Rematch button. The server rejects the request ("Your opponent has left"), but the client had already switched the button to "Waiting for opponent…", which never resolves.
- **Why it happened**: `EndScreen` only looked at `rematchStatus`; it had no idea whether the opponent was still in the room or whether our own socket was up.
- **How it was fixed**: `c100232` (EndScreen disables Rematch, explains why, and makes Leave the main action for `opponent-left`, an offline opponent, or a dropped connection) and `95bea99` (GameScreen passes `state.opponentConnected` and `state.connection`).
- **Test that now prevents it**: `src/components/EndScreen.test.ts` — "shows "Opponent left" with Rematch disabled…", "disables Rematch while the opponent or this player is offline".
- **Severity**: major
- **Status**: fixed

## BUG-F8-2 — Forfeit and opponent-left endings quoted "The enemy fleet is lost to the desert"

- **Found by**: F8, two-browser play against `wrangler dev` (opponent left, disconnect forfeit, idle forfeit), desktop and 390 px
- **What happened**: Under "OPPONENT FORFEITED" / "OPPONENT LEFT" the end screen still showed the final battle-log line "Victory. The enemy fleet is lost to the desert." with 0 of 5 enemy ships sunk.
- **Why it happened**: `EndScreen` always renders `finalLine` (`log[0]`), and the game-over log copy assumes a sunk fleet regardless of `reason`.
- **How it was fixed**: `fa27edb` — `EndScreen` hides `finalLine` when a forfeit/left variant applies; the variant subline explains the ending.
- **Test that now prevents it**: `src/components/EndScreen.test.ts` — "hides the final log line, which reports a sunk fleet, on forfeit and left endings".
- **Severity**: minor
- **Status**: fixed

## BUG-F8-3 — Winner is not told the opponent left after game over; room-closed is ignored (handoff)

- **Found by**: F8, two-browser play against `wrangler dev`: idle forfeit, then the loser pressed Leave on their end screen
- **What happened**: The winner's end screen kept the opponent-forfeited copy and only showed "The connection to the room dropped. Rematch opens if it comes back." It never says the opponent left, and the room is already gone, so the rematch can never open.
- **Why it happened**: After game over the server answers `leave` with `room-closed` (`opponent-left`) and closes both sockets, but `NetworkMatchSession` (`src/mp/networkSession.ts`) has no `room-closed` case. The session state never records that the opponent left, so EndScreen can only see the dropped connection.
- **How it was fixed**: Not fixed in F8 (the networked session belongs to F27/F28). Suggested fix: handle `room-closed` in the session by setting `opponentConnected: false` and exposing a closed or opponent-left flag. EndScreen already disables Rematch when `opponentConnected` is false.
- **Test that now prevents it**: none yet; needs a session test for `room-closed` after `game-over`.
- **Severity**: minor
- **Status**: open (handoff)
