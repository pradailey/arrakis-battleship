import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { BattleLog, BattleLogAnnouncer } from './BattleLog'

const render = (entries: string[]) => renderToStaticMarkup(createElement(BattleLog, { entries }))

describe('BattleLog', () => {
  it('is a labelled polite live region', () => {
    const html = render(['You fire at A1: miss.'])
    expect(html).toContain('aria-label="Battle log"')
    expect(html).toMatch(/<ol[^>]*role="log"[^>]*aria-live="polite"[^>]*aria-relevant="additions"/)
    expect(html).not.toContain('aria-live="off"')
  })

  it('lists entries newest first and keeps the list keyboard-scrollable', () => {
    const html = render(['Newest line.', 'Older line.'])
    expect(html.indexOf('Newest line.')).toBeLessThan(html.indexOf('Older line.'))
    expect(html).toMatch(/<ol[^>]*tabindex="0"/)
  })

  it('says no shots have been fired when the log is empty', () => {
    const html = render([])
    expect(html).toContain('No shots fired yet.')
    expect(html).not.toContain('<li')
  })

  it('renders the expanded desktop log without a collapse toggle', () => {
    const html = render(['You fire at A1: miss.'])
    expect(html).not.toContain('aria-expanded')
    expect(html).not.toContain('log--collapsed')
  })
})

describe('BattleLogAnnouncer', () => {
  const announce = (entries: string[]) =>
    renderToStaticMarkup(createElement(BattleLogAnnouncer, { entries }))

  it('is a visually hidden polite live region', () => {
    expect(announce([])).toMatch(
      /^<div class="log-announcer" role="log" aria-live="polite" aria-relevant="additions" aria-label="Battle events"/,
    )
  })

  it('carries every line, oldest first, so new lines are appended', () => {
    const html = announce(['Third.', 'Second.', 'First.'])
    expect(html.match(/<p>/g)).toHaveLength(3)
    expect(html.indexOf('First.')).toBeLessThan(html.indexOf('Second.'))
    expect(html.indexOf('Second.')).toBeLessThan(html.indexOf('Third.'))
  })
})
