import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { createRng, FLEET, randomFleet, rocksForSeed } from '../game'
import type { MatchRecord } from '../game'
import { DEFAULT_MP_STATS } from '../hooks/mpStatsStore'
import { DEFAULT_SETTINGS } from '../hooks/settingsStore'
import { DEFAULT_FACTION_STATS } from '../hooks/statsStore'
import { LocalMatchSession } from '../mp/localSession'
import { NetworkMatchSession } from '../mp/networkSession'
import type { RoomState } from '../mp/roomClient'
import { EndScreen } from './EndScreen'
import { FactionSelect } from './FactionSelect'
import { GameScreen } from './GameScreen'
import { LobbyScreen } from './LobbyScreen'
import { PlacementScreen } from './PlacementScreen'
import { StartScreen } from './StartScreen'

const SEED = 11
const ROCKS = rocksForSeed(SEED)
const SHIPS = randomFleet(createRng(1), FLEET, ROCKS)
const noop = () => {}

const BASE_ROOM: RoomState = {
  stage: 'idle',
  roomCode: null,
  seat: null,
  sessionToken: null,
  expiresAt: null,
  factions: { host: null, guest: null },
  seed: null,
  rocks: [],
  ready: { host: false, guest: false },
  fleetAccepted: false,
  submittingFleet: false,
  ownShips: [],
  firstTurn: null,
  connection: 'disconnected',
  opponentConnected: false,
  graceEndsAt: null,
  clockOffsetMs: 0,
  errorCode: null,
  errorMessage: null,
  announcement: null,
  session: null,
}

describe('Session interface parity (LocalMatchSession vs NetworkMatchSession)', () => {
  it('renders identical board structure, rock cells, own ships, and weapon bar for local and network sessions', () => {
    const localSession = new LocalMatchSession({
      playerShips: SHIPS,
      difficulty: 'easy',
      seed: SEED,
      playerFaction: 'fremen',
    })
    const networkSession = new NetworkMatchSession({
      roomCode: 'K7M9PQ',
      seat: 'host',
      sessionToken: 'tok_0123456789abcdef0123456789abcdef',
      seed: SEED,
      rocks: ROCKS,
      factions: { host: 'fremen', guest: 'harkonnen' },
      firstTurn: 'host',
      turnDeadline: Date.now() + 120_000,
      ownShips: SHIPS,
      send: () => true,
      nextSeq: () => 1,
    })

    const localHtml = renderToStaticMarkup(
      createElement(GameScreen, {
        session: localSession,
        settings: DEFAULT_SETTINGS,
        onSettings: noop,
        onPlayAgain: noop,
        onMenu: noop,
      }),
    )
    const networkHtml = renderToStaticMarkup(
      createElement(GameScreen, {
        session: networkSession,
        settings: DEFAULT_SETTINGS,
        onSettings: noop,
        onPlayAgain: noop,
        onMenu: noop,
      }),
    )

    // Both render both boards, weapon bar, same boulder count, same turn prompt.
    for (const html of [localHtml, networkHtml]) {
      expect(html).toContain('aria-label="Enemy dunes"')
      expect(html).toContain('aria-label="Your dunes"')
      expect(html).toContain('Maula Pistol')
      expect(html).toContain('Thumper Strike')
      expect(html).toContain('Your turn.')
      expect(html).toContain('data-aiming="true"')
      expect(html.match(/cell--rock/g)?.length).toBe(ROCKS.length * 2)
    }

    // Network mode adds opponent label, connection indicator, and Leave button.
    expect(networkHtml).toContain('Opponent (House Harkonnen)')
    expect(networkHtml).toContain('data-testid="connection-indicator"')
    expect(networkHtml).toContain('Connected')
    expect(networkHtml).toContain('>Leave<')

    // Local mode keeps single-player labels and no connection indicator.
    expect(localHtml).toContain('Enemy fleet: House Harkonnen')
    expect(localHtml).not.toContain('data-testid="connection-indicator"')
    expect(localHtml).toContain('>Main menu<')

    localSession.dispose()
    networkSession.dispose()
  })

  it('locks weapon bar and enemy board during the opponent turn in network mode', () => {
    const networkSession = new NetworkMatchSession({
      roomCode: 'K7M9PQ',
      seat: 'guest',
      sessionToken: 'tok_0123456789abcdef0123456789abcdef',
      seed: SEED,
      rocks: ROCKS,
      factions: { host: 'fremen', guest: 'harkonnen' },
      firstTurn: 'host',
      turnDeadline: Date.now() + 120_000,
      ownShips: SHIPS,
      send: () => true,
      nextSeq: () => 1,
    })

    const html = renderToStaticMarkup(
      createElement(GameScreen, {
        session: networkSession,
        settings: DEFAULT_SETTINGS,
        onSettings: noop,
        onPlayAgain: noop,
        onMenu: noop,
      }),
    )

    expect(html).toContain('Opponent&#x27;s turn.')
    expect(html).toContain('Opponent goes first.')
    expect(html).toContain('data-aiming="false"')
    expect(html).toContain('grid--disabled')
    expect(html).toContain('Opponent (Fremen)')

    networkSession.dispose()
  })
})

describe('LobbyScreen, FactionSelect, PlacementScreen, StartScreen, and EndScreen MP states', () => {
  it('renders waiting screen with room code, Copy Code, Copy Link, and Waiting for opponent', () => {
    const html = renderToStaticMarkup(
      createElement(LobbyScreen, {
        mode: 'create',
        room: { ...BASE_ROOM, stage: 'waiting', roomCode: 'K7M9PQ', seat: 'host' },
        mpStats: DEFAULT_MP_STATS,
        onModeChange: noop,
        onCreateMatch: noop,
        onJoinMatch: noop,
        onCancel: noop,
        onBack: noop,
      }),
    )
    expect(html).toContain('K7M9PQ')
    expect(html).toContain('Copy Code')
    expect(html).toContain('Copy Link')
    expect(html).toContain('Waiting for opponent.')
    expect(html).toContain('Cancel')
  })

  it('renders join screen with prefilled code and alert role on error', () => {
    const html = renderToStaticMarkup(
      createElement(LobbyScreen, {
        mode: 'join',
        initialCode: 'k7m9pq',
        room: {
          ...BASE_ROOM,
          stage: 'error',
          errorCode: 'ROOM_FULL',
          errorMessage: 'This room is full. Only two players can join a match.',
        },
        mpStats: { wins: 3, losses: 1, draws: 0, shots: 40, hits: 18 },
        onModeChange: noop,
        onCreateMatch: noop,
        onJoinMatch: noop,
        onCancel: noop,
        onBack: noop,
      }),
    )
    expect(html).toContain('value="K7M9PQ"')
    expect(html).toContain('role="alert"')
    expect(html).toContain('This room is full.')
  })

  it('shows multiplayer stats on the Play a Friend choice screen', () => {
    const html = renderToStaticMarkup(
      createElement(LobbyScreen, {
        mode: 'choice',
        room: BASE_ROOM,
        mpStats: { wins: 3, losses: 1, draws: 0, shots: 40, hits: 18 },
        onModeChange: noop,
        onCreateMatch: noop,
        onJoinMatch: noop,
        onCancel: noop,
        onBack: noop,
      }),
    )
    expect(html).toContain('Create Match')
    expect(html).toContain('Join Match')
    expect(html).toContain('3W – 1L')
    expect(html).toContain('45% accuracy')
  })

  it('shows host choice as Taken by host on guest FactionSelect', () => {
    const html = renderToStaticMarkup(
      createElement(FactionSelect, {
        selected: 'fremen',
        stats: DEFAULT_FACTION_STATS,
        multiplayer: {
          seat: 'guest',
          factions: { host: 'fremen', guest: null },
        },
        onSelect: noop,
        onBack: noop,
        onContinue: noop,
      }),
    )
    expect(html).toContain('Taken by host')
    expect(html).toContain('Host chose Fremen')
  })

  it('shows Waiting for opponent on PlacementScreen after fleet lock', () => {
    const html = renderToStaticMarkup(
      createElement(PlacementScreen, {
        rocks: ROCKS,
        faction: 'fremen',
        initialShips: SHIPS,
        waitingForOpponent: true,
        backLabel: 'Leave',
        onBack: noop,
        onConfirm: noop,
      }),
    )
    expect(html).toContain('Waiting for opponent…')
    expect(html).toContain('>Leave<')
  })

  it('renders StartScreen with Start Match expanding mode choices', () => {
    const html = renderToStaticMarkup(
      createElement(StartScreen, {
        settings: DEFAULT_SETTINGS,
        onSettings: noop,
        onStart: noop,
        mpAvailability: 'unavailable',
      }),
    )
    expect(html).toContain('Start Match')
    expect(html).toContain('aria-controls="start-mode-panel"')
  })

  it('passes ending reason and rematch/leave buttons to EndScreen in multiplayer mode', () => {
    const record: MatchRecord = {
      version: 1,
      seed: SEED,
      factions: { player: 'fremen', ai: 'harkonnen' },
      rocks: ROCKS,
      fleets: { player: SHIPS, ai: SHIPS },
      events: [],
    }
    const html = renderToStaticMarkup(
      createElement(EndScreen, {
        winner: 'player',
        record,
        reason: 'forfeit-disconnect',
        isMultiplayer: true,
        rematchStatus: 'requested-by-opponent',
        onRematch: noop,
        onLeave: noop,
        onPlayAgain: noop,
        onMenu: noop,
      }),
    )
    expect(html).toContain('data-reason="forfeit-disconnect"')
    expect(html).toContain('Accept Rematch')
    expect(html).toContain('>Leave<')
  })
})
