import type { SpeakerLevel } from './speakerLevel'

export function SpeakerIcon({ level }: { level: SpeakerLevel }) {
  return (
    <svg
      className="speaker-icon"
      data-level={level}
      viewBox="0 0 24 24"
      width="24"
      height="24"
      aria-hidden="true"
      focusable="false"
    >
      <path d="M4 9h4l5-4v14l-5-4H4z" fill="currentColor" />
      {level === 'muted' ? (
        <path d="M16 9l5 6M21 9l-5 6" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
      ) : (
        <g fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
          <path d="M15.5 9.5a3.5 3.5 0 0 1 0 5" />
          {level !== 'low' && <path d="M17.5 7a7 7 0 0 1 0 10" />}
          {level === 'high' && <path d="M19.5 4.5a10.5 10.5 0 0 1 0 15" />}
        </g>
      )}
    </svg>
  )
}
