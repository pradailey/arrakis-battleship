/**
 * Resolves the multiplayer server base URL from `import.meta.env.VITE_MP_URL`.
 * Returns null when multiplayer is not configured (single-player-only build).
 */
export function getMpServerUrl(override?: string | null): string | null {
  const raw =
    override !== undefined
      ? override
      : ((import.meta.env?.VITE_MP_URL as string | undefined | null) ?? null)
  if (!raw) return null
  const trimmed = raw.trim().replace(/\/+$/, '')
  return trimmed.length > 0 ? trimmed : null
}

/** Converts an http(s) or ws(s) base URL plus path into a WebSocket URL. */
export function toWebSocketUrl(baseUrl: string, path: string): string {
  const cleanBase = baseUrl.trim().replace(/\/+$/, '')
  const wsBase = cleanBase.replace(/^http:\/\//i, 'ws://').replace(/^https:\/\//i, 'wss://')
  const cleanPath = path.startsWith('/') ? path : `/${path}`
  return `${wsBase}${cleanPath}`
}

/** Converts a ws(s) or http(s) base URL plus path into an HTTP(S) URL. */
export function toHttpUrl(baseUrl: string, path: string): string {
  const cleanBase = baseUrl.trim().replace(/\/+$/, '')
  const httpBase = cleanBase.replace(/^ws:\/\//i, 'http://').replace(/^wss:\/\//i, 'https://')
  const cleanPath = path.startsWith('/') ? path : `/${path}`
  return `${httpBase}${cleanPath}`
}

export type HealthCheckOptions = {
  readonly fetchImpl?: typeof fetch
  readonly timeoutMs?: number
}

/**
 * Checks whether the multiplayer server is reachable via `GET /health`.
 * Never throws; returns false on timeout, network error, or non-2xx response.
 */
export async function checkServerHealth(
  baseUrl: string,
  options: HealthCheckOptions = {},
): Promise<boolean> {
  const fetchFn = options.fetchImpl ?? (typeof fetch === 'function' ? fetch : null)
  if (!fetchFn) return false
  const timeoutMs = options.timeoutMs ?? 3000
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null
  const url = toHttpUrl(baseUrl, '/health')
  try {
    const res = await fetchFn(url, {
      method: 'GET',
      signal: controller?.signal,
    })
    return res.ok
  } catch {
    // If CORS headers are absent on /health, a no-cors request still distinguishes
    // a reachable server (opaque response) from a genuinely unreachable one (throws).
    if (controller?.signal.aborted) return false
    try {
      const opaque = await fetchFn(url, {
        method: 'GET',
        mode: 'no-cors',
        signal: controller?.signal,
      })
      return opaque.type === 'opaque' || opaque.ok
    } catch {
      return false
    }
  } finally {
    if (timer !== null) clearTimeout(timer)
  }
}
