import { useEffect } from 'react'
import { audio } from '../audio'

/** Unlocks audio on the first click, tap or key press anywhere. Nothing plays before that. */
export function useAudioUnlock(): void {
  useEffect(() => {
    if (audio.unlocked) return
    const unlock = () => {
      audio.unlock()
      if (audio.unlocked) remove()
    }
    const events = ['pointerdown', 'keydown'] as const
    const remove = () => events.forEach((e) => window.removeEventListener(e, unlock, true))
    events.forEach((e) => window.addEventListener(e, unlock, true))
    return remove
  }, [])
}
