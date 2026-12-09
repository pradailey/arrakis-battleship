import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { HowToPlay } from '../components/HowToPlay'
import { PlacementGuide } from '../components/PlacementGuide'
import { POWER_MAX_CHARGES, POWER_RECHARGE_MOVES, WRECK_BLOCKED_TEXT } from '../game/powers'
import { BATTLE_TIP, specialReadyCopy, WEAPON_RULES } from './battleCopy'
import { RETIRED_CONTROL_WORDS } from './placementCopy'

const noop = () => {}
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, ' ')
const readme = readFileSync(new URL('../../README.md', import.meta.url), 'utf8').replace(/`/g, '')

describe('weapon bar copy', () => {
  it('How to Play describes the weapon bar and the charge rule', () => {
    const help = text(renderToStaticMarkup(createElement(HowToPlay, { onClose: noop })))
    expect(help).toContain('Your special weapon')
    expect(help).toContain('Your weapon bar sits under your board.')
    expect(help).toContain('Press 1 or 2 to pick a weapon.')
    expect(help).toContain(`You earn a charge every ${POWER_RECHARGE_MOVES} moves.`)
    expect(help).toContain(`You can store up to ${POWER_MAX_CHARGES}.`)
    expect(help).toContain('Firing a special uses one charge and takes your turn.')
    expect(help).toContain('Specials never hurt your own fleet.')
    expect(help).not.toMatch(/once per match|yours included|unlocks after/)
  })

  it('states the charge rule with the real interval and cap, and no friendly fire', () => {
    expect(WEAPON_RULES[1]).toContain(`every ${POWER_RECHARGE_MOVES}th move`)
    expect(WEAPON_RULES[1]).toContain(`up to ${POWER_MAX_CHARGES} charges`)
    expect(BATTLE_TIP).toContain(`every ${POWER_RECHARGE_MOVES} moves`)
    const all = WEAPON_RULES.join(' ')
    expect(all).not.toMatch(/once per match|yours included|unlocks after/)
    expect(all).toContain('Neither special ever damages your own fleet.')
    expect(all).toContain(WRECK_BLOCKED_TEXT)
  })

  it('the placement guide mentions the weapon bar on both input modes', () => {
    for (const isTouch of [false, true]) {
      const guide = text(
        renderToStaticMarkup(
          createElement(PlacementGuide, { open: true, onDismiss: noop, isTouch }),
        ),
      )
      expect(guide).toContain(BATTLE_TIP)
    }
  })

  it('README carries the same lines and no retired control words', () => {
    for (const line of WEAPON_RULES) expect(readme).toContain(line)
    for (const line of [...WEAPON_RULES, BATTLE_TIP])
      expect(line).not.toMatch(RETIRED_CONTROL_WORDS)
  })
})

describe('specialReadyCopy', () => {
  it('formats ready and full copy for both factions', () => {
    expect(specialReadyCopy('thumper', 1, false)).toEqual({
      heading: 'SPECIAL WEAPON READY',
      detail: 'Thumper Strike · 1/2 charges',
      announcement: 'Special weapon ready: Thumper Strike (1/2 charges).',
    })
    expect(specialReadyCopy('lasgun', 2, false)).toEqual({
      heading: 'SPECIAL WEAPON READY',
      detail: 'Lasgun Strike · 2/2 charges',
      announcement: 'Special weapon ready: Lasgun Strike (2/2 charges).',
    })
    expect(specialReadyCopy('thumper', 2, true)).toEqual({
      heading: 'CHARGES FULL',
      detail: 'Thumper Strike · 2/2 charges',
      announcement: 'Thumper Strike charges full (2/2 charges).',
    })
  })
})
