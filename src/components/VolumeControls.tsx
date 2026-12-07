import { useId } from 'react'
import type { Channel } from '../audio'
import { audio } from '../audio'
import type { Settings } from '../hooks/settingsStore'
import { SoundButton } from './SoundButton'
import { SpeakerIcon } from './SpeakerIcon'
import { speakerLevel } from './speakerLevel'

type Props = {
  settings: Settings
  onChange: (patch: Partial<Settings>) => void
  compact?: boolean
}

function Slider(props: {
  label: string
  value: number
  channel: Channel
  onValue: (v: number) => void
}) {
  const id = useId()
  return (
    <div className="slider">
      <label htmlFor={id}>{props.label}</label>
      <input
        id={id}
        type="range"
        min={0}
        max={100}
        step={1}
        value={props.value}
        aria-label={`${props.label} volume`}
        aria-valuetext={`${props.value} percent`}
        onChange={(e) => {
          props.onValue(Number(e.target.value))
          audio.windPreview(props.channel)
        }}
      />
      <output htmlFor={id} className="slider__value">
        {props.value}
      </output>
    </div>
  )
}

export function MuteButton({ settings, onChange }: Omit<Props, 'compact'>) {
  const level = speakerLevel(Math.max(settings.musicVolume, settings.sfxVolume), settings.muted)
  return (
    <SoundButton
      className="icon-btn mute-btn"
      aria-pressed={settings.muted}
      aria-label={settings.muted ? 'Unmute sound' : 'Mute sound'}
      title={settings.muted ? 'Unmute' : 'Mute'}
      onClick={() => onChange({ muted: !settings.muted })}
    >
      <SpeakerIcon level={level} />
    </SoundButton>
  )
}

export function VolumeControls({ settings, onChange, compact = false }: Props) {
  return (
    <div className={`volume-controls${compact ? ' volume-controls--compact' : ''}`}>
      <Slider
        label="Music"
        channel="music"
        value={settings.musicVolume}
        onValue={(musicVolume) => onChange({ musicVolume })}
      />
      <Slider
        label="Effects"
        channel="sfx"
        value={settings.sfxVolume}
        onValue={(sfxVolume) => onChange({ sfxVolume })}
      />
      <div className="volume-controls__mute">
        <MuteButton settings={settings} onChange={onChange} />
        <span aria-hidden="true">{settings.muted ? 'Muted' : 'Sound on'}</span>
      </div>
    </div>
  )
}
