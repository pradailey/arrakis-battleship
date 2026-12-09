import { expect, test } from '@playwright/test'

test.describe('Start screen multiplayer mode choice', () => {
  test('Start Match reveals Play vs AI and Play a Friend, disables Play a Friend without a server, and keeps AI working', async ({
    page,
  }) => {
    await page.goto('/')
    const startBtn = page.getByRole('button', { name: 'Start Match' })
    await expect(startBtn).toHaveAttribute('aria-expanded', 'false')
    await startBtn.click()
    await expect(startBtn).toHaveAttribute('aria-expanded', 'true')

    const vsAi = page.getByRole('button', { name: 'Play vs AI' })
    const friend = page.getByRole('button', { name: 'Play a Friend' })
    await expect(vsAi).toBeVisible()
    await expect(friend).toBeVisible()

    // In default static builds (VITE_MP_URL unset), Play a Friend is unavailable with an explanation.
    await expect(friend).toHaveAttribute('aria-disabled', 'true')
    await expect(page.getByText(/multiplayer server is currently unavailable/i)).toBeVisible()

    // Single-player Play vs AI still proceeds directly to faction select.
    await vsAi.click()
    await expect(page.getByRole('radio', { name: /^Fremen\./ })).toBeVisible()
  })

  test('Start Match mode panel fits 390px mobile viewport with no horizontal overflow', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/')
    await page.getByRole('button', { name: 'Start Match' }).click()
    await expect(page.getByRole('button', { name: 'Play vs AI' })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Play a Friend' })).toBeVisible()

    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    )
    expect(overflow).toBeLessThanOrEqual(0)
  })
})
