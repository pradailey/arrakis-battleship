import type { ButtonHTMLAttributes } from 'react'
import type { SoundId } from '../audio'
import { audio } from '../audio'

type Props = ButtonHTMLAttributes<HTMLButtonElement> & { sound?: SoundId | null }

/** A button that plays a UI sound when activated (mouse, touch, Enter or Space). */
export function SoundButton({ sound = 'click', onClick, type = 'button', ...rest }: Props) {
  return (
    <button
      type={type}
      {...rest}
      onClick={(e) => {
        if (sound) audio.play(sound)
        onClick?.(e)
      }}
    />
  )
}
