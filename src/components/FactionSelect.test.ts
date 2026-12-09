import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { FACTION_INFO, FACTIONS } from '../game/faction'
import {
  FACTION_POWER,
  FACTION_WEAPON,
  LASGUN_LENGTH,
  NORMAL_AREA,
  NORMAL_WEAPONS,
  POWER_MAX_CHARGES,
  POWER_RECHARGE_MOVES,
  POWERS,
  THUMPER_RADIUS,
} from '../game/powers'
import { DEFAULT_FACTION_STATS } from '../hooks/statsStore'
import { FactionSelect } from './FactionSelect'
import { ALWAYS_AVAILABLE, areaDiagram, factionWeaponCards } from './factionWeapons'

const noop = () => {}

const render = () =>
  renderToStaticMarkup(
    createElement(FactionSelect, {
      selected: 'fremen',
      stats: DEFAULT_FACTION_STATS,
      onSelect: noop,
      onBack: noop,
      onContinue: noop,
    }),
  )

/** The HTML of one faction card. */
const card = (html: string, faction: string) => {
  const start = html.indexOf(`data-faction="${faction}"`, html.indexOf('role="radiogroup"'))
  return html.slice(html.lastIndexOf('<button', start), html.indexOf('</button>', start))
}

/** Text with tags stripped and entities decoded. */
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, '')
    .replace(/&#x27;/g, "'")
    .replace(/&amp;/g, '&')
    .replace(/&quot;/g, '"')

/** Struck cells of each rendered diagram, as a grid of '#' and '.'. */
const diagrams = (html: string) =>
  [...html.matchAll(/<svg class="weapon-diagram"[^>]*data-cols="(\d+)"[^>]*>(.*?)<\/svg>/g)].map(
    ([, cols, body]) => {
      const cells = [...(body ?? '').matchAll(/<rect[^>]*>/g)].map(([r]) =>
        r.includes('data-struck') ? '#' : '.',
      )
      const rows: string[] = []
      for (let i = 0; i < cells.length; i += Number(cols)) {
        rows.push(cells.slice(i, i + Number(cols)).join(''))
      }
      return rows
    },
  )

describe('FactionSelect weapon panels', () => {
  it('names the spec values the constants hold today', () => {
    expect(NORMAL_WEAPONS[FACTION_WEAPON.fremen].name).toBe('Maula Pistol')
    expect(NORMAL_WEAPONS[FACTION_WEAPON.harkonnen].name).toBe('Harkonnen Artillery')
    expect(POWERS[FACTION_POWER.fremen].name).toBe('Thumper Strike')
    expect(POWERS[FACTION_POWER.harkonnen].name).toBe('Lasgun Strike')
    expect(factionWeaponCards('fremen')[1]?.area).toBe('3x3, damages the enemy only')
    expect(factionWeaponCards('harkonnen')[1]?.area).toBe('9x1 line, damages the enemy only')
    expect(factionWeaponCards('fremen')[1]?.note).toBe(
      'Earn a charge every 7 moves. Store up to 2.',
    )
  })

  it.each(FACTIONS)('%s card text matches the weapon constants', (faction) => {
    const html = card(render(), faction)
    const body = text(html)
    const weapon = NORMAL_WEAPONS[FACTION_WEAPON[faction]]
    const power = POWERS[FACTION_POWER[faction]]
    const side = 2 * THUMPER_RADIUS + 1
    const shape = power.id === 'thumper' ? `${side}x${side}` : `${LASGUN_LENGTH}x1 line`

    expect(body).toContain(`Normal weapon: ${weapon.name}. ${weapon.summary}`)
    expect(body).toContain(`Area: ${NORMAL_AREA}. ${ALWAYS_AVAILABLE}`)
    expect(body).toContain(`Special weapon: ${power.name}. ${power.summary}`)
    expect(body).toContain(`Area: ${shape}, damages the enemy only.`)
    expect(body).toContain(
      `Earn a charge every ${POWER_RECHARGE_MOVES} moves. Store up to ${POWER_MAX_CHARGES}.`,
    )
    expect(html).toContain(`data-icon="${FACTION_WEAPON[faction]}"`)
    expect(html).toContain(`data-icon="${power.id}"`)
    // The other faction's weapons never leak onto this card.
    const other = FACTIONS.find((f) => f !== faction) ?? faction
    expect(body).not.toContain(POWERS[FACTION_POWER[other]].name)
    expect(body).not.toContain(NORMAL_WEAPONS[FACTION_WEAPON[other]].name)
  })

  it.each(FACTIONS)('%s card keeps its label and describes its weapons', (faction) => {
    const html = card(render(), faction)
    const info = FACTION_INFO[faction]
    expect(text(html)).toContain(info.name)
    expect(text(html)).toContain(info.description)
    expect(html).toContain('class="faction-card__crest"')
    expect(html).toContain(`aria-label="${info.name}. ${info.description}"`)
    expect(html).toContain(`aria-describedby="faction-weapons-${faction}"`)
    expect(html).toContain(`<ul class="faction-weapons" id="faction-weapons-${faction}"`)
  })

  it.each(FACTIONS)('%s card omits ship appearance descriptions', (faction) => {
    const html = card(render(), faction)
    const body = text(html)
    expect(html).not.toContain('faction-card__ships')
    expect(body).not.toMatch(/\bShips:/i)
    expect(html).not.toMatch(/sun-worn|camouflaged|spiked gunmetal|dark steel/i)
  })

  it('draws a single cell, a 3x3 square and a 9x1 line', () => {
    const html = render()
    const [maula, thumper] = diagrams(card(html, 'fremen'))
    const [artillery, lasgun] = diagrams(card(html, 'harkonnen'))
    expect(maula).toEqual(['...', '.#.', '...'])
    expect(artillery).toEqual(maula)
    expect(thumper).toEqual(['.....', '.###.', '.###.', '.###.', '.....'])
    expect(lasgun).toEqual(['.'.repeat(11), `.${'#'.repeat(9)}.`, '.'.repeat(11)])
    expect(card(html, 'fremen')).toContain('data-shape="3x3"')
    expect(card(html, 'harkonnen')).toContain('data-shape="9x1"')
  })

  it('areaDiagram boxes any area with a one-cell margin', () => {
    const d = areaDiagram([
      { r: 7, c: 2 },
      { r: 8, c: 2 },
    ])
    expect(d).toMatchObject({ rows: 4, cols: 3, shape: '1x2' })
    expect([...d.filled].sort()).toEqual(['1,1', '2,1'])
  })
})
