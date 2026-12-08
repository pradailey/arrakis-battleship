import type { KeyboardEvent, ReactNode } from 'react'
import { useEffect, useId, useRef, useState } from 'react'
import type { Orientation } from '../game'
import type { FactionId } from '../game/faction'
import type { NormalWeaponId, PowerId } from '../game/powers'
import { FACTION_POWER, FACTION_WEAPON, lockTooltip, NORMAL_WEAPONS, POWERS } from '../game/powers'

export type WeaponSlot = 'normal' | 'special'

/** How long the special glows after it unlocks. */
const UNLOCK_HIGHLIGHT_MS = 1600

type Props = {
  faction: FactionId
  selected: WeaponSlot
  /** Moves left until the special unlocks (0 once it has). */
  movesLeft: number
  spent: boolean
  /** The bot's turn, an animation or the end of the match: nothing in the bar responds. */
  disabled: boolean
  orientation: Orientation
  /** Text for the Confirm button once a special target is aimed (touch), or null. */
  confirmLabel: string | null
  onSelect: (slot: WeaponSlot) => void
  onRotate: () => void
  onConfirm: () => void
  /** Bumped by the parent when a locked shortcut is pressed, to show the tooltip. */
  tooltipPing?: number
  /** Called once when the unlocked special is first shown on an active bar. */
  onUnlocked?: () => void
}

/** Original icons: a dart, a shell, a thumper stake and a beam. */
export function WeaponIcon({ id }: { id: NormalWeaponId | PowerId }): ReactNode {
  const paths: Record<NormalWeaponId | PowerId, ReactNode> = {
    maula: (
      <>
        <path d="M3 21L15 9" strokeWidth="2.2" />
        <path d="M15 9l6-6-2 7z" fill="currentColor" />
        <path d="M5 15l4 4M3 17l4 4" strokeWidth="1.6" />
      </>
    ),
    artillery: (
      <>
        <path d="M7 4h6l4 5v10a2 2 0 01-2 2H7a2 2 0 01-2-2V9z" fill="currentColor" stroke="none" />
        <path d="M5 14h12M5 17h12" stroke="var(--weapon-icon-cut, #000)" strokeWidth="1.4" />
        <path d="M10 4V1" strokeWidth="2" />
      </>
    ),
    thumper: (
      <>
        <path d="M12 2v15" strokeWidth="2.4" />
        <path d="M8 6h8v3H8z" fill="currentColor" />
        <path d="M12 17l-2 4h4z" fill="currentColor" />
        <path
          d="M4 18c2-2 4-2 4 0M16 18c0-2 2-2 4 0M2 22c3-3 6-3 6 0M16 22c0-3 3-3 6 0"
          strokeWidth="1.4"
        />
      </>
    ),
    lasgun: (
      <>
        <path d="M3 5h10l3 2-3 2H3z" fill="currentColor" stroke="none" />
        <path d="M14 7L22 21" strokeWidth="2.4" />
        <path d="M19 18l3 3M22 17l-1 4" strokeWidth="1.4" />
      </>
    ),
  }
  return (
    <svg
      className="weapon__icon"
      viewBox="0 0 24 24"
      width="26"
      height="26"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      data-icon={id}
    >
      {paths[id]}
    </svg>
  )
}

/**
 * The weapon bar under the player's board: the faction's normal weapon and its one-time special.
 * The special stays focusable while locked or spent (aria-disabled) so its tooltip can be read.
 */
export function WeaponBar(props: Props) {
  const { faction, selected, movesLeft, spent, disabled, onUnlocked } = props
  const normal = NORMAL_WEAPONS[FACTION_WEAPON[faction]]
  const power = POWERS[FACTION_POWER[faction]]
  const locked = movesLeft > 0
  const unavailable = locked || spent
  const tipId = useId()
  const [tipShown, setTipShown] = useState(false)
  const [fresh, setFresh] = useState(false)
  const buttons = useRef<(HTMLButtonElement | null)[]>([])
  const announced = useRef(false)

  const tip = spent ? 'Spent' : locked ? lockTooltip(movesLeft) : power.summary

  // Tap or a locked shortcut: show the tooltip for a moment.
  const showTip = () => setTipShown(true)
  useEffect(() => {
    if (!tipShown) return
    const id = setTimeout(() => setTipShown(false), 2200)
    return () => clearTimeout(id)
  }, [tipShown])
  const [seenPing, setSeenPing] = useState(props.tooltipPing)
  if (props.tooltipPing !== seenPing) {
    setSeenPing(props.tooltipPing)
    setTipShown(true)
  }

  const ready = !unavailable && !disabled
  useEffect(() => {
    if (!ready || announced.current) return
    announced.current = true
    onUnlocked?.()
    setFresh(true)
    const id = setTimeout(() => setFresh(false), UNLOCK_HIGHLIGHT_MS)
    return () => clearTimeout(id)
  }, [ready, onUnlocked])

  const choose = (slot: WeaponSlot) => {
    if (disabled) return
    if (slot === 'special' && unavailable) {
      showTip()
      return
    }
    props.onSelect(slot)
  }

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (
      e.key !== 'ArrowLeft' &&
      e.key !== 'ArrowRight' &&
      e.key !== 'ArrowUp' &&
      e.key !== 'ArrowDown'
    )
      return
    e.preventDefault()
    buttons.current[index === 0 ? 1 : 0]?.focus()
  }

  return (
    <div
      className={`weapon-bar${disabled ? ' weapon-bar--disabled' : ''}`}
      role="toolbar"
      aria-label="Weapons"
      aria-disabled={disabled || undefined}
      data-testid="weapon-bar"
    >
      <button
        ref={(el) => {
          buttons.current[0] = el
        }}
        type="button"
        className="weapon weapon--normal"
        aria-pressed={selected === 'normal'}
        aria-disabled={disabled || undefined}
        aria-keyshortcuts="1"
        data-weapon={FACTION_WEAPON[faction]}
        onClick={() => choose('normal')}
        onKeyDown={(e) => onKeyDown(e, 0)}
      >
        <WeaponIcon id={FACTION_WEAPON[faction]} />
        <span className="weapon__name">{normal.name}</span>
        <kbd className="keycap">1</kbd>
      </button>
      <span className="weapon__wrap weapon__wrap--special">
        <button
          ref={(el) => {
            buttons.current[1] = el
          }}
          type="button"
          className={`weapon weapon--special${unavailable ? ' weapon--locked' : ''}${fresh ? ' weapon--fresh' : ''}`}
          aria-pressed={selected === 'special'}
          aria-disabled={disabled || unavailable || undefined}
          aria-describedby={tipId}
          aria-keyshortcuts="2"
          data-weapon={power.id}
          data-state={spent ? 'spent' : locked ? 'locked' : 'ready'}
          onClick={() => choose('special')}
          onPointerDown={(e) => {
            if (e.pointerType === 'touch' && unavailable) showTip()
          }}
          onKeyDown={(e) => onKeyDown(e, 1)}
        >
          <WeaponIcon id={power.id} />
          <span className="weapon__name">{power.name}</span>
          {spent ? <span className="weapon__spent">Spent</span> : <kbd className="keycap">2</kbd>}
        </button>
        <span
          id={tipId}
          role="tooltip"
          className={`weapon__tip${tipShown ? ' weapon__tip--shown' : ''}`}
          data-testid="weapon-tooltip"
        >
          {tip}
        </span>
      </span>
      {selected === 'special' && !disabled && (
        <div className="weapon-bar__aim">
          {power.id === 'lasgun' && (
            <button type="button" className="btn btn--small" onClick={props.onRotate}>
              {props.orientation === 'h' ? 'Row' : 'Column'} <kbd className="keycap">R</kbd>
            </button>
          )}
          {props.confirmLabel ? (
            <button
              type="button"
              className="btn btn--small btn--primary weapon-bar__confirm"
              onClick={props.onConfirm}
            >
              {props.confirmLabel}
            </button>
          ) : (
            <span className="weapon-bar__hint">Aim on the enemy dunes</span>
          )}
          <button type="button" className="btn btn--small" onClick={() => choose('normal')}>
            Cancel <kbd className="keycap">Esc</kbd>
          </button>
        </div>
      )}
    </div>
  )
}
