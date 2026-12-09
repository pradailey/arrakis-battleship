import { ROOM_CODE_ALPHABET, ROOM_CODE_DEFAULT_LENGTH } from '../../src/shared/protocol'
import type { Seat } from '../../src/shared/protocol'

/** Fills `n` random bytes. The server uses the Web Crypto source; tests inject a seeded one. */
export type RandomBytes = (n: number) => Uint8Array

export const cryptoRandomBytes: RandomBytes = (n) => crypto.getRandomValues(new Uint8Array(n))

/** Uniform index below `n` (n <= 256) by rejection sampling, so no character is favoured. */
function randomIndex(random: RandomBytes, n: number): number {
  const limit = 256 - (256 % n)
  for (;;) {
    const byte = random(1)[0]!
    if (byte < limit) return byte % n
  }
}

/** A room code from the unambiguous alphabet (no 0/O, no 1/I). */
export function generateRoomCode(
  random: RandomBytes = cryptoRandomBytes,
  length: number = ROOM_CODE_DEFAULT_LENGTH,
): string {
  let code = ''
  for (let i = 0; i < length; i++)
    code += ROOM_CODE_ALPHABET[randomIndex(random, ROOM_CODE_ALPHABET.length)]
  return code
}

/** A 256-bit seat token as 64 hex characters. */
export function generateToken(random: RandomBytes = cryptoRandomBytes): string {
  return Array.from(random(32), (b) => b.toString(16).padStart(2, '0')).join('')
}

/** An unsigned 32-bit match seed. */
export function generateSeed(random: RandomBytes = cryptoRandomBytes): number {
  const b = random(4)
  return ((b[0]! << 24) | (b[1]! << 16) | (b[2]! << 8) | b[3]!) >>> 0
}

export const coinFlip = (random: RandomBytes = cryptoRandomBytes): Seat =>
  (random(1)[0]! & 1) === 0 ? 'host' : 'guest'
