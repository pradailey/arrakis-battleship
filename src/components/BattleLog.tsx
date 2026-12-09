import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'

/** Matches the stacked battle layout in GameScreen.css, where the log collapses. */
const STACKED_QUERY = '(max-width: 959px)'

function subscribe(onChange: () => void) {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => {}
  const mq = window.matchMedia(STACKED_QUERY)
  mq.addEventListener('change', onChange)
  return () => mq.removeEventListener('change', onChange)
}

const isStacked = () =>
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia(STACKED_QUERY).matches

type Props = {
  /** Log lines, newest first. */
  entries: readonly string[]
}

export function BattleLog({ entries }: Props) {
  const stacked = useSyncExternalStore(subscribe, isStacked, () => false)
  const [open, setOpen] = useState(false)
  const listRef = useRef<HTMLOListElement | null>(null)
  const collapsed = stacked && !open

  // The newest entry is at the top, so keep the list scrolled there as entries arrive.
  useLayoutEffect(() => {
    const list = listRef.current
    if (list) list.scrollTop = 0
  }, [entries.length, collapsed])

  return (
    <section
      className={`log${collapsed ? ' log--collapsed' : ''}`}
      aria-label="Battle log"
      data-collapsible={stacked || undefined}
    >
      <h3 className="log__title">
        {stacked ? (
          <button
            type="button"
            className="log__toggle"
            aria-expanded={open}
            aria-controls="battle-log-list"
            onClick={() => setOpen((v) => !v)}
          >
            <span>Battle log</span>
            <small>
              {entries.length} {entries.length === 1 ? 'entry' : 'entries'}
            </small>
            <svg className="log__chevron" viewBox="0 0 16 16" aria-hidden="true">
              <path d="M4 6l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="2" />
            </svg>
          </button>
        ) : (
          'Battle log'
        )}
      </h3>
      <ol
        id="battle-log-list"
        ref={listRef}
        className="log__list"
        role="log"
        aria-live="polite"
        aria-relevant="additions"
        aria-label="Battle log"
        tabIndex={collapsed ? -1 : 0}
      >
        {entries.map((line, i) => (
          <li key={entries.length - i}>{line}</li>
        ))}
      </ol>
      {entries.length === 0 && !collapsed && <p className="log__empty">No shots fired yet.</p>}
    </section>
  )
}

/**
 * Stands in for the log while it is hidden: a visually hidden live region that announces the
 * same lines, oldest first so each new line is appended.
 */
export function BattleLogAnnouncer({ entries }: Props) {
  return (
    <div
      className="log-announcer"
      role="log"
      aria-live="polite"
      aria-relevant="additions"
      aria-label="Battle events"
      data-testid="battle-announcer"
    >
      {entries.map((_, i) => {
        const n = entries.length - 1 - i
        return <p key={n}>{entries[n]}</p>
      })}
    </div>
  )
}
