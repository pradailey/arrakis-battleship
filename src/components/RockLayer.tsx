import { rockArtFor } from '../assets/rocks'
import type { Coord } from '../game'
import { coordLabel, rockClusters } from '../game'
import './Rocks.css'

/**
 * Boulder art under the grid's cell buttons. Rocks that touch side by side are drawn as one
 * piece of art spanning their cells, so a cluster reads as a single boulder with no seams.
 * Each cell keeps its own button on top, so every rock cell is still its own target.
 */
export function RockLayer({ rocks }: { rocks: readonly Coord[] }) {
  return (
    <div className="rock-layer" aria-hidden="true">
      {rocks.map(({ r, c }) => (
        <div key={`${r},${c}`} className="rock-bed" style={{ gridRow: r + 1, gridColumn: c + 1 }} />
      ))}
      {rockClusters(rocks).map((cluster) => (
        <div
          key={cluster.cells.map(coordLabel).join(' ')}
          className="rock-cluster"
          data-shape={cluster.shape}
          data-cells={cluster.cells.map(coordLabel).join(' ')}
          style={{
            gridRow: `${cluster.origin.r + 1} / span ${cluster.rows}`,
            gridColumn: `${cluster.origin.c + 1} / span ${cluster.cols}`,
          }}
        >
          <img
            className="rock-cluster__art"
            src={rockArtFor(cluster.cells)}
            alt=""
            draggable={false}
          />
        </div>
      ))}
    </div>
  )
}
