import { DurableObject } from 'cloudflare:workers'
import type { Seat } from '../../src/shared/protocol'
import { configFromEnv } from './config'
import type { ConfigEnv } from './config'
import { RoomEngine } from './room'
import { ROOM_CODE_HEADER, ROOM_INTENT_HEADER } from './worker'
import type { ConnIntent, Effect, RoomSnapshot } from './room'

export type Env = ConfigEnv & { ROOMS: DurableObjectNamespace<GameRoom> }

type Attachment = { connId: string; intent: ConnIntent; seat: Seat | null }

const STORAGE_KEY = 'room'

/**
 * One room per object, named by its room code. Sockets use the Hibernation API, so an idle room
 * costs nothing between messages; the room state lives in SQLite-backed storage and every timer
 * (turn clock, reconnect grace, expiry) is a single storage alarm.
 */
export class GameRoom extends DurableObject<Env> {
  private engine!: RoomEngine

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    void ctx.blockConcurrencyWhile(async () => {
      const snapshot = (await ctx.storage.get<RoomSnapshot>(STORAGE_KEY)) ?? null
      this.engine = new RoomEngine(configFromEnv(env), snapshot)
    })
  }

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get('Upgrade')?.toLowerCase() !== 'websocket') {
      return new Response('Expected a WebSocket upgrade', { status: 426 })
    }
    const intent: ConnIntent =
      request.headers.get(ROOM_INTENT_HEADER) === 'create' ? 'create' : 'join'
    if (intent === 'create') {
      const code = request.headers.get(ROOM_CODE_HEADER) ?? ''
      if (!this.engine.reserve(code, Date.now()))
        return new Response('Room code in use', { status: 409 })
      await this.persist()
    }
    const pair = new WebSocketPair()
    const [client, server] = [pair[0], pair[1]]
    this.ctx.acceptWebSocket(server)
    const attachment: Attachment = { connId: crypto.randomUUID(), intent, seat: null }
    server.serializeAttachment(attachment)
    return new Response(null, { status: 101, webSocket: client })
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const a = this.attachment(ws)
    if (!a) return
    await this.apply(this.engine.receive({ id: a.connId, intent: a.intent }, message, Date.now()))
  }

  async webSocketClose(ws: WebSocket, code: number, reason: string): Promise<void> {
    const a = this.attachment(ws)
    try {
      ws.close(code === 1005 ? 1000 : code, reason)
    } catch {
      // Already closed.
    }
    if (a) await this.apply(this.engine.disconnect(a.connId, Date.now()))
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    const a = this.attachment(ws)
    if (a) await this.apply(this.engine.disconnect(a.connId, Date.now()))
  }

  async alarm(): Promise<void> {
    await this.apply(this.engine.tick(Date.now()))
  }

  private attachment(ws: WebSocket): Attachment | null {
    return (ws.deserializeAttachment() as Attachment | null) ?? null
  }

  private socket(connId: string): WebSocket | undefined {
    return this.ctx.getWebSockets().find((ws) => this.attachment(ws)?.connId === connId)
  }

  private async apply(effects: Effect[]): Promise<void> {
    let destroy = false
    for (const e of effects) {
      if (e.kind === 'destroy') {
        destroy = true
        continue
      }
      const ws = this.socket(e.conn)
      if (!ws) continue
      try {
        if (e.kind === 'send') ws.send(JSON.stringify(e.msg))
        else if (e.kind === 'close') ws.close(e.code, e.reason)
        else ws.serializeAttachment({ ...this.attachment(ws)!, seat: e.seat })
      } catch {
        // The socket went away mid-send; its close event will follow.
      }
    }
    if (destroy) {
      for (const ws of this.ctx.getWebSockets()) {
        try {
          ws.close(1000, 'Room closed')
        } catch {
          // Already closed.
        }
      }
      await this.ctx.storage.deleteAlarm()
      await this.ctx.storage.deleteAll()
      // Reset the in-memory engine so subsequent joins get ROOM_NOT_FOUND and the code can be
      // reused immediately if this Durable Object stays warm before eviction.
      this.engine = new RoomEngine(configFromEnv(this.env), null)
      return
    }
    await this.persist()
  }

  private async persist(): Promise<void> {
    await this.ctx.storage.put(STORAGE_KEY, this.engine.snapshot())
    const next = this.engine.nextAlarm()
    if (next === null) await this.ctx.storage.deleteAlarm()
    else await this.ctx.storage.setAlarm(next)
  }
}
