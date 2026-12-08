import { useState, type ReactNode } from 'react'
import { FACTIONS, SHIP_TYPE_NAMES, shipTypeOf } from '../assets/ships'
import { FLEET, type Orientation } from '../game'
import { HitMarker } from './Grid'
import { ShipArt, type ShipArtState } from './ShipArt'
import './ShipGallery.css'

const STATES: readonly ShipArtState[] = ['normal', 'damaged', 'sunk']
const SIZES = [16, 24, 32, 38] as const
const GAP = 2

function Board({
  length,
  orientation,
  cell,
  children,
}: {
  length: number
  orientation: Orientation
  cell: number
  children: ReactNode
}) {
  const [cols, rows] = orientation === 'h' ? [length, 1] : [1, length]
  return (
    <div
      className="gallery__board"
      style={{
        gridTemplateColumns: `repeat(${cols}, ${cell}px)`,
        gridTemplateRows: `repeat(${rows}, ${cell}px)`,
        gap: GAP,
      }}
    >
      {Array.from({ length }, (_, i) => (
        <span key={i} className="gallery__cell" />
      ))}
      <div className="gallery__art">{children}</div>
    </div>
  )
}

/** Dev-only review page for every ship x faction x state. Open with `?gallery=1` on `npm run dev`. */
export function ShipGallery() {
  const [cell, setCell] = useState<number>(32)
  return (
    <main className="gallery">
      <h1>Ship art gallery</h1>
      <p>
        {FLEET.length} ships × {FACTIONS.length} factions × {STATES.length} states ={' '}
        {FLEET.length * FACTIONS.length * STATES.length} variants. Grey lines show cell edges.
      </p>
      <fieldset className="gallery__sizes">
        <legend>Cell size</legend>
        {SIZES.map((s) => (
          <label key={s}>
            <input type="radio" name="cell" checked={cell === s} onChange={() => setCell(s)} />
            {s}px
          </label>
        ))}
      </fieldset>

      {(['h', 'v'] as const).map((orientation) => (
        <section key={orientation}>
          <h2>{orientation === 'h' ? 'Horizontal' : 'Vertical'}</h2>
          <div className="gallery__scroll">
            <table className="gallery__table">
              <thead>
                <tr>
                  <th />
                  {FACTIONS.flatMap((f) =>
                    STATES.map((s) => (
                      <th key={f + s} scope="col">
                        {f === 'fremen' ? 'Fremen' : 'Harkonnen'}
                        <br />
                        {s === 'sunk' ? 'sunk' : s}
                      </th>
                    )),
                  )}
                </tr>
              </thead>
              <tbody>
                {FLEET.map((ship) => {
                  const type = shipTypeOf(ship)
                  return (
                    <tr key={ship.id}>
                      <th scope="row">
                        {SHIP_TYPE_NAMES[type]}
                        <br />
                        <small>
                          {ship.id} ({ship.size})
                        </small>
                      </th>
                      {FACTIONS.flatMap((faction) =>
                        STATES.map((state) => (
                          <td key={faction + state}>
                            <Board length={ship.size} orientation={orientation} cell={cell}>
                              <ShipArt
                                type={type}
                                length={ship.size}
                                orientation={orientation}
                                state={state}
                                faction={faction}
                                cellSize={cell}
                                gap={GAP}
                              />
                            </Board>
                          </td>
                        )),
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        </section>
      ))}

      <section>
        <h2>Hit markers on top of the art</h2>
        <div className="gallery__row">
          {FACTIONS.map((faction) => (
            <Board key={faction} length={5} orientation="h" cell={cell}>
              <ShipArt
                type="sandcrawler"
                length={5}
                orientation="h"
                state="damaged"
                faction={faction}
                cellSize={cell}
                gap={GAP}
                decorative
              />
              <div
                className="gallery__markers"
                style={{ gridTemplateColumns: `repeat(5, ${cell}px)`, gap: GAP }}
              >
                {[true, false, true, true, false].map((hit, i) => (
                  <span key={i}>{hit && <HitMarker />}</span>
                ))}
              </div>
            </Board>
          ))}
        </div>
      </section>

      <section>
        <h2>Tray (16px cells)</h2>
        <ul className="gallery__tray">
          {FACTIONS.flatMap((faction) =>
            FLEET.map((ship) => (
              <li key={faction + ship.id}>
                <ShipArt
                  type={shipTypeOf(ship)}
                  length={ship.size}
                  orientation="h"
                  state="normal"
                  faction={faction}
                  cellSize={16}
                  gap={GAP}
                  decorative
                />
                <span>{ship.name}</span>
              </li>
            )),
          )}
        </ul>
      </section>
    </main>
  )
}
