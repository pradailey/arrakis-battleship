import { useEffect, useState } from 'react'
import { audio } from './audio'
import { GameScreen } from './components/GameScreen'
import { PlacementScreen } from './components/PlacementScreen'
import { SandBackground } from './components/SandBackground'
import { StartScreen } from './components/StartScreen'
import type { PlacedShip } from './game'
import { useAudioUnlock } from './hooks/useAudioUnlock'
import { useSettings } from './hooks/useSettings'

type Screen =
  { name: 'menu' } | { name: 'placement' } | { name: 'game'; ships: PlacedShip[]; id: number }

export default function App() {
  const [settings, updateSettings] = useSettings()
  const [screen, setScreen] = useState<Screen>({ name: 'menu' })
  const [lastFleet, setLastFleet] = useState<PlacedShip[]>([])
  useAudioUnlock()

  useEffect(() => {
    audio.setLevels(settings)
  }, [settings])

  return (
    <div className="app">
      <SandBackground />
      {screen.name === 'menu' && (
        <StartScreen
          settings={settings}
          onSettings={updateSettings}
          onStart={() => setScreen({ name: 'placement' })}
        />
      )}
      {screen.name === 'placement' && (
        <PlacementScreen
          initialShips={lastFleet}
          onBack={() => setScreen({ name: 'menu' })}
          onConfirm={(ships) => {
            setLastFleet(ships)
            setScreen({ name: 'game', ships, id: Date.now() })
          }}
        />
      )}
      {screen.name === 'game' && (
        <GameScreen
          key={screen.id}
          ships={screen.ships}
          difficulty={settings.difficulty}
          settings={settings}
          onSettings={updateSettings}
          onPlayAgain={() => setScreen({ name: 'placement' })}
          onMenu={() => setScreen({ name: 'menu' })}
        />
      )}
    </div>
  )
}
