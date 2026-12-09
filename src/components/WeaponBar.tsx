import type { KeyboardEvent, ReactNode } from 'react'
import { useEffect, useId, useRef, useState } from 'react'
import type { Orientation } from '../game'
import type { FactionId } from '../game/faction'
import type { NormalWeaponId, PowerId } from '../game/powers'
import {
  FACTION_POWER,
  FACTION_WEAPON,
  NORMAL_WEAPONS,
  POWER_MAX_CHARGES,
  POWERS,
  weaponTipLines,
} from '../game/powers'
import { WeaponTooltip } from './WeaponTooltip'

export type WeaponSlot = 'normal' | 'special'

/** How long the special flashes after it earns a charge. */
const CHARGE_HIGHLIGHT_MS = 1600
/** How long a tap or a refused shortcut keeps a tooltip open. */
const TIP_PING_MS = 2200

type Props = {
  faction: FactionId
  selected: WeaponSlot
  /** Special charges stored (0 to POWER_MAX_CHARGES). */
  charges: number
  /** Moves left until the next charge (1 to POWER_RECHARGE_MOVES). */
  movesLeft: number
  /** The bot's turn, an animation or the end of the match: nothing in the bar responds. */
  disabled: boolean
  orientation: Orientation
  /** Text for the Confirm button once a special target is aimed (touch), or null. */
  confirmLabel: string | null
  /** Replaces the aiming hint, e.g. when the aimed area is blocked. */
  aimHint?: string | null
  onSelect: (slot: WeaponSlot) => void
  onRotate: () => void
  onConfirm: () => void
  /** Bumped by the parent when a locked shortcut is pressed, to show the tooltip. */
  tooltipPing?: number
  /** Called each time a newly earned charge is first shown on an active bar. */
  onCharged?: () => void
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
 * The weapon bar under the player's board: the faction's normal weapon and its rechargeable
 * special. With no charge the special stays focusable (aria-disabled) so its tooltip can be read.
 * Both tooltips float in a portal above the boards.
 */
export function WeaponBar(props: Props) {
  const { faction, selected, charges, movesLeft, disabled, onCharged } = props
  const normal = NORMAL_WEAPONS[FACTION_WEAPON[faction]]
  const power = POWERS[FACTION_POWER[faction]]
  const unavailable = charges === 0
  const ids = { normal: useId(), special: useId() }
  const [pinged, setPinged] = useState<WeaponSlot | null>(null)
  const [hovered, setHovered] = useState<WeaponSlot | null>(null)
  const [focused, setFocused] = useState<WeaponSlot | null>(null)
  const [fresh, setFresh] = useState(false)
  const [pendingCue, setPendingCue] = useState(false)
  const [cues, setCues] = useState(0)
  const cuesPlayed = useRef(0)
  const normalButton = useRef<HTMLButtonElement | null>(null)
  const specialButton = useRef<HTMLButtonElement | null>(null)

  // Tap or a locked shortcut: show the tooltip for a moment.
  const showTip = (slot: WeaponSlot) => setPinged(slot)
  useEffect(() => {
    if (!pinged) return
    const id = setTimeout(() => setPinged(null), TIP_PING_MS)
    return () => clearTimeout(id)
  }, [pinged])
  const [seenPing, setSeenPing] = useState(props.tooltipPing)
  if (props.tooltipPing !== seenPing) {
    setSeenPing(props.tooltipPing)
    setPinged('special')
  }

  // Every charge earned plays the cue and flashes the button once the bar is active again.
  const [seenCharges, setSeenCharges] = useState(charges)
  if (charges !== seenCharges) {
    setSeenCharges(charges)
    if (charges > seenCharges) setPendingCue(true)
  }
  if (pendingCue && !disabled) {
    setPendingCue(false)
    setCues((n) => n + 1)
    setFresh(true)
  }
  useEffect(() => {
    if (cues === cuesPlayed.current) return
    cuesPlayed.current = cues
    onCharged?.()
  }, [cues, onCharged])
  useEffect(() => {
    if (!fresh) return
    const id = setTimeout(() => setFresh(false), CHARGE_HIGHLIGHT_MS)
    return () => clearTimeout(id)
  }, [fresh])

  const choose = (slot: WeaponSlot) => {
    if (disabled) return
    if (slot === 'special' && unavailable) {
      showTip('special')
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
    ;(index === 0 ? specialButton : normalButton).current?.focus()
  }

  const tipOpen = (slot: WeaponSlot) => pinged === slot || hovered === slot || focused === slot
  const tipEvents = (slot: WeaponSlot) => ({
    onPointerEnter: (e: { pointerType: string }) => {
      if (e.pointerType !== 'touch') setHovered(slot)
    },
    // Touch has no hover: a tap shows the tooltip for a moment.
    onPointerDown: (e: { pointerType: string }) => {
      if (e.pointerType === 'touch') showTip(slot)
    },
    onPointerLeave: () => setHovered((h) => (h === slot ? null : h)),
    onFocus: (e: { currentTarget: HTMLElement }) => {
      if (e.currentTarget.matches(':focus-visible')) setFocused(slot)
    },
    onBlur: () => setFocused((f) => (f === slot ? null : f)),
  })
  const tip = (slot: WeaponSlot) => {
    const lines = weaponTipLines(faction, slot, charges, movesLeft)
    return (
      <WeaponTooltip
        id={ids[slot]}
        anchor={slot === 'special' ? specialButton : normalButton}
        open={tipOpen(slot)}
        testId={slot === 'special' ? 'weapon-tooltip' : 'weapon-tooltip-normal'}
      >
        <strong className="weapon-tip__name">{lines.name}</strong>
        <span className="weapon-tip__summary">{lines.summary}</span>
        <span className="weapon-tip__area">Area: {lines.area}</span>
        <span className="weapon-tip__status" data-testid={`weapon-status-${slot}`}>
          {lines.status}
        </span>
      </WeaponTooltip>
    )
  }

  // A soft pulse while a charge waits unused; it stops on hover (CSS), when selected and while
  // the bar is disabled (the bot's turn and every animation).
  const pulse = !unavailable && selected !== 'special' && !disabled
  const specialClass = [
    'weapon weapon--special',
    unavailable ? 'weapon--locked' : 'weapon--charged',
    pulse ? 'weapon--pulse' : '',
    fresh ? 'weapon--fresh' : '',
  ]
    .filter(Boolean)
    .join(' ')

  return (
    <div
      className={`weapon-bar${disabled ? ' weapon-bar--disabled' : ''}`}
      role="toolbar"
      aria-label="Weapons"
      aria-disabled={disabled || undefined}
      data-testid="weapon-bar"
    >
      <span className="weapon__wrap weapon__wrap--normal">
        <button
          ref={normalButton}
          type="button"
          className="weapon weapon--normal"
          aria-pressed={selected === 'normal'}
          aria-disabled={disabled || undefined}
          aria-describedby={ids.normal}
          aria-keyshortcuts="1"
          data-weapon={FACTION_WEAPON[faction]}
          onClick={() => choose('normal')}
          onKeyDown={(e) => onKeyDown(e, 0)}
          {...tipEvents('normal')}
        >
          <WeaponIcon id={FACTION_WEAPON[faction]} />
          <span className="weapon__name">{normal.name}</span>
          <kbd className="keycap">1</kbd>
        </button>
        {tip('normal')}
      </span>
      <span className="weapon__wrap weapon__wrap--special">
        <button
          ref={specialButton}
          type="button"
          className={specialClass}
          aria-pressed={selected === 'special'}
          aria-disabled={disabled || unavailable || undefined}
          aria-describedby={ids.special}
          aria-keyshortcuts="2"
          data-weapon={power.id}
          data-state={unavailable ? 'locked' : 'ready'}
          data-charges={charges}
          onClick={() => choose('special')}
          onKeyDown={(e) => onKeyDown(e, 1)}
          {...tipEvents('special')}
        >
          <WeaponIcon id={power.id} />
          <span className="weapon__label">
            <span className="weapon__name">{power.name}</span>
            <span className="weapon__charges" data-testid="weapon-charges">
              <span className="weapon__pips" aria-hidden="true">
                {Array.from({ length: POWER_MAX_CHARGES }, (_, i) => (
                  <span
                    key={i}
                    className={`weapon__pip${i < charges ? ' weapon__pip--full' : ''}`}
                  />
                ))}
              </span>
              <span className="weapon__count" aria-hidden="true">
                ×{charges}
              </span>
              <span className="weapon__sr">
                , {charges} charge{charges === 1 ? '' : 's'}
              </span>
            </span>
          </span>
          <kbd className="keycap">2</kbd>
        </button>
        {tip('special')}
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
            <span
              className={`weapon-bar__hint${props.aimHint ? ' weapon-bar__hint--blocked' : ''}`}
              role="status"
              data-testid="aim-hint"
            >
              {props.aimHint ?? 'Aim on the enemy dunes'}
            </span>
          )}
          <button type="button" className="btn btn--small" onClick={() => choose('normal')}>
            Cancel <kbd className="keycap">Esc</kbd>
          </button>
        </div>
      )}
    </div>
  )
}
