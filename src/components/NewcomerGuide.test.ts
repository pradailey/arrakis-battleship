import { readFileSync } from 'node:fs'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { BATTLE_TIP, WEAPON_RULES } from '../content/battleCopy'
import { END_MESSAGES, DRAW_END_MESSAGES, DEFAULT_END_MESSAGES } from '../content/endMessages'
import { HELP_STEPS, LASGUN_AREA, LEGEND, QUICK_TIPS, THUMPER_AREA } from '../content/helpCopy'
import {
  FACTIONS_NOTE,
  GLOSSARY,
  HELP_TABS,
  NEWCOMER_PICTURE_ALT,
  NEWCOMER_SECTIONS,
  QUICK_FACTS,
} from '../content/newcomerCopy'
import { BOULDER_RULES, HELP_PLACEMENT } from '../content/placementCopy'
import { BOARD_SIZE, FLEET, HIT_TEXT, MAX_CLUSTER, MISS_TEXT, ROCK_COUNT, SUNK_TEXT } from '../game'
import { FACTION_INFO } from '../game/faction'
import {
  LASGUN_LENGTH,
  NORMAL_WEAPONS,
  POWER_MAX_CHARGES,
  POWER_RECHARGE_MOVES,
  POWERS,
  THUMPER_RADIUS,
} from '../game/powers'
import { WORM_INTERVAL, WORM_LENGTH } from '../game/worm'
import { DEFAULT_FACTION_STATS } from '../hooks/statsStore'
import { FactionSelect } from './FactionSelect'
import { HowToPlay } from './HowToPlay'
import { NewcomerGuide } from './NewcomerGuide'

const noop = () => {}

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

describe('NewcomerGuide numbers and constants', () => {
  it('matches every gameplay constant in Quick Facts and sections', () => {
    const html = renderToStaticMarkup(createElement(NewcomerGuide, { faction: 'fremen' }))
    const text = textOf(html)
    const thumperSide = 2 * THUMPER_RADIUS + 1

    expect(text).toContain(`${BOARD_SIZE}x${BOARD_SIZE} grid`)
    expect(text).toContain(`${FLEET.length} ships per side`)
    expect(text).toContain(`Every ${WORM_INTERVAL} moves (${WORM_LENGTH}-square line)`)
    expect(text).toContain(`Every ${POWER_RECHARGE_MOVES} moves`)
    expect(text).toContain(`Up to ${POWER_MAX_CHARGES} charges`)
    expect(text).toContain(`${thumperSide}x${thumperSide} square`)
    expect(text).toContain(`line of ${LASGUN_LENGTH} squares (${LASGUN_AREA})`)
    expect(text).toContain(`${ROCK_COUNT} rocks`)
    expect(text).toContain(`up to ${MAX_CLUSTER} squares wide`)
    expect(text).toContain(FACTIONS_NOTE)
    expect(FACTIONS_NOTE).toMatch(/play the same/i)
    expect(FACTIONS_NOTE).toMatch(/look, weapon names, and special attack/i)
    expect(QUICK_FACTS).toHaveLength(5)
  })
})

describe('NewcomerGuide rendering and alt text', () => {
  it('renders all 7 sections with summary, 2-3 lines, and pictures', () => {
    expect(NEWCOMER_SECTIONS.map((s) => s.id)).toEqual([
      'overview',
      'fleet',
      'regular',
      'special',
      'sandworms',
      'winning',
      'friend',
    ])
    const html = renderToStaticMarkup(createElement(NewcomerGuide, { faction: 'fremen' }))
    const text = textOf(html)

    for (const [i, section] of NEWCOMER_SECTIONS.entries()) {
      expect(html).toContain(`data-section="${section.id}"`)
      expect(text).toContain(`${i + 1}. ${section.title}`)
      expect(text).toContain(section.summary)
      expect(section.lines.length).toBeGreaterThanOrEqual(2)
      expect(section.lines.length).toBeLessThanOrEqual(3)
      for (const line of section.lines) expect(text).toContain(line)
    }

    // Special weapon explicitly says it only hurts the enemy
    const special = NEWCOMER_SECTIONS.find((s) => s.id === 'special')!
    expect(`${special.summary} ${special.lines.join(' ')}`).toMatch(/only hurts the enemy/i)

    // Real game components are rendered in static demo mode
    expect(html).toMatch(/role="grid"/)
    expect(html).toMatch(/class="[^"]*ship-art/)
    expect(html).toMatch(/cell--rock/)
    expect(html).toMatch(/cell--hit/)
    expect(html).toMatch(/cell--miss/)
    expect(html).toMatch(/cell--worm/)
    expect(html).toMatch(/class="weapon-diagram/)
    expect(html).toContain(THUMPER_AREA)
    expect(html).toContain(LASGUN_AREA)
  })

  it.each(['fremen', 'harkonnen'] as const)('every picture has alt text (%s)', (faction) => {
    const html = renderToStaticMarkup(createElement(NewcomerGuide, { faction }))
    const figures = html.match(/<figure[\s\S]*?<\/figure>/g) ?? []
    expect(figures).toHaveLength(Object.keys(NEWCOMER_PICTURE_ALT).length)

    for (const fig of figures) {
      const label = fig.match(/role="img" aria-label="([^"]+)"/)?.[1]
      expect(label, fig.slice(0, 80)).toBeTruthy()
      expect(Object.values(NEWCOMER_PICTURE_ALT)).toContain(unescape(label!))
      expect(fig).toMatch(/<div inert="">/)
    }

    for (const img of html.match(/<img[^>]*>/g) ?? []) {
      expect(img).toMatch(/\salt="/)
    }
  })
})

describe('HowToPlay ARIA tabs and FactionSelect reachability', () => {
  it('renders a WAI-ARIA tablist with Step-by-step and New to Dune? Quick Guide tabs', () => {
    expect(HELP_TABS.map((t) => t.label)).toEqual(['Step-by-step', 'New to Dune? Quick Guide'])

    const stepsHtml = renderToStaticMarkup(
      createElement(HowToPlay, { onClose: noop, initialTab: 'steps' }),
    )
    expect(stepsHtml).toContain('role="tablist"')
    expect(stepsHtml).toContain(
      'id="help-tab-steps" role="tab" class="help__tab is-active" aria-selected="true" aria-controls="help-panel-steps" tabindex="0"',
    )
    expect(stepsHtml).toContain(
      'id="help-tab-quick" role="tab" class="help__tab" aria-selected="false" aria-controls="help-panel-quick" tabindex="-1"',
    )
    expect(stepsHtml).toContain(
      'id="help-panel-steps" role="tabpanel" aria-labelledby="help-tab-steps"',
    )
    expect(stepsHtml).toContain(
      'id="help-panel-quick" role="tabpanel" aria-labelledby="help-tab-quick"',
    )
    expect(stepsHtml).not.toContain('data-testid="newcomer-guide"')

    const quickHtml = renderToStaticMarkup(
      createElement(HowToPlay, { onClose: noop, initialTab: 'quick' }),
    )
    expect(quickHtml).toContain(
      'id="help-tab-quick" role="tab" class="help__tab is-active" aria-selected="true" aria-controls="help-panel-quick" tabindex="0"',
    )
    expect(quickHtml).toContain('data-testid="newcomer-guide"')
  })

  it('FactionSelect includes a How to Play button', () => {
    const html = renderToStaticMarkup(
      createElement(FactionSelect, {
        selected: 'fremen',
        stats: DEFAULT_FACTION_STATS,
        onSelect: noop,
        onBack: noop,
        onContinue: noop,
      }),
    )
    expect(textOf(html)).toContain('How to Play')
  })
})

describe('Plain-English glossary and UI copy coverage', () => {
  it('includes one-line definitions for all 11 required Dune terms', () => {
    const required = [
      'Arrakis',
      'Spice',
      'Sandworm',
      'Fremen',
      'House Harkonnen',
      'Ornithopter',
      'Spice Harvester',
      'Carryall',
      'Sandcrawler',
      'Thumper',
      'Lasgun',
    ]
    const terms = GLOSSARY.map((e) => e.term)
    for (const term of required) {
      expect(terms).toContain(term)
    }
    for (const entry of GLOSSARY) {
      expect(entry.definition).not.toContain('\n')
      expect(entry.definition.length).toBeGreaterThan(15)
    }
  })

  it('has a glossary entry for every Dune term used across the UI copy', () => {
    const KNOWN_DUNE_TERMS = [
      'arrakis',
      'spice',
      'sandworm',
      'fremen',
      'house harkonnen',
      'harkonnen',
      'ornithopter',
      'spice harvester',
      'carryall',
      'sandcrawler',
      'thumper',
      'lasgun',
      'maula pistol',
      'maula',
      'worm sign',
      'sietch',
      'baron',
      'erg',
      'shai-hulud',
      "muad'dib",
      'bene gesserit',
      'atreides',
      'kwisatz',
      'fedaykin',
      'stillsuit',
      'crysknife',
      'melange',
      'sardaukar',
    ]

    const endTexts = [
      ...Object.values(END_MESSAGES).flatMap((f) =>
        [...f.win, ...f.lose].flatMap((m) => [m.headline, m.subline]),
      ),
      ...DRAW_END_MESSAGES.flatMap((m) => [m.headline, m.subline]),
      ...Object.values(DEFAULT_END_MESSAGES).flatMap((pool) =>
        pool.flatMap((m) => [m.headline, m.subline]),
      ),
    ]

    const uiCopy = [
      ...Object.values(FACTION_INFO).flatMap((f) => [f.name, f.description]),
      ...FLEET.map((s) => s.name),
      ...Object.values(NORMAL_WEAPONS).flatMap((w) => [w.name, w.shot, w.summary]),
      ...Object.values(POWERS).flatMap((p) => [p.name, p.banner, p.bannerNote, p.summary, p.area]),
      HIT_TEXT,
      MISS_TEXT,
      SUNK_TEXT,
      ...WEAPON_RULES,
      BATTLE_TIP,
      ...HELP_STEPS.flatMap((s) => [s.title, ...s.lines]),
      ...LEGEND.flatMap((l) => [l.label, l.text]),
      ...QUICK_TIPS,
      ...BOULDER_RULES,
      ...HELP_PLACEMENT,
      ...endTexts,
    ]
      .join(' ')
      .toLowerCase()

    const coveredMatches = new Set(GLOSSARY.flatMap((entry) => entry.matches))
    const missing: string[] = []

    for (const term of KNOWN_DUNE_TERMS) {
      const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      const found = new RegExp(`\\b${escaped}\\b`, 'i').test(uiCopy)
      if (found && !coveredMatches.has(term)) {
        missing.push(term)
      }
    }

    expect(missing).toEqual([])
  })

  it('gives plain-English descriptions in weapon tooltips and banners', () => {
    expect(NORMAL_WEAPONS.maula.summary).toMatch(/regular shot/i)
    expect(NORMAL_WEAPONS.artillery.summary).toMatch(/regular shot/i)
    expect(POWERS.thumper.summary).toMatch(/sandworm/i)
    expect(POWERS.lasgun.summary).toMatch(/laser beam/i)
    expect(POWERS.thumper.bannerNote).toMatch(/sandworm/i)
    expect(POWERS.lasgun.bannerNote).toMatch(/laser beam/i)
  })

  it('README links to the New to Dune? Quick Guide', () => {
    const readme = readFileSync(new URL('../../README.md', import.meta.url), 'utf8')
    expect(readme).toContain('New to Dune? Quick Guide')
    expect(readme).toContain('glossary')
  })
})
