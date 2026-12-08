import { BATTLE_TIP } from '../content/battleCopy'
import { GUIDE_STEPS_POINTER, GUIDE_STEPS_TOUCH, SHUFFLE_TIP } from '../content/placementCopy'
import { useTouchInput } from '../hooks/useTouchInput'
import { Keycaps } from './Keycaps'
import { SoundButton } from './SoundButton'

type Props = {
  open: boolean
  onDismiss: () => void
  /** Override touch detection (primarily for tests). */
  isTouch?: boolean
}

export function PlacementGuide({ open, onDismiss, isTouch: touchOverride }: Props) {
  const isTouch = useTouchInput(touchOverride)
  if (!open) return null
  const steps = isTouch ? GUIDE_STEPS_TOUCH : GUIDE_STEPS_POINTER
  return (
    <section
      className="placement-guide panel"
      aria-label="Placement guide"
      data-input-mode={isTouch ? 'touch' : 'pointer'}
    >
      <div className="placement-guide__header">
        <h3 className="placement-guide__title">How to deploy</h3>
        <SoundButton
          className="placement-guide__close"
          aria-label="Dismiss guide"
          onClick={onDismiss}
        >
          ×
        </SoundButton>
      </div>
      <ol className="placement-guide__steps">
        {steps.map((step) => (
          <li key={step}>
            <Keycaps text={step} />
          </li>
        ))}
      </ol>
      <p className="placement-guide__tip">{SHUFFLE_TIP}</p>
      <p className="placement-guide__tip">{BATTLE_TIP}</p>
    </section>
  )
}
