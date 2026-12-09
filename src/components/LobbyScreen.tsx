import type { ClipboardEvent, FormEvent } from 'react'
import { useEffect, useId, useState } from 'react'
import type { MultiplayerStats } from '../hooks/mpStatsStore'
import { multiplayerAccuracy } from '../hooks/mpStatsStore'
import { buildShareLink, normalizeRoomCode, validateRoomCode } from '../mp/roomCode'
import type { RoomState } from '../mp/roomClient'
import { SoundButton } from './SoundButton'
import './LobbyScreen.css'

export type LobbyMode = 'choice' | 'create' | 'join'

type Props = {
  mode: LobbyMode
  room: RoomState
  initialCode?: string
  mpStats: MultiplayerStats
  onModeChange: (mode: LobbyMode) => void
  onCreateMatch: () => void
  onJoinMatch: (code: string) => void
  onCancel: () => void
  onBack: () => void
}

async function copyText(text: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
    try {
      await navigator.clipboard.writeText(text)
      return true
    } catch {
      return false
    }
  }
  return false
}

export function LobbyScreen({
  mode,
  room,
  initialCode = '',
  mpStats,
  onModeChange,
  onCreateMatch,
  onJoinMatch,
  onCancel,
  onBack,
}: Props) {
  const [codeInput, setCodeInput] = useState(() => normalizeRoomCode(initialCode))
  const [localError, setLocalError] = useState<string | null>(null)
  const [copiedWhat, setCopiedWhat] = useState<'code' | 'link' | null>(null)
  const [liveStatus, setLiveStatus] = useState('')
  const codeInputId = useId()
  const codeHintId = useId()
  const codeErrorId = useId()

  useEffect(() => {
    if (!copiedWhat) return
    const id = setTimeout(() => setCopiedWhat(null), 2000)
    return () => clearTimeout(id)
  }, [copiedWhat])

  const effectiveLiveStatus = liveStatus || room.announcement || ''

  const mpPlayed = mpStats.wins + mpStats.losses + mpStats.draws
  const displayError = localError ?? room.errorMessage
  const isWaiting = mode === 'create' && (room.stage === 'waiting' || room.stage === 'connecting')
  const isJoining = mode === 'join' && room.stage === 'connecting'

  const handleCodeChange = (raw: string) => {
    setCodeInput(normalizeRoomCode(raw))
    if (localError) setLocalError(null)
  }

  const handleCodePaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData?.getData('text') ?? ''
    if (!pasted) return
    e.preventDefault()
    setCodeInput(normalizeRoomCode(pasted))
    if (localError) setLocalError(null)
  }

  const handleJoinSubmit = (e: FormEvent) => {
    e.preventDefault()
    const check = validateRoomCode(codeInput)
    if (!check.ok) {
      setLocalError(check.error)
      return
    }
    setLocalError(null)
    onJoinMatch(check.code)
  }

  const handleCopyCode = async () => {
    if (!room.roomCode) return
    await copyText(room.roomCode)
    setCopiedWhat('code')
    setLiveStatus(`Room code ${room.roomCode} copied.`)
  }

  const handleCopyLink = async () => {
    if (!room.roomCode) return
    const origin = typeof window !== 'undefined' ? window.location.origin : ''
    const pathname = typeof window !== 'undefined' ? window.location.pathname : '/'
    const link = buildShareLink(origin, pathname, room.roomCode)
    await copyText(link)
    setCopiedWhat('link')
    setLiveStatus('Share link copied.')
  }

  return (
    <div className="screen lobby">
      <header className="screen__header">
        <SoundButton
          sound="back"
          className="btn btn--small"
          onClick={() => {
            if (isWaiting) {
              onCancel()
            } else if (mode !== 'choice') {
              setLocalError(null)
              onModeChange('choice')
            } else {
              onBack()
            }
          }}
        >
          Back
        </SoundButton>
        <h2>
          {mode === 'create' ? 'Create Match' : mode === 'join' ? 'Join Match' : 'Play a Friend'}
        </h2>
      </header>

      <div className="lobby__body">
        {mode === 'choice' && (
          <section className="panel lobby__card" aria-label="Multiplayer options">
            <p className="lobby__intro">
              Create a private room and share the code or link, or enter a friend&apos;s code to
              join their match.
            </p>
            <div className="lobby__actions">
              <SoundButton
                sound="confirm"
                className="btn btn--primary"
                onClick={() => {
                  setLocalError(null)
                  onModeChange('create')
                  onCreateMatch()
                }}
              >
                Create Match
              </SoundButton>
              <SoundButton
                className="btn"
                onClick={() => {
                  setLocalError(null)
                  onModeChange('join')
                }}
              >
                Join Match
              </SoundButton>
            </div>
            {mpPlayed > 0 && (
              <p className="lobby__stats" data-testid="mp-stats">
                Multiplayer record: {mpStats.wins}W – {mpStats.losses}L
                {mpStats.draws > 0 ? ` – ${mpStats.draws}D` : ''} · {multiplayerAccuracy(mpStats)}%
                accuracy
              </p>
            )}
          </section>
        )}

        {mode === 'create' && (
          <section className="panel lobby__card lobby__waiting" aria-label="Waiting for opponent">
            {room.stage === 'error' ? (
              <>
                <p className="lobby__error" role="alert">
                  {displayError ?? 'Could not create room.'}
                </p>
                <div className="lobby__actions">
                  <SoundButton sound="confirm" className="btn btn--primary" onClick={onCreateMatch}>
                    Try Again
                  </SoundButton>
                  <SoundButton sound="back" className="btn" onClick={onCancel}>
                    Cancel
                  </SoundButton>
                </div>
              </>
            ) : (
              <>
                <p className="lobby__label">Room Code</p>
                <p
                  className="lobby__code"
                  data-testid="room-code"
                  aria-label={
                    room.roomCode
                      ? `Room code ${room.roomCode.split('').join(' ')}`
                      : 'Creating room code'
                  }
                >
                  {room.roomCode ?? '······'}
                </p>
                <div className="lobby__copy-row">
                  <SoundButton
                    className="btn btn--small"
                    aria-disabled={!room.roomCode || undefined}
                    onClick={() => {
                      if (room.roomCode) void handleCopyCode()
                    }}
                  >
                    {copiedWhat === 'code' ? 'Code Copied' : 'Copy Code'}
                  </SoundButton>
                  <SoundButton
                    className="btn btn--small"
                    aria-disabled={!room.roomCode || undefined}
                    onClick={() => {
                      if (room.roomCode) void handleCopyLink()
                    }}
                  >
                    {copiedWhat === 'link' ? 'Link Copied' : 'Copy Link'}
                  </SoundButton>
                </div>
                <p className="lobby__status" data-testid="lobby-waiting-status">
                  {room.stage === 'connecting' ? 'Creating room…' : 'Waiting for opponent.'}
                </p>
                <div className="lobby__actions">
                  <SoundButton sound="back" className="btn" onClick={onCancel}>
                    Cancel
                  </SoundButton>
                </div>
              </>
            )}
          </section>
        )}

        {mode === 'join' && (
          <section className="panel lobby__card" aria-label="Join a match">
            <form className="lobby__form" onSubmit={handleJoinSubmit} noValidate>
              <label htmlFor={codeInputId} className="lobby__label">
                Room code
              </label>
              <input
                id={codeInputId}
                type="text"
                className="lobby__input"
                value={codeInput}
                onChange={(e) => handleCodeChange(e.target.value)}
                onPaste={handleCodePaste}
                placeholder="K7M9PQ"
                autoComplete="off"
                autoCorrect="off"
                autoCapitalize="characters"
                spellCheck={false}
                maxLength={8}
                aria-invalid={displayError ? 'true' : undefined}
                aria-describedby={displayError ? `${codeHintId} ${codeErrorId}` : codeHintId}
                disabled={isJoining}
              />
              <p id={codeHintId} className="lobby__hint">
                Enter the 5–6 character room code from your friend. Spaces are trimmed
                automatically.
              </p>
              {displayError && (
                <p id={codeErrorId} className="lobby__error" role="alert">
                  {displayError}
                </p>
              )}
              <div className="lobby__actions">
                <SoundButton
                  type="submit"
                  sound="confirm"
                  className="btn btn--primary"
                  aria-disabled={isJoining || undefined}
                >
                  {isJoining ? 'Joining…' : 'Join Match'}
                </SoundButton>
                <SoundButton
                  sound="back"
                  className="btn"
                  onClick={() => {
                    setLocalError(null)
                    onModeChange('choice')
                  }}
                >
                  Cancel
                </SoundButton>
              </div>
            </form>
          </section>
        )}
      </div>

      <p className="sr-only" role="status" aria-live="polite" aria-atomic="true">
        {effectiveLiveStatus}
      </p>
    </div>
  )
}
