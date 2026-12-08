import type { CSSProperties } from 'react'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Difficulty } from '../ai'
import type { Board, Coord, PlacedShip } from '../game'
import { boulderState, coordLabel, describeEvent, isRock, shipAt, WORM_INTERVAL } from '../game'
import type { FactionId } from '../game/faction'
import { DEFAULT_FACTION, fleetLabels, matchFactions } from '../game/faction'
import { isCoordInFlight } from '../game/shotQueue'
import { endHoldMs, revealedSunkShips, unplayedEvents } from '../game/sunkReveal'
import type { Settings } from '../hooks/settingsStore'
import type { MatchWinner } from '../hooks/statsStore'
import { useGame } from '../hooks/useGame'
import { factionCssVars } from '../theme'
import { BattleLog } from './BattleLog'
import { EndScreen } from './EndScreen'
import type { CellInfo } from './Grid'
import { Grid, HitMarker, MissMarker, RockMarker, SunkShipLayer } from './Grid'
import './GameScreen.css'
import { ProjectileLayer } from './Projectile'
import { SoundButton } from './SoundButton'
import { MuteButton, VolumeControls } from './VolumeControls'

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

function cellInfo(
  board: Board,
  coord: Coord,
  own: boolean,
  worm: Set<string>,
  lastShot: string | null,
  inFlight: boolean,
  revealed: ReadonlySet<string>,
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
  return {
    className: classes.join(' '),
    label: `${coordLabel(coord)}, ${state}`,
    content,
    disabled: !own && struck,
    rock,
  }
}

export function GameScreen(props: Props) {
  const { state, fire, queue, busy, inputLocked, reducedMotion } = useGame(
    props.ships,
    props.difficulty,
    props.seed,
    props.faction,
  )
  const [showVolume, setShowVolume] = useState(false)
  const [endReady, setEndReady] = useState(false)
  const recordedRef = useRef(false)
  const boardsRef = useRef<HTMLDivElement | null>(null)
  const enemyBoardRef = useRef<HTMLElement | null>(null)
  const ownBoardRef = useRef<HTMLElement | null>(null)
  const factions = matchFactions(props.faction ?? DEFAULT_FACTION)
  const labels = fleetLabels(factions.player)
  const worm = useMemo(() => new Set((state.pendingWorm ?? []).map(keyOf)), [state.pendingWorm])

  const { onGameOver } = props
  useEffect(() => {
    if (state.phase === 'over' && state.winner && !recordedRef.current) {
      recordedRef.current = true
      onGameOver?.(state.winner)
    }
  }, [state.phase, state.winner, onGameOver])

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

  const log = useMemo(() => [...state.events].reverse().map(describeEvent), [state.events])
  const latest = state.events.length > 0 ? log[0] : 'Choose a target on the enemy dunes.'
  const strikeRound = Math.ceil(state.round / WORM_INTERVAL) * WORM_INTERVAL
  const roundsToWorm = strikeRound - state.round
  const remaining = (board: Board, revealed: readonly PlacedShip[]) =>
    board.ships.length - revealed.length
  const canFire = !inputLocked
  const turnLabel = canFire
    ? 'Your turn.'
    : state.phase === 'over' && !busy
      ? ''
      : queue.active?.kind === 'shot' && queue.active.phase === 'flight'
        ? queue.active.by === 'player'
          ? 'Shot in flight…'
          : 'Incoming fire…'
        : 'Enemy is aiming…'

  return (
    <div
      className="screen game"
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
            <span className={state.pendingWorm ? 'worm-alert' : ''}>
              {state.pendingWorm
                ? 'Worm sign! It rises after this round.'
                : `Worm in ${roundsToWorm + 1} rounds`}
            </span>
          </div>
          <div className="header-audio">
            <MuteButton settings={props.settings} onChange={props.onSettings} />
            <SoundButton
              className="icon-btn"
              aria-label="Volume settings"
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

        {/* The battle log announces each shot, so the live status here only carries the turn. */}
        <p className="game__turn">
          <strong role="status" aria-live="polite">
            {turnLabel}
          </strong>{' '}
          {latest}
        </p>

        {/* DOM order is the focus order (enemy board, weapon bar, your board, log); CSS grid sets the visual order. */}
        <div className="game__boards" ref={boardsRef}>
          <section
            ref={enemyBoardRef}
            className="board board--enemy"
            aria-label="Enemy dunes"
            data-faction={factions.ai}
            style={factionCssVars(factions.ai) as CSSProperties}
          >
            <h3>
              <span>{labels.ai}</span> <small>{remaining(state.ai, revealedAi)} ships left</small>
            </h3>
            <Grid
              label="Enemy dunes. Choose a cell to fire."
              disabled={!canFire}
              shipLayer={<SunkShipLayer ships={revealedAi} faction={factions.ai} />}
              cell={(c) =>
                cellInfo(
                  state.ai,
                  c,
                  false,
                  worm,
                  lastPlayerShot,
                  isCoordInFlight(queue, 'ai', c),
                  revealedAiIds,
                )
              }
              onCellClick={fire}
            />
          </section>
          {/* F11's weapon bar goes here: under your board on desktop, a sticky bottom bar on phones. */}
          <div className="weapon-bar-slot" data-slot="weapon-bar" data-aiming={canFire} />
          <section
            ref={ownBoardRef}
            className="board board--own"
            aria-label="Your dunes"
            data-faction={factions.player}
            style={factionCssVars(factions.player) as CSSProperties}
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
                  worm,
                  lastAiShot,
                  isCoordInFlight(queue, 'player', c),
                  revealedPlayerIds,
                )
              }
            />
          </section>
          <BattleLog entries={log} />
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
