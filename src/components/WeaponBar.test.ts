import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import type { FactionId } from '../game/faction'
import { lockTooltip } from '../game/powers'
import { WeaponBar } from './WeaponBar'

const noop = () => {}

const render = (props: Partial<Parameters<typeof WeaponBar>[0]> & { faction: FactionId }) =>
  renderToStaticMarkup(
    createElement(WeaponBar, {
      selected: 'normal',
      movesLeft: 10,
      spent: false,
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
    const html = render({ faction: 'fremen', movesLeft: 0 })
    expect(button(html, 'maula')).toContain('aria-pressed="true"')
    expect(button(html, 'thumper')).toContain('aria-pressed="false"')
    const aiming = render({ faction: 'fremen', movesLeft: 0, selected: 'special' })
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

  it('counts down in plain words, with "1 move" for one', () => {
    expect(lockTooltip(10)).toBe('Available in 10 moves')
    expect(lockTooltip(1)).toBe('Available in 1 move')
    expect(render({ faction: 'fremen', movesLeft: 1 })).toContain('Available in 1 move<')
  })

  it('unlocks once no moves are left', () => {
    const special = button(render({ faction: 'fremen', movesLeft: 0 }), 'thumper')
    expect(special).not.toContain('aria-disabled')
    expect(special).toContain('data-state="ready"')
  })

  it('greys the special out as "Spent" once used', () => {
    const html = render({ faction: 'fremen', movesLeft: 0, spent: true })
    expect(button(html, 'thumper')).toContain('aria-disabled="true"')
    expect(button(html, 'thumper')).toContain('data-state="spent"')
    expect(html).toContain('>Spent<')
  })

  it('disables the whole bar during the bot turn, animations and game over', () => {
    const html = render({ faction: 'fremen', movesLeft: 0, disabled: true })
    expect(html).toMatch(/role="toolbar" aria-label="Weapons" aria-disabled="true"/)
    expect(button(html, 'maula')).toContain('aria-disabled="true"')
    expect(button(html, 'thumper')).toContain('aria-disabled="true"')
  })

  it('offers Row/Column, Confirm and Cancel while aiming the lasgun', () => {
    const html = render({
      faction: 'harkonnen',
      movesLeft: 0,
      selected: 'special',
      orientation: 'v',
      confirmLabel: 'Confirm at D5',
    })
    expect(html).toContain('Column <kbd class="keycap">R</kbd>')
    expect(html).toContain('Confirm at D5')
    expect(html).toContain('Cancel')
  })
  it('labels a spent special "Spent" on the button itself, not only in its tooltip (BUG-R2-01)', () => {
    const inner = (html: string, id: string) => {
      const at = html.indexOf(`data-weapon="${id}"`)
      return html.slice(html.indexOf('>', at) + 1, html.indexOf('</button>', at))
    }
    for (const [faction, id] of [
      ['fremen', 'thumper'],
      ['harkonnen', 'lasgun'],
    ] as const) {
      expect(inner(render({ faction, movesLeft: 0, spent: true }), id)).toContain('Spent')
      expect(inner(render({ faction, movesLeft: 0 }), id)).not.toContain('Spent')
      expect(inner(render({ faction, movesLeft: 3 }), id)).not.toContain('Spent')
    }
  })
})
