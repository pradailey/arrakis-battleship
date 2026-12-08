import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { ControlsHint } from '../components/ControlsHint'
import { HowToPlay } from '../components/HowToPlay'
import { PlacementGuide } from '../components/PlacementGuide'
import { MAX_CLUSTER, ROCK_COUNT } from '../game'
import {
  BOULDER_RULES,
  GUIDE_STEPS_POINTER,
  GUIDE_STEPS_TOUCH,
  HELP_PLACEMENT,
  HINT_POINTER,
  HINT_TOUCH,
  RETIRED_CONTROL_WORDS,
  SHUFFLE_BUTTON,
  SHUFFLE_TIP,
} from './placementCopy'

const noop = () => {}

/** Visible text of rendered markup: tags dropped, whitespace collapsed. */
const textOf = (html: string) =>
  html
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/ ([.,?:])/g, '$1')
    .trim()

const surfaces = {
  'How to Play modal': () =>
    textOf(renderToStaticMarkup(createElement(HowToPlay, { onClose: noop }))),
  'guide (pointer)': () =>
    textOf(
      renderToStaticMarkup(
        createElement(PlacementGuide, { open: true, onDismiss: noop, isTouch: false }),
      ),
    ),
  'guide (touch)': () =>
    textOf(
      renderToStaticMarkup(
        createElement(PlacementGuide, { open: true, onDismiss: noop, isTouch: true }),
      ),
    ),
  'controls hint (pointer)': () =>
    textOf(renderToStaticMarkup(createElement(ControlsHint, { isTouch: false }))),
  'controls hint (touch)': () =>
    textOf(renderToStaticMarkup(createElement(ControlsHint, { isTouch: true }))),
}

const readme = readFileSync(new URL('../../README.md', import.meta.url), 'utf8')
const readmeText = readme.replace(/\*\*|`/g, '')
const readmePlacement = readmeText.slice(
  readmeText.indexOf('## Placing your fleet'),
  readmeText.indexOf('## Run it locally'),
)

describe('placement copy', () => {
  it.each(Object.entries(surfaces))(
    '%s mentions Shuffle and no retired control (Randomize, Turn:, orientation toggle)',
    (_name, render) => {
      const text = render()
      expect(text).toContain(SHUFFLE_TIP)
      expect(text).not.toMatch(RETIRED_CONTROL_WORDS)
    },
  )

  it('the retired-words check catches the old controls', () => {
    for (const old of ['Randomize', 'Randomise', 'Turn: Horizontal', 'Vertical', 'Orientation'])
      expect(old).toMatch(RETIRED_CONTROL_WORDS)
    expect(SHUFFLE_TIP).toContain(SHUFFLE_BUTTON)
  })

  it('pointer copy rotates with a click or R everywhere', () => {
    const rotate = /(click|Click)[^.]*press R[^.]*rotate/
    expect(surfaces['guide (pointer)']()).toMatch(rotate)
    expect(surfaces['controls hint (pointer)']()).toMatch(rotate)
    expect(surfaces['How to Play modal']()).toMatch(rotate)
    expect(readmePlacement).toMatch(rotate)
  })

  it('touch copy never tells the player to click or press R', () => {
    for (const name of ['guide (touch)', 'controls hint (touch)'] as const) {
      const text = surfaces[name]()
      expect(text).not.toMatch(/\bclick\b|press R/i)
      expect(text).toMatch(/tap[^.]*rotate/i)
    }
  })

  it('the guide shows its four steps for the current input mode', () => {
    const pointer = surfaces['guide (pointer)']()
    const touch = surfaces['guide (touch)']()
    for (const step of GUIDE_STEPS_POINTER) expect(pointer).toContain(step)
    for (const step of GUIDE_STEPS_TOUCH) expect(touch).toContain(step)
    expect(GUIDE_STEPS_POINTER).toHaveLength(4)
    expect(GUIDE_STEPS_TOUCH).toHaveLength(4)
  })

  it('the controls hint shows the shared lines', () => {
    const pointer = surfaces['controls hint (pointer)']()
    for (const line of HINT_POINTER) expect(pointer).toContain(line)
    expect(surfaces['controls hint (touch)']()).toContain(HINT_TOUCH)
  })

  it('How to Play explains placement and boulders with the shared lines', () => {
    const text = surfaces['How to Play modal']()
    for (const line of [...HELP_PLACEMENT, ...BOULDER_RULES]) expect(text).toContain(line)
    expect(text).toContain('Boulders')
    expect(BOULDER_RULES[0]).toContain(`${ROCK_COUNT} rocks as boulders`)
    expect(BOULDER_RULES[1]).toContain(`up to ${MAX_CLUSTER} cells`)
  })

  it('README placement section matches the in-game copy', () => {
    expect(readmePlacement).not.toBe('')
    for (const line of [...HELP_PLACEMENT, ...BOULDER_RULES])
      expect(readmePlacement).toContain(line)
    expect(readmePlacement).toContain(GUIDE_STEPS_POINTER[3])
    expect(readme).not.toMatch(RETIRED_CONTROL_WORDS)
  })
})
