import type { CSSProperties, RefObject } from 'react'
import { useLayoutEffect, useState } from 'react'
import { BOARD_SIZE } from '../game'
import type { FactionId } from '../game/faction'
import type { ShotQueueItem } from '../game/shotQueue'
import { durationForItem } from '../game/shotQueue'
import { getFactionTheme } from '../theme'
import './Projectile.css'

type ShotItem = Extract<ShotQueueItem, { kind: 'shot' }>

type Trajectory = {
  readonly id: number
  readonly fromX: number
  readonly fromY: number
  readonly toX: number
  readonly toY: number
  readonly dx: number
  readonly dy: number
  readonly angle: number
}

type Props = {
  active: ShotQueueItem | null
  factions: { readonly player: FactionId; readonly ai: FactionId }
  reducedMotion: boolean
  containerRef: RefObject<HTMLDivElement | null>
  enemyBoardRef: RefObject<HTMLElement | null>
  ownBoardRef: RefObject<HTMLElement | null>
}

const ROCK_SHARDS: readonly {
  readonly d: string
  readonly x: string
  readonly y: string
  readonly rot: string
}[] = [
  { d: 'M30 28l5-4 3 5-5 3z', x: '-16px', y: '-18px', rot: '-65deg' },
  { d: 'M34 29l6-2 1 6-6 1z', x: '18px', y: '-14px', rot: '75deg' },
  { d: 'M28 33l4-3 3 5-5 2z', x: '-19px', y: '8px', rot: '-80deg' },
  { d: 'M35 34l5 1-2 6-5-3z', x: '17px', y: '14px', rot: '55deg' },
  { d: 'M31 35l4 3-3 5-4-4z', x: '-4px', y: '20px', rot: '-45deg' },
  { d: 'M32 26l4-5 3 4-4 3z', x: '6px', y: '-21px', rot: '40deg' },
]

function measureTrajectory(
  item: ShotItem,
  container: HTMLElement | null,
  enemyBoard: HTMLElement | null,
  ownBoard: HTMLElement | null,
): Trajectory | null {
  if (!container || !enemyBoard || !ownBoard) return null
  const targetBoard = item.target === 'ai' ? enemyBoard : ownBoard
  const shooterBoard = item.target === 'ai' ? ownBoard : enemyBoard
  const cells = targetBoard.querySelectorAll('[role="grid"] button')
  const cellEl = cells[item.coord.r * BOARD_SIZE + item.coord.c]
  if (!cellEl) return null

  const cRect = container.getBoundingClientRect()
  const tRect = cellEl.getBoundingClientRect()
  const toX = tRect.left - cRect.left + tRect.width / 2
  const toY = tRect.top - cRect.top + tRect.height / 2

  const sGrid = shooterBoard.querySelector('[role="grid"]') ?? shooterBoard
  const tGrid = targetBoard.querySelector('[role="grid"]') ?? targetBoard
  const sRect = sGrid.getBoundingClientRect()
  const tgRect = tGrid.getBoundingClientRect()

  const sCenterX = sRect.left + sRect.width / 2
  const sCenterY = sRect.top + sRect.height / 2
  const tgCenterX = tgRect.left + tgRect.width / 2
  const tgCenterY = tgRect.top + tgRect.height / 2

  let fromX: number
  let fromY: number
  if (Math.abs(sCenterX - tgCenterX) >= Math.abs(sCenterY - tgCenterY)) {
    // Desktop side-by-side boards: launch from inner vertical edge of shooter's grid.
    fromX = (sCenterX > tgCenterX ? sRect.left : sRect.right) - cRect.left
    fromY = sRect.top - cRect.top + sRect.height * (0.35 + (item.coord.r / (BOARD_SIZE - 1)) * 0.3)
  } else {
    // Mobile stacked boards: launch from inner horizontal edge of shooter's grid.
    fromX = sRect.left - cRect.left + sRect.width * (0.25 + (item.coord.c / (BOARD_SIZE - 1)) * 0.5)
    fromY = (sCenterY > tgCenterY ? sRect.top : sRect.bottom) - cRect.top
  }

  const dx = toX - fromX
  const dy = toY - fromY
  const angle = (Math.atan2(dy, dx) * 180) / Math.PI
  return { id: item.id, fromX, fromY, toX, toY, dx, dy, angle }
}

function ShipImpact() {
  return (
    <svg className="impact__svg" viewBox="0 0 64 64" aria-hidden="true">
      <circle className="impact__ring" cx="32" cy="32" r="22" />
      <circle className="impact__core" cx="32" cy="32" r="11" />
      <g className="impact__sparks">
        <line x1="32" y1="6" x2="32" y2="15" />
        <line x1="32" y1="49" x2="32" y2="58" />
        <line x1="6" y1="32" x2="15" y2="32" />
        <line x1="49" y1="32" x2="58" y2="32" />
        <line x1="13" y1="13" x2="20" y2="20" />
        <line x1="44" y1="44" x2="51" y2="51" />
        <line x1="51" y1="13" x2="44" y2="20" />
        <line x1="20" y1="44" x2="13" y2="51" />
      </g>
    </svg>
  )
}

function SandImpact() {
  return (
    <svg className="impact__svg" viewBox="0 0 64 64" aria-hidden="true">
      <circle className="impact__ring" cx="32" cy="32" r="19" />
      <g className="impact__puff">
        <circle cx="32" cy="32" r="9" />
        <circle cx="24" cy="35" r="7" />
        <circle cx="40" cy="35" r="7" />
        <circle cx="32" cy="24" r="6" />
      </g>
    </svg>
  )
}

function RockImpact() {
  return (
    <svg className="impact__svg" viewBox="0 0 64 64" aria-hidden="true">
      <circle className="impact__ring" cx="32" cy="32" r="20" />
      <polygon className="impact__flash" points="32,19 36,28 45,32 36,36 32,45 28,36 19,32 28,28" />
      {ROCK_SHARDS.map((shard, i) => (
        <path
          key={i}
          className="impact__shard"
          d={shard.d}
          style={
            {
              '--shard-x': shard.x,
              '--shard-y': shard.y,
              '--shard-rot': shard.rot,
            } as CSSProperties
          }
        />
      ))}
    </svg>
  )
}

export function ProjectileLayer({
  active,
  factions,
  reducedMotion,
  containerRef,
  enemyBoardRef,
  ownBoardRef,
}: Props) {
  const shot = active?.kind === 'shot' ? active : null
  const [trajectory, setTrajectory] = useState<Trajectory | null>(null)

  useLayoutEffect(() => {
    if (!shot) return
    const next = measureTrajectory(
      shot,
      containerRef.current,
      enemyBoardRef.current,
      ownBoardRef.current,
    )
    setTrajectory(next)
  }, [shot, containerRef, enemyBoardRef, ownBoardRef])

  if (!shot || !trajectory || trajectory.id !== shot.id) return null

  const shooterFaction = shot.by === 'player' ? factions.player : factions.ai
  const theme = getFactionTheme(shooterFaction)
  const duration = durationForItem(shot, reducedMotion)

  const vars = {
    '--proj-from-x': `${trajectory.fromX}px`,
    '--proj-from-y': `${trajectory.fromY}px`,
    '--proj-to-x': `${trajectory.toX}px`,
    '--proj-to-y': `${trajectory.toY}px`,
    '--proj-dx': `${trajectory.dx}px`,
    '--proj-dy': `${trajectory.dy}px`,
    '--proj-angle': `${trajectory.angle}deg`,
    '--proj-duration': `${duration}ms`,
    '--proj-trail': theme.vars['--theme-accent'],
    '--proj-glow': theme.vars['--theme-accent-glow'],
  } as CSSProperties

  return (
    <div className="projectile-layer" aria-hidden="true">
      {shot.phase === 'flight' && !reducedMotion && (
        <div
          key={`flight-${shot.id}`}
          className="projectile"
          data-testid="projectile"
          data-shooter={shot.by}
          data-faction={shooterFaction}
          data-phase="flight"
          style={vars}
        >
          <svg className="projectile__svg" viewBox="0 0 56 22" aria-hidden="true">
            <path className="projectile__trail" d="M0 11L24 7v8z" />
            <path className="projectile__flame" d="M16 11l10-3.5L23 11l3 3.5z" />
            <polygon className="projectile__fin" points="26,8 21,3 31,8" />
            <polygon className="projectile__fin" points="26,14 21,19 31,14" />
            <rect className="projectile__body" x="26" y="7.5" width="16" height="7" rx="2" />
            <path className="projectile__nose" d="M42 7.5L53 11 42 14.5z" />
          </svg>
        </div>
      )}

      {shot.phase === 'flight' && reducedMotion && (
        <div
          key={`flash-${shot.id}`}
          className="projectile-flash"
          data-testid="projectile-flash"
          data-shooter={shot.by}
          data-faction={shooterFaction}
          data-reduced-motion="true"
          style={vars}
        />
      )}

      {shot.phase === 'impact' && (
        <div
          key={`impact-${shot.id}`}
          className={`impact impact--${shot.impact}${shot.result === 'sunk' ? ' impact--sunk' : ''}${reducedMotion ? ' impact--reduced' : ''}`}
          data-testid="projectile-impact"
          data-impact={shot.impact}
          data-result={shot.result}
          data-shooter={shot.by}
          data-reduced-motion={reducedMotion ? 'true' : 'false'}
          style={vars}
        >
          {shot.impact === 'ship' && <ShipImpact />}
          {shot.impact === 'sand' && <SandImpact />}
          {shot.impact === 'rock' && <RockImpact />}
        </div>
      )}
    </div>
  )
}
