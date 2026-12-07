import { AudioManager } from './AudioManager'

const files = import.meta.glob<string>('../assets/audio/*.mp3', {
  eager: true,
  query: '?url',
  import: 'default',
})

const manifest = Object.fromEntries(
  Object.entries(files).map(([path, url]) => [path.replace(/^.*\/|\.mp3$/g, ''), url]),
)

/** The one audio manager for the whole app. Lives outside React so it survives screen changes. */
export const audio = new AudioManager({ manifest })

export type { AudioLevels, Channel, SoundId } from './AudioManager'
export { AudioManager } from './AudioManager'
