import { describe, expect, it } from 'vitest'
import { DEFAULT_CONFIG } from '../src/config'
import {
  CREATE_ATTEMPTS,
  ROOM_CODE_HEADER,
  ROOM_INTENT_HEADER,
  handleRequest,
  route,
} from '../src/worker'
import type { RoomNamespace } from '../src/worker'

type Seen = { name: string; code: string | null; intent: string | null; origin: string | null }

function fakeRooms(status: (name: string, n: number) => number) {
  const seen: Seen[] = []
  const rooms: RoomNamespace = {
    idFromName: (name: string) => name,
    get: (id: never) => ({
      fetch: async (req: Request) => {
        const name = id as unknown as string
        seen.push({
          name,
          code: req.headers.get(ROOM_CODE_HEADER),
          intent: req.headers.get(ROOM_INTENT_HEADER),
          origin: req.headers.get('Origin'),
        })
        // Node's Response cannot carry status 101, so the fake answers 200 for "upgraded".
        return new Response(null, { status: status(name, seen.length) })
      },
    }),
  }
  return { rooms, seen }
}

const upgrade = (
  path: string,
  origin: string | null = 'https://pradailey.github.io',
  extra: Record<string, string> = {},
) =>
  new Request(`https://mp.example${path}`, {
    headers: { Upgrade: 'websocket', ...(origin ? { Origin: origin } : {}), ...extra },
  })

describe('worker routing', () => {
  it('parses the socket paths', () => {
    expect(route('/')).toEqual({ kind: 'health' })
    expect(route('/ws')).toEqual({ kind: 'create' })
    expect(route('/ws/')).toEqual({ kind: 'create' })
    expect(route('/ws/ABCDE2')).toEqual({ kind: 'join', code: 'ABCDE2' })
    expect(route('/ws/abcde2')).toEqual({ kind: 'bad-code' })
    expect(route('/ws/ABC0E2')).toEqual({ kind: 'bad-code' })
    expect(route('/ws/AB/CD')).toEqual({ kind: 'bad-code' })
    expect(route('/admin')).toEqual({ kind: 'not-found' })
  })

  it('answers a health check with CORS header without touching a room', async () => {
    const { rooms, seen } = fakeRooms(() => 200)
    const res = await handleRequest(new Request('https://mp.example/health'), rooms, DEFAULT_CONFIG)
    expect(res.status).toBe(200)
    expect(res.headers.get('Access-Control-Allow-Origin')).toBe('*')
    expect(await res.json()).toEqual({ ok: true, protocolVersion: 1 })
    expect(seen).toHaveLength(0)
  })

  it('lets the site read the health check cross-origin, but not other sites', async () => {
    const { rooms } = fakeRooms(() => 200)
    const ask = (origin: string) =>
      handleRequest(
        new Request('https://mp.example/health', { headers: { Origin: origin } }),
        rooms,
        DEFAULT_CONFIG,
      )
    const site = DEFAULT_CONFIG.allowedOrigins[0]!
    expect((await ask(site)).headers.get('Access-Control-Allow-Origin')).toBe(site)
    expect(
      (await ask('https://evil.example')).headers.get('Access-Control-Allow-Origin'),
    ).toBeNull()
  })

  it('requires a WebSocket upgrade from an allowed origin', async () => {
    const { rooms, seen } = fakeRooms(() => 200)
    expect(
      (await handleRequest(new Request('https://mp.example/ws'), rooms, DEFAULT_CONFIG)).status,
    ).toBe(426)
    expect(
      (await handleRequest(upgrade('/ws', 'https://evil.example'), rooms, DEFAULT_CONFIG)).status,
    ).toBe(403)
    expect((await handleRequest(upgrade('/ws', null), rooms, DEFAULT_CONFIG)).status).toBe(403)
    expect((await handleRequest(upgrade('/ws/BAD0'), rooms, DEFAULT_CONFIG)).status).toBe(404)
    expect(seen).toHaveLength(0)
  })

  it('creates a room under a fresh code and joins by code, overriding client-sent routing headers', async () => {
    const { rooms, seen } = fakeRooms(() => 200)
    const forged = { [ROOM_CODE_HEADER]: 'HACKED', [ROOM_INTENT_HEADER]: 'create' }
    await handleRequest(upgrade('/ws', 'http://localhost:5173', forged), rooms, DEFAULT_CONFIG)
    expect(seen[0]!.intent).toBe('create')
    expect(seen[0]!.code).toBe(seen[0]!.name)
    expect(seen[0]!.code).toMatch(/^[A-HJ-NP-Z2-9]{6}$/)
    await handleRequest(
      upgrade('/ws/QWERTY', 'http://localhost:4173', forged),
      rooms,
      DEFAULT_CONFIG,
    )
    expect(seen[1]).toEqual({
      name: 'QWERTY',
      code: 'QWERTY',
      intent: 'join',
      origin: 'http://localhost:4173',
    })
  })

  it('retries room creation on a code collision, then gives up', async () => {
    const busyOnce = fakeRooms((_, n) => (n === 1 ? 409 : 200))
    const res = await handleRequest(upgrade('/ws'), busyOnce.rooms, DEFAULT_CONFIG)
    expect(res.status).toBe(200)
    expect(busyOnce.seen).toHaveLength(2)
    expect(busyOnce.seen[0]!.name).not.toBe(busyOnce.seen[1]!.name)

    const alwaysBusy = fakeRooms(() => 409)
    expect((await handleRequest(upgrade('/ws'), alwaysBusy.rooms, DEFAULT_CONFIG)).status).toBe(503)
    expect(alwaysBusy.seen).toHaveLength(CREATE_ATTEMPTS)
  })
})
