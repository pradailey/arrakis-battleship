import type { CSSProperties } from 'react'
import { DESIGN_LENGTH, SHIP_TYPE_NAMES, shipArtFor, type ShipType } from '../assets/ships'
import type { Orientation } from '../game'

import type { FactionId } from '../game/faction'

export type Faction = FactionId
/** `sunk` draws the aerial wreck art with a dashed outline and a broken-hull marker. */
export type ShipArtState = 'normal' | 'damaged' | 'sunk'

export type ShipArtProps = {
  type: ShipType
  /** Length in cells. The art is drawn to fill exactly this many cells. */
  length: number
  orientation: Orientation
  state: ShipArtState
  faction: Faction
  /** Cell size in px. Without it the art fills its container's width at the right aspect ratio. */
  cellSize?: number
  /** Gap in px between grid cells, so the art spans the gaps too. */
  gap?: number
  /** Hide from assistive tech when a surrounding element (such as a grid cell) already labels it. */
  decorative?: boolean
  className?: string
}

const UNIT = 100
/** Light rim so dark hulls stay readable on dark trays and on sand. */
const HALO = 'drop-shadow(0 0 1.5px rgb(255 236 200 / 85%))'

const FACTION_NAMES: Record<Faction, string> = { fremen: 'Fremen', harkonnen: 'Harkonnen' }
const STATE_TEXT: Record<ShipArtState, string> = {
  normal: 'intact',
  damaged: 'damaged',
  sunk: 'lost to the desert',
}

function shipArtLabel({
  type,
  length,
  orientation,
  state,
  faction,
}: Pick<ShipArtProps, 'type' | 'length' | 'orientation' | 'state' | 'faction'>) {
  const dir = orientation === 'h' ? 'horizontal' : 'vertical'
  return `${FACTION_NAMES[faction]} ${SHIP_TYPE_NAMES[type]}, ${length} cells, ${dir}, ${STATE_TEXT[state]}`
}

function Damage({ length }: { length: number }) {
  return (
    <g className="ship-art__damage">
      {Array.from({ length }, (_, i) => {
        const x = i * UNIT + 50
        return i % 2 === 0 ? (
          <g key={i}>
            <ellipse cx={x} cy={52} rx={20} ry={14} fill="#1d0f08" opacity={0.45} />
            <path
              className="ship-art__crack"
              d={`M${x - 24} 30l14 12-8 10 18 8-6 12 16 6`}
              fill="none"
              stroke="#1d0f08"
              strokeWidth={5}
              strokeLinejoin="bevel"
            />
            <path
              d={`M${x + 6} 44l6-12 4 10 6-6-2 14z`}
              fill="#ff8a2a"
              stroke="#5b1d05"
              strokeWidth={2}
            />
          </g>
        ) : (
          <g key={i} className="ship-art__smoke" fill="#8d8a86" stroke="#3a3836" strokeWidth={2}>
            <circle cx={x - 8} cy={44} r={11} opacity={0.8} />
            <circle cx={x + 8} cy={36} r={8} opacity={0.7} />
            <circle cx={x + 2} cy={56} r={7} opacity={0.6} />
          </g>
        )
      })}
    </g>
  )
}

/** Bold two-tone dashes round the whole wreck: dark and light, so it reads on any sand. */
function SunkOutline({ length }: { length: number }) {
  const rect = { x: 4, y: 4, width: length * UNIT - 8, height: UNIT - 8, rx: 10, fill: 'none' }
  return (
    <g className="ship-art__outline">
      <rect {...rect} stroke="#120a04" strokeWidth={5} vectorEffect="non-scaling-stroke" />
      <rect
        {...rect}
        stroke="#fff4dc"
        strokeWidth={3}
        strokeDasharray="7 5"
        vectorEffect="non-scaling-stroke"
      />
    </g>
  )
}

/** A broken-hull badge at the wreck's centre: a split ring with a jagged crack through it. */
function SunkMarker({ length }: { length: number }) {
  const cx = (length * UNIT) / 2
  return (
    <g className="ship-art__marker" transform={`translate(${cx} 50)`}>
      <circle r={30} fill="#120a04" fillOpacity={0.82} stroke="#fff4dc" strokeWidth={6} />
      <path
        d="M-22-22-6-8-14 2 4 10-2 18 22 22"
        fill="none"
        stroke="#120a04"
        strokeWidth={14}
        strokeLinejoin="bevel"
      />
      <path
        d="M-22-22-6-8-14 2 4 10-2 18 22 22"
        fill="none"
        stroke="#fff4dc"
        strokeWidth={6}
        strokeLinejoin="bevel"
      />
    </g>
  )
}

/**
 * Top-down art for one ship. Drawn nose-right in a horizontal frame of `length` cells and rotated
 * a quarter turn for vertical ships. Render hit markers above it: the art ignores pointer events.
 */
export function ShipArt(props: ShipArtProps) {
  const { type, orientation, state, faction, cellSize, gap = 0, decorative, className } = props
  const length =
    Number.isFinite(props.length) && props.length >= 1
      ? Math.round(props.length)
      : DESIGN_LENGTH[type]
  const vertical = orientation === 'v'
  const long = length * UNIT
  const [vbW, vbH] = vertical ? [UNIT, long] : [long, UNIT]
  const span = cellSize === undefined ? undefined : length * cellSize + (length - 1) * gap
  const size =
    cellSize === undefined
      ? { width: '100%' }
      : vertical
        ? { width: cellSize, height: span }
        : { width: span, height: cellSize }
  const style: CSSProperties = { display: 'block', pointerEvents: 'none', overflow: 'visible' }
  if (cellSize === undefined) style.aspectRatio = `${vbW} / ${vbH}`
  const a11y = decorative
    ? { 'aria-hidden': true as const }
    : { role: 'img', 'aria-label': shipArtLabel({ ...props, length }) }

  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      viewBox={`0 0 ${vbW} ${vbH}`}
      preserveAspectRatio="none"
      {...size}
      {...a11y}
      focusable="false"
      className={`ship-art ship-art--${type} ship-art--${faction} ship-art--${state} ${className ?? ''}`.trim()}
      data-ship={type}
      data-faction={faction}
      data-state={state}
      data-orientation={orientation}
      style={style}
    >
      <g transform={vertical ? `translate(${UNIT} 0) rotate(90)` : undefined}>
        <image
          className="ship-art__hull"
          href={shipArtFor(faction, type, state === 'sunk')}
          width={long}
          height={UNIT}
          preserveAspectRatio="none"
          style={{ filter: state === 'sunk' ? `${HALO} grayscale(0.75) brightness(0.8)` : HALO }}
        />
        {state === 'damaged' && <Damage length={length} />}
        {state === 'sunk' && <SunkOutline length={length} />}
        {state === 'sunk' && <SunkMarker length={length} />}
      </g>
    </svg>
  )
}
