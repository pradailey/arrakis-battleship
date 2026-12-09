import { MP_SOCKET_PATH, PROTOCOL_VERSION, roomCodeSchema } from '../../src/shared/protocol'
import { configFromEnv, isOriginAllowed } from './config'
import type { ServerConfig } from './config'
import { generateRoomCode } from './random'
import type { RandomBytes } from './random'

/** Header names shared with the Durable Object (kept here so the Worker has no runtime import). */
export const ROOM_CODE_HEADER = 'X-Room-Code'
export const ROOM_INTENT_HEADER = 'X-Room-Intent'

/** Tries this many fresh codes before giving up on creating a room. */
export const CREATE_ATTEMPTS = 5

export type Route =
  | { kind: 'health' }
  | { kind: 'create' }
  | { kind: 'join'; code: string }
  | { kind: 'bad-code' }
  | { kind: 'not-found' }

export function route(pathname: string): Route {
  const path = pathname.replace(/\/+$/, '') || '/'
  if (path === '/' || path === '/health') return { kind: 'health' }
  if (path === MP_SOCKET_PATH) return { kind: 'create' }
  if (path.startsWith(`${MP_SOCKET_PATH}/`)) {
    const code = path.slice(MP_SOCKET_PATH.length + 1)
    return roomCodeSchema.safeParse(code).success ? { kind: 'join', code } : { kind: 'bad-code' }
  }
  return { kind: 'not-found' }
}

/** The slice of a Durable Object namespace the Worker uses (lets tests pass a fake). */
export type RoomNamespace = {
  idFromName(name: string): unknown
  get(id: never): { fetch(request: Request): Promise<Response> }
}

function forward(request: Request, code: string, intent: 'create' | 'join'): Request {
  const headers = new Headers(request.headers)
  headers.set(ROOM_CODE_HEADER, code)
  headers.set(ROOM_INTENT_HEADER, intent)
  return new Request(request.url, { method: request.method, headers })
}

const stubFor = (rooms: RoomNamespace, code: string) => rooms.get(rooms.idFromName(code) as never)

/**
 * Routes `/ws` (create a room under a fresh code) and `/ws/<CODE>` (join or reconnect) to the
 * room's Durable Object, after checking that this is a WebSocket upgrade from an allowed site.
 */
export async function handleRequest(
  request: Request,
  rooms: RoomNamespace,
  config: ServerConfig,
  random?: RandomBytes,
): Promise<Response> {
  const r = route(new URL(request.url).pathname)
  if (r.kind === 'health') {
    const origin = request.headers.get('Origin')
    const headers: Record<string, string> = { Vary: 'Origin' }
    if (origin && isOriginAllowed(origin, config)) headers['Access-Control-Allow-Origin'] = origin
    return Response.json({ ok: true, protocolVersion: PROTOCOL_VERSION }, { headers })
  }
  if (r.kind === 'not-found') return new Response('Not found', { status: 404 })
  if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
    return new Response('Expected a WebSocket upgrade', { status: 426 })
  }
  if (!isOriginAllowed(request.headers.get('Origin'), config)) {
    return new Response('Origin not allowed', { status: 403 })
  }
  if (r.kind === 'bad-code') return new Response('Invalid room code', { status: 404 })
  if (r.kind === 'join') return stubFor(rooms, r.code).fetch(forward(request, r.code, 'join'))
  for (let i = 0; i < CREATE_ATTEMPTS; i++) {
    const code = generateRoomCode(random)
    const res = await stubFor(rooms, code).fetch(forward(request, code, 'create'))
    if (res.status !== 409) return res
  }
  return new Response('Could not allocate a room code', { status: 503 })
}

export type WorkerEnv = Parameters<typeof configFromEnv>[0] & { ROOMS: RoomNamespace }

export default {
  fetch: (request: Request, env: WorkerEnv) =>
    handleRequest(request, env.ROOMS, configFromEnv(env)),
}
