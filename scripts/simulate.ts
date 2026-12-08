import type { Difficulty } from '../src/ai'
import { simulateGame } from '../src/ai'
import { MAX_CLUSTER, ROCK_COUNT } from '../src/game'

const games = Number(process.argv[2] ?? 500)
const tally = { player: 0, ai: 0, draw: 0 }
let illegal = 0
let rockShots = 0
let totalRocks = 0
let badLayouts = 0
let biggest = 0
let hung = 0
let totalRounds = 0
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
}

const ms = Math.round(performance.now() - started)
console.log(`Games: ${games} in ${ms} ms, average ${(totalRounds / games).toFixed(1)} rounds`)
console.log(`Results: first AI ${tally.player}, second AI ${tally.ai}, draws ${tally.draw}`)
console.log(`Rocks per game: ${(totalRocks / games).toFixed(1)}, AI shots at rocks: ${rockShots}`)
console.log(
  `Largest boulder: ${biggest} cells, layouts not ${ROCK_COUNT} rocks in boulders of up to ${MAX_CLUSTER}: ${badLayouts}`,
)
console.log(`Illegal moves: ${illegal}, hung games: ${hung}`)
if (illegal > 0 || hung > 0 || rockShots > 0 || badLayouts > 0) {
  console.error('FAIL')
  process.exit(1)
}
console.log('PASS')
