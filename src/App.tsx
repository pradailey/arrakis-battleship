import { useCallback, useEffect, useState } from 'react'
import { audio } from './audio'
import { FactionSelect } from './components/FactionSelect'
import { GameScreen } from './components/GameScreen'
import { PlacementScreen } from './components/PlacementScreen'
import { SandBackground } from './components/SandBackground'
import { StartScreen } from './components/StartScreen'
import type { PlacedShip } from './game'
import type { FactionId } from './game/faction'
import { loadFaction, saveFaction } from './hooks/factionStore'
import { browserStorage } from './hooks/settingsStore'
import type { MatchWinner } from './hooks/statsStore'
import { loadFactionStats, recordFactionResult } from './hooks/statsStore'
import { useAudioUnlock } from './hooks/useAudioUnlock'
import { useSettings } from './hooks/useSettings'

type Screen =
  | { name: 'menu' }
  | { name: 'faction' }
  | { name: 'placement' }
  | { name: 'game'; ships: PlacedShip[]; id: number; faction: FactionId }

export default function App() {
  const [settings, updateSettings] = useSettings()
  const [screen, setScreen] = useState<Screen>({ name: 'menu' })
  const [lastFleet, setLastFleet] = useState<PlacedShip[]>([])
  const [faction, setFactionState] = useState<FactionId>(() => loadFaction(browserStorage()))
  const [stats, setStats] = useState(() => loadFactionStats(browserStorage()))
  useAudioUnlock()

  useEffect(() => {
    audio.setLevels(settings)
  }, [settings])

  const selectFaction = useCallback((next: FactionId) => {
    setFactionState(next)
    saveFaction(browserStorage(), next)
  }, [])

  const handleGameOver = useCallback((matchFaction: FactionId, winner: MatchWinner) => {
    setStats(recordFactionResult(browserStorage(), matchFaction, winner))
  }, [])

  return (
    <div className="app">
      <SandBackground />
      {screen.name === 'menu' && (
        <StartScreen
          settings={settings}
          onSettings={updateSettings}
          onStart={() => setScreen({ name: 'faction' })}
        />
      )}
      {screen.name === 'faction' && (
        <FactionSelect
          selected={faction}
          stats={stats}
          onSelect={selectFaction}
          onBack={() => setScreen({ name: 'menu' })}
          onContinue={(chosen) => {
            selectFaction(chosen)
            setScreen({ name: 'placement' })
          }}
        />
      )}
      {screen.name === 'placement' && (
        <PlacementScreen
          faction={faction}
          initialShips={lastFleet}
          onBack={() => setScreen({ name: 'faction' })}
          onConfirm={(ships) => {
            setLastFleet(ships)
            setScreen({ name: 'game', ships, id: Date.now(), faction })
          }}
        />
      )}
      {screen.name === 'game' && (
        <GameScreen
          key={screen.id}
          ships={screen.ships}
          faction={screen.faction}
          difficulty={settings.difficulty}
          settings={settings}
          onSettings={updateSettings}
          onGameOver={(winner) => handleGameOver(screen.faction, winner)}
          onPlayAgain={() => setScreen({ name: 'placement' })}
          onMenu={() => setScreen({ name: 'menu' })}
        />
      )}
    </div>
  )
}
