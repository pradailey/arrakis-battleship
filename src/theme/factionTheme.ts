import type { FactionId } from '../game/faction'
import { matchFactions, sanitizeFaction } from '../game/faction'

export type FactionShape = 'organic' | 'angular'

export type FactionCssVars = Readonly<{
  '--theme-accent': string
  '--theme-accent-strong': string
  '--theme-accent-glow': string
  '--theme-heading': string
  '--theme-surface': string
  '--theme-border': string
  '--theme-board-bg': string
  '--theme-cell-light': string
  '--theme-cell-mid': string
  '--theme-cell-dark': string
  '--theme-cell-hover-light': string
  '--theme-cell-hover-dark': string
  '--theme-cell-radius': string
  '--theme-panel-radius': string
  '--theme-ship-bg': string
  '--theme-ship-ornithopter': string
  '--theme-ship-harvester': string
  '--theme-ship-carryall': string
  '--theme-ship-sandcrawler': string
  '--theme-ship-border': string
  '--theme-ship-radius': string
  '--theme-miss-bg': string
  '--theme-hit-bg': string
  '--theme-sunk-bg': string
  '--theme-worm-ring': string
  '--theme-rock-bg': string
  '--theme-btn-primary-bg': string
  '--theme-btn-primary-border': string
}>

export type FactionTheme = Readonly<{
  id: FactionId
  shape: FactionShape
  vars: FactionCssVars
}>

export const FACTION_THEMES: Readonly<Record<FactionId, FactionTheme>> = {
  fremen: {
    id: 'fremen',
    shape: 'organic',
    vars: {
      '--theme-accent': '#6bb6ff',
      '--theme-accent-strong': '#1f5f9e',
      '--theme-accent-glow': 'rgb(75 156 235 / 38%)',
      '--theme-heading': '#ffd896',
      '--theme-surface': 'rgb(36 22 18 / 86%)',
      '--theme-border': 'rgb(107 182 255 / 44%)',
      '--theme-board-bg': 'rgb(48 28 18 / 80%)',
      '--theme-cell-light': '#edd09c',
      '--theme-cell-mid': '#d8a864',
      '--theme-cell-dark': '#b68142',
      '--theme-cell-hover-light': '#f7deb0',
      '--theme-cell-hover-dark': '#e5b268',
      '--theme-cell-radius': '6px',
      '--theme-panel-radius': '14px',
      '--theme-ship-bg': 'linear-gradient(150deg, #5d6e62, #384942)',
      '--theme-ship-ornithopter': 'linear-gradient(150deg, #4b748f, #284457)',
      '--theme-ship-harvester': 'linear-gradient(150deg, #8c6d3f, #574120)',
      '--theme-ship-carryall': 'linear-gradient(150deg, #4c6c82, #2a4254)',
      '--theme-ship-sandcrawler': 'linear-gradient(150deg, #7d5b3e, #4a331f)',
      '--theme-ship-border': 'rgb(130 198 255 / 55%)',
      '--theme-ship-radius': '7px',
      '--theme-miss-bg': 'linear-gradient(160deg, #c29558, #9c723c)',
      '--theme-hit-bg': 'radial-gradient(circle, #ffbe66 0%, #c94c18 60%, #7d2509 100%)',
      '--theme-sunk-bg': 'repeating-linear-gradient(45deg, #3b1d14 0 4px, #24100b 4px 8px)',
      '--theme-worm-ring': '#ff5a2a',
      '--theme-rock-bg': 'linear-gradient(160deg, #6e5847, #47362b)',
      '--theme-btn-primary-bg': 'linear-gradient(180deg, #2d74b8, #194775)',
      '--theme-btn-primary-border': '#88c5ff',
    },
  },
  harkonnen: {
    id: 'harkonnen',
    shape: 'angular',
    vars: {
      '--theme-accent': '#e05a5a',
      '--theme-accent-strong': '#8f2424',
      '--theme-accent-glow': 'rgb(214 68 68 / 38%)',
      '--theme-heading': '#f0c4c4',
      '--theme-surface': 'rgb(18 20 24 / 90%)',
      '--theme-border': 'rgb(196 68 68 / 50%)',
      '--theme-board-bg': 'rgb(20 22 26 / 88%)',
      '--theme-cell-light': '#5c6470',
      '--theme-cell-mid': '#454c56',
      '--theme-cell-dark': '#30363e',
      '--theme-cell-hover-light': '#747e8c',
      '--theme-cell-hover-dark': '#555d69',
      '--theme-cell-radius': '1px',
      '--theme-panel-radius': '4px',
      '--theme-ship-bg': 'linear-gradient(135deg, #363b42, #1b1e22)',
      '--theme-ship-ornithopter': 'linear-gradient(135deg, #4b525c, #24282e)',
      '--theme-ship-harvester': 'linear-gradient(135deg, #593236, #2e171a)',
      '--theme-ship-carryall': 'linear-gradient(135deg, #3d434d, #1f2329)',
      '--theme-ship-sandcrawler': 'linear-gradient(135deg, #662e2e, #331414)',
      '--theme-ship-border': 'rgb(224 90 90 / 60%)',
      '--theme-ship-radius': '1px',
      '--theme-miss-bg': 'linear-gradient(160deg, #353a42, #252930)',
      '--theme-hit-bg': 'radial-gradient(circle, #ffd166 0%, #d63b2f 58%, #6e1414 100%)',
      '--theme-sunk-bg': 'repeating-linear-gradient(45deg, #2b1012 0 4px, #16090a 4px 8px)',
      '--theme-worm-ring': '#ff9e2c',
      '--theme-rock-bg': 'linear-gradient(160deg, #7a828c, #525962)',
      '--theme-btn-primary-bg': 'linear-gradient(180deg, #a82c2c, #691717)',
      '--theme-btn-primary-border': '#e87676',
    },
  },
}

export function getFactionTheme(faction: FactionId): FactionTheme {
  return FACTION_THEMES[sanitizeFaction(faction)]
}

/** Returns CSS custom property pairs suitable for a React `style` prop. */
export function factionCssVars(faction: FactionId): Record<string, string> {
  return { ...getFactionTheme(faction).vars }
}

/** Returns the themes for the player's own board and the enemy board. */
export function boardThemesFor(player: FactionId): {
  readonly own: FactionTheme
  readonly enemy: FactionTheme
} {
  const factions = matchFactions(player)
  return {
    own: getFactionTheme(factions.player),
    enemy: getFactionTheme(factions.ai),
  }
}
