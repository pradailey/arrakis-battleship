import type { FactionId } from '../game/faction'
import { useCallback, useEffect, useRef, useState } from 'react'
import type { Difficulty } from '../ai'
import { chooseShot } from '../ai'
import type { SoundId } from '../audio'
import { audio } from '../audio'
import type { Coord, GameEvent, GameState, PlacedShip } from '../game'
import { aiFire, createRng, newGame, playerFire, randomSeed, viewOf } from '../game'

export const AI_DELAY_MS = 850
const RESULT_DELAY_MS = 420

function soundsFor(events: readonly GameEvent[]): [SoundId, number][] {
  const out: [SoundId, number][] = []
  let t = 0
  for (const e of events) {
    if (e.type === 'shot') {
      out.push(['launch', t])
      t += RESULT_DELAY_MS
      const sound = { miss: 'miss', rock: 'miss', hit: 'hit', sunk: 'sink' } as const
      out.push([sound[e.result], t])
    } else if (e.type === 'worm-warning') {
      t += 500
      out.push(['wormWarning', t])
    } else if (e.type === 'worm-strike') {
      t += 500
      out.push(['wormAttack', t])
      t += 600
    } else {
      t += 700
      out.push([e.winner === 'player' ? 'win' : 'lose', t])
    }
  }
  return out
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
  const timers = useRef(new Set<ReturnType<typeof setTimeout>>())

  const setState = useCallback((next: GameState) => {
    stateRef.current = next
    setStateRaw(next)
  }, [])

  const schedule = useCallback((fn: () => void, ms: number) => {
    const id = setTimeout(() => {
      timers.current.delete(id)
      fn()
    }, ms)
    timers.current.add(id)
  }, [])

  const playEvents = useCallback(
    (events: readonly GameEvent[]) => {
      for (const [sound, delay] of soundsFor(events)) {
        if (delay === 0) audio.play(sound)
        else schedule(() => audio.play(sound), delay)
      }
    },
    [schedule],
  )

  useEffect(() => {
    const pending = timers.current
    return () => {
      pending.forEach(clearTimeout)
      pending.clear()
    }
  }, [])

  const fire = useCallback(
    (coord: Coord): boolean => {
      const current = stateRef.current
      if (current.phase !== 'player-turn') return false
      const res = playerFire(current, coord)
      if (!res.ok) {
        audio.play('error')
        return false
      }
      setState(res.state)
      playEvents(res.events)
      return true
    },
    [playEvents, setState],
  )

  useEffect(() => {
    if (state.phase !== 'ai-turn') return
    const id = setTimeout(() => {
      const current = stateRef.current
      if (current.phase !== 'ai-turn') return
      const shot = chooseShot(viewOf(current.player), difficulty, aiRng.current)
      const res = aiFire(current, shot)
      if (!res.ok) throw new Error(`AI made an illegal move: ${res.reason}`)
      setState(res.state)
      playEvents(res.events)
    }, AI_DELAY_MS)
    return () => clearTimeout(id)
  }, [state, difficulty, playEvents, setState])

  return { state, fire }
}
