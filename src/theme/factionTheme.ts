import type { FactionId } from '../game/faction'
import { matchFactions, sanitizeFaction } from '../game/faction'
import { composite, contrastRatio } from './contrast'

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
  '--theme-hit-fill': string
  '--theme-hit-outline': string
  '--theme-hit-glow': string
  '--theme-hit-scorch': string
  '--theme-miss-mark': string
  '--theme-sunk-bg': string
  '--theme-worm-ring': string
  '--theme-rock-bg': string
  '--theme-btn-primary-bg': string
  '--theme-btn-primary-border': string
}>

/** One hit style for both factions: a red X with a thin dark outline, a soft red glow, and a dark
 * scorch disc under it so the red keeps its contrast on light sand and pale hulls alike. */
export type HitMarkerStyle = Readonly<{
  fill: string
  outline: string
  glow: string
  /** Translucent disc painted on the cell under the X, over the sand or the ship art. */
  scorch: string
}>

/** A miss is a hollow ring in a muted, neutral colour on a darker sand tile. */
export type MissMarkerStyle = Readonly<{
  mark: string
  bg: readonly [light: string, dark: string]
}>

export type FactionContrast = Readonly<{
  /** Solid colours of an untouched sand cell (light, mid, dark), where enemy hits land. */
  sand: readonly string[]
  /** Every solid colour in this faction's ship art and its light rim, where your own hits land. */
  shipArt: readonly string[]
}>

export type FactionTheme = Readonly<{
  id: FactionId
  shape: FactionShape
  vars: FactionCssVars
  hit: HitMarkerStyle
  miss: MissMarkerStyle
  contrast: FactionContrast
}>

/** WCAG 2 minimum for graphics (1.4.11): every hit marker must reach this against what it sits on. */
export const MIN_HIT_CONTRAST = 3

export const HIT_MARKER: HitMarkerStyle = {
  fill: '#ff2a1f',
  outline: '#1c0404',
  glow: 'rgb(255 48 32 / 60%)',
  scorch: 'rgb(24 6 4 / 82%)',
}

/** Light rim ShipArt draws around every hull (its drop-shadow halo). */
const SHIP_ART_HALO = 'rgb(255 236 200)'

const SAND = {
  fremen: ['#edd09c', '#d8a864', '#b68142'],
  harkonnen: ['#5c6470', '#454c56', '#30363e'],
} as const

const MISS: Record<FactionId, MissMarkerStyle> = {
  fremen: { mark: '#574230', bg: ['#c29558', '#9c723c'] },
  harkonnen: { mark: '#8a919b', bg: ['#353a42', '#252930'] },
}

/** The scorch fades out by the cell edge, so ship art still shows in the corners of a hit cell. */
export const hitScorchGradient = (hit: HitMarkerStyle) =>
  `radial-gradient(circle closest-side, ${hit.scorch} 0 66%, transparent 100%)`

const markerVars = (faction: FactionId) => {
  const [light, mid, dark] = SAND[faction]
  const miss = MISS[faction]
  return {
    '--theme-cell-light': light,
    '--theme-cell-mid': mid,
    '--theme-cell-dark': dark,
    '--theme-miss-bg': `linear-gradient(160deg, ${miss.bg[0]}, ${miss.bg[1]})`,
    '--theme-hit-bg': `${hitScorchGradient(HIT_MARKER)}, linear-gradient(160deg, ${light}, ${mid} 55%, ${dark})`,
    '--theme-hit-fill': HIT_MARKER.fill,
    '--theme-hit-outline': HIT_MARKER.outline,
    '--theme-hit-glow': HIT_MARKER.glow,
    '--theme-hit-scorch': HIT_MARKER.scorch,
    '--theme-miss-mark': miss.mark,
  } as const
}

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
      ...markerVars('fremen'),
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
      '--theme-sunk-bg': 'repeating-linear-gradient(45deg, #3b1d14 0 4px, #24100b 4px 8px)',
      '--theme-worm-ring': '#ff5a2a',
      '--theme-rock-bg': 'linear-gradient(160deg, #6e5847, #47362b)',
      '--theme-btn-primary-bg': 'linear-gradient(180deg, #2d74b8, #194775)',
      '--theme-btn-primary-border': '#88c5ff',
    },
    hit: HIT_MARKER,
    miss: MISS.fremen,
    contrast: {
      sand: SAND.fremen,
      shipArt: [
        '#2e2216',
        '#3b2614',
        '#3f7f8c',
        '#5b4630',
        '#8a6a3c',
        '#a8834c',
        '#b8935a',
        '#bfe3e6',
        '#c9a46a',
        '#e0c48c',
        '#efd9a8',
        '#f3e6c4',
        SHIP_ART_HALO,
      ],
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
      ...markerVars('harkonnen'),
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
      '--theme-sunk-bg': 'repeating-linear-gradient(45deg, #2b1012 0 4px, #16090a 4px 8px)',
      '--theme-worm-ring': '#ff9e2c',
      '--theme-rock-bg': 'linear-gradient(160deg, #7a828c, #525962)',
      '--theme-btn-primary-bg': 'linear-gradient(180deg, #a82c2c, #691717)',
      '--theme-btn-primary-border': '#e87676',
    },
    hit: HIT_MARKER,
    miss: MISS.harkonnen,
    contrast: {
      sand: SAND.harkonnen,
      shipArt: ['#121317', '#2a2b30', '#3f4249', '#4a4d55', '#6b6f78', '#d2491c', SHIP_ART_HALO],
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

export type HitContrastReport = Readonly<{
  /** Lowest ratio of the red X against the scorch over any sand or ship-art colour. */
  min: number
  /** The sand or ship-art colour that gives `min`. */
  worst: string
  /** Ratio between the red fill and its dark outline, so the X keeps its edge. */
  fillToOutline: number
}>

/** Measures the hit marker against every colour it can land on in this theme. */
export function hitContrast(theme: FactionTheme): HitContrastReport {
  let min = Infinity
  let worst = ''
  for (const backdrop of [...theme.contrast.sand, ...theme.contrast.shipArt]) {
    const ratio = contrastRatio(theme.hit.fill, composite(theme.hit.scorch, backdrop))
    if (ratio < min) {
      min = ratio
      worst = backdrop
    }
  }
  return { min, worst, fillToOutline: contrastRatio(theme.hit.fill, theme.hit.outline) }
}

/** Contrast of the miss ring against the darker sand tile it sits on. */
export const missContrast = (theme: FactionTheme): number =>
  Math.min(...theme.miss.bg.map((bg) => contrastRatio(theme.miss.mark, bg)))
