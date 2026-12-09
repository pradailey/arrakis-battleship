import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { DEFAULT_SETTINGS } from '../hooks/settingsStore'
import { VolumeControls } from './VolumeControls'

const render = (battleLog: boolean) =>
  renderToStaticMarkup(
    createElement(VolumeControls, {
      settings: { ...DEFAULT_SETTINGS, battleLog },
      onChange: () => {},
    }),
  )

describe('VolumeControls settings panel', () => {
  it('has a Battle log switch next to the volume controls, off by default', () => {
    const html = render(false)
    const label = /<span id="([^"]+)" class="setting-switch__label">Battle log<\/span>/.exec(html)
    expect(label).not.toBeNull()
    expect(html).toContain(`role="switch" class="setting-switch__control" aria-checked="false"`)
    expect(html).toContain(`aria-labelledby="${label?.[1]}"`)
    expect(html).toContain('aria-label="Music volume"')
    expect(html.indexOf('Music volume')).toBeLessThan(html.indexOf('Battle log'))
  })

  it('shows the switch on when the log is enabled', () => {
    expect(render(true)).toContain('aria-checked="true"')
  })
})
