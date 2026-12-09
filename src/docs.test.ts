import { readdirSync, readFileSync, statSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

const read = (path: string) => readFileSync(new URL(path, import.meta.url), 'utf8')
const credits = read('../AUDIO_CREDITS.md')
const readme = read('../README.md')
const audioDir = new URL('./assets/audio/', import.meta.url)
const soundFiles = readdirSync(audioDir).filter((f) => f.endsWith('.mp3'))

describe('AUDIO_CREDITS.md', () => {
  it('lists every sound file in src/assets/audio, and only those', () => {
    const listed = [...credits.matchAll(/`([\w-]+\.mp3)`/g)].map((m) => m[1])
    expect([...new Set(listed)].sort()).toEqual([...soundFiles].sort())
  })

  it('names every synthesized sound exported from src/audio/synth.ts', () => {
    const synth = read('./audio/synth.ts')
    const names = [
      ...synth.matchAll(/^export const (\w+)(?:: Synth| = arpeggio)/gm),
      ...synth.matchAll(/^export function (start\w+)/gm),
    ].map((m) => m[1]!)
    expect(names.length).toBeGreaterThan(5)
    expect(names.filter((n) => !credits.includes(`\`${n}\``))).toEqual([])
  })

  it('states the size of the audio on disk to the nearest few KB', () => {
    const bytes = soundFiles.reduce((sum, f) => sum + statSync(new URL(f, audioDir)).size, 0)
    const stated = Number(/about (\d+) KB/.exec(credits)?.[1])
    expect(Math.abs(stated - bytes / 1024)).toBeLessThanOrEqual(3)
  })
})

describe('README.md', () => {
  it.each([
    ['boulders', /boulder/i],
    ['factions', /Fremen[\s\S]*Harkonnen/],
    ['placement controls', /arrow keys/i],
    ['Shuffle', /\*\*Shuffle\*\*/],
    ['Start Battle', /\*\*Start Battle\*\*/],
    ['projectiles', /projectile|missile/i],
    ['sunk reveal', /sunk ship|sinks?,/i],
    ['end screens', /end screen/i],
    ['rock clusters', /merge into one big boulder of up to 4 cells/],
    ['battle layout', /left to right[\s\S]*weapon bar under your board[\s\S]*phones they stack/],
    ['per-team worm', /Each team's 5th, 10th, 15th/],
    ['weapon bar', /weapon bar/i],
    ['Thumper Strike', /Thumper Strike/],
    ['Lasgun Strike', /Lasgun Strike/],
    ['special charges', /one charge every 7 moves, up to 2 stored/],
    ['sunk presentation', /top-down wreck[\s\S]*dashed outline[\s\S]*LOST TO THE DESERT/],
    ['worm avoids wrecks', /sandworm never strikes a boulder or a wreck/],
    [
      'worm marks and rock blocking',
      /marking empty sand as a miss[\s\S]*clear of boulders and wrecks|clear of boulders and wrecks[\s\S]*marking.*empty sand as a miss/,
    ],
    ['rotation box', /selection box is outline-only[\s\S]*never covers the ship art/],
    [
      '8-step How to Play',
      /## How to Play[\s\S]*eight steps[\s\S]*8\. \*\*Winning and losing\.\*\*/,
    ],
    [
      'battle log setting',
      /battle log is off by default[\s\S]*\*\*Battle log\*\* switch in Settings/,
    ],
    ['faction-screen weapons', /faction card lists both of its weapons/],
    [
      'background scene',
      /## Background[\s\S]*ornithopter on the left[\s\S]*reduced motion the scene is a still image/,
    ],
  ])('covers %s', (_topic, pattern) => {
    expect(readme).toMatch(pattern)
  })
})
