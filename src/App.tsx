import { useEffect, useState } from 'react'
import { audio } from './audio'
import { GameScreen } from './components/GameScreen'
import { PlacementScreen } from './components/PlacementScreen'
import { SandBackground } from './components/SandBackground'
import { StartScreen } from './components/StartScreen'
import type { PlacedShip } from './game'
import { randomSeed, rocksForSeed, seedClearOf } from './game'
import { useAudioUnlock } from './hooks/useAudioUnlock'
import { useSettings } from './hooks/useSettings'

type Screen =
  | { name: 'menu' }
  | { name: 'placement'; seed: number }
  | { name: 'game'; ships: PlacedShip[]; seed: number; id: number }

export default function App() {
  const [settings, updateSettings] = useSettings()
  const [screen, setScreen] = useState<Screen>({ name: 'menu' })
  const [lastFleet, setLastFleet] = useState<PlacedShip[]>([])
  useAudioUnlock()
  const toPlacement = () =>
    setScreen({ name: 'placement', seed: seedClearOf(lastFleet, randomSeed) })

  useEffect(() => {
    audio.setLevels(settings)
  }, [settings])

  return (
    <div className="app">
      <SandBackground />
      {screen.name === 'menu' && (
        <StartScreen settings={settings} onSettings={updateSettings} onStart={toPlacement} />
      )}
      {screen.name === 'placement' && (
        <PlacementScreen
          key={screen.seed}
          rocks={rocksForSeed(screen.seed)}
          initialShips={lastFleet}
          onBack={() => setScreen({ name: 'menu' })}
          onConfirm={(ships) => {
            setLastFleet(ships)
            setScreen({ name: 'game', ships, seed: screen.seed, id: Date.now() })
          }}
        />
      )}
      {screen.name === 'game' && (
        <GameScreen
          key={screen.id}
          ships={screen.ships}
          seed={screen.seed}
          difficulty={settings.difficulty}
          settings={settings}
          onSettings={updateSettings}
          onPlayAgain={toPlacement}
          onMenu={() => setScreen({ name: 'menu' })}
        />
      )}
    </div>
  )
}
