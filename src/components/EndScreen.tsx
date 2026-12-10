import type { KeyboardEvent } from 'react'
import { useEffect, useId, useRef, useState } from 'react'
import type { EndMessage, EndResult, MpEndMessage } from '../content/endMessages'
import { mpEndMessage, pickEndMessage } from '../content/endMessages'
import type { MatchRecord, Winner } from '../game'
import { cellsOf, coordLabel, matchStats } from '../game'
import { fleetLabels } from '../game/faction'
import { loadLastEndHeadline, saveLastEndHeadline } from '../hooks/endMessageStore'
import { browserStorage } from '../hooks/settingsStore'
import type { RematchStatus } from '../hooks/useMatchSession'
import type { GameOverReason, RoomClosedReason } from '../shared/protocol'
import type { ConnectionStatus } from '../shared/session'
import { CarvedLine, CarvedText } from './CarvedText'
import './EndScreen.css'
import { EndScene } from './EndScene'
import { SoundButton } from './SoundButton'

type Props = {
  winner: Winner
  record: MatchRecord
  /** The last battle-log line, shown under the headline. */
  finalLine?: string
  /** Why a multiplayer match ended; forfeits and an opponent leaving get their own copy. */
  reason?: GameOverReason | null
  isMultiplayer?: boolean
  rematchStatus?: RematchStatus
  /** Multiplayer only: a rematch needs the opponent still in the room and our own link up. */
  opponentConnected?: boolean
  connection?: ConnectionStatus
  roomClosedReason?: RoomClosedReason | null
  onRematch?: () => void
  onLeave?: () => void
  onPlayAgain: () => void
  onMenu: () => void
}

const FOCUSABLE = 'button, [href], summary, [tabindex]:not([tabindex="-1"])'
const RESULT_WORD: Record<EndResult, string> = { win: 'Victory', lose: 'Defeat', draw: 'Draw' }

/** Fallback for when localStorage is blocked, so repeats are still avoided during a visit. */
let lastHeadlineThisVisit: string | null = null

const resultOf = (winner: Winner): EndResult =>
  winner === 'player' ? 'win' : winner === 'ai' ? 'lose' : 'draw'

export function EndScreen({
  winner,
  record,
  finalLine,
  reason,
  isMultiplayer = false,
  rematchStatus = 'idle',
  opponentConnected = true,
  connection = 'connected',
  roomClosedReason = null,
  onRematch,
  onLeave,
  onPlayAgain,
  onMenu,
}: Props) {
  const result = resultOf(winner)
  const [message] = useState<EndMessage | MpEndMessage>(
    () =>
      (isMultiplayer ? mpEndMessage(reason, result) : null) ??
      pickEndMessage(record.factions.player, result, Math.random, {
        previous: loadLastEndHeadline(browserStorage()) ?? lastHeadlineThisVisit,
      }),
  )
  const ending = 'ending' in message ? message.ending : undefined
  const [announcement, setAnnouncement] = useState('')
  const headlineRef = useRef<HTMLElement>(null)
  const panelRef = useRef<HTMLDivElement>(null)
  const headlineId = useId()
  const sublineId = useId()
  const rematchNoteId = useId()
  const stats = matchStats(record)
  const labels = fleetLabels(record.factions.player)
  const word = RESULT_WORD[result]

  const rematchBlocked =
    reason === 'opponent-left' || roomClosedReason === 'opponent-left'
      ? 'Your opponent has left the room, so a rematch is not possible.'
      : roomClosedReason === 'expired'
        ? 'This room has expired, so a rematch is not possible.'
        : roomClosedReason === 'opponent-disconnected'
          ? 'Your opponent disconnected, so a rematch is not possible.'
          : connection !== 'connected'
            ? 'The connection to the room dropped. Rematch opens if it comes back.'
            : !opponentConnected
              ? 'Your opponent is offline. Rematch opens if they reconnect.'
              : null
  const rematchNote =
    rematchBlocked ??
    (rematchStatus === 'requested-by-me'
      ? 'Rematch requested. It starts when your opponent accepts.'
      : rematchStatus === 'requested-by-opponent'
        ? 'Your opponent wants a rematch.'
        : null)
  const rematchInactive = rematchBlocked !== null || rematchStatus === 'requested-by-me'

  useEffect(() => {
    // Fixed multiplayer headlines are not in the faction pools, so they do not count as a repeat.
    if (ending) return
    lastHeadlineThisVisit = message.headline
    saveLastEndHeadline(browserStorage(), message.headline)
  }, [ending, message.headline])

  useEffect(() => {
    headlineRef.current?.focus({ preventScroll: true })
    // Filled after mount so screen readers see a change in an existing live region.
    const id = setTimeout(
      () => setAnnouncement(`${word}. ${message.headline}. ${message.subline}`),
      150,
    )
    return () => clearTimeout(id)
  }, [word, message])

  const trapTab = (e: KeyboardEvent) => {
    if (e.key !== 'Tab') return
    const items = [...(panelRef.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])]
    const first = items[0]
    const last = items.at(-1)
    if (!first || !last) return
    const active = document.activeElement
    if (e.shiftKey && (active === first || active === headlineRef.current)) {
      e.preventDefault()
      last.focus()
    } else if (!e.shiftKey && active === last) {
      e.preventDefault()
      first.focus()
    }
  }

  return (
    <div
      className={`endscreen endscreen--${result}`}
      data-result={result}
      data-reason={reason ?? undefined}
      data-ending={ending}
      role="dialog"
      aria-modal="true"
      aria-labelledby={headlineId}
      aria-describedby={sublineId}
    >
      <EndScene result={result} />
      <div ref={panelRef} className="endscreen__panel" onKeyDown={trapTab}>
        <p className="endscreen__kicker">
          <span className="endscreen__result">{word}</span>
          <span aria-hidden="true"> · </span>
          <span>{labels.player}</span>
        </p>
        <CarvedText
          as="h2"
          id={headlineId}
          ref={headlineRef}
          tabIndex={-1}
          className="endscreen__headline"
        >
          <CarvedLine>{message.headline}</CarvedLine>
        </CarvedText>
        <p id={sublineId} className="endscreen__subline">
          {message.subline}
        </p>
        {/* The last log line reports the game-over event, which contradicts a forfeit ending. */}
        {finalLine && !ending && <p className="endscreen__final">{finalLine}</p>}
        <dl className="endscreen__stats" aria-label="Match stats">
          <div className="endscreen__stat">
            <dt>Shots</dt>
            <dd>{stats.shots}</dd>
          </div>
          <div className="endscreen__stat">
            <dt>Accuracy</dt>
            <dd>{stats.accuracy}%</dd>
          </div>
          <div className="endscreen__stat">
            <dt>Ships lost</dt>
            <dd>
              {stats.shipsLost}
              <small> of {stats.fleetSize}</small>
            </dd>
          </div>
          <div className="endscreen__stat">
            <dt>Turns</dt>
            <dd>{stats.turns}</dd>
          </div>
        </dl>
        <p className="endscreen__note">
          {stats.hits} hits, {stats.misses} misses (boulder shots count as misses). Enemy ships
          sunk: {stats.enemyShipsSunk} of {stats.enemyFleetSize}. {labels.ai}.
        </p>
        <div className="endscreen__actions">
          {isMultiplayer ? (
            <>
              <SoundButton
                sound="confirm"
                className={rematchBlocked ? 'btn' : 'btn btn--primary'}
                aria-disabled={rematchInactive || undefined}
                aria-describedby={rematchNote ? rematchNoteId : undefined}
                onClick={() => {
                  if (!rematchInactive) onRematch?.()
                }}
              >
                {rematchBlocked
                  ? 'Rematch'
                  : rematchStatus === 'requested-by-me'
                    ? 'Waiting for opponent…'
                    : rematchStatus === 'requested-by-opponent'
                      ? 'Accept Rematch'
                      : 'Rematch'}
              </SoundButton>
              <SoundButton
                sound="back"
                className={rematchBlocked ? 'btn btn--primary' : 'btn'}
                onClick={onLeave ?? onMenu}
              >
                Leave
              </SoundButton>
            </>
          ) : (
            <>
              <SoundButton sound="confirm" className="btn btn--primary" onClick={onPlayAgain}>
                Play again
              </SoundButton>
              <SoundButton sound="back" className="btn" onClick={onMenu}>
                Main menu
              </SoundButton>
            </>
          )}
        </div>
        {isMultiplayer && rematchNote && (
          <p id={rematchNoteId} className="endscreen__rematch-note">
            {rematchNote}
          </p>
        )}
        <details className="endscreen__reveal">
          <summary>Enemy fleet positions</summary>
          <ul>
            {record.fleets.ai.map((s) => (
              <li key={s.id}>
                {s.name}: {cellsOf(s).map(coordLabel).join(' ')}
              </li>
            ))}
          </ul>
        </details>
      </div>
      <p className="sr-only" role="status" aria-live="assertive" aria-atomic="true">
        {announcement}
      </p>
    </div>
  )
}
