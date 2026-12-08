import { useState } from 'react'
import type { Settings } from '../hooks/settingsStore'
import { CarvedLine, CarvedText } from './CarvedText'
import { HowToPlay } from './HowToPlay'
import { SoundButton } from './SoundButton'
import { VolumeControls } from './VolumeControls'

type Props = {
  settings: Settings
  onSettings: (patch: Partial<Settings>) => void
  onStart: () => void
}

export function StartScreen({ settings, onSettings, onStart }: Props) {
  const [showHelp, setShowHelp] = useState(false)
  const [showVolume, setShowVolume] = useState(false)
  const difficultyLabel = settings.difficulty === 'easy' ? 'Easy' : 'Hard'

  return (
    <div className="start">
      <main className="start__content">
        <CarvedText as="h1" className="logo" aria-label="Arrakis Battleship">
          <CarvedLine className="logo__line logo__line--top" aria-hidden="true">
            ARRAKIS
          </CarvedLine>
          <CarvedLine className="logo__line logo__line--bottom" aria-hidden="true">
            BATTLESHIP
          </CarvedLine>
        </CarvedText>
        <nav className="menu" aria-label="Main menu">
          <SoundButton sound="confirm" className="btn btn--primary" onClick={onStart}>
            Start Match
          </SoundButton>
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
            Volume
          </SoundButton>
          {showVolume && (
            <section id="volume-panel" className="panel" aria-label="Volume settings">
              <VolumeControls settings={settings} onChange={onSettings} />
            </section>
          )}
        </nav>
      </main>
      {showHelp && <HowToPlay onClose={() => setShowHelp(false)} />}
    </div>
  )
}
