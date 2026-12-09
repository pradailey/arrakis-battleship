import type { CSSProperties, KeyboardEvent } from 'react'
import { useRef, useState } from 'react'
import { audio } from '../audio'
import type { FactionId } from '../game/faction'
import { FACTION_INFO, FACTIONS, fleetLabels } from '../game/faction'
import type { FactionStats } from '../hooks/statsStore'
import { factionCssVars } from '../theme'
import { FactionWeapons } from './FactionWeapons'
import { HowToPlay } from './HowToPlay'
import { SoundButton } from './SoundButton'
import './FactionSelect.css'

type Props = {
  selected: FactionId
  stats: FactionStats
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

export function FactionSelect({ selected, stats, onSelect, onBack, onContinue }: Props) {
  const [showHelp, setShowHelp] = useState(false)
  const cardRefs = useRef<Partial<Record<FactionId, HTMLButtonElement | null>>>({})
  const labels = fleetLabels(selected)

  const choose = (faction: FactionId) => {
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
      const idx = FACTIONS.indexOf(current)
      const delta = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : -1
      const next = FACTIONS[(idx + delta + FACTIONS.length) % FACTIONS.length] ?? 'fremen'
      choose(next)
      cardRefs.current[next]?.focus()
      return
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      audio.play('confirm')
      onContinue(selected)
    }
  }

  return (
    <div
      className="screen faction-select"
      data-faction={selected}
      style={factionCssVars(selected) as CSSProperties}
    >
      <header className="screen__header">
        <SoundButton sound="back" className="btn btn--small" onClick={onBack}>
          Back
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
        <div className="faction-grid" role="radiogroup" aria-label="Select your faction">
          {FACTIONS.map((id) => {
            const info = FACTION_INFO[id]
            const isSelected = selected === id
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
                aria-label={`${info.name}. ${info.description}`}
                aria-describedby={`faction-weapons-${id}`}
                tabIndex={isSelected ? 0 : -1}
                data-faction={id}
                style={factionCssVars(id) as CSSProperties}
                className={`faction-card faction-card--${id}${isSelected ? ' is-selected' : ''}`}
                onClick={() => choose(id)}
                onKeyDown={(e) => handleCardKeyDown(e, id)}
              >
                <div className="faction-card__top">
                  {id === 'fremen' ? <FremenCrest /> : <HarkonnenCrest />}
                  <div className="faction-card__titles">
                    <span className="faction-card__name">{info.name}</span>
                    {isSelected && <span className="faction-card__badge">Selected</span>}
                  </div>
                </div>
                <p className="faction-card__desc">{info.description}</p>
                <FactionWeapons faction={id} id={`faction-weapons-${id}`} />
                {played > 0 && (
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
            <span>{labels.ai}</span>
          </div>
          <SoundButton
            sound="confirm"
            className="btn btn--primary faction-select__continue"
            onClick={() => onContinue(selected)}
          >
            Continue to Deployment
          </SoundButton>
        </div>
      </div>
      {showHelp && <HowToPlay onClose={() => setShowHelp(false)} faction={selected} />}
    </div>
  )
}
