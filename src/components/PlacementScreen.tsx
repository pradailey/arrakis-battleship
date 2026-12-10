import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react'
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react'
import { shipTypeOf } from '../assets/ships'
import { audio } from '../audio'
import type { Coord, Orientation, PlacedShip } from '../game'
import {
  BOARD_SIZE,
  boulderState,
  cellsOf,
  coordLabel,
  createRng,
  FLEET,
  isRock,
  randomSeed,
} from '../game'
import type { FactionId } from '../game/faction'
import { DEFAULT_FACTION, fleetLabels } from '../game/faction'
import {
  clearFleet,
  createPlacementState,
  dragOriginFromCell,
  isFleetComplete,
  PLACEMENT_ERROR_TEXT,
  placeSelectedShip,
  previewPlacement,
  rotatePlacedShip,
  rotateSelected,
  selectShip,
  shuffleFleet,
} from '../game/placement'
import { canStartBattle, shipsRemaining, startBattleHint } from '../game/startBattle'
import {
  allPlacedMessage,
  NO_SELECTION_ROTATE,
  selectedPlacedMessage,
  selectedUnplacedMessage,
} from '../content/placementCopy'
import { factionCssVars } from '../theme'
import type { CellInfo } from './Grid'
import { Grid } from './Grid'
import { PlacementGuide } from './PlacementGuide'
import { ShipArt } from './ShipArt'
import { ShipTray } from './ShipTray'
import { SoundButton } from './SoundButton'
import './PlacementScreen.css'

type Props = {
  /** The match's boulders. Ships cannot be placed on them. */
  rocks: readonly Coord[]
  faction?: FactionId
  initialShips?: readonly PlacedShip[]
  /** Multiplayer: true after local player submits fleet and waits for opponent. */
  waitingForOpponent?: boolean
  /** Multiplayer: true while a place-ships request is in flight. */
  submitting?: boolean
  /** Multiplayer: true when opponent has already locked in their fleet. */
  opponentReady?: boolean
  /** Multiplayer: current connection status. */
  connectionStatus?: 'connected' | 'reconnecting' | 'disconnected'
  backLabel?: string
  mpError?: string | null
  onBack: () => void
  onConfirm: (ships: PlacedShip[]) => void
}

type DragSession = {
  shipId: string
  fromGrid: boolean
  orientation: Orientation
  grabOffset: number
  pointerId: number
  pointerType: string
  startX: number
  startY: number
  active: boolean
  origin: Coord | null
  lastCell: Coord | null
}

const DRAG_THRESHOLD_PX = 6
/** Placement stays locked this long before the battle screen opens, so a double-click can't reach it. */
export const START_BATTLE_DELAY_MS = 450
const key = ({ r, c }: Coord) => `${r},${c}`

function coordFromPoint(
  gridEl: HTMLDivElement | null,
  clientX: number,
  clientY: number,
): Coord | null {
  if (!gridEl) return null
  const rect = gridEl.getBoundingClientRect()
  if (
    rect.width <= 0 ||
    rect.height <= 0 ||
    clientX < rect.left ||
    clientX >= rect.right ||
    clientY < rect.top ||
    clientY >= rect.bottom
  ) {
    return null
  }
  const c = Math.min(
    BOARD_SIZE - 1,
    Math.max(0, Math.floor(((clientX - rect.left) / rect.width) * BOARD_SIZE)),
  )
  const r = Math.min(
    BOARD_SIZE - 1,
    Math.max(0, Math.floor(((clientY - rect.top) / rect.height) * BOARD_SIZE)),
  )
  return { r, c }
}

function shipGridArea(ship: PlacedShip): CSSProperties {
  const colSpan = ship.orientation === 'h' ? ship.size : 1
  const rowSpan = ship.orientation === 'v' ? ship.size : 1
  return {
    gridColumn: `${ship.origin.c + 1} / span ${colSpan}`,
    gridRow: `${ship.origin.r + 1} / span ${rowSpan}`,
  }
}

export type PlacementShipLayerProps = {
  ships: readonly PlacedShip[]
  selectedId: string | null
  dragShipId: string | null
  previewCandidate: PlacedShip | null
  faction: FactionId
}

export function PlacementShipLayer({
  ships,
  selectedId,
  dragShipId,
  previewCandidate,
  faction,
}: PlacementShipLayerProps) {
  const selectedPlacedShip = selectedId ? (ships.find((s) => s.id === selectedId) ?? null) : null
  return (
    <div className="placement__ship-layer" aria-hidden="true">
      {ships.map((ship) => {
        const isDragging = dragShipId === ship.id
        const isSelected = selectedId === ship.id
        return (
          <div
            key={ship.id}
            className={`placement__ship${isSelected ? ' is-selected' : ''}${isDragging ? ' is-dragging' : ''}`}
            data-ship-id={ship.id}
            data-orientation={ship.orientation}
            style={shipGridArea(ship)}
          >
            <ShipArt
              type={shipTypeOf(ship)}
              length={ship.size}
              orientation={ship.orientation}
              state="normal"
              faction={faction}
              decorative
              className="placement__ship-art"
            />
          </div>
        )
      })}
      {selectedPlacedShip && !dragShipId && (
        <div
          className="placement__selection-outline"
          data-ship-id={selectedPlacedShip.id}
          data-orientation={selectedPlacedShip.orientation}
          style={shipGridArea(selectedPlacedShip)}
        />
      )}
      {previewCandidate && (
        <div
          className="placement__ship placement__ship--ghost"
          style={shipGridArea(previewCandidate)}
        >
          <ShipArt
            type={shipTypeOf(previewCandidate)}
            length={previewCandidate.size}
            orientation={previewCandidate.orientation}
            state="normal"
            faction={faction}
            decorative
            className="placement__ship-art"
          />
        </div>
      )}
    </div>
  )
}

export function PlacementScreen({
  rocks,
  faction = DEFAULT_FACTION,
  initialShips = [],
  waitingForOpponent = false,
  submitting = false,
  opponentReady = false,
  connectionStatus = 'connected',
  backLabel = 'Back',
  mpError = null,
  onBack,
  onConfirm,
}: Props) {
  const labels = fleetLabels(faction)
  const [placement, setPlacement] = useState(() => createPlacementState(rocks, initialShips))
  const [hover, setHover] = useState<Coord | null>(null)
  const [guideOpen, setGuideOpen] = useState(true)
  const [dragVisual, setDragVisual] = useState<{
    shipId: string
    orientation: Orientation
    origin: Coord | null
  } | null>(null)
  const [message, setMessage] = useState(() =>
    placement.ships.length < initialShips.length
      ? 'Boulders now block part of your last fleet. Place the missing ships.'
      : 'Select a ship and drag or click a cell to place it.',
  )

  const gridRef = useRef<HTMLDivElement | null>(null)
  const placementRef = useRef(placement)
  useEffect(() => {
    placementRef.current = placement
  }, [placement])

  const dragRef = useRef<DragSession | null>(null)
  const dragCleanupRef = useRef<(() => void) | null>(null)
  const lastPointerTypeRef = useRef<string>('mouse')
  const suppressClickRef = useRef(false)
  const lastDragErrorKeyRef = useRef<string | null>(null)

  const startedRef = useRef(false)
  const startTimerRef = useRef<number | null>(null)
  const [starting, setStarting] = useState(false)
  const startHintId = useId()

  useEffect(
    () => () => {
      dragCleanupRef.current?.()
      if (startTimerRef.current !== null) window.clearTimeout(startTimerRef.current)
    },
    [],
  )

  const fail = useCallback((text: string) => {
    audio.play('error')
    setMessage(text)
  }, [])

  const occupied = useMemo(() => {
    const map = new Map<string, PlacedShip>()
    for (const s of placement.ships) {
      for (const c of cellsOf(s)) map.set(key(c), s)
    }
    return map
  }, [placement.ships])

  const selectedPlacedShip = useMemo(
    () =>
      placement.selectedId
        ? (placement.ships.find((s) => s.id === placement.selectedId) ?? null)
        : null,
    [placement.selectedId, placement.ships],
  )

  const activePreview = useMemo(() => {
    if (dragVisual) {
      if (!dragVisual.origin) return null
      return previewPlacement(placement, dragVisual.origin, {
        shipId: dragVisual.shipId,
        orientation: dragVisual.orientation,
      })
    }
    if (!hover || !placement.selectedId) return null
    if (selectedPlacedShip && occupied.get(key(hover))?.id === selectedPlacedShip.id) {
      return null
    }
    return previewPlacement(placement, hover)
  }, [dragVisual, hover, occupied, placement, selectedPlacedShip])

  const previewCells = useMemo(
    () => new Set(activePreview ? activePreview.inBoundsCells.map(key) : []),
    [activePreview],
  )

  const handleRotateKey = useCallback(() => {
    const drag = dragRef.current
    if (drag && drag.active) {
      const nextOrientation: Orientation = drag.orientation === 'h' ? 'v' : 'h'
      drag.orientation = nextOrientation
      const nextOrigin = drag.lastCell
        ? dragOriginFromCell(drag.lastCell, drag.grabOffset, nextOrientation)
        : drag.origin
      drag.origin = nextOrigin
      setDragVisual((prev) =>
        prev ? { ...prev, orientation: nextOrientation, origin: nextOrigin } : prev,
      )
      audio.play('tick')
      return
    }
    const current = placementRef.current
    const result = rotateSelected(current)
    if (!result.ok) {
      if (result.error === 'no-selection') {
        fail(NO_SELECTION_ROTATE)
        return
      }
      if (result.error !== 'not-placed' && result.ship) {
        fail(`Can't rotate the ${result.ship.name}: ${PLACEMENT_ERROR_TEXT[result.error]}`)
      }
      return
    }
    setPlacement(result.state)
    audio.play('tick')
    if ('ship' in result) {
      setHover(null)
      setMessage(`${result.ship.name} rotated.`)
    }
  }, [fail])

  const handleShuffle = useCallback(() => {
    const next = shuffleFleet(placementRef.current, createRng(randomSeed()))
    placementRef.current = next
    setPlacement(next)
    const lead = next.ships[0]
    setMessage(
      lead ? `Fleet shuffled. ${lead.name} now at ${coordLabel(lead.origin)}.` : 'Fleet shuffled.',
    )
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (startedRef.current) return
      if (e.ctrlKey || e.metaKey || e.altKey) return
      if (e.key === 'r' || e.key === 'R') {
        e.preventDefault()
        handleRotateKey()
      } else if (e.key === 'Enter' || e.key === ' ') {
        lastPointerTypeRef.current = 'keyboard'
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [handleRotateKey])

  const startDrag = useCallback(
    (session: DragSession) => {
      dragRef.current = session
      lastDragErrorKeyRef.current = null

      const onMove = (e: PointerEvent) => {
        const active = dragRef.current
        if (!active || e.pointerId !== active.pointerId) return
        const dist = Math.hypot(e.clientX - active.startX, e.clientY - active.startY)
        if (!active.active && dist < DRAG_THRESHOLD_PX) return

        if (!active.active) {
          active.active = true
          setPlacement((prev) => selectShip(prev, active.shipId))
        }
        const cell = coordFromPoint(gridRef.current, e.clientX, e.clientY)
        active.lastCell = cell
        const origin = cell ? dragOriginFromCell(cell, active.grabOffset, active.orientation) : null
        active.origin = origin
        setDragVisual({
          shipId: active.shipId,
          orientation: active.orientation,
          origin,
        })

        if (origin) {
          const preview = previewPlacement(placementRef.current, origin, {
            shipId: active.shipId,
            orientation: active.orientation,
          })
          if (preview?.error) {
            const errKey = `${origin.r},${origin.c},${preview.error}`
            if (lastDragErrorKeyRef.current !== errKey) {
              lastDragErrorKeyRef.current = errKey
              audio.play('error')
            }
          } else {
            lastDragErrorKeyRef.current = null
          }
        } else {
          lastDragErrorKeyRef.current = null
        }
      }

      const cleanup = () => {
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
        window.removeEventListener('pointercancel', onCancel)
        dragCleanupRef.current = null
      }

      const finish = (e: PointerEvent, cancelled: boolean) => {
        const active = dragRef.current
        if (!active || e.pointerId !== active.pointerId) return
        cleanup()
        dragRef.current = null
        setDragVisual(null)
        lastDragErrorKeyRef.current = null

        if (!active.active || cancelled) return

        suppressClickRef.current = true
        window.setTimeout(() => {
          suppressClickRef.current = false
        }, 0)

        if (!active.origin) return

        const current = placementRef.current
        const res = placeSelectedShip(current, active.origin, {
          shipId: active.shipId,
          orientation: active.orientation,
        })

        if (!res.ok) {
          if (res.error !== 'no-selection') fail(PLACEMENT_ERROR_TEXT[res.error])
          return
        }
        setPlacement(res.state)
        audio.play('tick')
        setMessage(
          res.moved
            ? `${res.ship.name} moved to ${coordLabel(res.ship.origin)}.`
            : `${res.ship.name} placed at ${coordLabel(res.ship.origin)}.`,
        )
      }

      const onUp = (e: PointerEvent) => finish(e, false)
      const onCancel = (e: PointerEvent) => finish(e, true)

      dragCleanupRef.current?.()
      dragCleanupRef.current = cleanup
      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
      window.addEventListener('pointercancel', onCancel)
    },
    [fail],
  )

  const handleTrayPointerDown = useCallback(
    (shipId: string, e: ReactPointerEvent<HTMLButtonElement>) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      lastPointerTypeRef.current = e.pointerType
      const existing = placementRef.current.ships.find((s) => s.id === shipId)
      const orientation = existing ? existing.orientation : placementRef.current.orientation
      startDrag({
        shipId,
        fromGrid: Boolean(existing),
        orientation,
        grabOffset: 0,
        pointerId: e.pointerId,
        pointerType: e.pointerType,
        startX: e.clientX,
        startY: e.clientY,
        active: false,
        origin: null,
        lastCell: null,
      })
    },
    [startDrag],
  )

  const handleGridPointerDown = useCallback(
    (coord: Coord, e: ReactPointerEvent<HTMLButtonElement>) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return
      lastPointerTypeRef.current = e.pointerType
      const existing = occupied.get(key(coord))
      if (!existing) return
      const grabOffset =
        existing.orientation === 'h' ? coord.c - existing.origin.c : coord.r - existing.origin.r
      startDrag({
        shipId: existing.id,
        fromGrid: true,
        orientation: existing.orientation,
        grabOffset,
        pointerId: e.pointerId,
        pointerType: e.pointerType,
        startX: e.clientX,
        startY: e.clientY,
        active: false,
        origin: existing.origin,
        lastCell: coord,
      })
    },
    [occupied, startDrag],
  )

  const handleSelectShip = useCallback((shipId: string) => {
    if (suppressClickRef.current) return
    const next = selectShip(placementRef.current, shipId)
    setPlacement(next)
    const spec = FLEET.find((s) => s.id === shipId)
    if (!spec) return
    const placed = next.ships.some((s) => s.id === shipId)
    const touch = lastPointerTypeRef.current === 'touch'
    setMessage(
      placed ? selectedPlacedMessage(spec.name, touch) : selectedUnplacedMessage(spec.name, touch),
    )
  }, [])

  const onCellClick = useCallback(
    (coord: Coord) => {
      if (suppressClickRef.current) return
      const current = placementRef.current
      const existing = occupied.get(key(coord))

      if (existing) {
        // On touch screens: first tap selects a placed ship, tapping again rotates it.
        if (lastPointerTypeRef.current === 'touch' && current.selectedId !== existing.id) {
          setPlacement(selectShip(current, existing.id))
          audio.play('tick')
          setMessage(selectedPlacedMessage(existing.name, true))
          return
        }
        const rotated = rotatePlacedShip(current, existing.id)
        if (!rotated.ok) {
          setPlacement(selectShip(current, existing.id))
          setHover(null)
          if (rotated.error !== 'not-placed') {
            fail(`Can't rotate the ${existing.name}: ${PLACEMENT_ERROR_TEXT[rotated.error]}`)
          }
          return
        }
        setPlacement(rotated.state)
        setHover(null)
        audio.play('tick')
        setMessage(`${rotated.ship.name} rotated.`)
        return
      }

      if (!current.selectedId) {
        fail(allPlacedMessage(lastPointerTypeRef.current === 'touch'))
        return
      }

      const res = placeSelectedShip(current, coord)
      if (!res.ok) {
        if (res.error !== 'no-selection') fail(PLACEMENT_ERROR_TEXT[res.error])
        return
      }
      setPlacement(res.state)
      audio.play('tick')
      setMessage(
        res.moved
          ? `${res.ship.name} moved to ${coordLabel(res.ship.origin)}.`
          : `${res.ship.name} placed at ${coordLabel(res.ship.origin)}.`,
      )
    },
    [fail, occupied],
  )

  const cell = (coord: Coord): CellInfo => {
    const ship = occupied.get(key(coord))
    const inPreview = previewCells.has(key(coord))
    if (isRock(rocks, coord)) {
      return {
        className: `cell--rock${inPreview ? ' cell--preview-bad' : ''}`,
        label: `${coordLabel(coord)}, ${boulderState(rocks, coord)}`,
        rock: true,
      }
    }
    const classes = [
      ship ? `cell--ship ship--${shipTypeOf(ship)}` : '',
      ship && placement.selectedId === ship.id ? 'cell--ship-selected' : '',
      inPreview ? (activePreview?.error ? 'cell--preview-bad' : 'cell--preview') : '',
    ].filter(Boolean)
    return {
      className: classes.join(' '),
      label: `${coordLabel(coord)}${ship ? `, ${ship.name}. Activate to rotate` : ', empty sand'}`,
    }
  }

  const shipLayer = (
    <PlacementShipLayer
      ships={placement.ships}
      selectedId={placement.selectedId}
      dragShipId={dragVisual?.shipId ?? null}
      previewCandidate={activePreview && !activePreview.error ? activePreview.candidate : null}
      faction={faction}
    />
  )

  const allPlaced = isFleetComplete(placement.ships)
  const remaining = shipsRemaining(placement.ships)
  const disconnected = connectionStatus !== 'connected'
  const effectiveStarting = (starting && !mpError && !disconnected) || submitting
  const locked = effectiveStarting || waitingForOpponent

  useEffect(() => {
    if (!mpError && !disconnected) return
    startedRef.current = false
    if (startTimerRef.current !== null) {
      window.clearTimeout(startTimerRef.current)
      startTimerRef.current = null
    }
  }, [mpError, disconnected])

  const handleStartBattle = () => {
    if (waitingForOpponent || submitting || disconnected) return
    const ships = placementRef.current.ships
    if (!canStartBattle(ships, startedRef.current)) {
      if (startedRef.current) return
      const left = shipsRemaining(ships)
      fail(`Place ${left} more ${left === 1 ? 'ship' : 'ships'} first.`)
      return
    }
    startedRef.current = true
    dragCleanupRef.current?.()
    dragRef.current = null
    setDragVisual(null)
    setStarting(true)
    audio.play('confirm')
    setMessage(
      backLabel === 'Leave'
        ? 'Fleet locked. Waiting for opponent.'
        : 'Fleet locked. The battle begins.',
    )
    const fleet = [...ships]
    startTimerRef.current = window.setTimeout(() => onConfirm(fleet), START_BATTLE_DELAY_MS)
  }

  // Once the battle is starting (or waiting in MP), swallow grid/dock input; allow header Leave in MP.
  const blockWhileStarting = (e: {
    target?: EventTarget | null
    stopPropagation: () => void
    preventDefault?: () => void
  }) => {
    if (!startedRef.current && !waitingForOpponent) return
    if (
      waitingForOpponent &&
      e.target instanceof Element &&
      e.target.closest('.placement__header')
    ) {
      return
    }
    e.stopPropagation()
    e.preventDefault?.()
  }

  return (
    <div
      className={`screen placement${locked ? ' is-starting' : ''}`}
      data-faction={faction}
      style={factionCssVars(faction) as CSSProperties}
      aria-busy={locked}
      onClickCapture={blockWhileStarting}
      onPointerDownCapture={blockWhileStarting}
      onKeyDownCapture={(e) => {
        if (startedRef.current || waitingForOpponent) {
          if (
            waitingForOpponent &&
            e.target instanceof Element &&
            e.target.closest('.placement__header')
          ) {
            return
          }
          e.stopPropagation()
        }
      }}
    >
      <header className="screen__header placement__header">
        <SoundButton sound="back" className="btn btn--small" onClick={onBack}>
          {backLabel}
        </SoundButton>
        <h2>Deploy your fleet</h2>
        <span className="faction-pill">{labels.player}</span>
        <SoundButton
          className="icon-btn placement__help-btn"
          aria-label="Placement guide"
          aria-expanded={guideOpen}
          title="Placement guide"
          onClick={() => setGuideOpen((o) => !o)}
        >
          ?
        </SoundButton>
      </header>

      <PlacementGuide open={guideOpen} onDismiss={() => setGuideOpen(false)} />

      <div className="placement__body">
        <div className="placement__board-col">
          <Grid
            label="Your dunes. Place your ships."
            className="placement__grid"
            gridRef={gridRef}
            shipLayer={shipLayer}
            cell={cell}
            onCellClick={onCellClick}
            onCellHover={setHover}
            onCellPointerDown={handleGridPointerDown}
          />
        </div>

        <aside className="dock" aria-label="Fleet">
          <ShipTray
            ships={placement.ships}
            selectedId={placement.selectedId}
            faction={faction}
            onSelect={handleSelectShip}
            onShipPointerDown={handleTrayPointerDown}
          />

          <div className="dock__actions">
            <SoundButton
              className="btn btn--small"
              aria-label="Shuffle fleet"
              title="Place every ship at random, clear of boulders"
              onClick={handleShuffle}
            >
              Shuffle
            </SoundButton>
            <SoundButton
              className="btn btn--small"
              onClick={() => {
                setPlacement((prev) => clearFleet(prev))
                setMessage('Fleet cleared.')
              }}
            >
              Clear
            </SoundButton>
          </div>

          <p className="dock__message" role="status" aria-live="polite">
            {disconnected ? 'Connection lost. Reconnecting…' : (mpError ?? message)}
          </p>

          <div className="dock__start">
            <SoundButton
              sound={null}
              className="btn btn--primary"
              aria-disabled={!allPlaced || locked || disconnected}
              aria-describedby={startHintId}
              onClick={handleStartBattle}
            >
              {waitingForOpponent
                ? 'Waiting for opponent…'
                : submitting
                  ? 'Locking fleet…'
                  : 'Start Battle'}
            </SoundButton>
            <p id={startHintId} className="dock__start-hint" data-remaining={remaining}>
              {disconnected
                ? 'Reconnecting to server…'
                : waitingForOpponent
                  ? 'Fleet locked. Waiting for opponent…'
                  : opponentReady && allPlaced
                    ? 'Opponent is ready. Press Start Battle.'
                    : startBattleHint(remaining, effectiveStarting)}
            </p>
          </div>
        </aside>
      </div>
    </div>
  )
}
