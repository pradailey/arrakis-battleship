import type { Coord } from '../../game'
import { artName, CLUSTER_SHAPES, fixedPoses, layoutKey } from '../../game'

const files = import.meta.glob<string>('./*.svg', { eager: true, query: '?url', import: 'default' })

/** Boulder art for every orientation of every cluster shape, keyed by layout ("##/#." etc.). */
export const ROCK_ART: Readonly<Record<string, string>> = Object.fromEntries(
  CLUSTER_SHAPES.flatMap((shape) =>
    fixedPoses(shape).map((pose) => [pose.key, files[`./${artName(pose)}.svg`]!]),
  ),
)

/** The art drawn for a boulder made of these cells. A layout with no art falls back to one rock. */
export const rockArtFor = (cells: readonly Coord[]): string =>
  ROCK_ART[layoutKey(cells)] ?? ROCK_ART['#']!
