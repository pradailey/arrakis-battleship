import { useCallback, useEffect, useState } from 'react'
import { audio } from './audio'
import { FactionSelect } from './components/FactionSelect'
import { GameScreen } from './components/GameScreen'
import type { LobbyMode } from './components/LobbyScreen'
import { LobbyScreen } from './components/LobbyScreen'
import { PlacementScreen } from './components/PlacementScreen'
import { SandBackground } from './components/SandBackground'
import type { MpAvailability } from './components/StartScreen'
import { StartScreen } from './components/StartScreen'
import type { MatchRecord, PlacedShip } from './game'
import { randomSeed, rocksForSeed, seedClearOf, seedFromQuery, shotTally } from './game'
import type { FactionId } from './game/faction'
import { loadFaction, saveFaction } from './hooks/factionStore'
import { loadMultiplayerStats, recordMultiplayerResult } from './hooks/mpStatsStore'
import { browserStorage } from './hooks/settingsStore'
import type { MatchWinner } from './hooks/statsStore'
import { loadFactionStats, recordFactionResult } from './hooks/statsStore'
import { useAudioUnlock } from './hooks/useAudioUnlock'
import { useSettings } from './hooks/useSettings'
import type { RoomState } from './mp/roomClient'
import { MpRoomClient } from './mp/roomClient'
import { roomCodeFromQuery } from './mp/roomCode'
import { checkServerHealth, getMpServerUrl } from './mp/serverConfig'
import { loadActiveRoomSession, loadRoomSession } from './mp/sessionStore'

type Screen =
  | { name: 'menu' }
  | { name: 'faction' }
  | { name: 'placement'; seed: number }
  | { name: 'game'; ships: PlacedShip[]; seed: number; id: number; faction: FactionId }
  | { name: 'mp'; lobbyMode: LobbyMode; initialCode?: string }

export default function App() {
  const mpUrl = getMpServerUrl()
  const [initialBoot] = useState(() => {
    const queryCode = roomCodeFromQuery(window.location.search)
    const storage = browserStorage()
    const resume = mpUrl
      ? queryCode
        ? loadRoomSession(storage, queryCode)
        : loadActiveRoomSession(storage)
      : null
    return { queryCode, resume }
  })
  const [settings, updateSettings] = useSettings()
  const [screen, setScreen] = useState<Screen>(() => {
    if (initialBoot.resume && mpUrl) {
      return { name: 'mp', lobbyMode: 'join', initialCode: initialBoot.resume.roomCode }
    }
    return initialBoot.queryCode && mpUrl
      ? { name: 'mp', lobbyMode: 'join', initialCode: initialBoot.queryCode }
      : { name: 'menu' }
  })
  const [lastFleet, setLastFleet] = useState<PlacedShip[]>([])
  const [faction, setFactionState] = useState<FactionId>(() => loadFaction(browserStorage()))
  const [stats, setStats] = useState(() => loadFactionStats(browserStorage()))
  const [mpStats, setMpStats] = useState(() => loadMultiplayerStats(browserStorage()))
  const [mpAvailability, setMpAvailability] = useState<MpAvailability>(() =>
    mpUrl ? 'checking' : 'unavailable',
  )
  // `?seed=N` fixes the first match's seed (boulders, enemy fleet, worms) so it can be replayed.
  const [fixedSeed, setFixedSeed] = useState(() => seedFromQuery(window.location.search))
  useAudioUnlock()

  const [roomClient] = useState(() => new MpRoomClient({ storage: browserStorage() }))
  const [roomState, setRoomState] = useState<RoomState>(() => roomClient.getState())

  useEffect(() => {
    const unsub = roomClient.subscribe(setRoomState)
    if (initialBoot.resume && mpUrl) {
      roomClient.reconnectRoom(mpUrl, initialBoot.resume.roomCode, initialBoot.resume.sessionToken)
    }
    return () => {
      unsub()
      roomClient.dispose()
    }
  }, [roomClient, initialBoot.resume, mpUrl])

  useEffect(() => {
    if (!mpUrl) return
    let active = true
    void checkServerHealth(mpUrl).then((ok) => {
      if (active) setMpAvailability(ok ? 'available' : 'unavailable')
    })
    return () => {
      active = false
    }
  }, [mpUrl])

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

  const handleMpGameOver = useCallback((winner: MatchWinner, record: MatchRecord | null) => {
    const tally = record ? shotTally(record, 'player') : { shots: 0, hits: 0 }
    setMpStats(recordMultiplayerResult(browserStorage(), winner, tally.shots, tally.hits))
  }, [])

  const leaveMultiplayer = useCallback(() => {
    roomClient.leaveRoom()
    setScreen({ name: 'menu' })
  }, [roomClient])

  const mySeat = roomState.seat
  const oppSeat = mySeat === 'host' ? 'guest' : 'host'
  const myMpFaction: FactionId = (mySeat ? roomState.factions[mySeat] : null) ?? faction
  const myReady = mySeat ? roomState.ready[mySeat] : false
  const oppReady = mySeat ? roomState.ready[oppSeat] : false

  return (
    <div className="app">
      <SandBackground />
      {screen.name === 'menu' && (
        <StartScreen
          settings={settings}
          onSettings={updateSettings}
          onStart={() => setScreen({ name: 'faction' })}
          onStartFriend={() => setScreen({ name: 'mp', lobbyMode: 'choice' })}
          mpAvailability={mpAvailability}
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
      {screen.name === 'mp' &&
        (roomState.stage === 'battle' && roomState.session ? (
          <GameScreen
            key={`${roomState.roomCode ?? 'mp'}-${roomState.seed ?? 0}`}
            session={roomState.session}
            serverTimeOffsetMs={roomState.clockOffsetMs}
            settings={settings}
            onSettings={updateSettings}
            onGameOver={handleMpGameOver}
            onPlayAgain={() => {}}
            onMenu={leaveMultiplayer}
          />
        ) : roomState.stage === 'placement' && roomState.seed !== null ? (
          <PlacementScreen
            key={`mp-${roomState.seed}-${roomState.ownShips.length}`}
            rocks={roomState.rocks}
            faction={myMpFaction}
            initialShips={roomState.ownShips}
            waitingForOpponent={myReady}
            submitting={roomState.submittingFleet}
            opponentReady={oppReady}
            connectionStatus={roomState.connection}
            backLabel="Leave"
            mpError={roomState.errorMessage}
            onBack={leaveMultiplayer}
            onConfirm={(ships) => {
              setLastFleet(ships)
              roomClient.submitFleetAndReady(ships)
            }}
          />
        ) : roomState.stage === 'faction' && mySeat ? (
          <FactionSelect
            selected={faction}
            stats={stats}
            multiplayer={{
              seat: mySeat,
              factions: roomState.factions,
              errorMessage: roomState.errorMessage,
            }}
            onSelect={selectFaction}
            onBack={leaveMultiplayer}
            onContinue={(chosen) => {
              selectFaction(chosen)
              roomClient.selectFaction(chosen)
            }}
          />
        ) : (
          <LobbyScreen
            mode={screen.lobbyMode}
            room={roomState}
            initialCode={screen.initialCode}
            mpStats={mpStats}
            onModeChange={(lobbyMode) => setScreen({ name: 'mp', lobbyMode })}
            onCreateMatch={() => {
              if (mpUrl) roomClient.createRoom(mpUrl)
            }}
            onJoinMatch={(code) => {
              if (mpUrl) roomClient.joinRoom(mpUrl, code)
            }}
            onCancel={() => {
              roomClient.leaveRoom()
              setScreen({ name: 'mp', lobbyMode: 'choice' })
            }}
            onBack={() => {
              roomClient.leaveRoom()
              setScreen({ name: 'menu' })
            }}
          />
        ))}
    </div>
  )
}
