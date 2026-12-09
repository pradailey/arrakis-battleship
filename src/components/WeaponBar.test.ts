import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { FactionId } from '../game/faction'
import { lockTooltip, POWER_MAX_CHARGES, POWERS } from '../game/powers'
import { WeaponBar } from './WeaponBar'

const noop = () => {}

const render = (props: Partial<Parameters<typeof WeaponBar>[0]> & { faction: FactionId }) =>
  renderToStaticMarkup(
    createElement(WeaponBar, {
      selected: 'normal',
      charges: 0,
      movesLeft: 7,
      disabled: false,
      orientation: 'h',
      confirmLabel: null,
      onSelect: noop,
      onRotate: noop,
      onConfirm: noop,
      ...props,
    }),
  )

/** The opening tag of the button whose data-weapon is `id`. */
const button = (html: string, id: string) => {
  const at = html.indexOf(`data-weapon="${id}"`)
  return html.slice(html.lastIndexOf('<button', at), html.indexOf('>', at) + 1)
}

describe('WeaponBar', () => {
  it.each([
    ['fremen', 'maula', 'Maula Pistol', 'thumper', 'Thumper Strike'],
    ['harkonnen', 'artillery', 'Harkonnen Artillery', 'lasgun', 'Lasgun Strike'],
  ] as const)('%s: names, icons and key caps for both weapons', (faction, n, nName, p, pName) => {
    const html = render({ faction })
    expect(html).toContain(nName)
    expect(html).toContain(pName)
    expect(html).toContain(`data-icon="${n}"`)
    expect(html).toContain(`data-icon="${p}"`)
    expect(html).toContain('<kbd class="keycap">1</kbd>')
    expect(html).toContain('<kbd class="keycap">2</kbd>')
    expect(button(html, n)).toContain('aria-keyshortcuts="1"')
    expect(button(html, p)).toContain('aria-keyshortcuts="2"')
  })

  it('highlights the selected weapon with aria-pressed', () => {
    const html = render({ faction: 'fremen', charges: 1 })
    expect(button(html, 'maula')).toContain('aria-pressed="true"')
    expect(button(html, 'thumper')).toContain('aria-pressed="false"')
    const aiming = render({ faction: 'fremen', charges: 1, selected: 'special' })
    expect(button(aiming, 'thumper')).toContain('aria-pressed="true"')
  })

  it('locks the special with aria-disabled, never the disabled attribute, and links its tooltip', () => {
    const html = render({ faction: 'harkonnen', movesLeft: 4 })
    const special = button(html, 'lasgun')
    expect(special).toContain('aria-disabled="true"')
    expect(special).not.toMatch(/\sdisabled=/)
    const tip = special.match(/aria-describedby="([^"]+)"/)?.[1]
    expect(tip).toBeTruthy()
    expect(html).toContain(`id="${tip}" role="tooltip"`)
    expect(html).toContain('Available in 4 moves')
  })

  it('counts down from 7 to 1 in plain words, with "1 move" for one', () => {
    for (let n = 7; n >= 1; n--) {
      const text = n === 1 ? 'Available in 1 move' : `Available in ${n} moves`
      expect(lockTooltip(n)).toBe(text)
      const html = render({ faction: 'fremen', movesLeft: n })
      expect(html).toContain(`${text}<`)
      expect(button(html, 'thumper')).toContain('aria-disabled="true"')
    }
  })

  it('is active with one or more charges, and its tooltip gives the weapon and its charges', () => {
    for (const [faction, id] of [
      ['fremen', 'thumper'],
      ['harkonnen', 'lasgun'],
    ] as const) {
      for (let charges = 1; charges <= POWER_MAX_CHARGES; charges++) {
        const html = render({ faction, charges, movesLeft: 3 })
        const special = button(html, id)
        expect(special).not.toContain('aria-disabled')
        expect(special).toContain('data-state="ready"')
        expect(special).toContain(`data-charges="${charges}"`)
        expect(html).toContain(POWERS[id].name)
        expect(html).toContain(POWERS[id].summary)
        expect(html).toContain(`Area: ${POWERS[id].area}`)
        expect(html).toContain(`${charges} charge${charges === 1 ? '' : 's'} ready (max 2)`)
        expect(html).not.toContain('Available in')
      }
    }
  })

  it('shows the stored charge count on the button itself, and never says "Spent"', () => {
    const inner = (html: string, id: string) => {
      const at = html.indexOf(`data-weapon="${id}"`)
      return html.slice(html.indexOf('>', at) + 1, html.indexOf('</button>', at))
    }
    for (const charges of [0, 1, 2]) {
      const body = inner(render({ faction: 'fremen', charges }), 'thumper')
      expect(body).toContain(`×${charges}`)
      expect(body).toContain(`${charges} charge${charges === 1 ? '' : 's'}`)
      expect(body.match(/weapon__pip--full/g) ?? []).toHaveLength(charges)
      expect(body).not.toContain('Spent')
    }
  })

  it('pulses only while a charge waits unselected on an active bar', () => {
    const cls = (props: Partial<Parameters<typeof WeaponBar>[0]>) =>
      button(render({ faction: 'fremen', ...props }), 'thumper')
    expect(cls({ charges: 1 })).toContain('weapon--pulse')
    expect(cls({ charges: 1 })).toContain('weapon--charged')
    expect(cls({ charges: 0 })).not.toContain('weapon--pulse')
    expect(cls({ charges: 0 })).toContain('weapon--locked')
    expect(cls({ charges: 1, selected: 'special' })).not.toContain('weapon--pulse')
    expect(cls({ charges: 2, disabled: true })).not.toContain('weapon--pulse')
  })

  it('gives both weapons a tooltip with name, description, area and availability', () => {
    const html = render({ faction: 'harkonnen', charges: 0, movesLeft: 5 })
    const normal = button(html, 'artillery')
    const tip = normal.match(/aria-describedby="([^"]+)"/)?.[1]
    expect(tip).toBeTruthy()
    expect(html).toContain(`id="${tip}" role="tooltip"`)
    expect(html).toContain('Harkonnen Artillery')
    expect(html).toContain('Area: Single cell')
    expect(html).toContain('Always ready')
    expect(html).toContain('Area: 9x1 row or column, kept on the board')
    expect(html).toContain('Available in 5 moves')
  })

  it('shows the wreck message in place of the aiming hint', () => {
    const html = render({
      faction: 'fremen',
      charges: 1,
      selected: 'special',
      aimHint: 'A sunken wreck blocks the worm',
    })
    expect(html).toContain('A sunken wreck blocks the worm')
    expect(html).not.toContain('Aim on the enemy dunes')
  })

  it('disables the whole bar during the bot turn, animations and game over', () => {
    const html = render({ faction: 'fremen', charges: 1, disabled: true })
    expect(html).toMatch(/role="toolbar" aria-label="Weapons" aria-disabled="true"/)
    expect(button(html, 'maula')).toContain('aria-disabled="true"')
    expect(button(html, 'thumper')).toContain('aria-disabled="true"')
  })

  it('offers Row/Column, Confirm and Cancel while aiming the lasgun', () => {
    const html = render({
      faction: 'harkonnen',
      charges: 1,
      selected: 'special',
      orientation: 'v',
      confirmLabel: 'Confirm at D5',
    })
    expect(html).toContain('Column <kbd class="keycap">R</kbd>')
    expect(html).toContain('Confirm at D5')
    expect(html).toContain('Cancel')
  })
})
