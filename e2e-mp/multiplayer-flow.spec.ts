import { expect, test } from '@playwright/test'
import {
  activeTurnPage,
  completeFactionSelect,
  completePlacement,
  createPlayer,
  createRoom,
  fireNextAvailableCell,
  joinByCode,
  joinByLink,
} from './mp-helpers'

test.describe('Two-browser multiplayer e2e', () => {
  test('create, join by link, faction select, double-click Start Battle, special weapon, worm strike, full match, and rematch', async ({
    browser,
  }) => {
    const host = await createPlayer(browser)
    const guest = await createPlayer(browser)
    try {
      const code = await createRoom(host.page)
      await joinByLink(guest.page, code)
      // Pick House Harkonnen for host so host's special weapon (Artillery Barrage) works on any cell.
      await completeFactionSelect(host.page, guest.page, 'House Harkonnen')
      await completePlacement(host.page, guest.page, { doubleClickStart: true })

      // Read guest's own ship cell labels from guest's own board so the test harness can finish
      // the full match quickly after exercising special weapon and worm strike.
      const guestShipCoords = await guest.page.evaluate(() => {
        const cells = [...document.querySelectorAll('.board--own .cell--ship')]
        return cells
          .map((el) => (el.getAttribute('aria-label') ?? '').split(',')[0]?.trim() ?? '')
          .filter(Boolean)
      })
      expect(guestShipCoords.length).toBeGreaterThanOrEqual(17)
      const guestShipSet = new Set(guestShipCoords)

      let hostMoves = 0
      let usedSpecial = false
      let sawWormStrike = false

      // Play turns until the match ends.
      for (let step = 0; step < 120; step++) {
        const turn = await activeTurnPage(host.page, guest.page)
        if (!turn) break

        // Check battle log for worm strike as match progresses.
        if (!sawWormStrike) {
          const logText = (await host.page.locator('.log__list').textContent()) ?? ''
          if (/sandworm|worm|shai-hulud|devour/i.test(logText)) {
            sawWormStrike = true
          }
        }

        if (turn.who === 'host') {
          // Once special weapon is charged, fire it on the first remaining guest ship cell.
          if (!usedSpecial) {
            const specialBtn = host.page.locator('.weapon-bar .weapon').nth(1)
            const disabled = await specialBtn.getAttribute('aria-disabled')
            if (disabled !== 'true') {
              await specialBtn.click()
              const target = host.page
                .locator(
                  '.board--enemy .grid:not(.grid--disabled) .cell:not([aria-disabled="true"]):not(.cell--rock)',
                )
                .first()
              if ((await target.count()) > 0) {
                await target.click()
                usedSpecial = true
                hostMoves++
                await host.page.waitForTimeout(100)
                continue
              }
            }
          }

          // Fire 9 misses/normal shots first so worm warning + strike and special weapon trigger,
          // then sink all guest ship cells cleanly.
          let clicked = false
          if (hostMoves >= 9 && usedSpecial) {
            for (const label of guestShipCoords) {
              const cell = host.page.locator(
                `.board--enemy .grid:not(.grid--disabled) .cell[aria-label^="${label},"]`,
              )
              if ((await cell.count()) > 0) {
                const ariaDisabled = await cell.first().getAttribute('aria-disabled')
                if (ariaDisabled !== 'true') {
                  await cell.first().click()
                  clicked = true
                  break
                }
              }
            }
          } else {
            // Pick an open non-ship cell so we don't end the game before worm + special trigger.
            const candidates = host.page.locator(
              '.board--enemy .grid:not(.grid--disabled) .cell:not([aria-disabled="true"]):not(.cell--rock)',
            )
            const n = await candidates.count()
            for (let i = 0; i < n; i++) {
              const c = candidates.nth(i)
              const coord = ((await c.getAttribute('aria-label')) ?? '').split(',')[0]?.trim() ?? ''
              if (!guestShipSet.has(coord)) {
                await c.click()
                clicked = true
                break
              }
            }
          }
          if (!clicked) {
            await fireNextAvailableCell(host.page)
          }
          hostMoves++
        } else {
          await fireNextAvailableCell(guest.page)
        }
        await turn.active.waitForTimeout(80)
      }

      // Both players reach the end screen.
      await expect(host.page.locator('.endscreen')).toBeVisible({ timeout: 20_000 })
      await expect(guest.page.locator('.endscreen')).toBeVisible({ timeout: 20_000 })

      // Verify special weapon was used during the match.
      expect(usedSpecial).toBe(true)

      // Check battle log for worm strike (either during play or at match end).
      if (!sawWormStrike) {
        const hostLog = (await host.page.locator('.log__list').textContent()) ?? ''
        const guestLog = (await guest.page.locator('.log__list').textContent()) ?? ''
        sawWormStrike = /sandworm|worm|shai-hulud/i.test(hostLog + guestLog)
      }
      expect(sawWormStrike).toBe(true)

      // Both players request/accept a rematch and return to faction select.
      await host.page.getByRole('button', { name: 'Rematch' }).click()
      await expect(guest.page.getByRole('button', { name: 'Accept Rematch' })).toBeVisible({
        timeout: 15_000,
      })
      await guest.page.getByRole('button', { name: 'Accept Rematch' }).click()

      // Rematch skips faction select and returns both players straight to ship placement.
      await expect(host.page.getByRole('button', { name: 'Shuffle' })).toBeVisible({
        timeout: 15_000,
      })
      await expect(guest.page.getByRole('button', { name: 'Shuffle' })).toBeVisible({
        timeout: 15_000,
      })
    } finally {
      await host.context.close()
      await guest.context.close()
    }
  })

  test('join by code, reject third player, and disconnect/reconnect mid-match via reload', async ({
    browser,
  }) => {
    const host = await createPlayer(browser)
    const guest = await createPlayer(browser)
    const third = await createPlayer(browser)
    try {
      const code = await createRoom(host.page)
      await joinByCode(guest.page, code)
      await completeFactionSelect(host.page, guest.page, 'House Harkonnen')

      // A third player trying to join the full room is rejected cleanly.
      await joinByCode(third.page, code)
      await expect(third.page.getByRole('alert')).toContainText(/full/i, { timeout: 10_000 })

      await completePlacement(host.page, guest.page)

      // Fire two turns so board state and move counters are non-empty.
      for (let i = 0; i < 2; i++) {
        const turn = await activeTurnPage(host.page, guest.page)
        expect(turn).not.toBeNull()
        await fireNextAvailableCell(turn!.active)
        await turn!.active.waitForTimeout(150)
      }

      // Verify guest has a room-scoped session token saved in localStorage.
      const savedToken = await guest.page.evaluate((roomCode) => {
        return localStorage.getItem(`dune-battleship:mp-session:${roomCode}`)
      }, code)
      expect(savedToken).toBeTruthy()

      // Reload the guest page mid-match: guest must automatically reconnect and restore the battle.
      await guest.page.reload()

      // Guest should automatically restore into the battle screen without re-entering the code.
      await expect(guest.page.locator('.game__status')).toBeVisible({ timeout: 15_000 })
      // Own ships and struck cells are restored.
      await expect(guest.page.locator('.board--own .cell--ship').first()).toBeVisible()

      // Play one more turn to prove the reconnected match is live and synchronized.
      const nextTurn = await activeTurnPage(host.page, guest.page)
      expect(nextTurn).not.toBeNull()
      expect(await fireNextAvailableCell(nextTurn!.active)).toBe(true)
    } finally {
      await third.context.close()
      await host.context.close()
      await guest.context.close()
    }
  })

  test('opponent sees disconnect banner and wins by forfeit when grace period expires', async ({
    browser,
  }) => {
    const host = await createPlayer(browser)
    const guest = await createPlayer(browser)
    try {
      const code = await createRoom(host.page)
      await joinByCode(guest.page, code)
      await completeFactionSelect(host.page, guest.page, 'Fremen')
      await completePlacement(host.page, guest.page)

      // Guest closes their browser context mid-match (simulating permanent disconnect).
      await guest.context.close()

      // Host immediately sees the required opponent-disconnected banner.
      const banner = host.page.getByTestId('opponent-disconnect-banner')
      await expect(banner).toContainText('Opponent disconnected, waiting up to 60 seconds.', {
        timeout: 10_000,
      })

      // With RECONNECT_GRACE_MS=4000 in playwright.mp.config.ts, host wins by forfeit shortly after.
      await expect(host.page.locator('.endscreen')).toBeVisible({ timeout: 15_000 })
      await expect(host.page.locator('.endscreen')).toContainText(/victory|win/i)
    } finally {
      await host.context.close()
    }
  })

  test('390px mobile viewport has no horizontal overflow across lobby, placement, battle, disconnect banner, and reload reconnect', async ({
    browser,
  }) => {
    const host = await createPlayer(browser, { viewport: { width: 1280, height: 800 } })
    const guest = await createPlayer(browser, { viewport: { width: 390, height: 844 } })
    const assertNoOverflow = async (page: typeof guest.page, stage: string) => {
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      )
      expect(overflow, `390px horizontal overflow at ${stage}`).toBeLessThanOrEqual(0)
    }

    try {
      const code = await createRoom(host.page)
      await joinByLink(guest.page, code)
      await assertNoOverflow(guest.page, 'faction-select')
      await completeFactionSelect(host.page, guest.page, 'Fremen')
      await expect(guest.page.getByRole('button', { name: 'Shuffle' })).toBeVisible({
        timeout: 15_000,
      })
      await assertNoOverflow(guest.page, 'placement')
      await completePlacement(host.page, guest.page)
      await assertNoOverflow(guest.page, 'battle')

      // Reload guest on 390px mobile and verify reconnect + no overflow.
      await guest.page.reload()
      await expect(guest.page.locator('.game__status')).toBeVisible({ timeout: 15_000 })
      await assertNoOverflow(guest.page, 'battle-after-reload')

      // Host disconnects so guest sees the opponent-disconnect banner at 390px.
      await host.context.close()
      await expect(guest.page.getByTestId('opponent-disconnect-banner')).toContainText(
        'Opponent disconnected, waiting up to 60 seconds.',
        { timeout: 10_000 },
      )
      await assertNoOverflow(guest.page, 'disconnect-banner')
    } finally {
      await guest.context.close()
      await host.context.close().catch(() => {})
    }
  })
})
