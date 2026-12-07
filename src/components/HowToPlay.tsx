import { HIT_TEXT, MISS_TEXT, SUNK_TEXT, WORM_INTERVAL } from '../game'
import { Modal } from './Modal'
import { SoundButton } from './SoundButton'

export function HowToPlay({ onClose }: { onClose: () => void }) {
  return (
    <Modal title="How to Play" onClose={onClose} className="help">
      <div className="help__body">
        <section>
          <h3>Rules</h3>
          <ul>
            <li>
              Place your fleet on the dunes: Sandcrawler (5), Carryall (4), two Spice Harvesters (3)
              and an Ornithopter (2).
            </li>
            <li>
              Take turns firing at the enemy dunes. A hit is “{HIT_TEXT}”, a miss is “{MISS_TEXT}”.
            </li>
            <li>
              When every cell of a ship is hit, it is “{SUNK_TEXT}” Sink the whole enemy fleet to
              win.
            </li>
          </ul>
        </section>
        <section className="help__worm">
          <h3>Beware the sandworm</h3>
          <p>
            Every {WORM_INTERVAL} rounds a sandworm swallows a line of 3 cells. Any ship in that
            line takes damage, yours or the enemy’s. You get one round of warning: the cells pulse
            and you hear a low rumble.
          </p>
        </section>
        <section>
          <h3>Controls</h3>
          <ul>
            <li>
              Placement: pick a ship, then click a cell to place it. Click a placed ship to rotate
              it. Press R to turn the ship you are placing.
            </li>
            <li>Battle: click an enemy cell to fire.</li>
            <li>Keyboard: Tab to a board, arrow keys to move, Enter or Space to place or fire.</li>
          </ul>
        </section>
      </div>
      <SoundButton sound="back" className="btn" onClick={onClose}>
        Close
      </SoundButton>
    </Modal>
  )
}
