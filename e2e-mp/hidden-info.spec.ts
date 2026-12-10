import type { Page } from '@playwright/test'
import { expect, test } from '@playwright/test'
import type { Coord, PlacedShip } from '../src/game'
import { cellsOf } from '../src/game'
import {
  activeTurnPage,
  completeFactionSelect,
  completePlacement,
  createPlayer,
  createRoom,
  fireNextAvailableCell,
  joinByCode,
} from './mp-helpers'

type CapturedTraffic = {
  sent: Record<string, unknown>[]
  received: Record<string, unknown>[]
}

function attachWsCapture(page: Page): CapturedTraffic {
  const traffic: CapturedTraffic = { sent: [], received: [] }
  page.on('websocket', (ws) => {
    ws.on('framesent', (frame) => {
      if (typeof frame.payload !== 'string') return
      try {
        traffic.sent.push(JSON.parse(frame.payload) as Record<string, unknown>)
      } catch {
        // Ignore non-JSON frames.
      }
    })
    ws.on('framereceived', (frame) => {
      if (typeof frame.payload !== 'string') return
      try {
        traffic.received.push(JSON.parse(frame.payload) as Record<string, unknown>)
      } catch {
        // Ignore non-JSON frames.
      }
    })
  })
  return traffic
}

function extractOwnShips(sent: Record<string, unknown>[]): PlacedShip[] {
  const placeMsg = sent.find((m) => m.type === 'place-fleet')
  if (!placeMsg || !Array.isArray(placeMsg.ships)) return []
  return placeMsg.ships as PlacedShip[]
}

const coordKey = (c: Coord) => `${c.r},${c.c}`

/**
 * Scans every server message received by a player before `game-over` and asserts that
 * no unsunk opponent ship position or raw opponent fleet structure is ever transmitted.
 */
function assertNoHiddenInfoLeak(
  playerLabel: string,
  received: Record<string, unknown>[],
  opponentShips: PlacedShip[],
): void {
  const opponentShipCells = new Map<string, PlacedShip>()
  for (const ship of opponentShips) {
    for (const c of cellsOf(ship)) {
      opponentShipCells.set(coordKey(c), ship)
    }
  }
  const hitOpponentCells = new Set<string>()
  const sunkOpponentShipIds = new Set<string>()

  for (const msg of received) {
    if (msg.type === 'game-over') {
      // Full boards are allowed at game-over for replay.
      break
    }

    // 1. No pre-game-over message may include a `boards` or `opponentShips` property.
    expect(
      msg,
      `${playerLabel}: unexpected boards field in ${String(msg.type)}`,
    ).not.toHaveProperty('boards')
    expect(
      msg,
      `${playerLabel}: unexpected opponentShips field in ${String(msg.type)}`,
    ).not.toHaveProperty('opponentShips')

    if (msg.type === 'state-sync') {
      const oppBoard = msg.opponentBoard as Record<string, unknown> | null | undefined
      if (oppBoard) {
        // Opponent board in state-sync must never carry raw `ships`.
        expect(
          oppBoard,
          `${playerLabel}: opponentBoard.ships leaked in state-sync`,
        ).not.toHaveProperty('ships')
        const sunkShips = (oppBoard.sunkShips ?? []) as PlacedShip[]
        for (const s of sunkShips) {
          // Every ship in sunkShips must actually have all its cells already hit/sunk.
          expect(
            sunkOpponentShipIds.has(s.id) ||
              cellsOf(s).every((c) => hitOpponentCells.has(coordKey(c))),
            `${playerLabel}: unsunk opponent ship ${s.id} leaked in state-sync.opponentBoard.sunkShips`,
          ).toBe(true)
        }
      }
      continue
    }

    if (msg.type === 'battle-events' && Array.isArray(msg.events)) {
      for (const ev of msg.events as Record<string, unknown>[]) {
        if (ev.type === 'shot') {
          const coord = ev.coord as Coord
          if (ev.outcome === 'hit' || ev.outcome === 'sunk') {
            hitOpponentCells.add(coordKey(coord))
          }
          if (ev.sunk) {
            const sunk = ev.sunk as PlacedShip
            sunkOpponentShipIds.add(sunk.id)
          }
        } else if (ev.type === 'power' && Array.isArray(ev.hits)) {
          for (const h of ev.hits as Coord[]) hitOpponentCells.add(coordKey(h))
          if (Array.isArray(ev.sunk)) {
            for (const s of ev.sunk as PlacedShip[]) sunkOpponentShipIds.add(s.id)
          }
        } else if (ev.type === 'worm-strike' && Array.isArray(ev.hits)) {
          for (const h of ev.hits as { coord: Coord }[]) hitOpponentCells.add(coordKey(h.coord))
          if (Array.isArray(ev.sunk)) {
            for (const s of ev.sunk as { ship: PlacedShip }[]) sunkOpponentShipIds.add(s.ship.id)
          }
        }
      }
      continue
    }

    // For all other pre-game-over messages, verify no opponent ship object (origin + id + size) appears.
    const serialized = JSON.stringify(msg)
    for (const ship of opponentShips) {
      if (sunkOpponentShipIds.has(ship.id)) continue
      // Only check messages that aren't echoing the player's own board.
      if (msg.type !== 'state-sync') {
        const needle = `"origin":{"r":${ship.origin.r},"c":${ship.origin.c}}`
        expect(
          serialized.includes(needle) && serialized.includes(`"${ship.id}"`),
          `${playerLabel}: unsunk opponent ship ${ship.id} leaked in ${String(msg.type)}`,
        ).toBe(false)
      }
    }
  }
}

test.describe('Hidden information audit', () => {
  test('opponent unsunk ships never leak in WebSocket traffic, DOM, or localStorage before game over', async ({
    browser,
  }) => {
    const host = await createPlayer(browser)
    const guest = await createPlayer(browser)
    const hostTraffic = attachWsCapture(host.page)
    const guestTraffic = attachWsCapture(guest.page)

    try {
      const code = await createRoom(host.page)
      await joinByCode(guest.page, code)
      await completeFactionSelect(host.page, guest.page, 'Fremen')
      await completePlacement(host.page, guest.page)

      const hostShips = extractOwnShips(hostTraffic.sent)
      const guestShips = extractOwnShips(guestTraffic.sent)
      expect(hostShips.length).toBeGreaterThan(0)
      expect(guestShips.length).toBeGreaterThan(0)

      // Play 6 turns, then reload guest mid-match to also audit state-sync traffic.
      for (let i = 0; i < 6; i++) {
        const turn = await activeTurnPage(host.page, guest.page)
        if (!turn) break
        await fireNextAvailableCell(turn.active)
        await turn.active.waitForTimeout(100)
      }

      // Mid-match DOM check: neither player's enemy board may expose `.cell--ship`.
      expect(await host.page.locator('.board--enemy .cell--ship').count()).toBe(0)
      expect(await guest.page.locator('.board--enemy .cell--ship').count()).toBe(0)

      // Mid-match localStorage check: must not contain any opponent ship positions.
      for (const [label, page, oppShips] of [
        ['host', host.page, guestShips],
        ['guest', guest.page, hostShips],
      ] as const) {
        const dump = await page.evaluate(() => JSON.stringify(localStorage))
        for (const ship of oppShips) {
          expect(dump, `${label} localStorage leaked ${ship.id}`).not.toContain(
            `"origin":{"r":${ship.origin.r},"c":${ship.origin.c}}`,
          )
        }
      }

      // Reload guest to capture a live `state-sync` frame as well.
      await guest.page.reload()
      await expect(guest.page.locator('.game__status')).toBeVisible({ timeout: 15_000 })
      expect(await guest.page.locator('.board--enemy .cell--ship').count()).toBe(0)

      // Scan EVERY message received by both players before game-over.
      expect(hostTraffic.received.length).toBeGreaterThan(0)
      expect(guestTraffic.received.length).toBeGreaterThan(0)
      expect(guestTraffic.received.some((m) => m.type === 'state-sync')).toBe(true)

      assertNoHiddenInfoLeak('host', hostTraffic.received, guestShips)
      assertNoHiddenInfoLeak('guest', guestTraffic.received, hostShips)
    } finally {
      await host.context.close()
      await guest.context.close()
    }
  })
})
