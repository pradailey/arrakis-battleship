import type { StorageLike } from '../hooks/settingsStore'
import {
  ROOM_IDLE_TTL_MS,
  roomCodeSchema,
  seatSchema,
  sessionTokenSchema,
} from '../shared/protocol'
import type { RoomCode, Seat, SessionToken } from '../shared/protocol'
import { normalizeRoomCode } from './roomCode'

const ROOM_SESSION_PREFIX = 'dune-battleship:mp-session:'
const ACTIVE_ROOM_KEY = 'dune-battleship:mp-active-room'

export type SessionStorageLike = StorageLike & {
  removeItem?: (key: string) => void
}

function removeKey(storage: SessionStorageLike, key: string): void {
  if (typeof storage.removeItem === 'function') {
    storage.removeItem(key)
  } else {
    storage.setItem(key, '')
  }
}

export type StoredRoomSession = {
  readonly roomCode: RoomCode
  readonly seat: Seat
  readonly sessionToken: SessionToken
  readonly savedAt: number
}

function sessionKey(roomCode: RoomCode): string {
  return `${ROOM_SESSION_PREFIX}${roomCode}`
}

function parseStoredSession(raw: string | null): StoredRoomSession | null {
  if (!raw) return null
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>
    const code = roomCodeSchema.safeParse(parsed.roomCode)
    const seat = seatSchema.safeParse(parsed.seat)
    const token = sessionTokenSchema.safeParse(parsed.sessionToken)
    const savedAt =
      typeof parsed.savedAt === 'number' && Number.isFinite(parsed.savedAt) ? parsed.savedAt : null
    if (!code.success || !seat.success || !token.success || savedAt === null) return null
    return {
      roomCode: code.data,
      seat: seat.data,
      sessionToken: token.data,
      savedAt,
    }
  } catch {
    return null
  }
}

/**
 * Persists a player's seat session token in localStorage scoped to `roomCode`,
 * and records `roomCode` as the active room so a page reload can reconnect automatically.
 */
export function saveRoomSession(
  storage: SessionStorageLike | undefined,
  session: Omit<StoredRoomSession, 'savedAt'>,
  now: number = Date.now(),
): void {
  if (!storage) return
  const payload: StoredRoomSession = {
    roomCode: session.roomCode,
    seat: session.seat,
    sessionToken: session.sessionToken,
    savedAt: now,
  }
  try {
    storage.setItem(sessionKey(session.roomCode), JSON.stringify(payload))
    storage.setItem(ACTIVE_ROOM_KEY, session.roomCode)
  } catch {
    // Ignore quota / private-browsing storage errors.
  }
}

/** Loads a saved session token for `rawCode`, returning null if missing, invalid, or expired. */
export function loadRoomSession(
  storage: SessionStorageLike | undefined,
  rawCode: string,
  now: number = Date.now(),
  maxAgeMs: number = ROOM_IDLE_TTL_MS,
): StoredRoomSession | null {
  if (!storage) return null
  const normalized = normalizeRoomCode(rawCode)
  const valid = roomCodeSchema.safeParse(normalized)
  if (!valid.success) return null
  const key = sessionKey(valid.data)
  let raw: string | null
  try {
    raw = storage.getItem(key)
  } catch {
    return null
  }
  const session = parseStoredSession(raw)
  if (!session || session.roomCode !== valid.data) {
    clearRoomSession(storage, valid.data)
    return null
  }
  if (now - session.savedAt > maxAgeMs) {
    clearRoomSession(storage, valid.data)
    return null
  }
  return session
}

/** Loads the most recently active room session, if any and not expired. */
export function loadActiveRoomSession(
  storage: SessionStorageLike | undefined,
  now: number = Date.now(),
  maxAgeMs: number = ROOM_IDLE_TTL_MS,
): StoredRoomSession | null {
  if (!storage) return null
  let activeCode: string | null
  try {
    activeCode = storage.getItem(ACTIVE_ROOM_KEY)
  } catch {
    return null
  }
  if (!activeCode) return null
  const session = loadRoomSession(storage, activeCode, now, maxAgeMs)
  if (!session) {
    try {
      removeKey(storage, ACTIVE_ROOM_KEY)
    } catch {
      // Ignore.
    }
  }
  return session
}

/** Clears the stored session token for `roomCode` (or the active room when omitted). */
export function clearRoomSession(
  storage: SessionStorageLike | undefined,
  roomCode?: string | null,
): void {
  if (!storage) return
  try {
    const active = storage.getItem(ACTIVE_ROOM_KEY)
    const target = roomCode ? normalizeRoomCode(roomCode) : active
    if (target) {
      removeKey(storage, `${ROOM_SESSION_PREFIX}${target}`)
    }
    if (!roomCode || (active && normalizeRoomCode(active) === normalizeRoomCode(roomCode))) {
      removeKey(storage, ACTIVE_ROOM_KEY)
    }
  } catch {
    // Ignore storage errors.
  }
}
