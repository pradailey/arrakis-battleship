export type SpeakerLevel = 'muted' | 'low' | 'medium' | 'high'

export function speakerLevel(volume: number, muted: boolean): SpeakerLevel {
  if (muted || volume <= 0) return 'muted'
  if (volume < 34) return 'low'
  if (volume < 67) return 'medium'
  return 'high'
}
