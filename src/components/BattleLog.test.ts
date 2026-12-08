import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { BattleLog } from './BattleLog'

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
