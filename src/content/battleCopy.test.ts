import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { HowToPlay } from '../components/HowToPlay'
import { PlacementGuide } from '../components/PlacementGuide'
import { POWER_UNLOCK_MOVES } from '../game/powers'
import { BATTLE_TIP, WEAPON_RULES } from './battleCopy'
import { RETIRED_CONTROL_WORDS } from './placementCopy'

const noop = () => {}
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/\s+/g, ' ')
const readme = readFileSync(new URL('../../README.md', import.meta.url), 'utf8').replace(/`/g, '')

describe('weapon bar copy', () => {
  it('How to Play describes the weapon bar and the unlock rule', () => {
    const help = text(renderToStaticMarkup(createElement(HowToPlay, { onClose: noop })))
    expect(help).toContain('Weapons and special attacks')
    for (const line of WEAPON_RULES) expect(help).toContain(line)
    expect(help).toContain('Press 1 or 2 to pick a weapon.')
  })

  it('states the unlock rule with the real threshold', () => {
    expect(WEAPON_RULES[1]).toContain(`after your ${POWER_UNLOCK_MOVES}th move`)
    expect(WEAPON_RULES[1]).toContain(`move ${POWER_UNLOCK_MOVES + 1}`)
    expect(BATTLE_TIP).toContain(`${POWER_UNLOCK_MOVES}th move`)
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
