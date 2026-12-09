import { describe, expect, it } from 'vitest'
import { newGame, playMove, powerMove, shotMove } from '../../src/game/game'
import type { GameState } from '../../src/game/game'
import type { Seat } from '../../src/shared/protocol'
import { playScriptedMatch } from './bots'
import type { MatchResult } from './bots'

/** Replays the server's accepted moves through the single-player engine, from the same seed. */
function singlePlayerReplay(r: MatchResult): GameState {
  const snap = r.table.engine.snapshot()
  const host = snap.seats.host!
  const guest = snap.seats.guest!
  const base = newGame(host.fleet!, snap.seed!, { rocks: snap.rocks, playerFaction: host.faction! })
  let state: GameState = {
    ...base,
    phase: snap.firstTurn === 'host' ? 'player-turn' : 'ai-turn',
    ai: { ...base.ai, ships: [...guest.fleet!] },
    match: { ...base.match, fleets: { player: [...host.fleet!], ai: [...guest.fleet!] } },
  }
  const side = (s: Seat) => (s === 'host' ? 'player' : 'ai')
  for (const m of r.moves) {
    const move = m.type === 'fire' ? shotMove(m.coord) : powerMove(m.target)
    const res = playMove(state, side(m.seat), move)
    if (!res.ok)
      throw new Error(`single-player engine refused a move the server accepted: ${res.reason}`)
    state = res.state
  }
  return state
}

describe('server results match the single-player engine for the same seed', () => {
  const seeds = [1, 7, 42, 1234, 99991, 0xdeadbeef, 2024, 31337]
  let worms = 0
  let specials = 0

  for (const seed of seeds) {
    for (const first of ['host', 'guest'] as const) {
      it(`seed ${seed}, ${first} first: identical worm, special and shot outcomes`, () => {
        const r = playScriptedMatch(seed, {
          deps: { pickSeed: () => seed >>> 0, pickFirstTurn: () => first },
        })
        const local = singlePlayerReplay(r)
        const server = r.table.engine.snapshot().game!
        expect(server.match.events).toEqual(local.match.events)
        expect(server.player.struck).toEqual(local.player.struck)
        expect(server.ai.struck).toEqual(local.ai.struck)
        expect(server.charges).toEqual(local.charges)
        expect(server.winner).toEqual(local.winner)
        expect(r.over.winner).toBe(
          local.winner === 'player' ? 'host' : local.winner === 'ai' ? 'guest' : 'draw',
        )
        expect(r.over.reason).toBe('fleet-sunk')
        worms += server.match.events.filter((e) => e.type === 'worm-strike').length
        specials += server.match.events.filter((e) => e.type === 'power').length
      })
    }
  }

  it('the sample exercised worm strikes and specials', () => {
    expect(worms).toBeGreaterThan(0)
    expect(specials).toBeGreaterThan(0)
  })
})
