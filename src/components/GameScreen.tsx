import type { CSSProperties } from 'react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import type { Difficulty } from '../ai'
import { audio } from '../audio'
import type { Board, Coord, Orientation, PlacedShip, PowerTarget } from '../game'
import {
  boulderState,
  coordLabel,
  describeEvent,
  isRock,
  movesUntilCharge,
  movesUntilStrike,
  powerArea,
  powerOf,
  POWERS,
  thumperBlock,
  thumperBlockText,
  shipAt,
} from '../game'
import type { FactionId } from '../game/faction'
import { DEFAULT_FACTION, fleetLabels, matchFactions } from '../game/faction'
import {
  activePower,
  isCoordInFlight,
  isPowerCellPending,
  isWormHitPending,
  shownWormSign,
  turnLabel,
} from '../game/shotQueue'
import { endHoldMs, loggedEvents, revealedSunkShips, unplayedEvents } from '../game/sunkReveal'
import type { Settings } from '../hooks/settingsStore'
import type { MatchWinner } from '../hooks/statsStore'
import { useGame } from '../hooks/useGame'
import { factionCssVars } from '../theme'
import { BattleLog, BattleLogAnnouncer } from './BattleLog'
import { HowToPlay } from './HowToPlay'
import { EndScreen } from './EndScreen'
import type { CellInfo } from './Grid'
import { Grid, HitMarker, MissMarker, RockMarker, SunkShipLayer } from './Grid'
import './GameScreen.css'
import { PowerLayer } from './PowerLayer'
import { ProjectileLayer } from './Projectile'
import { SinkFlash } from './SinkFlash'
import { SoundButton } from './SoundButton'
import { MuteButton, VolumeControls } from './VolumeControls'
import type { WeaponSlot } from './WeaponBar'
import { WeaponBar } from './WeaponBar'
import { WormLayer } from './WormLayer'

type Props = {
  ships: readonly PlacedShip[]
  seed: number
  faction?: FactionId
  difficulty: Difficulty
  settings: Settings
  onSettings: (patch: Partial<Settings>) => void
  onGameOver?: (winner: MatchWinner) => void
  onPlayAgain: () => void
  onMenu: () => void
}

const keyOf = ({ r, c }: Coord) => `${r},${c}`
const shipClass = (ship: PlacedShip) => `ship--${ship.id.replace(/-[ab]$/, '')}`

/**
 * The special's preview over a cell: its area and name, and what blocks it (a rock or a wreck).
 * Null when no special is being aimed.
 */
type Aim = {
  readonly area: ReadonlySet<string>
  readonly name: string
  readonly blocked?: string | null
} | null

function cellInfo(
  board: Board,
  coord: Coord,
  own: boolean,
  worm: Set<string>,
  lastShot: string | null,
  inFlight: boolean,
  revealed: ReadonlySet<string>,
  aim: Aim = null,
): CellInfo {
  const struck = !inFlight && board.struck[coord.r]?.[coord.c] === true
  const ship = shipAt(board, coord)
  const sunk = ship ? revealed.has(ship.id) : false
  const classes: string[] = []
  let content = null
  let state = own ? (ship ? ship.name : 'empty sand') : 'unknown'
  let rock = false
  if (isRock(board.rocks, coord)) {
    classes.push('cell--rock')
    if (struck) classes.push('cell--wasted')
    content = <RockMarker wasted={struck} />
    state = boulderState(board.rocks, coord, struck)
    rock = true
  } else if (struck && ship) {
    classes.push(sunk ? 'cell--sunk cell--revealed' : 'cell--hit')
    content = sunk ? null : <HitMarker />
    state = sunk
      ? `${ship.name}, lost to the desert`
      : own
        ? `${ship.name}, spice spilled`
        : 'spice spilled'
  } else if (struck) {
    classes.push('cell--miss')
    content = <MissMarker />
    state = 'shifting sands'
  }
  if (ship && own && !sunk) classes.push('cell--ship', shipClass(ship))
  if (worm.has(keyOf(coord))) {
    classes.push('cell--worm')
    state += ', worm sign'
  }
  if (lastShot === keyOf(coord) && !inFlight) classes.push('cell--last')
  if (!own && !struck) classes.push('cell--target')
  if (aim?.area.has(keyOf(coord))) {
    classes.push(aim.blocked ? 'cell--aim cell--aim-blocked' : 'cell--aim')
    state += aim.blocked ? `, ${aim.blocked}` : `, in the ${aim.name} area`
  }
  return {
    className: classes.join(' '),
    label: `${coordLabel(coord)}, ${state}`,
    content,
    // Any cell can centre a special, even one already fired on.
    disabled: !own && struck && !aim,
    rock,
  }
}

export function GameScreen(props: Props) {
  const { state, fire, firePower, queue, busy, inputLocked, reducedMotion } = useGame(
    props.ships,
    props.difficulty,
    props.seed,
    props.faction,
  )
  const [showVolume, setShowVolume] = useState(false)
  const [showHelp, setShowHelp] = useState(false)
  const settingsRef = useRef<HTMLDivElement | null>(null)
  const [endReady, setEndReady] = useState(false)
  const recordedRef = useRef(false)
  const boardsRef = useRef<HTMLDivElement | null>(null)
  const enemyBoardRef = useRef<HTMLElement | null>(null)
  const ownBoardRef = useRef<HTMLElement | null>(null)
  const factions = matchFactions(props.faction ?? DEFAULT_FACTION)
  const labels = fleetLabels(factions.player)
  const aiSign = shownWormSign(queue, state.wormSign.ai, 'ai')
  const playerSign = shownWormSign(queue, state.wormSign.player, 'player')
  const wormOnAi = useMemo(() => new Set((aiSign ?? []).map(keyOf)), [aiSign])
  const wormOnPlayer = useMemo(() => new Set((playerSign ?? []).map(keyOf)), [playerSign])

  const { onGameOver } = props
  useEffect(() => {
    if (state.phase === 'over' && state.winner && !recordedRef.current) {
      recordedRef.current = true
      onGameOver?.(state.winner)
    }
  }, [state.phase, state.winner, onGameOver])

  // The settings panel floats over the enemy board: a press outside it or Escape closes it.
  useEffect(() => {
    if (!showVolume) return
    const onPointerDown = (e: PointerEvent) => {
      if (!settingsRef.current?.contains(e.target as Node)) setShowVolume(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setShowVolume(false)
      settingsRef.current?.querySelector<HTMLElement>('[aria-controls="header-volume"]')?.focus()
    }
    document.addEventListener('pointerdown', onPointerDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointerDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [showVolume])

  // Hold the end screen briefly once every animation is done, so the final wreck can settle.
  const settled = state.phase === 'over' && !busy
  useEffect(() => {
    if (!settled) return
    const id = setTimeout(() => setEndReady(true), endHoldMs(reducedMotion))
    return () => clearTimeout(id)
  }, [settled, reducedMotion])

  const unplayed = unplayedEvents(state.events, queue)
  const revealedAi = revealedSunkShips(state.ai, 'ai', unplayed)
  const revealedPlayer = revealedSunkShips(state.player, 'player', unplayed)
  const revealedAiIds = new Set(revealedAi.map((s) => s.id))
  const revealedPlayerIds = new Set(revealedPlayer.map((s) => s.id))

  const lastShotBy = (side: 'player' | 'ai') => {
    for (let i = state.events.length - 1; i >= 0; i--) {
      const e = state.events[i]
      if (e?.type === 'shot' && e.by === side) return keyOf(e.coord)
    }
    return null
  }
  const lastPlayerShot = lastShotBy('player')
  const lastAiShot = lastShotBy('ai')

  // Text never runs ahead of the animation: a sinking shot is logged as its wreck appears.
  const logged = loggedEvents(state.events, queue).length
  const log = useMemo(
    () => state.events.slice(0, logged).reverse().map(describeEvent),
    [state.events, logged],
  )
  const latest = log.length > 0 ? log[0] : 'Choose a target on the enemy dunes.'
  const wormStatus = (side: 'player' | 'ai') => {
    const n = movesUntilStrike(state.moves[side])
    return `${n} move${n === 1 ? '' : 's'}`
  }
  const active = queue.active
  const wormItem = active?.kind === 'worm-warning' || active?.kind === 'worm-strike' ? active : null
  const tremorOn = (side: 'player' | 'ai') =>
    !reducedMotion &&
    wormItem?.target === side &&
    (wormItem.kind === 'worm-warning' || wormItem.phase === 'approach')
  const quake = !reducedMotion && wormItem?.kind === 'worm-strike' && wormItem.phase === 'surface'
  const signSide = wormItem?.target ?? (playerSign ? 'player' : aiSign ? 'ai' : null)
  const signOn = signSide === 'player' ? 'your dunes' : signSide === 'ai' ? 'the enemy dunes' : null
  const remaining = (board: Board, revealed: readonly PlacedShip[]) =>
    board.ships.length - revealed.length
  const canFire = !inputLocked
  const logOn = props.settings.battleLog

  // Weapon choice and aim belong to one turn: a new turn (any new event) starts on the normal weapon.
  const turn = state.events.length
  const [choice, setChoice] = useState<{ turn: number; slot: WeaponSlot }>({ turn, slot: 'normal' })
  const [armed, setArmed] = useState<{ turn: number; coord: Coord } | null>(null)
  const [hover, setHover] = useState<Coord | null>(null)
  const [orientation, setOrientation] = useState<Orientation>('h')
  const [tipPing, setTipPing] = useState(0)
  const pointerType = useRef('mouse')
  const power = powerOf(state, 'player')
  const powerName = POWERS[power].name
  const movesLeft = movesUntilCharge(state.moves.player)
  const charges = state.charges.player
  const special = canFire && choice.turn === turn && choice.slot === 'special'
  const armedAt = special && armed?.turn === turn ? armed.coord : null
  const aimAt = special ? (armedAt ?? hover) : null
  const targetAt = (coord: Coord): PowerTarget =>
    power === 'lasgun' ? { coord, orientation } : { coord }
  const aimArea = useMemo(
    () => (aimAt ? new Set(powerArea(power, targetAt(aimAt)).map(keyOf)) : null),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [aimAt?.r, aimAt?.c, power, orientation],
  )
  const aimBlock = aimAt === null ? null : thumperBlock(power, state.ai, targetAt(aimAt))
  const aimBlockText = aimBlock === null ? null : thumperBlockText(aimBlock)
  const aimBlocked = aimBlockText !== null
  // Specials only ever strike the enemy dunes, so only that board shows the preview.
  const enemyAim: Aim = special
    ? { area: aimArea ?? new Set(), name: powerName, blocked: aimBlockText }
    : null

  const selectWeapon = (slot: WeaponSlot) => {
    if (!canFire) return
    if (slot === 'special' && charges === 0) {
      setTipPing((n) => n + 1)
      return
    }
    setChoice({ turn, slot })
    setArmed(null)
  }
  const confirmPower = (coord: Coord) => {
    if (firePower(targetAt(coord))) setArmed(null)
  }
  const onEnemyCell = (coord: Coord) => {
    const touch = pointerType.current === 'touch'
    pointerType.current = 'mouse'
    if (!special) {
      fire(coord)
      return
    }
    // Touch aims first and fires from Confirm; a mouse click or Enter fires at once.
    if (touch) setArmed({ turn, coord })
    else confirmPower(coord)
  }
  const onCharged = useCallback(() => audio.play('powerUnlocked'), [])

  // 1 and 2 pick a weapon, R turns the lasgun, Escape cancels the special.
  const keys = useRef({ selectWeapon, special, power })
  useEffect(() => {
    keys.current = { selectWeapon, special, power }
  })
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return
      const el = e.target as HTMLElement | null
      if (el?.closest('input, textarea, select, [role="dialog"], #header-volume')) return
      const k = keys.current
      if (e.key === '1') k.selectWeapon('normal')
      else if (e.key === '2') k.selectWeapon('special')
      else if (e.key === 'Escape' && k.special) k.selectWeapon('normal')
      else if ((e.key === 'r' || e.key === 'R') && k.special && k.power === 'lasgun')
        setOrientation((o) => (o === 'h' ? 'v' : 'h'))
      else return
      e.preventDefault()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const playing = activePower(queue)
  const zoomOn = (side: 'player' | 'ai') =>
    !reducedMotion && playing?.target === side && playing.phase === 'cinematic'
  const zoomOrigin = playing
    ? `${(playing.center.c + 0.5) * 10}% ${(playing.center.r + 0.5) * 10}%`
    : undefined
  const powerQuake = !reducedMotion && playing?.power === 'thumper' && playing.phase === 'strike'
  const pendingOn = (side: 'player' | 'ai', c: Coord) =>
    isCoordInFlight(queue, side, c) ||
    isWormHitPending(queue, side, c) ||
    isPowerCellPending(queue, side, c)

  const turnText = turnLabel(queue, { canFire, over: state.phase === 'over' && !busy })

  return (
    <div
      className="screen game"
      data-log={logOn ? 'on' : 'off'}
      data-faction={factions.player}
      style={factionCssVars(factions.player) as CSSProperties}
    >
      <div className="game__frame">
        <header className="screen__header game__header">
          <SoundButton sound="back" className="btn btn--small" onClick={props.onMenu}>
            Main menu
          </SoundButton>
          <div className="game__status">
            <span>Round {state.round}</span>
            <span className={signOn ? 'worm-alert' : ''} data-testid="worm-status">
              {signOn
                ? `Worm sign on ${signOn}!`
                : `Your worm in ${wormStatus('player')}, enemy's in ${wormStatus('ai')}`}
            </span>
          </div>
          <div className="header-audio" ref={settingsRef}>
            <SoundButton
              className="icon-btn"
              aria-label="How to Play"
              onClick={() => {
                setShowVolume(false)
                setShowHelp(true)
              }}
            >
              <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                <circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="2" />
                <path
                  d="M9.5 9.5a2.5 2.5 0 0 1 4.6 1.3c0 1.4-2.1 1.8-2.1 3.2"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                <circle cx="12" cy="17.2" r="1.1" fill="currentColor" />
              </svg>
            </SoundButton>
            <MuteButton settings={props.settings} onChange={props.onSettings} />
            <SoundButton
              className="icon-btn"
              aria-label="Settings"
              aria-expanded={showVolume}
              aria-controls="header-volume"
              onClick={() => setShowVolume((v) => !v)}
            >
              <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
                <path
                  d="M4 6h10M18 6h2M4 12h4M12 12h8M4 18h12M20 18h0"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                />
                <circle cx="16" cy="6" r="2" fill="currentColor" />
                <circle cx="10" cy="12" r="2" fill="currentColor" />
                <circle cx="18" cy="18" r="2" fill="currentColor" />
              </svg>
            </SoundButton>
            {showVolume && (
              <div id="header-volume" className="panel header-audio__panel">
                <VolumeControls compact settings={props.settings} onChange={props.onSettings} />
              </div>
            )}
          </div>
        </header>

        {/* The battle log (or its hidden stand-in) announces each shot, so the live status here only carries the turn. */}
        <p className="game__turn">
          <strong role="status" aria-live="polite">
            {turnText}
          </strong>{' '}
          {latest}
        </p>
        {!logOn && <BattleLogAnnouncer entries={log} />}

        {/* DOM order is the focus order (enemy board, weapon bar, your board, log); CSS grid sets the visual order. */}
        <div
          className={`game__boards${logOn ? '' : ' game__boards--no-log'}${quake ? ' game__boards--quake' : ''}${powerQuake ? ' game__boards--power-quake' : ''}`}
          ref={boardsRef}
        >
          <section
            ref={enemyBoardRef}
            className={`board board--enemy${tremorOn('ai') ? ' board--tremor' : ''}${zoomOn('ai') ? ' board--power-zoom' : ''}`}
            aria-label="Enemy dunes"
            data-faction={factions.ai}
            style={
              { ...factionCssVars(factions.ai), '--power-origin': zoomOrigin } as CSSProperties
            }
          >
            <h3>
              <span>{labels.ai}</span> <small>{remaining(state.ai, revealedAi)} ships left</small>
            </h3>
            <Grid
              label={
                special
                  ? `Enemy dunes. Choose where to aim the ${powerName}.`
                  : 'Enemy dunes. Choose a cell to fire.'
              }
              disabled={!canFire}
              className={special ? `grid-wrap--aiming grid-wrap--${power}` : ''}
              shipLayer={<SunkShipLayer ships={revealedAi} faction={factions.ai} />}
              cell={(c) =>
                cellInfo(
                  state.ai,
                  c,
                  false,
                  wormOnAi,
                  lastPlayerShot,
                  pendingOn('ai', c),
                  revealedAiIds,
                  enemyAim,
                )
              }
              onCellHover={setHover}
              onCellPointerDown={(_, e) => {
                pointerType.current = e.pointerType
              }}
              onCellClick={onEnemyCell}
            />
            <SinkFlash active={queue.active} side="ai" reducedMotion={reducedMotion} />
          </section>
          {/* Under your board on desktop, a sticky bottom bar on phones. */}
          <div className="weapon-bar-slot" data-slot="weapon-bar" data-aiming={canFire}>
            <WeaponBar
              faction={factions.player}
              selected={special ? 'special' : 'normal'}
              charges={charges}
              movesLeft={movesLeft}
              disabled={!canFire}
              orientation={orientation}
              confirmLabel={armedAt && !aimBlocked ? `Confirm at ${coordLabel(armedAt)}` : null}
              aimHint={aimBlockText}
              onSelect={selectWeapon}
              onRotate={() => setOrientation((o) => (o === 'h' ? 'v' : 'h'))}
              onConfirm={() => armedAt && confirmPower(armedAt)}
              tooltipPing={tipPing}
              onCharged={onCharged}
            />
          </div>
          <section
            ref={ownBoardRef}
            className={`board board--own${tremorOn('player') ? ' board--tremor' : ''}${zoomOn('player') ? ' board--power-zoom' : ''}`}
            aria-label="Your dunes"
            data-faction={factions.player}
            style={
              {
                ...factionCssVars(factions.player),
                '--power-origin': zoomOrigin,
              } as CSSProperties
            }
          >
            <h3>
              <span>{labels.player}</span>{' '}
              <small>{remaining(state.player, revealedPlayer)} ships left</small>
            </h3>
            <Grid
              label="Your dunes"
              className="grid-wrap--own"
              shipLayer={
                <SunkShipLayer
                  ships={revealedPlayer}
                  faction={factions.player}
                  afloat={state.player.ships.filter((s) => !revealedPlayerIds.has(s.id))}
                />
              }
              cell={(c) =>
                cellInfo(
                  state.player,
                  c,
                  true,
                  wormOnPlayer,
                  lastAiShot,
                  pendingOn('player', c),
                  revealedPlayerIds,
                )
              }
            />
            <SinkFlash active={queue.active} side="player" reducedMotion={reducedMotion} />
          </section>
          {logOn && <BattleLog entries={log} />}
          <WormLayer
            active={queue.active}
            reducedMotion={reducedMotion}
            containerRef={boardsRef}
            enemyBoardRef={enemyBoardRef}
            ownBoardRef={ownBoardRef}
          />
          <PowerLayer
            active={queue.active}
            reducedMotion={reducedMotion}
            containerRef={boardsRef}
            enemyBoardRef={enemyBoardRef}
            ownBoardRef={ownBoardRef}
          />
          <ProjectileLayer
            active={queue.active}
            factions={factions}
            reducedMotion={reducedMotion}
            containerRef={boardsRef}
            enemyBoardRef={enemyBoardRef}
            ownBoardRef={ownBoardRef}
          />
        </div>
      </div>

      {showHelp && <HowToPlay onClose={() => setShowHelp(false)} faction={factions.player} />}

      {settled && endReady && state.winner && (
        <EndScreen
          winner={state.winner}
          record={state.match}
          finalLine={log[0]}
          onPlayAgain={props.onPlayAgain}
          onMenu={props.onMenu}
        />
      )}
    </div>
  )
}
