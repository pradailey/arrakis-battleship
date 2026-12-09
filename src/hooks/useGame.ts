import { useCallback, useEffect, useRef, useState } from 'react'
import type { Difficulty } from '../ai'
import { chooseAiMove } from '../ai'
import type { SoundId } from '../audio'
import { audio } from '../audio'
import type { Coord, GameState, PlacedShip, PowerTarget, StepResult } from '../game'
import {
  createRng,
  newGame,
  playerFire,
  playerPower,
  playMove,
  powerMove,
  randomSeed,
  shotMove,
} from '../game'
import type { FactionId } from '../game/faction'
import type { QueueSound } from '../game/shotQueue'
import { isInputLocked, specialReadyForMove } from '../game/shotQueue'
import { useShotQueue } from './useShotQueue'

/** Short pause after the player's shot animation settles before the AI fires back. */
export const AI_DELAY_MS = 160
const REDUCED_AI_DELAY_MS = 80

function playQueueSound(sound: QueueSound) {
  const id: SoundId = sound
  audio.play(id)
}

export function useGame(
  playerShips: readonly PlacedShip[],
  difficulty: Difficulty,
  matchSeed: number,
  playerFaction?: FactionId,
) {
  const [state, setStateRaw] = useState<GameState>(() =>
    newGame(playerShips, matchSeed, { playerFaction }),
  )
  // The ref is the source of truth between renders so rapid clicks can't fire twice.
  const stateRef = useRef(state)
  const aiRng = useRef(createRng(randomSeed()))

  const { queue, busy, reducedMotion, enqueue, isBusy } = useShotQueue(playQueueSound)

  const setState = useCallback((next: GameState) => {
    stateRef.current = next
    setStateRaw(next)
  }, [])

  // The ref check makes a second click (or a double-tapped Confirm) a no-op once the turn is spent.
  const play = useCallback(
    (move: (current: GameState) => StepResult): boolean => {
      const current = stateRef.current
      if (current.phase !== 'player-turn' || isBusy()) return false
      const res = move(current)
      if (!res.ok) {
        audio.play('error')
        return false
      }
      setState(res.state)
      enqueue(res.events, specialReadyForMove(current, res.state, res.events))
      return true
    },
    [enqueue, isBusy, setState],
  )

  const fire = useCallback((coord: Coord) => play((s) => playerFire(s, coord)), [play])
  const firePower = useCallback(
    (target: PowerTarget) => play((s) => playerPower(s, target)),
    [play],
  )

  // The AI waits until the player's shot animation finishes so projectiles never overlap.
  useEffect(() => {
    if (state.phase !== 'ai-turn' || busy) return
    const delay = reducedMotion ? REDUCED_AI_DELAY_MS : AI_DELAY_MS
    const id = setTimeout(() => {
      const current = stateRef.current
      if (current.phase !== 'ai-turn' || isBusy()) return
      const move = chooseAiMove(current, 'ai', difficulty, aiRng.current)
      const res = playMove(
        current,
        'ai',
        move.kind === 'shot' ? shotMove(move.coord) : powerMove(move.target),
      )
      if (!res.ok) throw new Error(`AI made an illegal move: ${res.reason}`)
      setState(res.state)
      enqueue(res.events)
    }, delay)
    return () => clearTimeout(id)
  }, [state.phase, busy, reducedMotion, difficulty, enqueue, isBusy, setState])

  return {
    state,
    fire,
    firePower,
    queue,
    busy,
    inputLocked: isInputLocked(queue, state.phase),
    reducedMotion,
  }
}
