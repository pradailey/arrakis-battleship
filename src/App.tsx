import { useCallback, useEffect, useState } from 'react'
import { audio } from './audio'
import { FactionSelect } from './components/FactionSelect'
import { GameScreen } from './components/GameScreen'
import { PlacementScreen } from './components/PlacementScreen'
import { SandBackground } from './components/SandBackground'
import { StartScreen } from './components/StartScreen'
import type { PlacedShip } from './game'
import { randomSeed, rocksForSeed, seedClearOf, seedFromQuery } from './game'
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
  | { name: 'placement'; seed: number }
  | { name: 'game'; ships: PlacedShip[]; seed: number; id: number; faction: FactionId }

export default function App() {
  const [settings, updateSettings] = useSettings()
  const [screen, setScreen] = useState<Screen>({ name: 'menu' })
  const [lastFleet, setLastFleet] = useState<PlacedShip[]>([])
  const [faction, setFactionState] = useState<FactionId>(() => loadFaction(browserStorage()))
  const [stats, setStats] = useState(() => loadFactionStats(browserStorage()))
  // `?seed=N` fixes the first match's seed (boulders, enemy fleet, worms) so it can be replayed.
  const [fixedSeed, setFixedSeed] = useState(() => seedFromQuery(window.location.search))
  useAudioUnlock()
  const toPlacement = () => {
    setScreen({ name: 'placement', seed: fixedSeed ?? seedClearOf(lastFleet, randomSeed) })
    setFixedSeed(null)
  }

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
            toPlacement()
          }}
        />
      )}
      {screen.name === 'placement' && (
        <PlacementScreen
          key={screen.seed}
          rocks={rocksForSeed(screen.seed)}
          faction={faction}
          initialShips={lastFleet}
          onBack={() => setScreen({ name: 'faction' })}
          onConfirm={(ships) => {
            setLastFleet(ships)
            setScreen({ name: 'game', ships, seed: screen.seed, id: Date.now(), faction })
          }}
        />
      )}
      {screen.name === 'game' && (
        <GameScreen
          key={screen.id}
          ships={screen.ships}
          seed={screen.seed}
          faction={screen.faction}
          difficulty={settings.difficulty}
          settings={settings}
          onSettings={updateSettings}
          onGameOver={(winner) => handleGameOver(screen.faction, winner)}
          onPlayAgain={toPlacement}
          onMenu={() => setScreen({ name: 'menu' })}
        />
      )}
    </div>
  )
}
