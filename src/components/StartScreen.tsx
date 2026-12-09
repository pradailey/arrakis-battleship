import { useId, useState } from 'react'
import type { Settings } from '../hooks/settingsStore'
import { CarvedLine, CarvedText } from './CarvedText'
import { HowToPlay } from './HowToPlay'
import './LobbyScreen.css'
import { SoundButton } from './SoundButton'
import { VolumeControls } from './VolumeControls'

export type MpAvailability = 'available' | 'checking' | 'unavailable'

type Props = {
  settings: Settings
  onSettings: (patch: Partial<Settings>) => void
  onStart: () => void
  onStartFriend?: () => void
  mpAvailability?: MpAvailability
}

export function StartScreen({
  settings,
  onSettings,
  onStart,
  onStartFriend,
  mpAvailability = 'unavailable',
}: Props) {
  const [showModes, setShowModes] = useState(false)
  const [showHelp, setShowHelp] = useState(false)
  const [showVolume, setShowVolume] = useState(false)
  const mpNoteId = useId()
  const difficultyLabel = settings.difficulty === 'easy' ? 'Easy' : 'Hard'
  const friendAvailable = mpAvailability === 'available' && Boolean(onStartFriend)

  return (
    <div className="start">
      <main className="start__content">
        <CarvedText as="h1" className="logo" aria-label="Dune Battleship">
          <CarvedLine className="logo__line logo__line--top" aria-hidden="true">
            DUNE
          </CarvedLine>
          <CarvedLine className="logo__line logo__line--bottom" aria-hidden="true">
            BATTLESHIP
          </CarvedLine>
        </CarvedText>
        <nav className="menu" aria-label="Main menu">
          <SoundButton
            sound="confirm"
            className="btn btn--primary"
            aria-expanded={showModes}
            aria-controls="start-mode-panel"
            onClick={() => setShowModes((v) => !v)}
          >
            Start Match
          </SoundButton>
          {showModes && (
            <section
              id="start-mode-panel"
              className="panel menu__modes"
              aria-label="Choose match mode"
            >
              <SoundButton sound="confirm" className="btn btn--primary" onClick={onStart}>
                Play vs AI
              </SoundButton>
              <SoundButton
                sound={friendAvailable ? 'confirm' : 'error'}
                className="btn"
                aria-disabled={!friendAvailable || undefined}
                aria-describedby={!friendAvailable ? mpNoteId : undefined}
                onClick={() => {
                  if (friendAvailable) onStartFriend?.()
                }}
              >
                {mpAvailability === 'checking'
                  ? 'Play a Friend (checking…)'
                  : friendAvailable
                    ? 'Play a Friend'
                    : 'Play a Friend (Unavailable)'}
              </SoundButton>
              {!friendAvailable && (
                <p id={mpNoteId} className="menu__mp-note">
                  {mpAvailability === 'checking'
                    ? 'Checking multiplayer server availability…'
                    : 'Multiplayer server is currently unavailable. Play vs AI still works.'}
                </p>
              )}
            </section>
          )}
          <SoundButton className="btn" onClick={() => setShowHelp(true)}>
            How to Play
          </SoundButton>
          <SoundButton
            className="btn"
            aria-label={`Difficulty: ${difficultyLabel}. Press to switch.`}
            onClick={() =>
              onSettings({ difficulty: settings.difficulty === 'easy' ? 'hard' : 'easy' })
            }
          >
            Difficulty: <strong className="menu__value">{difficultyLabel}</strong>
          </SoundButton>
          <SoundButton
            className="btn"
            aria-expanded={showVolume}
            aria-controls="volume-panel"
            onClick={() => setShowVolume((v) => !v)}
          >
            Settings
          </SoundButton>
          {showVolume && (
            <section id="volume-panel" className="panel" aria-label="Settings">
              <VolumeControls settings={settings} onChange={onSettings} />
            </section>
          )}
        </nav>
      </main>
      {showHelp && <HowToPlay onClose={() => setShowHelp(false)} />}
    </div>
  )
}
