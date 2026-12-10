import {
  ROOM_CODE_ALPHABET,
  ROOM_CODE_MAX_LENGTH,
  ROOM_CODE_MIN_LENGTH,
  roomCodeSchema,
} from '../shared/protocol'
import type { ErrorCode, RoomCode } from '../shared/protocol'

const ALLOWED_CHARS = new Set(ROOM_CODE_ALPHABET.split(''))

/**
 * Normalizes user-entered or pasted room code text: trims whitespace, strips spaces and hyphens,
 * and converts to uppercase.
 */
export function normalizeRoomCode(raw: string): string {
  return raw
    .trim()
    .replace(/[\s-]+/g, '')
    .toUpperCase()
}

export type RoomCodeValidation =
  { readonly ok: true; readonly code: RoomCode } | { readonly ok: false; readonly error: string }

/** Validates a normalized or raw room code and returns a clear user-facing error on failure. */
export function validateRoomCode(raw: string): RoomCodeValidation {
  const code = normalizeRoomCode(raw)
  if (code.length === 0) {
    return { ok: false, error: 'Enter a room code to join a match.' }
  }
  if (code.length < ROOM_CODE_MIN_LENGTH || code.length > ROOM_CODE_MAX_LENGTH) {
    return {
      ok: false,
      error: `Room codes are ${ROOM_CODE_MIN_LENGTH} to ${ROOM_CODE_MAX_LENGTH} characters long.`,
    }
  }
  for (const ch of code) {
    if (!ALLOWED_CHARS.has(ch)) {
      return {
        ok: false,
        error: `Invalid character "${ch}" in room code. Codes use letters and numbers (no 0, O, 1, or I).`,
      }
    }
  }
  const parsed = roomCodeSchema.safeParse(code)
  if (!parsed.success) {
    return { ok: false, error: 'Invalid room code.' }
  }
  return { ok: true, code: parsed.data }
}

/** Extracts a normalized room code from a URL query string (`?room=CODE`), or null if absent. */
export function roomCodeFromQuery(search: string): string | null {
  const params = new URLSearchParams(search)
  const raw = params.get('room')
  if (!raw) return null
  const normalized = normalizeRoomCode(raw)
  return normalized.length > 0 ? normalized : null
}

/** Builds a shareable URL (`/?room=CODE`) that opens the Join Match screen with the code filled in. */
export function buildShareLink(origin: string, pathname: string, code: string): string {
  const normalized = normalizeRoomCode(code)
  const base = `${origin}${pathname}`
  const url = new URL(base)
  url.searchParams.set('room', normalized)
  return url.toString()
}

export type LobbyErrorKind =
  ErrorCode | 'CONNECTION_FAILED' | 'ROOM_EXPIRED' | 'ROOM_CLOSED' | 'SERVER_UNAVAILABLE'

/** Maps protocol and transport error codes to clear player-facing messages. */
export function errorMessageForCode(code: LobbyErrorKind, fallback?: string): string {
  switch (code) {
    case 'ROOM_NOT_FOUND':
      return 'Room not found. Check the code or ask your friend for a new one.'
    case 'ROOM_EXPIRED':
      return 'This room has expired. Ask your friend to create a new match.'
    case 'ROOM_CLOSED':
      return fallback && fallback.trim().length > 0 ? fallback : 'This room was closed.'
    case 'ROOM_FULL':
      return 'This room is full. Only two players can join a match.'
    case 'CONNECTION_FAILED':
      return 'Could not connect to the multiplayer server. Check your connection and try again.'
    case 'SERVER_UNAVAILABLE':
      return 'Multiplayer server is currently unavailable. You can still play vs AI.'
    case 'UNSUPPORTED_VERSION':
      return 'Your game client is out of date. Refresh the page and try again.'
    case 'INVALID_SESSION_TOKEN':
      return 'Your session is no longer valid for this room.'
    case 'FACTION_TAKEN':
      return 'That faction was already chosen by your opponent.'
    case 'HOST_PICKS_FIRST':
      return 'Waiting for the host to pick a faction first.'
    case 'INVALID_FLEET':
      return 'Fleet placement is invalid. Check that all ships are clear of boulders.'
    case 'NOT_YOUR_TURN':
      return 'Wait for your turn before firing.'
    case 'ALREADY_STRUCK':
      return 'That cell has already been struck.'
    case 'POWER_LOCKED':
      return 'Your special weapon is not charged yet.'
    case 'ROCK_BLOCKED':
      return 'Rock blocks the worm.'
    case 'WRECK_BLOCKED':
      return 'A sunken wreck blocks the worm.'
    case 'RATE_LIMITED':
      return 'Too many actions at once. Wait a moment and try again.'
    default:
      return fallback && fallback.trim().length > 0
        ? fallback
        : 'Something went wrong with the multiplayer connection.'
  }
}
