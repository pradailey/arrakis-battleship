import { useCallback, useEffect, useRef, useState } from 'react'
import type { Difficulty } from '../ai'
import { chooseShot } from '../ai'
import type { SoundId } from '../audio'
import { audio } from '../audio'
import type { Coord, GameState, PlacedShip } from '../game'
import { aiFire, createRng, newGame, playerFire, randomSeed, viewOf } from '../game'
import type { FactionId } from '../game/faction'
import type { QueueSound } from '../game/shotQueue'
import { isInputLocked } from '../game/shotQueue'
import { useShotQueue } from './useShotQueue'

/** Short pause after the player's shot animation settles before the AI fires back. */
export const AI_DELAY_MS = 220
const REDUCED_AI_DELAY_MS = 100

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

  const fire = useCallback(
    (coord: Coord): boolean => {
      const current = stateRef.current
      if (current.phase !== 'player-turn' || isBusy()) return false
      const res = playerFire(current, coord)
      if (!res.ok) {
        audio.play('error')
        return false
      }
      setState(res.state)
      enqueue(res.events)
      return true
    },
    [enqueue, isBusy, setState],
  )

  // The AI waits until the player's shot animation finishes so projectiles never overlap.
  useEffect(() => {
    if (state.phase !== 'ai-turn' || busy) return
    const delay = reducedMotion ? REDUCED_AI_DELAY_MS : AI_DELAY_MS
    const id = setTimeout(() => {
      const current = stateRef.current
      if (current.phase !== 'ai-turn' || isBusy()) return
      const shot = chooseShot(viewOf(current.player), difficulty, aiRng.current)
      const res = aiFire(current, shot)
      if (!res.ok) throw new Error(`AI made an illegal move: ${res.reason}`)
      setState(res.state)
      enqueue(res.events)
    }, delay)
    return () => clearTimeout(id)
  }, [state.phase, busy, reducedMotion, difficulty, enqueue, isBusy, setState])

  return {
    state,
    fire,
    queue,
    busy,
    inputLocked: isInputLocked(queue, state.phase),
    reducedMotion,
  }
}
