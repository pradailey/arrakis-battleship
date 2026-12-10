# Bugs inbox — `feat/mp-reliability` (F28)

## BUG-F28-1 — Warm Durable Object retained closed `RoomEngine` after room destruction

- **Found by**: F28 during code audit of `server/src/durableObject.ts` for room-code reuse after a match
- **What happened**: After a match ended or room closed and `persist()` deleted storage (`deleteAll()`), `GameRoom.engine` still held the closed in-memory `RoomEngine` instance until Cloudflare evicted the Durable Object. Subsequent joins to that code were silently dropped instead of getting `ROOM_NOT_FOUND`, and reusing the code while warm failed with HTTP 409.
- **Why it happened**: `GameRoom.persist()` cleared storage and alarm on `destroy`, but did not reset `this.engine` to a fresh `RoomEngine`.
- **How it was fixed**: Reset `this.engine = new RoomEngine(configFromEnv(this.env), null)` after `deleteAll()` in `server/src/durableObject.ts` (`ad3e5bb`).
- **Test that prevents it**: `server/test/room.test.ts` ("closed room rejects subsequent joins with ROOM_NOT_FOUND").
- **Severity**: major
- **Status**: fixed

## BUG-F28-2 — Closed `RoomEngine` silently dropped incoming messages instead of replying `ROOM_NOT_FOUND`

- **Found by**: F28 during edge-case audit of `server/src/room.ts`
- **What happened**: `RoomEngine.handleMessage()` returned `[]` immediately when `this.s.closed` was true, leaving any late-joining or reconnecting socket hanging without an error or close frame.
- **Why it happened**: Early guard `if (this.s.closed) return []` returned no effects instead of rejecting the socket.
- **How it was fixed**: Rejected incoming connections on a closed engine with `ROOM_NOT_FOUND` and close code `4004` in `server/src/room.ts` (`ad3e5bb`).
- **Test that prevents it**: `server/test/room.test.ts` ("closed room rejects subsequent joins with ROOM_NOT_FOUND").
- **Severity**: major
- **Status**: fixed

## BUG-F28-3 — Connection loss mid-animation or mid-targeting left shot queue and special aiming stuck

- **Found by**: F28 during reconnect & edge-case audit of `src/hooks/useMatchSession.ts`, `src/hooks/useShotQueue.ts`, and `src/components/GameScreen.tsx`
- **What happened**: Dropping a WebSocket while an animation was queued or while aiming a special weapon kept `useShotQueue` busy and kept `choice`/`armed` targeting state active, and `NetworkMatchSession` did not block `fire`/`firePower` while reconnecting.
- **Why it happened**: `useShotQueue` lacked a `reset()` helper, `isSessionInputLocked()` did not check `connection === 'connected'`, and `GameScreen` keyed targeting only by `state.events.length`.
- **How it was fixed**: Added `reset()` to `useShotQueue`, bumped `resyncEpoch` on disconnect/resync in `useMatchSession`, keyed `GameScreen` weapon choice/aim by `${state.events.length}:${resyncEpoch}`, locked input when `connection !== 'connected'` in `isSessionInputLocked()`, and blocked `fire()`/`firePower()` while disconnected in `NetworkMatchSession` (`90063d6`).
- **Test that prevents it**: `src/mp/reliability.test.ts` ("persists session token, auto-reconnects with exponential backoff, and restores battle via state-sync") and `e2e-mp/multiplayer-flow.spec.ts`.
- **Severity**: major
- **Status**: fixed

## BUG-F28-4 — Double-clicking Start Battle in multiplayer could send duplicate `place-fleet` submissions

- **Found by**: F28 during edge-case audit of `src/mp/roomClient.ts` and `src/components/PlacementScreen.tsx`
- **What happened**: Calling `submitFleetAndReady()` twice before `fleet-accepted` returned could send duplicate `place-fleet` messages, and `PlacementScreen` did not disable/reset cleanly if the socket dropped mid-placement.
- **Why it happened**: `MpRoomClient` had no `submittingFleet` in-flight guard and `PlacementScreen` did not track `submitting` or `connectionStatus`.
- **How it was fixed**: Added `submittingFleet` guard in `MpRoomClient.submitFleetAndReady()` and wired `submitting` + `connectionStatus` + `initialShips` into `PlacementScreen` (`90063d6`).
- **Test that prevents it**: `src/mp/reliability.test.ts` (duplicate `submitFleetAndReady` sends only one `place-fleet`) and `e2e-mp/multiplayer-flow.spec.ts` (`doubleClickStart: true`).
- **Severity**: minor
- **Status**: fixed
