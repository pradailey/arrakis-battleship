import type { PointerEvent } from 'react'
import { shipTypeOf } from '../assets/ships'
import type { PlacedShip, ShipSpec } from '../game'
import { FLEET } from '../game'
import type { FactionId } from '../game/faction'
import { ShipArt } from './ShipArt'
import { SoundButton } from './SoundButton'

type Props = {
  fleet?: readonly ShipSpec[]
  ships: readonly PlacedShip[]
  selectedId: string | null
  faction: FactionId
  onSelect: (shipId: string) => void
  onShipPointerDown?: (shipId: string, event: PointerEvent<HTMLButtonElement>) => void
}

const CheckIcon = () => (
  <svg
    className="dock__check-icon"
    viewBox="0 0 16 16"
    width="14"
    height="14"
    aria-hidden="true"
  >
    <path
      d="M3 8.5l3.2 3.2L13 4.5"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
    />
  </svg>
)

export function ShipTray({
  fleet = FLEET,
  ships,
  selectedId,
  faction,
  onSelect,
  onShipPointerDown,
}: Props) {
  return (
    <ul className="dock__list" aria-label="Ships">
      {fleet.map((spec) => {
        const placed = ships.some((s) => s.id === spec.id)
        const isSelected = selectedId === spec.id
        const artType = shipTypeOf(spec)
        return (
          <li key={spec.id}>
            <SoundButton
              className={`dock__ship${isSelected ? ' is-selected' : ''}${placed ? ' is-placed' : ''}`}
              aria-pressed={isSelected}
              data-ship-id={spec.id}
              data-placed={placed ? 'true' : 'false'}
              onPointerDown={(e) => onShipPointerDown?.(spec.id, e)}
              onClick={() => onSelect(spec.id)}
            >
              <span className="dock__icon" aria-hidden="true">
                <ShipArt
                  type={artType}
                  length={spec.size}
                  orientation="h"
                  state="normal"
                  faction={faction}
                  cellSize={14}
                  gap={1}
                  decorative
                />
              </span>
              <span className="dock__name">{spec.name}</span>
              <span className="dock__length" aria-label={`${spec.size} cells`}>
                {spec.size}
              </span>
              {placed && (
                <span className="dock__check" aria-label="Placed" title="Placed">
                  <CheckIcon />
                </span>
              )}
            </SoundButton>
          </li>
        )
      })}
    </ul>
  )
}
