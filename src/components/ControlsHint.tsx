import { HINT_POINTER, HINT_TOUCH, SHUFFLE_TIP } from '../content/placementCopy'
import { useTouchInput } from '../hooks/useTouchInput'
import { Keycaps } from './Keycaps'

type Props = {
  /** Override touch detection (primarily for tests). */
  isTouch?: boolean
}

export function ControlsHint({ isTouch: touchOverride }: Props) {
  const isTouch = useTouchInput(touchOverride)

  return (
    <section
      className="controls-hint panel"
      aria-label="Placement controls"
      data-input-mode={isTouch ? 'touch' : 'pointer'}
    >
      <h3 className="controls-hint__title">Controls</h3>
      {isTouch ? (
        <>
          <p className="controls-hint__touch">{HINT_TOUCH}</p>
          <p className="controls-hint__touch controls-hint__shuffle">{SHUFFLE_TIP}</p>
        </>
      ) : (
        <ul className="controls-hint__list">
          {HINT_POINTER.map((line) => (
            <li key={line}>
              <Keycaps text={line} />
            </li>
          ))}
          <li>
            <span className="keycap-group" aria-label="Arrow keys">
              <kbd className="keycap" aria-hidden="true">
                ↑
              </kbd>
              <kbd className="keycap" aria-hidden="true">
                ↓
              </kbd>
              <kbd className="keycap" aria-hidden="true">
                ←
              </kbd>
              <kbd className="keycap" aria-hidden="true">
                →
              </kbd>
            </span>{' '}
            move the selected ship, and <kbd className="keycap">Enter</kbd> places it.
          </li>
          <li className="controls-hint__shuffle">{SHUFFLE_TIP}</li>
        </ul>
      )}
    </section>
  )
}
