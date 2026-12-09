import {
  MAX_CLIENT_MESSAGE_BYTES,
  RECONNECT_GRACE_MS,
  ROOM_IDLE_TTL_MS,
  TURN_TIMEOUT_MS,
} from '../../src/shared/protocol'

/** Sites allowed to open a game socket unless ALLOWED_ORIGINS overrides them. */
export const DEFAULT_ALLOWED_ORIGINS = [
  'http://localhost:5173',
  'http://localhost:4173',
  'https://pradailey.github.io',
] as const

/** Server limits. Every field can be overridden by the environment variable in `ENV_KEYS`. */
export type ServerConfig = {
  readonly allowedOrigins: readonly string[]
  readonly maxMessageBytes: number
  /** Messages a connection may send per `rateLimitWindowMs` before they are dropped. */
  readonly rateLimitMessages: number
  readonly rateLimitWindowMs: number
  /** A room with no activity for this long before its battle (or after it ends) is closed. */
  readonly roomIdleTtlMs: number
  /** How long a finished room stays open for a rematch before it is deleted. */
  readonly finishedRoomTtlMs: number
  readonly turnTimeoutMs: number
  readonly reconnectGraceMs: number
}

export const DEFAULT_CONFIG: ServerConfig = {
  allowedOrigins: DEFAULT_ALLOWED_ORIGINS,
  maxMessageBytes: MAX_CLIENT_MESSAGE_BYTES,
  rateLimitMessages: 40,
  rateLimitWindowMs: 10_000,
  roomIdleTtlMs: ROOM_IDLE_TTL_MS,
  finishedRoomTtlMs: 5 * 60 * 1000,
  turnTimeoutMs: TURN_TIMEOUT_MS,
  reconnectGraceMs: RECONNECT_GRACE_MS,
}

export const ENV_KEYS = {
  allowedOrigins: 'ALLOWED_ORIGINS',
  maxMessageBytes: 'MAX_MESSAGE_BYTES',
  rateLimitMessages: 'RATE_LIMIT_MESSAGES',
  rateLimitWindowMs: 'RATE_LIMIT_WINDOW_MS',
  roomIdleTtlMs: 'ROOM_IDLE_TTL_MS',
  finishedRoomTtlMs: 'FINISHED_ROOM_TTL_MS',
  turnTimeoutMs: 'TURN_TIMEOUT_MS',
  reconnectGraceMs: 'RECONNECT_GRACE_MS',
} as const satisfies Record<keyof ServerConfig, string>

export type ConfigEnv = Partial<Record<(typeof ENV_KEYS)[keyof typeof ENV_KEYS], unknown>>

const positiveInt = (raw: unknown, fallback: number): number => {
  if (typeof raw !== 'string' && typeof raw !== 'number') return fallback
  const n = Number(raw)
  return Number.isSafeInteger(n) && n > 0 ? n : fallback
}

/** Parses a comma-separated origin list, dropping blanks and trailing slashes. */
export function parseOrigins(raw: unknown): string[] | null {
  if (typeof raw !== 'string') return null
  const list = raw
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean)
  return list.length > 0 ? list : null
}

export function configFromEnv(env: ConfigEnv): ServerConfig {
  const d = DEFAULT_CONFIG
  return {
    allowedOrigins: parseOrigins(env.ALLOWED_ORIGINS) ?? d.allowedOrigins,
    maxMessageBytes: positiveInt(env.MAX_MESSAGE_BYTES, d.maxMessageBytes),
    rateLimitMessages: positiveInt(env.RATE_LIMIT_MESSAGES, d.rateLimitMessages),
    rateLimitWindowMs: positiveInt(env.RATE_LIMIT_WINDOW_MS, d.rateLimitWindowMs),
    roomIdleTtlMs: positiveInt(env.ROOM_IDLE_TTL_MS, d.roomIdleTtlMs),
    finishedRoomTtlMs: positiveInt(env.FINISHED_ROOM_TTL_MS, d.finishedRoomTtlMs),
    turnTimeoutMs: positiveInt(env.TURN_TIMEOUT_MS, d.turnTimeoutMs),
    reconnectGraceMs: positiveInt(env.RECONNECT_GRACE_MS, d.reconnectGraceMs),
  }
}

/** Exact match against the allowed list. A missing Origin header is rejected. */
export const isOriginAllowed = (origin: string | null, config: ServerConfig): boolean =>
  origin !== null && config.allowedOrigins.includes(origin)
