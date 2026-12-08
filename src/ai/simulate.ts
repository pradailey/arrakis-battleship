import type { GameState } from '../game'
import type { FactionId } from '../game/faction'
import {
  createRng,
  FLEET,
  isRock,
  largestCluster,
  newGame,
  playMove,
  powerMove,
  randomFleet,
  rocksForSeed,
  shotMove,
} from '../game'
import type { Difficulty } from './ai'
import { chooseAiMove } from './powers'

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

/**
 * Plays one AI-vs-AI match. `first` plays the 'player' side (moving first) with `playerFaction`;
 * `second` plays the 'ai' side with the other faction. Both use their special as the AI would.
 */
export function simulateGame(
  seed: number,
  first: Difficulty = 'hard',
  second: Difficulty = 'easy',
  playerFaction: FactionId = 'fremen',
): SimResult {
  const rng = createRng(seed)
  const matchSeed = rng.int(2 ** 31)
  const rocks = rocksForSeed(matchSeed)
  const fleet = randomFleet(rng, FLEET, rocks)
  let state = newGame(fleet, matchSeed, { playerFaction })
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
    const side = state.phase === 'player-turn' ? 'player' : 'ai'
    const target = side === 'player' ? state.ai : state.player
    const move = chooseAiMove(state, side, side === 'player' ? first : second, rng)
    if (move.kind === 'shot' && isRock(target.rocks, move.coord)) rockShots++
    const result = playMove(
      state,
      side,
      move.kind === 'shot' ? shotMove(move.coord) : powerMove(move.target),
    )
    if (!result.ok) {
      illegalMoves++
      break
    }
    state = result.state
  }
  return done(state.phase !== 'over')
}
