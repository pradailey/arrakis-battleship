import type { MatchFactions } from '../game/faction'
import type { Winner } from '../game/game'
import type { MatchRecord } from '../game/match'
import type { NormalWeaponId, PowerCharges, PowerId, PowerTarget } from '../game/powers'
import type { Board, BoardView, Coord, PlacedShip, ShotResult, Side } from '../game/types'
import type { MoveCounts } from '../game/worm'
import type { ErrorCode, GameOverReason, RoomClosedReason } from './protocol'

/** Whether a match is played locally against the AI or over a WebSocket against a human. */
export type SessionMode = 'local' | 'network'

/** Turn phase from the local player's perspective. */
export type SessionPhase = 'player-turn' | 'opponent-turn' | 'over'

/** Transport connection state (always `'connected'` for local AI matches). */
export type ConnectionStatus = 'connected' | 'reconnecting' | 'disconnected'

/**
 * Public view of the opponent's board.
 *
 * Both local and networked sessions expose the enemy board through this shape so the UI never
 * depends on knowing unsunk opponent ship positions.
 */
export type OpponentBoardView = {
  readonly rocks: readonly Coord[]
  readonly struck: readonly (readonly boolean[])[]
  readonly view: BoardView
  /** Only already-sunk enemy ships are present here. */
  readonly sunkShips: readonly PlacedShip[]
  readonly fleetSize: number
}

/**
 * Battle events emitted by a `MatchSession` in the local player's perspective (`'player'` = you,
 * `'ai'` = opponent) so the F6 animation queue, sounds, and battle log work identically for local
 * AI and networked multiplayer matches.
 *
 * Compatible with `GameEvent` in `src/game/game.ts`, with `ship` optional on worm-strike hits
 * (because networked games never reveal unsunk enemy ships) plus `turn-skipped` for inactivity
 * timeouts.
 */
export type SessionBattleEvent =
  | {
      readonly type: 'shot'
      readonly by: Side
      readonly coord: Coord
      readonly result: ShotResult
      readonly ship?: PlacedShip
      readonly weapon?: NormalWeaponId
    }
  | {
      readonly type: 'power'
      readonly by: Side
      readonly power: PowerId
      readonly target: PowerTarget
      readonly area: readonly Coord[]
      readonly shots: readonly {
        readonly coord: Coord
        readonly result: ShotResult
        readonly ship?: PlacedShip
      }[]
      readonly sunk: readonly { readonly side: Side; readonly ship: PlacedShip }[]
      readonly landed: boolean
    }
  | {
      readonly type: 'worm-warning'
      readonly by: Side
      readonly target: Side
      readonly line: readonly Coord[]
    }
  | {
      readonly type: 'worm-strike'
      readonly by: Side
      readonly target: Side
      readonly line: readonly Coord[]
      readonly hits: readonly {
        readonly side: Side
        readonly coord: Coord
        readonly ship?: PlacedShip
      }[]
      readonly marks: readonly Coord[]
      readonly sunk: readonly { readonly side: Side; readonly ship: PlacedShip }[]
      readonly warned?: readonly Coord[]
    }
  | {
      readonly type: 'worm-skip'
      readonly by: Side
      readonly target: Side
      readonly warned: readonly Coord[] | null
    }
  | {
      readonly type: 'turn-skipped'
      readonly side: Side
      readonly consecutiveSkips: number
    }
  | {
      readonly type: 'game-over'
      readonly winner: Winner
      readonly reason?: GameOverReason
    }

/** Immutable snapshot of the current match state exposed by a `MatchSession`. */
export type MatchSessionState = {
  readonly mode: SessionMode
  readonly phase: SessionPhase
  /** 1-based round counter. */
  readonly round: number
  readonly seed: number
  /** `factions.player` is the local player; `factions.ai` is the opponent. */
  readonly factions: MatchFactions
  /** The local player's full board (own ships, rocks, struck cells). */
  readonly ownBoard: Board
  /** Public view of the opponent's board (never contains unsunk opponent ships). */
  readonly opponentBoard: OpponentBoardView
  readonly moves: MoveCounts
  readonly charges: PowerCharges
  readonly wormSign: Readonly<Record<Side, readonly Coord[] | null>>
  readonly consecutiveSkips: Readonly<Record<Side, number>>
  readonly winner: Winner | null
  readonly gameOverReason: GameOverReason | null
  /** Ordered battle events seen so far in this match. */
  readonly events: readonly SessionBattleEvent[]
  /** Populated once the match ends (contains both fleets and the full move list for stats/replay). */
  readonly matchRecord: MatchRecord | null
  readonly connection: ConnectionStatus
  readonly opponentConnected: boolean
  /** Reason the room closed (e.g. opponent left after game over), or null. */
  readonly roomClosedReason?: RoomClosedReason | null
  /** Epoch ms when the disconnected opponent's grace period expires, or null. */
  readonly graceEndsAt: number | null
  /** Epoch ms when the active turn times out (network mode), or null. */
  readonly turnDeadline: number | null
}

/** Events pushed out by a `MatchSession` to subscribed UI layers. */
export type MatchSessionEvent =
  | {
      readonly type: 'state-change'
      readonly state: MatchSessionState
    }
  | {
      readonly type: 'battle-events'
      readonly events: readonly SessionBattleEvent[]
      readonly state: MatchSessionState
    }
  | {
      readonly type: 'action-rejected'
      readonly code: ErrorCode
      readonly message: string
    }
  | {
      readonly type: 'game-over'
      readonly winner: Winner
      readonly reason: GameOverReason
      readonly record: MatchRecord
      readonly state: MatchSessionState
    }
  | {
      readonly type: 'connection-change'
      readonly status: ConnectionStatus
    }
  | {
      readonly type: 'opponent-presence'
      readonly connected: boolean
      readonly graceEndsAt: number | null
    }
  | {
      readonly type: 'rematch-requested'
      readonly by: Side
    }
  | {
      readonly type: 'rematch-started'
      readonly phase: 'faction' | 'placement'
    }

export type MatchSessionListener = (event: MatchSessionEvent) => void

/**
 * Unified match session interface (actions in, events out) implemented by both:
 * - LocalMatchSession (single-player vs AI using `src/game` and `src/ai`)
 * - NetworkMatchSession (multiplayer over WebSocket using `src/shared/protocol`)
 */
export interface MatchSession {
  readonly mode: SessionMode
  /** Returns the current immutable match state snapshot. */
  getState(): MatchSessionState
  /** Subscribes to session events; returns an unsubscribe callback. */
  subscribe(listener: MatchSessionListener): () => void
  /** Fires the normal weapon at `coord` on the opponent's board. */
  fire(coord: Coord): void
  /** Fires the local player's faction special weapon aimed at `target`. */
  firePower(target: PowerTarget): void
  /** Leaves / forfeits the current match. */
  leave(): void
  /** Requests a rematch after the match finishes. */
  requestRematch(): void
  /** Releases timers, listeners, and network resources on unmount. */
  dispose(): void
}
