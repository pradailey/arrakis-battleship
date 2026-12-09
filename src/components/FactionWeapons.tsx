import type { FactionId } from '../game/faction'
import type { AreaDiagram } from './factionWeapons'
import { factionWeaponCards } from './factionWeapons'
import { WeaponIcon } from './WeaponBar'

const CELL = 9
const GAP = 1

/** A mini grid of the cells one shot strikes, with an empty ring around them. */
export function AreaDiagramSvg({ diagram }: { diagram: AreaDiagram }) {
  const { rows, cols, filled, shape } = diagram
  const step = CELL + GAP
  const cells = []
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const hit = filled.has(`${r},${c}`)
      cells.push(
        <rect
          key={`${r},${c}`}
          className={hit ? 'weapon-diagram__cell is-struck' : 'weapon-diagram__cell'}
          x={c * step}
          y={r * step}
          width={CELL}
          height={CELL}
          rx="1.5"
          data-struck={hit ? 'true' : undefined}
        />,
      )
    }
  }
  return (
    <svg
      className="weapon-diagram"
      viewBox={`0 0 ${cols * step - GAP} ${rows * step - GAP}`}
      width={cols * step - GAP}
      height={rows * step - GAP}
      aria-hidden="true"
      data-shape={shape}
      data-rows={rows}
      data-cols={cols}
    >
      {cells}
    </svg>
  )
}

/** The two weapons a faction brings, for its faction-select card. */
export function FactionWeapons({ faction, id }: { faction: FactionId; id: string }) {
  return (
    <ul className="faction-weapons" id={id}>
      {factionWeaponCards(faction).map((w) => (
        <li key={w.slot} className={`faction-weapon faction-weapon--${w.slot}`} data-slot={w.slot}>
          <span className="faction-weapon__icon">
            <WeaponIcon id={w.id} />
          </span>
          <span className="faction-weapon__text">
            <span className="faction-weapon__kind">
              {w.kind}
              <span className="faction-weapons__sr">: </span>
            </span>
            <span className="faction-weapon__name">
              {w.name}
              <span className="faction-weapons__sr">. </span>
            </span>
            <span className="faction-weapon__summary">{w.summary} </span>
            <span className="faction-weapon__area">Area: {w.area}. </span>
            <span className="faction-weapon__note">{w.note}</span>
          </span>
          <AreaDiagramSvg diagram={w.diagram} />
        </li>
      ))}
    </ul>
  )
}
