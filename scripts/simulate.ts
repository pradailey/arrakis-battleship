import type { Difficulty } from '../src/ai'
import { simulateGame } from '../src/ai'
import type { MatchRecord } from '../src/game'
import {
  aiFire,
  MAX_CLUSTER,
  newGame,
  playerFire,
  ROCK_COUNT,
  WORM_INTERVAL,
  wormRecordErrors,
} from '../src/game'

/** Replays the shots of a record from its seed and returns true if the same match comes out. */
function replays(record: MatchRecord): boolean {
  let state = newGame(record.fleets.player, record.seed, {
    rocks: record.rocks,
    playerFaction: record.factions.player,
  })
  for (const e of record.events) {
    if (e.type !== 'shot') continue
    const res = e.by === 'player' ? playerFire(state, e.coord) : aiFire(state, e.coord)
    if (!res.ok) return false
    state = res.state
  }
  return JSON.stringify(state.match) === JSON.stringify(record)
}

const games = Number(process.argv[2] ?? 500)
const tally = { player: 0, ai: 0, draw: 0 }
let illegal = 0
let rockShots = 0
let totalRocks = 0
let badLayouts = 0
let biggest = 0
let hung = 0
let totalRounds = 0
let wormErrors = 0
let badReplays = 0
const strikes = { player: 0, ai: 0 }
let wormHits = 0
let wormFinishes = 0
const pairs: [Difficulty, Difficulty][] = [
  ['easy', 'easy'],
  ['hard', 'easy'],
  ['easy', 'hard'],
  ['hard', 'hard'],
]
const started = performance.now()

for (let i = 0; i < games; i++) {
  const [a, b] = pairs[i % pairs.length]!
  const res = simulateGame(1000 + i, a, b)
  illegal += res.illegalMoves
  rockShots += res.rockShots
  totalRocks += res.rocks
  if (res.rocks !== ROCK_COUNT || res.largestCluster > MAX_CLUSTER) badLayouts++
  biggest = Math.max(biggest, res.largestCluster)
  if (res.hung) hung++
  if (res.winner) tally[res.winner]++
  totalRounds += res.rounds
  const errors = wormRecordErrors(res.match)
  if (errors.length > 0) {
    wormErrors++
    if (wormErrors <= 3) console.error(`Seed ${1000 + i}: ${errors.join('; ')}`)
  }
  if (!replays(res.match)) badReplays++
  for (const e of res.match.events) {
    if (e.type !== 'worm-strike') continue
    strikes[e.by]++
    wormHits += e.hits.length
  }
  if (res.winner && res.match.events.at(-1)?.type === 'worm-strike') wormFinishes++
}

const ms = Math.round(performance.now() - started)
console.log(`Games: ${games} in ${ms} ms, average ${(totalRounds / games).toFixed(1)} rounds`)
console.log(`Results: first AI ${tally.player}, second AI ${tally.ai}, draws ${tally.draw}`)
console.log(`Rocks per game: ${(totalRocks / games).toFixed(1)}, AI shots at rocks: ${rockShots}`)
console.log(
  `Largest boulder: ${biggest} cells, layouts not ${ROCK_COUNT} rocks in boulders of up to ${MAX_CLUSTER}: ${badLayouts}`,
)
console.log(
  `Worm strikes (one per ${WORM_INTERVAL} moves per team): first AI ${strikes.player}, second AI ${strikes.ai}, ${wormHits} ship cells hit, ${wormFinishes} games ended by a worm`,
)
console.log(`Bad worm records: ${wormErrors}, replays that differ: ${badReplays}`)
console.log(`Illegal moves: ${illegal}, hung games: ${hung}`)
if (
  illegal > 0 ||
  hung > 0 ||
  rockShots > 0 ||
  badLayouts > 0 ||
  wormErrors > 0 ||
  badReplays > 0 ||
  strikes.player === 0 ||
  strikes.ai === 0
) {
  console.error('FAIL')
  process.exit(1)
}
console.log('PASS')
