import { useCallback, useEffect, useRef, useState } from 'react'
import type { SoundId } from '../audio'
import { audio } from '../audio'
import type { Coord, PowerTarget } from '../game'
import type { QueueSound } from '../game/shotQueue'
import { LocalMatchSession } from '../mp/localSession'
import {
  isSessionInputLocked,
  specialReadyForSession,
  toQueueableEvents,
} from '../mp/sessionAdapters'
import type { MatchSession, MatchSessionState } from '../shared/session'
import { useShotQueue } from './useShotQueue'

function playQueueSound(sound: QueueSound) {
  const id: SoundId = sound
  audio.play(id)
}

export type RematchStatus = 'idle' | 'requested-by-me' | 'requested-by-opponent'

/**
 * React hook driving any `MatchSession` (local AI or networked multiplayer) through the shared
 * F6 animation queue (`useShotQueue`).
 */
export function useMatchSession(session: MatchSession) {
  const [state, setState] = useState<MatchSessionState>(() => session.getState())
  const [rematchStatus, setRematchStatus] = useState<RematchStatus>('idle')
  const [actionError, setActionError] = useState<string | null>(null)
  const [liveAnnouncement, setLiveAnnouncement] = useState<string>('')
  const stateRef = useRef(state)
  const { queue, busy, reducedMotion, enqueue, isBusy } = useShotQueue(playQueueSound)

  useEffect(() => {
    stateRef.current = session.getState()

    const unsub = session.subscribe((event) => {
      switch (event.type) {
        case 'state-change':
          stateRef.current = event.state
          setState(event.state)
          break
        case 'battle-events': {
          const notice = specialReadyForSession(stateRef.current, event.state, event.events)
          stateRef.current = event.state
          setState(event.state)
          setActionError(null)
          const queueable = toQueueableEvents(event.events)
          if (queueable.length > 0 || notice) enqueue(queueable, notice)
          break
        }
        case 'game-over':
          stateRef.current = event.state
          setState(event.state)
          break
        case 'action-rejected':
          audio.play('error')
          setActionError(event.message)
          break
        case 'opponent-presence':
          setLiveAnnouncement(event.connected ? 'Opponent reconnected' : 'Opponent disconnected')
          break
        case 'rematch-requested':
          setRematchStatus((prev) =>
            event.by === 'player'
              ? 'requested-by-me'
              : prev === 'requested-by-me'
                ? 'requested-by-me'
                : 'requested-by-opponent',
          )
          if (event.by === 'ai') {
            setLiveAnnouncement('Opponent requested a rematch')
          }
          break
        case 'rematch-started':
          setRematchStatus('idle')
          break
        case 'connection-change':
          if (event.status === 'disconnected') {
            setLiveAnnouncement('Connection lost')
          } else if (event.status === 'reconnecting') {
            setLiveAnnouncement('Reconnecting to server')
          }
          break
      }
    })

    return () => {
      unsub()
    }
  }, [session, enqueue])

  // For LocalMatchSession, schedule the AI's reply once the player's shot animation finishes.
  useEffect(() => {
    if (!(session instanceof LocalMatchSession)) return
    if (state.phase === 'opponent-turn' && !busy) {
      session.scheduleAiTurn(reducedMotion)
    } else {
      session.cancelAiTurn()
    }
    return () => {
      session.cancelAiTurn()
    }
  }, [session, state.phase, busy, reducedMotion])

  const fire = useCallback(
    (coord: Coord): boolean => {
      const current = stateRef.current
      if (current.phase !== 'player-turn' || isBusy()) return false
      session.fire(coord)
      return true
    },
    [session, isBusy],
  )

  const firePower = useCallback(
    (target: PowerTarget): boolean => {
      const current = stateRef.current
      if (current.phase !== 'player-turn' || isBusy()) return false
      session.firePower(target)
      return true
    },
    [session, isBusy],
  )

  const requestRematch = useCallback(() => {
    setRematchStatus('requested-by-me')
    session.requestRematch()
  }, [session])

  const leave = useCallback(() => {
    session.leave()
  }, [session])

  return {
    state,
    fire,
    firePower,
    requestRematch,
    leave,
    rematchStatus,
    actionError,
    liveAnnouncement,
    queue,
    busy,
    inputLocked: isSessionInputLocked(queue, state.phase),
    reducedMotion,
  }
}
