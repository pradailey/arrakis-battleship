/**
 * Plays N server-run matches between two scripted clients (default 500) through the room engine,
 * with cheating attempts, duplicate and out-of-turn actions, turn timeouts, reconnects and
 * evictions mixed in. Exits non-zero on any illegal state, invalid message or hang.
 *
 *   npm run simulate -- 500
 */
import { playScriptedMatch } from '../test/bots'

const n = Number(process.argv[2] ?? 500)
if (!Number.isSafeInteger(n) || n < 1) {
  console.error('usage: npm run simulate -- <matches>')
  process.exit(2)
}

const chaos = {
  outOfTurn: 0.1,
  duplicate: 0.1,
  repeatShot: 0.1,
  timeout: 0.03,
  reconnect: 0.01,
  evict: 0.03,
}
const reasons = new Map<string, number>()
const winners = new Map<string, number>()
let steps = 0
let failures = 0
const started = Date.now()

for (let i = 0; i < n; i++) {
  const seed = (Math.imul(i + 1, 2654435761) ^ 0x5eed) >>> 0
  try {
    const r = playScriptedMatch(seed, i % 2 === 0 ? { chaos } : {})
    reasons.set(r.over.reason, (reasons.get(r.over.reason) ?? 0) + 1)
    winners.set(r.over.winner, (winners.get(r.over.winner) ?? 0) + 1)
    steps += r.steps
  } catch (err) {
    failures++
    console.error(
      `match ${i} (seed ${seed}) failed: ${err instanceof Error ? err.message : String(err)}`,
    )
  }
}

console.log(`Server simulation: ${n} matches in ${Date.now() - started} ms, ${failures} failed`)
console.log(`  results: ${[...reasons].map(([k, v]) => `${k} ${v}`).join(', ')}`)
console.log(`  winners: ${[...winners].map(([k, v]) => `${k} ${v}`).join(', ')}`)
console.log(`  average turns: ${(steps / Math.max(1, n - failures)).toFixed(1)}`)
process.exit(failures === 0 ? 0 : 1)
