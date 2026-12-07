import type { ReactNode } from 'react'
import type { Coord } from '../game'
import { BOARD_SIZE } from '../game'
import { useGridNavigation } from '../hooks/useGridNavigation'

export type CellInfo = {
  className?: string
  label: string
  content?: ReactNode
  disabled?: boolean
}

type Props = {
  label: string
  cell: (coord: Coord) => CellInfo
  onCellClick?: (coord: Coord) => void
  onCellHover?: (coord: Coord | null) => void
  disabled?: boolean
  className?: string
}

const COLS = Array.from({ length: BOARD_SIZE }, (_, i) => String.fromCharCode(65 + i))
const ROWS = Array.from({ length: BOARD_SIZE }, (_, i) => i)

export function Grid({ label, cell, onCellClick, onCellHover, disabled, className = '' }: Props) {
  const nav = useGridNavigation(onCellHover)
  return (
    <div className={`grid-wrap ${className}`}>
      <div className="grid-cols" aria-hidden="true">
        {COLS.map((c) => (
          <span key={c}>{c}</span>
        ))}
      </div>
      <div className="grid-rows" aria-hidden="true">
        {ROWS.map((r) => (
          <span key={r}>{r + 1}</span>
        ))}
      </div>
      <div
        className={`grid${disabled ? ' grid--disabled' : ''}`}
        role="grid"
        aria-label={label}
        aria-disabled={disabled || undefined}
        onPointerLeave={() => onCellHover?.(null)}
      >
        {ROWS.map((r) => (
          <div className="grid__row" role="row" key={r}>
            {COLS.map((_, c) => {
              const coord = { r, c }
              const info = cell(coord)
              return (
                <div role="gridcell" key={c} className="grid__cell-wrap">
                  <button
                    type="button"
                    ref={nav.register(coord)}
                    className={`cell ${info.className ?? ''}`}
                    tabIndex={nav.isTabStop(coord) ? 0 : -1}
                    aria-label={info.label}
                    aria-disabled={disabled || info.disabled || undefined}
                    onFocus={() => {
                      nav.setFocus(coord)
                      onCellHover?.(coord)
                    }}
                    onPointerEnter={() => onCellHover?.(coord)}
                    onKeyDown={(e) => nav.onKeyDown(e, coord)}
                    onClick={() => {
                      if (!disabled) onCellClick?.(coord)
                    }}
                  >
                    {info.content}
                  </button>
                </div>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}

export const HitMarker = () => (
  <svg className="marker marker--hit" viewBox="0 0 20 20" aria-hidden="true">
    <path d="M10 1l2.2 5.3L18 5l-3.6 4.4L19 13l-5.6-.2L12 19l-2-5-2 5-1.4-6.2L1 13l4.6-3.6L2 5l5.8 1.3z" />
  </svg>
)

export const MissMarker = () => (
  <svg className="marker marker--miss" viewBox="0 0 20 20" aria-hidden="true">
    <circle cx="10" cy="10" r="4.5" />
  </svg>
)

export const SunkMarker = () => (
  <svg className="marker marker--sunk" viewBox="0 0 20 20" aria-hidden="true">
    <path d="M4 4l12 12M16 4L4 16" />
  </svg>
)
