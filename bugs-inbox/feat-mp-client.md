# Bugs inbox — `feat/mp-client` (F27)

## BUG-F27-1 — Join WebSocket path mismatch with server route

- **Found by**: F27 while integrating against `origin/feat/mp-server` (`server/src/worker.ts`)
- **What happened**: `MpRoomClient` originally connected join sockets to `/ws?room=<code>`, which the Worker routed to `create` instead of `join` because the server routes `/ws/<CODE>`.
- **Why it happened**: `MpRoomClient` was written from the protocol commit before `server/src/worker.ts` landed.
- **How it was fixed**: Updated `MpRoomClient` to use `MP_SOCKET_PATH` (`/ws`) for create and `${MP_SOCKET_PATH}/${encodeURIComponent(code)}` for join (this commit).
- **Test that prevents it**: `src/mp/sessions.test.ts` + live two-browser smoke test against `wrangler dev`.
- **Severity**: blocker
- **Status**: fixed

## BUG-F27-2 — `GET /health` lacks `Access-Control-Allow-Origin` header for cross-origin browser checks (handoff)

- **Found by**: F27 during live browser testing (`http://localhost:5173` -> `http://localhost:8787/health`)
- **What happened**: `server/src/worker.ts` returns `Response.json({ ok: true, protocolVersion })` without `Access-Control-Allow-Origin`, causing standard browser `fetch('/health')` from GitHub Pages or Vite dev server to throw a CORS `TypeError` even when the server is healthy.
- **Why it happened**: `server/src/worker.ts` only checks `Origin` on WebSocket upgrades and does not attach CORS headers to the `/health` response.
- **How it was fixed**: Client added a `mode: 'no-cors'` fallback in `checkServerHealth` (`src/mp/serverConfig.ts`) so `Play a Friend` works immediately; tagging `handoff` for server/B1 to add `Access-Control-Allow-Origin` on `/health` so the client can also verify HTTP 2xx status.
- **Test that prevents it**: `src/mp/roomCode.test.ts` (`checkServerHealth`) and live browser check against `wrangler dev`.
- **Severity**: major
- **Status**: open (handoff)

## BUG-F27-3 — InvalidReason `'repeat'` vs `'already-struck'` in `LocalMatchSession`

- **Found by**: F27 during `npm run typecheck`
- **What happened**: `LocalMatchSession` switched on `'already-struck'` instead of `InvalidReason`'s `'repeat'`, failing strict TypeScript compilation.
- **Why it happened**: Confused protocol `ErrorCode` (`ALREADY_STRUCK`) with `src/game` `InvalidReason` (`repeat`).
- **How it was fixed**: Mapped `case 'repeat'` to `ALREADY_STRUCK` in `src/mp/localSession.ts`.
- **Test that prevents it**: `npm run typecheck` and `src/mp/sessions.test.ts`.
- **Severity**: minor
- **Status**: fixed

## BUG-F27-4 — EndScreen copy for `forfeit-disconnect` and `opponent-left` (handoff)

- **Found by**: F27 per Round 6 plan
- **What happened**: `EndScreen` receives `reason?: GameOverReason | null` and exposes `data-reason`, but still renders the default win/lose copy rather than dedicated "Opponent forfeited" / "Opponent left" headlines.
- **Why it happened**: By plan, F8 owns the end-screen copy variants; F27 only wires the `reason` prop through.
- **How it was fixed**: Handed off to F8.
- **Test that prevents it**: `src/components/MultiplayerUI.test.ts` verifies `data-reason="forfeit-disconnect"` and `EndScreen` multiplayer buttons.
- **Severity**: minor
- **Status**: open (handoff)

## BUG-F27-5 — Reconnect flow, grace-period countdown, and two-browser Playwright e2e (handoff)

- **Found by**: F27 per Round 6 plan and Lead handoff instructions
- **What happened**: `NetworkMatchSession` handles `opponent-disconnected`, `opponent-reconnected`, and `state-sync`, but automatic WebSocket reconnect with backoff, session-token storage across reload, and multi-browser Playwright e2e against a running Worker are out of scope for F27.
- **Why it happened**: Assigned to F28 (`feat/mp-reconnect`).
- **How it was fixed**: Handed off to F28.
- **Test that prevents it**: `src/mp/sessions.test.ts` verifies `NetworkMatchSession` disconnect/reconnect/state-sync handling.
- **Severity**: minor
- **Status**: open (handoff)
