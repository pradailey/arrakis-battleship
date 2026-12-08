import type { GameState } from '../game'
import {
  aiFire,
  createRng,
  FLEET,
  isRock,
  largestCluster,
  newGame,
  playerFire,
  randomFleet,
  rocksForSeed,
  viewOf,
} from '../game'
import type { Difficulty } from './ai'
import { chooseShot } from './ai'

export type SimResult = {
  winner: GameState['winner']
  rounds: number
  illegalMoves: number
  /** AI shots aimed at a visible rock. The AI must never do this. */
  rockShots: number
  rocks: number
  /** Cells in the biggest merged boulder. */
  largestCluster: number
  hung: boolean
  /** The match record, so the run can check that a replay reproduces it. */
  match: GameState['match']
}

/** Upper bound on shots: each side can only fire at 100 cells. */
const MAX_STEPS = 400

export function simulateGame(
  seed: number,
  first: Difficulty = 'hard',
  second: Difficulty = 'easy',
): SimResult {
  const rng = createRng(seed)
  const matchSeed = rng.int(2 ** 31)
  const rocks = rocksForSeed(matchSeed)
  const fleet = randomFleet(rng, FLEET, rocks)
  let state = newGame(fleet, matchSeed)
  let illegalMoves = 0
  let rockShots = 0
  const done = (hung: boolean): SimResult => ({
    winner: state.winner,
    rounds: state.round,
    illegalMoves,
    rockShots,
    rocks: rocks.length,
    largestCluster: largestCluster(rocks),
    hung,
    match: state.match,
  })
  for (let step = 0; step < MAX_STEPS; step++) {
    if (state.phase === 'over') return done(false)
    const playerTurn = state.phase === 'player-turn'
    const target = playerTurn ? state.ai : state.player
    const shot = chooseShot(viewOf(target), playerTurn ? first : second, rng)
    if (isRock(target.rocks, shot)) rockShots++
    const result = playerTurn ? playerFire(state, shot) : aiFire(state, shot)
    if (!result.ok) {
      illegalMoves++
      break
    }
    state = result.state
  }
  return done(state.phase !== 'over')
}
