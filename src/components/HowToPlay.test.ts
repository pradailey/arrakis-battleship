import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import {
  HELP_BOULDERS,
  HELP_STEPS,
  LASGUN_AREA,
  LEGEND,
  PICTURE_ALT,
  QUICK_TIPS,
  RECONNECT_GRACE_SECONDS,
  THUMPER_AREA,
  TURN_TIMEOUT_MINUTES,
} from '../content/helpCopy'
import { BOARD_SIZE, FLEET, MAX_CLUSTER, ROCK_COUNT, isRock } from '../game'
import type { FactionId } from '../game/faction'
import {
  LASGUN_LENGTH,
  POWER_MAX_CHARGES,
  POWER_RECHARGE_MOVES,
  THUMPER_RADIUS,
} from '../game/powers'
import { WORM_INTERVAL, WORM_LENGTH } from '../game/worm'
import {
  MAX_CONSECUTIVE_SKIPS,
  ROOM_CODE_MAX_LENGTH,
  ROOM_CODE_MIN_LENGTH,
  roomCodeSchema,
} from '../shared/protocol'
import { DEMO_LOBBY_CODE } from './HelpDemo'
import { HowToPlay } from './HowToPlay'
import { HELP_SCENES, shipCells } from './helpScenes'

const noop = () => {}
const render = (initialStep = 0, faction: FactionId = 'fremen') =>
  renderToStaticMarkup(createElement(HowToPlay, { onClose: noop, initialStep, faction }))
const textOf = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
const unescape = (s: string) =>
  s
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, '&')
const step = (id: string) => HELP_STEPS.find((s) => s.id === id)!
const allCopy = () =>
  [
    ...HELP_STEPS.flatMap((s) => [s.title, ...s.lines]),
    ...HELP_BOULDERS,
    ...LEGEND.flatMap((l) => [l.label, l.text]),
    ...QUICK_TIPS,
    ...Object.values(PICTURE_ALT),
    THUMPER_AREA,
    LASGUN_AREA,
  ].join(' ')

describe('How to Play numbers', () => {
  it('area sizes come from THUMPER_RADIUS and LASGUN_LENGTH', () => {
    const side = 2 * THUMPER_RADIUS + 1
    expect(THUMPER_AREA).toBe(`${side}x${side}`)
    expect(LASGUN_AREA).toBe(`${LASGUN_LENGTH}x1`)
  })

  it('states the worm interval, charge rule, cap, areas and board size from the constants', () => {
    const worm = step('worm').lines.join(' ')
    expect(worm).toContain(`Every ${WORM_INTERVAL} of your moves`)
    expect(worm).toContain(`${WORM_LENGTH} cells`)
    const special = step('special').lines.join(' ')
    expect(special).toContain(`You earn a charge every ${POWER_RECHARGE_MOVES} moves.`)
    expect(special).toContain(`You can store up to ${POWER_MAX_CHARGES}.`)
    expect(special).toContain(`hits a ${THUMPER_AREA} area`)
    expect(special).toContain(`hits a ${LASGUN_AREA} line`)
    expect(step('place').lines.join(' ')).toContain(`${BOARD_SIZE} by ${BOARD_SIZE} cells`)
    for (const ship of FLEET)
      expect(step('place').lines.join(' ')).toContain(`${ship.name} (${ship.size})`)
    const friends = step('friends').lines.join(' ')
    expect(friends).toContain(`${ROOM_CODE_MIN_LENGTH}–${ROOM_CODE_MAX_LENGTH} character code`)
    expect(friends).toContain(`${TURN_TIMEOUT_MINUTES} minutes`)
    expect(friends).toContain(`${MAX_CONSECUTIVE_SKIPS} skips in a row`)
    expect(friends).toContain(`${RECONNECT_GRACE_SECONDS} seconds to reconnect`)
  })

  it('uses no number that is not a gameplay constant (or the 1 and 2 weapon keys)', () => {
    const allowed = new Set(
      [
        BOARD_SIZE,
        WORM_INTERVAL,
        WORM_LENGTH,
        POWER_RECHARGE_MOVES,
        POWER_MAX_CHARGES,
        2 * THUMPER_RADIUS + 1,
        LASGUN_LENGTH,
        ROCK_COUNT,
        MAX_CLUSTER,
        ROOM_CODE_MIN_LENGTH,
        ROOM_CODE_MAX_LENGTH,
        TURN_TIMEOUT_MINUTES,
        MAX_CONSECUTIVE_SKIPS,
        RECONNECT_GRACE_SECONDS,
        1,
        2,
        ...FLEET.map((s) => s.size),
      ].map(String),
    )
    for (const n of allCopy().match(/\d+/g) ?? []) expect(allowed).toContain(n)
  })

  it('describes the Round 5 worm and weapon rules', () => {
    const text = allCopy()
    expect(text).toContain('It marks every empty cell in its path as a miss')
    expect(text).toContain('Rocks and wrecks block the worm.')
    expect(text).toContain('You cannot aim it where that area covers a boulder or a wreck.')
    expect(text).toContain('The Lasgun passes over boulders.')
    expect(text).not.toMatch(/controls box|bottom.right/i)
  })
})

describe('How to Play modal', () => {
  it('has the nine steps in order with plain headings', () => {
    expect(HELP_STEPS.map((s) => s.title)).toEqual([
      'Choose your faction',
      'Place your ships',
      'Press Start Battle',
      'Fire at the enemy board',
      'Sink all enemy ships to win',
      'The sandworm',
      'Your special weapon',
      'Winning and losing',
      'Playing a friend',
    ])
  })

  it.each(HELP_STEPS.map((s, i) => [i, s.id] as const))(
    'renders step %i (%s) as the only visible step, with progress and its lines',
    (i, id) => {
      const html = render(i)
      const sections = html.match(/<section[^>]*class="help__step"[^>]*>/g) ?? []
      expect(sections).toHaveLength(HELP_STEPS.length)
      const shown = sections.filter((s) => !/\bhidden=""/.test(s))
      expect(shown).toHaveLength(1)
      expect(shown[0]).toContain(`data-step="${id}"`)
      const text = textOf(html)
      expect(text).toContain(`Step ${i + 1} of ${HELP_STEPS.length}: ${HELP_STEPS[i]!.title}`)
      for (const line of HELP_STEPS[i]!.lines) expect(text).toContain(line)
      expect(html).toMatch(new RegExp(`aria-current="step"[^>]*>${i + 1}<`))
    },
  )

  it('has a jump button per step plus Back, Next and Close', () => {
    const html = render()
    for (const [i, s] of HELP_STEPS.entries())
      expect(html).toContain(`aria-label="Step ${i + 1}: ${s.title}"`)
    for (const label of ['Back', 'Next', 'Close']) expect(textOf(html)).toContain(label)
  })

  it.each(['fremen', 'harkonnen'] as const)('every picture has alt text (%s)', (faction) => {
    const html = render(0, faction)
    const figures = html.match(/<figure[\s\S]*?<\/figure>/g) ?? []
    expect(figures.length).toBe(Object.keys(PICTURE_ALT).length)
    for (const fig of figures) {
      const label = fig.match(/role="img" aria-label="([^"]+)"/)?.[1]
      expect(label, fig.slice(0, 80)).toBeTruthy()
      expect(Object.values(PICTURE_ALT)).toContain(unescape(label!))
      expect(fig).toMatch(/<div inert="" aria-hidden="true">/)
    }
    for (const img of html.match(/<img[^>]*>/g) ?? []) expect(img).toMatch(/\salt="/)
    const legendIcons = html.match(/class="help-legend__art"/g) ?? []
    expect(legendIcons).toHaveLength(LEGEND.length)
    for (const item of LEGEND) expect(html).toContain(`aria-label="${item.label} marker"`)
  })

  it('shows the legend under the firing step and Quick tips on the last step', () => {
    const html = render(3)
    const text = textOf(html)
    expect(LEGEND.map((l) => l.id)).toEqual(['hit', 'miss', 'sunk', 'boulder', 'worm'])
    for (const item of LEGEND) expect(text).toContain(`${item.label}: ${item.text}`)
    expect(html).toMatch(/data-legend="hit"[\s\S]*?class="marker marker--hit/)
    expect(html).toMatch(/data-legend="miss"[\s\S]*?class="marker marker--miss/)
    expect(text).toContain('Quick tips')
    for (const tip of QUICK_TIPS) expect(text).toContain(tip)
  })

  it('pictures use the real components: grid cells, ship art, boulders, worm sign, area diagrams and lobby', () => {
    const html = render()
    expect(html).toMatch(/role="grid"/)
    expect(html).toMatch(/class="[^"]*ship-art/)
    expect(html).toMatch(/cell--rock/)
    expect(html).toMatch(/cell--worm/)
    expect(html).toMatch(/class="weapon-diagram/)
    expect(html).toMatch(/class="screen lobby"/)
    expect(html).toContain(`data-testid="room-code"`)
    expect(html).toContain(DEMO_LOBBY_CODE)
    expect(html).toContain('Copy Code')
    expect(html).toContain('Copy Link')
    expect(html).toContain('Waiting for opponent.')
    expect(roomCodeSchema.safeParse(DEMO_LOBBY_CODE).success).toBe(true)
  })
})

describe('help scenes', () => {
  const inside = ({ r, c }: { r: number; c: number }) =>
    r >= 0 && c >= 0 && r < BOARD_SIZE && c < BOARD_SIZE

  it.each(Object.entries(HELP_SCENES))('%s is a legal board', (_id, scene) => {
    const cells = scene.ships.flatMap(shipCells)
    for (const cell of [...cells, ...scene.rocks, ...scene.struck, ...scene.worm])
      expect(inside(cell)).toBe(true)
    const keys = cells.map(({ r, c }) => `${r},${c}`)
    expect(new Set(keys).size).toBe(keys.length)
    for (const cell of cells) expect(isRock(scene.rocks, cell)).toBe(false)
    for (const id of scene.sunk) {
      const ship = scene.ships.find((s) => s.id === id)!
      for (const cell of shipCells(ship))
        expect(scene.struck.some((s) => s.r === cell.r && s.c === cell.c)).toBe(true)
    }
  })

  it('the worm sign is a straight line of WORM_LENGTH cells clear of rocks and wrecks', () => {
    const { worm, rocks, ships, sunk } = HELP_SCENES.worm
    expect(worm).toHaveLength(WORM_LENGTH)
    const wrecks = ships
      .filter((s) => (sunk as readonly string[]).includes(s.id))
      .flatMap(shipCells)
    for (const cell of worm) {
      expect(isRock(rocks, cell)).toBe(false)
      expect(wrecks.some((w) => w.r === cell.r && w.c === cell.c)).toBe(false)
    }
    expect(
      new Set(worm.map((c) => c.r)).size === 1 || new Set(worm.map((c) => c.c)).size === 1,
    ).toBe(true)
  })

  it('picture alt text counts the ships each placement scene really shows', () => {
    const words = ['none', 'one', 'two', 'three', 'four', 'five']
    expect(PICTURE_ALT.place).toContain(`${words[HELP_SCENES.place.ships.length]} ships placed`)
    expect(HELP_SCENES.place.ships.length).toBeLessThan(FLEET.length)
  })

  it('the ready board holds the whole fleet', () => {
    expect(HELP_SCENES.start.ships.map((s) => s.id).sort()).toEqual(FLEET.map((s) => s.id).sort())
  })
})

describe('README How to Play', () => {
  const readme = readFileSync(new URL('../../README.md', import.meta.url), 'utf8')
  const section = readme.slice(
    readme.indexOf('## How to Play'),
    readme.indexOf('## Placing your fleet'),
  )

  it('lists the same nine steps with the same numbers as the modal', () => {
    expect(section).not.toBe('')
    for (const [i, s] of HELP_STEPS.entries())
      expect(section).toContain(`${i + 1}. **${s.title}.**`)
    for (const line of [
      ...step('worm').lines.slice(0, 1),
      `You earn a charge every ${POWER_RECHARGE_MOVES} moves. You can store up to ${POWER_MAX_CHARGES}.`,
      `hits a ${THUMPER_AREA} area`,
      `hits a ${LASGUN_AREA} line`,
      'It marks every empty cell in its path as a miss',
      'Rocks and wrecks block the worm.',
      'The Lasgun passes over boulders.',
      `${ROOM_CODE_MIN_LENGTH}–${ROOM_CODE_MAX_LENGTH} character code`,
      `${TURN_TIMEOUT_MINUTES} minutes (${MAX_CONSECUTIVE_SKIPS} skips in a row forfeits)`,
      `${RECONNECT_GRACE_SECONDS} seconds to reconnect`,
    ])
      expect(section).toContain(line)
    expect(section).toContain(`${WORM_LENGTH} cells pulse`)
  })
})
