import { SoundButton } from './SoundButton'

type Props = {
  open: boolean
  onDismiss: () => void
}

export function PlacementGuide({ open, onDismiss }: Props) {
  if (!open) return null
  return (
    <section className="placement-guide panel" aria-label="Placement guide">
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
        <li>Select a ship.</li>
        <li>Drag it onto the grid.</li>
        <li>
          Click it or press <kbd className="keycap">R</kbd> to rotate.
        </li>
        <li>Press Start Battle when all ships are placed.</li>
      </ol>
    </section>
  )
}
