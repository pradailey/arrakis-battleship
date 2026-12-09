import type { Difficulty } from '../src/ai'
import { simulateGame } from '../src/ai'
import type { Side } from '../src/game'
import type { FactionId } from '../src/game/faction'
import { FACTIONS, oppositeFaction } from '../src/game/faction'
import {
  MAX_CLUSTER,
  POWER_MAX_CHARGES,
  POWER_RECHARGE_MOVES,
  powerRecordErrors,
  replayMatches,
  ROCK_COUNT,
  WORM_INTERVAL,
  wormRecordErrors,
} from '../src/game'

/** The largest win rate either faction may have against the other at equal difficulty. */
const BALANCE_LIMIT = 0.55
/** Allowed sampling noise on top of the limit (about two standard errors at 1000 games). */
const BALANCE_SLACK = 0.02

const games = Number(process.argv[2] ?? 500)
const tally = { player: 0, ai: 0, draw: 0 }
let played = 0
let illegal = 0
let rockShots = 0
let totalRocks = 0
let badLayouts = 0
let biggest = 0
let hung = 0
let totalRounds = 0
let wormErrors = 0
let powerErrors = 0
let badReplays = 0
const strikes = { player: 0, ai: 0 }
let wormHits = 0
let wormMarks = 0
let wormOnRock = 0
/** Strikes that turned from a sign a ship sank on, and strikes skipped for want of a clear line. */
let wormTurns = 0
let wormSkips = 0
let wormFinishes = 0
const powersUsed: Record<FactionId, number> = { fremen: 0, harkonnen: 0 }
const powerHits: Record<FactionId, number> = { fremen: 0, harkonnen: 0 }
/** Matches in which a team fired its special more than once, i.e. used a recharged charge. */
let recharged = 0
let mostUses = 0
let earliestPower = Infinity
/** Fremen-AI vs Harkonnen-AI at equal difficulty, both seatings: wins per faction. */
const balance: Record<Difficulty, Record<FactionId | 'draw', number>> = {
  easy: { fremen: 0, harkonnen: 0, draw: 0 },
  hard: { fremen: 0, harkonnen: 0, draw: 0 },
}
const pairs: [Difficulty, Difficulty][] = [
  ['easy', 'easy'],
  ['hard', 'easy'],
  ['easy', 'hard'],
  ['hard', 'hard'],
]
const started = performance.now()

// `games` games for every pairing of difficulties and every faction seating.
for (const [a, b] of pairs) {
  for (const faction of FACTIONS) {
    for (let i = 0; i < games; i++) {
      const seed = 1000 + i
      const res = simulateGame(seed, a, b, faction)
      played++
      illegal += res.illegalMoves
      rockShots += res.rockShots
      totalRocks += res.rocks
      if (res.rocks !== ROCK_COUNT || res.largestCluster > MAX_CLUSTER) badLayouts++
      biggest = Math.max(biggest, res.largestCluster)
      if (res.hung) hung++
      if (res.winner) tally[res.winner]++
      totalRounds += res.rounds
      const factionOf = (side: Side): FactionId =>
        side === 'player' ? faction : oppositeFaction(faction)
      if (a === b && res.winner) {
        balance[a][res.winner === 'draw' ? 'draw' : factionOf(res.winner)]++
      }
      const errors = wormRecordErrors(res.match)
      if (errors.length > 0) {
        wormErrors++
        if (wormErrors <= 3) console.error(`Seed ${seed}: ${errors.join('; ')}`)
      }
      const misuse = powerRecordErrors(res.match)
      if (misuse.length > 0) {
        powerErrors++
        if (powerErrors <= 3) console.error(`Seed ${seed}: ${misuse.join('; ')}`)
      }
      if (!replayMatches(res.match)) badReplays++
      const uses: Record<Side, number> = { player: 0, ai: 0 }
      for (const e of res.match.events) {
        if (e.type === 'worm-strike') {
          strikes[e.by]++
          wormHits += e.hits.length
          wormMarks += e.marks.length
          if (
            e.line.some((cell) => res.match.rocks.some((r) => r.r === cell.r && r.c === cell.c))
          ) {
            wormOnRock++
          }
          if (e.warned) wormTurns++
        } else if (e.type === 'worm-skip') {
          wormSkips++
        } else if (e.type === 'power') {
          const f = factionOf(e.by)
          powersUsed[f]++
          powerHits[f] += e.shots.filter((s) => s.result === 'hit' || s.result === 'sunk').length
          uses[e.by]++
          earliestPower = Math.min(earliestPower, e.move)
        }
      }
      if (uses.player > 1 || uses.ai > 1) recharged++
      mostUses = Math.max(mostUses, uses.player, uses.ai)
      if (res.winner && res.match.events.at(-1)?.type === 'worm-strike') wormFinishes++
    }
  }
}

const pct = (n: number, d: number) => (d === 0 ? 0 : (100 * n) / d)
const ms = Math.round(performance.now() - started)
console.log(`Games: ${played} in ${ms} ms, average ${(totalRounds / played).toFixed(1)} rounds`)
console.log(`Results: first AI ${tally.player}, second AI ${tally.ai}, draws ${tally.draw}`)
console.log(`Rocks per game: ${(totalRocks / played).toFixed(1)}, AI shots at rocks: ${rockShots}`)
console.log(
  `Largest boulder: ${biggest} cells, layouts not ${ROCK_COUNT} rocks in boulders of up to ${MAX_CLUSTER}: ${badLayouts}`,
)
console.log(
  `Worm strikes (one per ${WORM_INTERVAL} moves per team): first AI ${strikes.player}, second AI ${strikes.ai}, ${wormHits} ship cells hit, ${wormMarks} empty cells marked, ${wormFinishes} games ended by a worm`,
)
console.log(
  `Worm lines never cross a rock or a wreck (checked in every record): ${wormOnRock} over a rock, ${wormTurns} strikes turned from a new wreck, ${wormSkips} skipped with no clear line`,
)
for (const f of FACTIONS) {
  console.log(
    `Specials (${f}): used ${powersUsed[f]} times, ${(powerHits[f] / Math.max(1, powersUsed[f])).toFixed(2)} hits per use`,
  )
}
console.log(
  `Earliest special: move ${earliestPower} (allowed from ${POWER_RECHARGE_MOVES + 1}), recharged specials used in ${recharged} games, at most ${mostUses} uses by one team (one charge per ${POWER_RECHARGE_MOVES} moves, up to ${POWER_MAX_CHARGES} stored)`,
)
let unbalanced = false
for (const d of ['easy', 'hard'] as const) {
  const { fremen, harkonnen, draw } = balance[d]
  const decided = fremen + harkonnen
  const top = Math.max(pct(fremen, decided), pct(harkonnen, decided))
  if (top > 100 * (BALANCE_LIMIT + BALANCE_SLACK)) unbalanced = true
  console.log(
    `Balance (${d} vs ${d}): Fremen ${pct(fremen, decided).toFixed(1)}%, Harkonnen ${pct(harkonnen, decided).toFixed(1)}% of ${decided} decided games, ${draw} draws`,
  )
}
console.log(
  `Bad worm records: ${wormErrors}, bad special records: ${powerErrors}, replays that differ: ${badReplays}`,
)
console.log(`Illegal moves: ${illegal}, hung games: ${hung}`)
if (
  illegal > 0 ||
  hung > 0 ||
  rockShots > 0 ||
  badLayouts > 0 ||
  wormErrors > 0 ||
  wormOnRock > 0 ||
  wormMarks === 0 ||
  powerErrors > 0 ||
  badReplays > 0 ||
  unbalanced ||
  earliestPower <= POWER_RECHARGE_MOVES ||
  recharged === 0 ||
  powersUsed.fremen === 0 ||
  powersUsed.harkonnen === 0 ||
  strikes.player === 0 ||
  strikes.ai === 0
) {
  console.error('FAIL')
  process.exit(1)
}
console.log('PASS')
