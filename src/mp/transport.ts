import { parseServerMessage } from '../shared/protocol'
import type { ClientMessage, ServerMessage } from '../shared/protocol'
import { toWebSocketUrl } from './serverConfig'

/** Minimal WebSocket-compatible interface for dependency injection and deterministic testing. */
export interface SocketLike {
  readonly readyState: number
  send(data: string): void
  close(code?: number, reason?: string): void
  onopen: ((ev: unknown) => void) | null
  onmessage: ((ev: { data: unknown }) => void) | null
  onerror: ((ev: unknown) => void) | null
  onclose: ((ev: { code?: number; reason?: string }) => void) | null
}

export const SOCKET_CONNECTING = 0
export const SOCKET_OPEN = 1

export type SocketFactory = (url: string) => SocketLike

export function defaultSocketFactory(url: string): SocketLike {
  return new WebSocket(url) as unknown as SocketLike
}

export type TransportHandlers = {
  onOpen?: () => void
  onMessage?: (msg: ServerMessage) => void
  onClose?: (info: { code?: number; reason?: string }) => void
  onError?: () => void
}

/**
 * Thin JSON + Zod-validated WebSocket wrapper for multiplayer rooms.
 * Keeps transport concerns separate so F28 can layer reconnect/heartbeat cleanly.
 */
export class MpTransport {
  private socket: SocketLike | null = null
  private handlers: TransportHandlers = {}
  private readonly socketFactory: SocketFactory

  constructor(socketFactory: SocketFactory = defaultSocketFactory) {
    this.socketFactory = socketFactory
  }

  setHandlers(handlers: TransportHandlers): void {
    this.handlers = handlers
  }

  get isOpen(): boolean {
    return this.socket !== null && this.socket.readyState === SOCKET_OPEN
  }

  connect(baseUrl: string, path: string): void {
    this.close()
    const url = toWebSocketUrl(baseUrl, path)
    const sock = this.socketFactory(url)
    this.socket = sock
    sock.onopen = () => {
      if (this.socket !== sock) return
      this.handlers.onOpen?.()
    }
    sock.onmessage = (ev) => {
      if (this.socket !== sock) return
      if (typeof ev.data !== 'string') return
      let raw: unknown
      try {
        raw = JSON.parse(ev.data)
      } catch {
        return
      }
      const parsed = parseServerMessage(raw)
      if (!parsed.success) return
      this.handlers.onMessage?.(parsed.data)
    }
    sock.onerror = () => {
      if (this.socket !== sock) return
      this.handlers.onError?.()
    }
    sock.onclose = (ev) => {
      if (this.socket !== sock) return
      this.socket = null
      this.handlers.onClose?.({ code: ev.code, reason: ev.reason })
    }
  }

  send(msg: ClientMessage): boolean {
    if (!this.socket || this.socket.readyState !== SOCKET_OPEN) return false
    this.socket.send(JSON.stringify(msg))
    return true
  }

  close(code?: number, reason?: string): void {
    const sock = this.socket
    this.socket = null
    if (!sock) return
    sock.onopen = null
    sock.onmessage = null
    sock.onerror = null
    sock.onclose = null
    try {
      sock.close(code, reason)
    } catch {
      // Ignore already-closed sockets.
    }
  }
}
