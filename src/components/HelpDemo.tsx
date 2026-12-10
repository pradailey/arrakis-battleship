import type { CSSProperties, ReactNode } from 'react'
import { rockArtFor } from '../assets/rocks'
import { shipTypeOf } from '../assets/ships'
import type { Coord } from '../game'
import { coordLabel, isRock } from '../game'
import type { FactionId } from '../game/faction'
import { powerArea } from '../game/powers'
import { BOARD_SIZE } from '../game/types'
import type { LegendId } from '../content/helpCopy'
import type { MultiplayerStats } from '../hooks/mpStatsStore'
import type { RoomState } from '../mp/roomClient'
import { factionCssVars } from '../theme'
import { AreaDiagramSvg } from './FactionWeapons'
import { areaDiagram } from './factionWeapons'
import type { CellInfo } from './Grid'
import { Grid, HitMarker, MissMarker, RockMarker, SunkShipLayer } from './Grid'
import type { HelpScene } from './helpScenes'
import { sceneFaction, shipCells } from './helpScenes'
import { LobbyScreen } from './LobbyScreen'
import { ShipArt } from './ShipArt'
import './FactionSelect.css'
import './HowToPlay.css'

const key = ({ r, c }: Coord) => `${r},${c}`
const has = (cells: readonly Coord[], coord: Coord) => cells.some((p) => key(p) === key(coord))

/** Themed wrapper, the same custom properties the battle screen sets for a faction. */
export function Themed({
  faction,
  className = '',
  children,
}: {
  faction: FactionId
  className?: string
  children: ReactNode
}) {
  return (
    <div
      className={className}
      data-faction={faction}
      style={factionCssVars(faction) as CSSProperties}
    >
      {children}
    </div>
  )
}

function demoCell(scene: HelpScene, coord: Coord): CellInfo {
  const ship = scene.ships.find((s) => has(shipCells(s), coord))
  const struck = has(scene.struck, coord)
  const sunk = ship ? scene.sunk.includes(ship.id) : false
  const classes = ['cell']
  let content: ReactNode = null
  if (isRock(scene.rocks, coord)) {
    classes.push('cell--rock')
    if (struck) classes.push('cell--wasted')
    content = <RockMarker wasted={struck} />
  } else if (struck && ship) {
    classes.push(sunk ? 'cell--sunk cell--revealed' : 'cell--hit')
    content = sunk ? null : <HitMarker />
  } else if (struck) {
    classes.push('cell--miss')
    content = <MissMarker />
  }
  if (ship && scene.own && !sunk) classes.push('cell--ship', `ship--${shipTypeOf(ship)}`)
  if (has(scene.worm, coord)) classes.push('cell--worm')
  if (scene.last && key(scene.last) === key(coord)) classes.push('cell--last')
  return {
    className: classes.slice(1).join(' '),
    label: coordLabel(coord),
    content,
    disabled: true,
    rock: isRock(scene.rocks, coord),
  }
}

/** A static board drawn with the real Grid, markers, boulder and ship art. */
export function DemoBoard({ scene, player }: { scene: HelpScene; player: FactionId }) {
  const faction = sceneFaction(scene, player)
  const sunk = scene.ships.filter((s) => scene.sunk.includes(s.id))
  const afloat = scene.own ? scene.ships.filter((s) => !scene.sunk.includes(s.id)) : []
  return (
    <Themed
      faction={faction}
      className={`board help-demo__board help-demo__board--${scene.own ? 'own' : 'enemy'}`}
    >
      <Grid
        label={scene.own ? 'Your dunes (example)' : 'Enemy dunes (example)'}
        cell={(coord) => demoCell(scene, coord)}
        disabled
        shipLayer={<SunkShipLayer ships={sunk} afloat={afloat} faction={faction} />}
      />
    </Themed>
  )
}

const CENTER: Coord = { r: Math.floor(BOARD_SIZE / 2), c: Math.floor(BOARD_SIZE / 2) }

/** The special's struck cells as a mini grid, taken from the real area rule. */
export function AreaPicture({ power }: { power: 'thumper' | 'lasgun' }) {
  const diagram = areaDiagram(powerArea(power, { coord: CENTER, orientation: 'h' }))
  return (
    <span className={`help-area help-area--${power}`} data-shape={diagram.shape}>
      <AreaDiagramSvg diagram={diagram} />
    </span>
  )
}

/** Both factions' flagships, in their own art. */
export function FactionPicture() {
  return (
    <div className="help-factions">
      {(['fremen', 'harkonnen'] as const).map((f) => (
        <Themed key={f} faction={f} className="help-factions__item">
          <ShipArt
            type="sandcrawler"
            length={5}
            orientation="h"
            state="normal"
            faction={f}
            cellSize={20}
            gap={2}
            decorative
          />
          <span className="help-factions__name">
            {f === 'fremen' ? 'Fremen' : 'House Harkonnen'}
          </span>
        </Themed>
      ))}
    </div>
  )
}

/** One legend icon: a single real cell with the marker the board uses. */
export function LegendIcon({ id, faction }: { id: LegendId; faction: FactionId }) {
  const body: Record<LegendId, ReactNode> = {
    hit: (
      <span className="cell cell--hit">
        <HitMarker />
      </span>
    ),
    miss: (
      <span className="cell cell--miss">
        <MissMarker />
      </span>
    ),
    sunk: (
      <span className="help-legend__wreck">
        <ShipArt
          type="ornithopter"
          length={2}
          orientation="h"
          state="sunk"
          faction={faction}
          cellSize={22}
          gap={2}
          decorative
        />
      </span>
    ),
    boulder: (
      <span className="cell cell--rock help-legend__rock">
        <img src={rockArtFor([{ r: 0, c: 0 }])} alt="" draggable={false} />
      </span>
    ),
    worm: <span className="cell cell--worm" />,
  }
  return (
    <Themed faction={faction} className="help-legend__icon">
      {body[id]}
    </Themed>
  )
}

/** Valid sample room code drawn from ROOM_CODE_ALPHABET for the static lobby preview. */
export const DEMO_LOBBY_CODE = 'K7M9PQ'

const DEMO_LOBBY_ROOM: RoomState = {
  stage: 'waiting',
  roomCode: DEMO_LOBBY_CODE,
  seat: 'host',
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
  connection: 'connected',
  opponentConnected: false,
  errorCode: null,
  errorMessage: null,
  announcement: null,
  session: null,
  graceEndsAt: null,
  clockOffsetMs: 0,
}

const DEMO_MP_STATS: MultiplayerStats = {
  wins: 0,
  losses: 0,
  draws: 0,
  shots: 0,
  hits: 0,
}

const noop = () => {}

/** The real lobby component in static demo mode, showing a room code ready to share. */
export function LobbyPicture() {
  return (
    <div className="help-lobby">
      <LobbyScreen
        mode="create"
        room={DEMO_LOBBY_ROOM}
        mpStats={DEMO_MP_STATS}
        onModeChange={noop}
        onCreateMatch={noop}
        onJoinMatch={noop}
        onCancel={noop}
        onBack={noop}
      />
    </div>
  )
}
