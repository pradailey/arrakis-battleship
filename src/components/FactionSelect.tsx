import type { CSSProperties, KeyboardEvent } from 'react'
import { useRef, useState } from 'react'
import { audio } from '../audio'
import type { FactionId } from '../game/faction'
import { FACTION_INFO, FACTIONS, fleetLabels, oppositeFaction } from '../game/faction'
import type { FactionStats } from '../hooks/statsStore'
import type { Seat, SeatFactionsPartial } from '../shared/protocol'
import { factionCssVars } from '../theme'
import { FactionWeapons } from './FactionWeapons'
import { HowToPlay } from './HowToPlay'
import { SoundButton } from './SoundButton'
import './FactionSelect.css'

export type FactionSelectMultiplayer = {
  readonly seat: Seat
  readonly factions: SeatFactionsPartial
  readonly errorMessage?: string | null
}

type Props = {
  selected: FactionId
  stats: FactionStats
  multiplayer?: FactionSelectMultiplayer
  onSelect: (faction: FactionId) => void
  onBack: () => void
  onContinue: (faction: FactionId) => void
}

function FremenCrest() {
  return (
    <svg
      className="faction-card__crest"
      viewBox="0 0 80 80"
      width="76"
      height="76"
      aria-hidden="true"
    >
      <circle cx="40" cy="40" r="35" fill="#2c1b14" stroke="#d8a864" strokeWidth="2.5" />
      <circle cx="40" cy="40" r="28" fill="none" stroke="#6bb6ff" strokeWidth="1.5" opacity="0.7" />
      <path
        d="M14 52 C26 39, 44 39, 66 52 L66 56 C48 64, 32 64, 14 56 Z"
        fill="#d8a864"
        opacity="0.9"
      />
      <path
        d="M18 46 C30 35, 48 37, 62 47"
        fill="none"
        stroke="#ffd896"
        strokeWidth="2.2"
        strokeLinecap="round"
      />
      <path
        d="M40 16 C47 25, 49 32, 40 39 C31 32, 33 25, 40 16 Z"
        fill="#2d7dd2"
        stroke="#a8d8ff"
        strokeWidth="1.6"
      />
      <circle cx="40" cy="29" r="3" fill="#e6f4ff" />
    </svg>
  )
}

function HarkonnenCrest() {
  return (
    <svg
      className="faction-card__crest"
      viewBox="0 0 80 80"
      width="76"
      height="76"
      aria-hidden="true"
    >
      <polygon
        points="40,5 68,20 74,48 56,74 24,74 6,48 12,20"
        fill="#1a1d22"
        stroke="#707884"
        strokeWidth="2.5"
      />
      <polygon
        points="40,14 60,26 64,46 50,64 30,64 16,46 20,26"
        fill="#282d35"
        stroke="#c94444"
        strokeWidth="1.8"
      />
      <polygon points="40,18 48,34 40,30 32,34" fill="#d94c4c" />
      <polygon points="22,42 36,42 30,52 18,48" fill="#5c6470" />
      <polygon points="58,42 44,42 50,52 62,48" fill="#5c6470" />
      <polygon points="40,33 50,45 40,60 30,45" fill="#9e2424" stroke="#f0a0a0" strokeWidth="1.4" />
    </svg>
  )
}

export function FactionSelect({
  selected,
  stats,
  multiplayer,
  onSelect,
  onBack,
  onContinue,
}: Props) {
  const [showHelp, setShowHelp] = useState(false)
  const cardRefs = useRef<Partial<Record<FactionId, HTMLButtonElement | null>>>({})
  const hostPicked = multiplayer?.factions.host ?? null
  const guestPicked = multiplayer?.factions.guest ?? null
  const isGuest = multiplayer?.seat === 'guest'
  const isHost = multiplayer?.seat === 'host'
  const waitingForHost = isGuest && hostPicked === null
  const waitingForGuest = isHost && hostPicked !== null && guestPicked === null
  const takenFaction: FactionId | null = isGuest ? hostPicked : null
  const effectiveSelected: FactionId =
    takenFaction !== null
      ? oppositeFaction(takenFaction)
      : isHost && hostPicked
        ? hostPicked
        : selected
  const labels = fleetLabels(effectiveSelected)
  const canContinue = !waitingForHost && !waitingForGuest

  const choose = (faction: FactionId) => {
    if (waitingForHost || waitingForGuest || takenFaction === faction) return
    audio.play('click')
    onSelect(faction)
  }

  const handleCardKeyDown = (e: KeyboardEvent<HTMLButtonElement>, current: FactionId) => {
    if (
      e.key === 'ArrowRight' ||
      e.key === 'ArrowDown' ||
      e.key === 'ArrowLeft' ||
      e.key === 'ArrowUp'
    ) {
      e.preventDefault()
      if (waitingForHost || waitingForGuest || takenFaction !== null) return
      const idx = FACTIONS.indexOf(current)
      const delta = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1
      const next = FACTIONS[(idx + delta + FACTIONS.length) % FACTIONS.length] ?? 'fremen'
      choose(next)
      cardRefs.current[next]?.focus()
      return
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      if (!canContinue) return
      audio.play('confirm')
      onContinue(effectiveSelected)
    }
  }

  return (
    <div
      className="screen faction-select"
      data-faction={effectiveSelected}
      style={factionCssVars(effectiveSelected) as CSSProperties}
    >
      <header className="screen__header">
        <SoundButton sound="back" className="btn btn--small" onClick={onBack}>
          {multiplayer ? 'Leave' : 'Back'}
        </SoundButton>
        <h2>Choose your faction</h2>
        <SoundButton
          className="btn btn--small faction-select__help"
          onClick={() => setShowHelp(true)}
        >
          How to Play
        </SoundButton>
      </header>

      <div className="faction-select__body">
        {multiplayer && (
          <p className="panel faction-select__mp-status" role="status" aria-live="polite">
            {waitingForHost
              ? 'Waiting for host to pick a faction…'
              : waitingForGuest
                ? `You chose ${FACTION_INFO[hostPicked!].name}. Waiting for opponent…`
                : isGuest && hostPicked
                  ? `Host chose ${FACTION_INFO[hostPicked].name}. Confirm ${FACTION_INFO[effectiveSelected].name} to continue.`
                  : 'You are the host. Choose your faction first.'}
          </p>
        )}
        {multiplayer?.errorMessage && (
          <p className="faction-select__mp-error" role="alert">
            {multiplayer.errorMessage}
          </p>
        )}
        <div className="faction-grid" role="radiogroup" aria-label="Select your faction">
          {FACTIONS.map((id) => {
            const info = FACTION_INFO[id]
            const isTaken = takenFaction === id
            const isSelected = !waitingForHost && effectiveSelected === id && !isTaken
            const isDisabled = waitingForHost || waitingForGuest || isTaken
            const record = stats[id]
            const played = record.wins + record.losses + record.draws
            return (
              <button
                key={id}
                ref={(el) => {
                  cardRefs.current[id] = el
                }}
                type="button"
                role="radio"
                aria-checked={isSelected}
                aria-disabled={isDisabled || undefined}
                aria-label={`${info.name}. ${isTaken ? 'Taken by host. ' : ''}${info.description}`}
                aria-describedby={`faction-weapons-${id}`}
                tabIndex={isSelected || (waitingForHost && id === 'fremen') ? 0 : -1}
                data-faction={id}
                style={factionCssVars(id) as CSSProperties}
                className={`faction-card faction-card--${id}${isSelected ? ' is-selected' : ''}${isTaken ? ' is-taken' : ''}`}
                onClick={() => choose(id)}
                onKeyDown={(e) => handleCardKeyDown(e, id)}
              >
                <div className="faction-card__top">
                  {id === 'fremen' ? <FremenCrest /> : <HarkonnenCrest />}
                  <div className="faction-card__titles">
                    <span className="faction-card__name">{info.name}</span>
                    {isTaken ? (
                      <span className="faction-card__badge faction-card__badge--taken">
                        Taken by host
                      </span>
                    ) : (
                      isSelected && <span className="faction-card__badge">Selected</span>
                    )}
                  </div>
                </div>
                <p className="faction-card__desc">{info.description}</p>
                <FactionWeapons faction={id} id={`faction-weapons-${id}`} />
                {!multiplayer && played > 0 && (
                  <p className="faction-card__record">
                    Record: {record.wins}W – {record.losses}L
                    {record.draws > 0 ? ` – ${record.draws}D` : ''}
                  </p>
                )}
              </button>
            )
          })}
        </div>

        <div className="faction-select__footer panel">
          <div className="faction-select__matchup" aria-live="polite">
            <span>{labels.player}</span>
            <span className="faction-select__vs" aria-hidden="true">
              vs
            </span>
            <span>
              {multiplayer
                ? `Opponent: ${FACTION_INFO[oppositeFaction(effectiveSelected)].name}`
                : labels.ai}
            </span>
          </div>
          <SoundButton
            sound="confirm"
            className="btn btn--primary faction-select__continue"
            aria-disabled={!canContinue || undefined}
            onClick={() => {
              if (canContinue) onContinue(effectiveSelected)
            }}
          >
            {waitingForHost
              ? 'Waiting for host…'
              : waitingForGuest
                ? 'Waiting for opponent…'
                : 'Continue to Deployment'}
          </SoundButton>
        </div>
      </div>
      {showHelp && <HowToPlay onClose={() => setShowHelp(false)} faction={selected} />}
    </div>
  )
}
