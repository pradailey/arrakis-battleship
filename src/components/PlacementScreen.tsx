import type { CSSProperties } from 'react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { audio } from '../audio'
import type { Coord, Orientation, PlacedShip } from '../game'
import {
  cellsOf,
  coordLabel,
  createRng,
  FLEET,
  fleetClearOfRocks,
  isRock,
  randomFleet,
  randomSeed,
  validatePlacement,
} from '../game'
import type { FactionId } from '../game/faction'
import { DEFAULT_FACTION, fleetLabels } from '../game/faction'
import { factionCssVars } from '../theme'
import type { CellInfo } from './Grid'
import { Grid, RockMarker } from './Grid'
import { SoundButton } from './SoundButton'

type Props = {
  /** The match's boulders. Ships cannot be placed on them. */
  rocks: readonly Coord[]
  faction?: FactionId
  initialShips?: readonly PlacedShip[]
  onBack: () => void
  onConfirm: (ships: PlacedShip[]) => void
}

const key = ({ r, c }: Coord) => `${r},${c}`
const ERROR_TEXT = {
  'out-of-bounds': 'That runs off the edge of the dunes.',
  rock: 'A boulder blocks that spot.',
  overlap: 'That overlaps another ship.',
} as const

export function PlacementScreen({
  rocks,
  faction = DEFAULT_FACTION,
  initialShips = [],
  onBack,
  onConfirm,
}: Props) {
  const labels = fleetLabels(faction)
  // A remembered fleet can only be kept where the new boulders leave it room.
  const [kept] = useState(() => initialShips.filter((s) => fleetClearOfRocks([s], rocks)))
  const [ships, setShips] = useState<PlacedShip[]>(() => [...kept])
  const firstUnplaced = (list: readonly PlacedShip[]) =>
    FLEET.find((s) => !list.some((p) => p.id === s.id))?.id ?? null
  const [selected, setSelected] = useState<string | null>(() => firstUnplaced(kept))
  const [orientation, setOrientation] = useState<Orientation>('h')
  const [hover, setHover] = useState<Coord | null>(null)
  const [message, setMessage] = useState(() =>
    kept.length < initialShips.length
      ? 'Boulders now block part of your last fleet. Place the missing ships.'
      : 'Pick a ship, then click a cell to place it. Boulders block placement.',
  )

  const selectedSpec = FLEET.find((s) => s.id === selected) ?? null
  const preview: PlacedShip | null =
    selectedSpec && hover ? { ...selectedSpec, origin: hover, orientation } : null
  const previewError = preview ? validatePlacement(ships, preview, rocks) : null
  const previewCells = new Set(preview ? cellsOf(preview).map(key) : [])
  const occupied = useMemo(() => {
    const map = new Map<string, PlacedShip>()
    for (const s of ships) for (const c of cellsOf(s)) map.set(key(c), s)
    return map
  }, [ships])

  const rotateSelection = useCallback(() => {
    setOrientation((o) => (o === 'h' ? 'v' : 'h'))
    audio.play('tick')
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'r' || e.key === 'R') rotateSelection()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [rotateSelection])

  const fail = (text: string) => {
    audio.play('error')
    setMessage(text)
  }

  const onCellClick = (coord: Coord) => {
    const existing = occupied.get(key(coord))
    if (existing && (!selectedSpec || existing.id !== selectedSpec.id)) {
      const rotated: PlacedShip = {
        ...existing,
        orientation: existing.orientation === 'h' ? 'v' : 'h',
      }
      const error = validatePlacement(ships, rotated, rocks)
      if (error) return fail(`Can't rotate the ${existing.name}: ${ERROR_TEXT[error]}`)
      setShips((list) => list.map((s) => (s.id === existing.id ? rotated : s)))
      audio.play('tick')
      setMessage(`${existing.name} rotated.`)
      return
    }
    if (!selectedSpec) return fail('All ships are placed. Click a ship to rotate it.')
    const candidate: PlacedShip = { ...selectedSpec, origin: coord, orientation }
    const error = validatePlacement(ships, candidate, rocks)
    if (error) return fail(ERROR_TEXT[error])
    const next = [...ships.filter((s) => s.id !== candidate.id), candidate]
    setShips(next)
    audio.play('tick')
    setMessage(`${candidate.name} placed at ${coordLabel(coord)}.`)
    setSelected(firstUnplaced(next))
  }

  const cell = (coord: Coord): CellInfo => {
    const ship = occupied.get(key(coord))
    const inPreview = previewCells.has(key(coord))
    if (isRock(rocks, coord)) {
      return {
        className: `cell--rock${inPreview ? ' cell--preview-bad' : ''}`,
        label: `${coordLabel(coord)}, boulder, blocked`,
        content: <RockMarker />,
      }
    }
    const classes = [
      ship ? `cell--ship ship--${ship.id.replace(/-[ab]$/, '')}` : '',
      inPreview ? (previewError ? 'cell--preview-bad' : 'cell--preview') : '',
    ]
    return {
      className: classes.join(' '),
      label: `${coordLabel(coord)}${ship ? `, ${ship.name}. Activate to rotate` : ', empty sand'}`,
    }
  }

  const allPlaced = ships.length === FLEET.length

  return (
    <div
      className="screen placement"
      data-faction={faction}
      style={factionCssVars(faction) as CSSProperties}
    >
      <header className="screen__header">
        <SoundButton sound="back" className="btn btn--small" onClick={onBack}>
          Back
        </SoundButton>
        <h2>Deploy your fleet</h2>
        <span className="faction-pill">{labels.player}</span>
      </header>
      <div className="placement__body">
        <Grid
          label="Your dunes. Place your ships."
          className="placement__grid"
          cell={cell}
          onCellClick={onCellClick}
          onCellHover={setHover}
        />
        <aside className="dock" aria-label="Fleet">
          <ul className="dock__list">
            {FLEET.map((spec) => {
              const placed = ships.some((s) => s.id === spec.id)
              return (
                <li key={spec.id}>
                  <SoundButton
                    className={`dock__ship${selected === spec.id ? ' is-selected' : ''}${placed ? ' is-placed' : ''}`}
                    aria-pressed={selected === spec.id}
                    onClick={() => {
                      setSelected(spec.id)
                      setMessage(
                        placed
                          ? `Click a new cell to move the ${spec.name}.`
                          : `Click a cell to place the ${spec.name}.`,
                      )
                    }}
                  >
                    <span className="dock__name">{spec.name}</span>
                    <span className="dock__pips" aria-label={`${spec.size} cells`}>
                      {Array.from({ length: spec.size }, (_, i) => (
                        <i key={i} />
                      ))}
                    </span>
                    {placed && <span className="dock__check">placed</span>}
                  </SoundButton>
                </li>
              )
            })}
          </ul>
          <div className="dock__actions">
            <SoundButton className="btn btn--small" onClick={rotateSelection}>
              Turn: {orientation === 'h' ? 'Horizontal' : 'Vertical'}
            </SoundButton>
            <SoundButton
              className="btn btn--small"
              onClick={() => {
                const fleet = randomFleet(createRng(randomSeed()), FLEET, rocks)
                setShips(fleet)
                setSelected(null)
                setMessage('Fleet scattered across the dunes.')
              }}
            >
              Randomize
            </SoundButton>
            <SoundButton
              className="btn btn--small"
              onClick={() => {
                setShips([])
                setSelected(FLEET[0]?.id ?? null)
                setMessage('Fleet cleared.')
              }}
            >
              Clear
            </SoundButton>
          </div>
          <p className="dock__message" role="status" aria-live="polite">
            {message}
          </p>
          <SoundButton
            sound={allPlaced ? 'confirm' : 'error'}
            className="btn btn--primary"
            aria-disabled={!allPlaced}
            onClick={() => {
              if (allPlaced) onConfirm(ships)
              else setMessage('Place all five ships first.')
            }}
          >
            Start Battle
          </SoundButton>
        </aside>
      </div>
    </div>
  )
}
