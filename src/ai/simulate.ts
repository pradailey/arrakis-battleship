import type { GameState } from '../game'
import { aiFire, createRng, newGame, playerFire, randomFleet, viewOf } from '../game'
import type { Difficulty } from './ai'
import { chooseShot } from './ai'

export type SimResult = {
  winner: GameState['winner']
  rounds: number
  illegalMoves: number
  hung: boolean
}

/** Upper bound on shots: each side can only fire at 100 cells. */
const MAX_STEPS = 400

export function simulateGame(
  seed: number,
  first: Difficulty = 'hard',
  second: Difficulty = 'easy',
): SimResult {
  const rng = createRng(seed)
  const fleet = randomFleet(rng)
  let state = newGame(fleet, rng.int(2 ** 31))
  let illegalMoves = 0
  for (let step = 0; step < MAX_STEPS; step++) {
    if (state.phase === 'over') {
      return { winner: state.winner, rounds: state.round, illegalMoves, hung: false }
    }
    const playerTurn = state.phase === 'player-turn'
    const target = playerTurn ? state.ai : state.player
    const shot = chooseShot(viewOf(target), playerTurn ? first : second, rng)
    const result = playerTurn ? playerFire(state, shot) : aiFire(state, shot)
    if (!result.ok) {
      illegalMoves++
      break
    }
    state = result.state
  }
  return { winner: state.winner, rounds: state.round, illegalMoves, hung: state.phase !== 'over' }
}
