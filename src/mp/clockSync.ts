/**
 * Computes the estimated `serverTime - clientTime` offset in milliseconds from a ping/pong pair,
 * accounting for half the observed round-trip time.
 */
export function computeClockOffsetMs(
  clientSendTs: number,
  serverTime: number,
  clientRecvTs: number,
): number {
  const rtt = Math.max(0, clientRecvTs - clientSendTs)
  return Math.round(serverTime + rtt / 2 - clientRecvTs)
}

/**
 * Returns remaining milliseconds until a server-clock `deadlineMs`, adjusted by `clockOffsetMs`.
 * Returns null when `deadlineMs` is null.
 */
export function remainingServerMs(
  deadlineMs: number | null,
  clockOffsetMs: number,
  now: number = Date.now(),
): number | null {
  if (deadlineMs === null) return null
  const serverNow = now + clockOffsetMs
  return Math.max(0, deadlineMs - serverNow)
}

/** Returns remaining whole seconds (ceiling) until a server-clock deadline, or null. */
export function remainingServerSeconds(
  deadlineMs: number | null,
  clockOffsetMs: number,
  now: number = Date.now(),
): number | null {
  const ms = remainingServerMs(deadlineMs, clockOffsetMs, now)
  if (ms === null) return null
  return Math.ceil(ms / 1000)
}
