import type { KeyboardEvent, PointerEvent, ReactNode } from 'react'
import { useEffect, useMemo, useRef, useState } from 'react'
import { audio } from '../audio'
import type { HelpStepId, PictureId } from '../content/helpCopy'
import {
  HELP_BOULDERS,
  HELP_STEPS,
  LASGUN_AREA,
  LEGEND,
  PICTURE_ALT,
  QUICK_TIPS,
  THUMPER_AREA,
} from '../content/helpCopy'
import type { HelpTabId } from '../content/newcomerCopy'
import { HELP_TABS } from '../content/newcomerCopy'
import type { FactionId } from '../game/faction'
import { loadFaction } from '../hooks/factionStore'
import { browserStorage } from '../hooks/settingsStore'
import { AreaPicture, DemoBoard, FactionPicture, LegendIcon, LobbyPicture } from './HelpDemo'
import { HELP_SCENES, sceneFaction } from './helpScenes'
import { Modal } from './Modal'
import { NewcomerGuide } from './NewcomerGuide'
import { SoundButton } from './SoundButton'

/** A horizontal drag at least this long (px) on a touch screen turns the page. */
const SWIPE_MIN = 50

type Props = {
  onClose: () => void
  /** Step to open on, 0-based. */
  initialStep?: number
  /** Tab to open on ('steps' or 'quick'). */
  initialTab?: HelpTabId
  /** Faction whose art the pictures use. Defaults to the saved choice. */
  faction?: FactionId
}

function Picture({
  id,
  caption,
  children,
}: {
  id: PictureId
  caption?: string
  children: ReactNode
}) {
  return (
    <figure className={`help-figure help-figure--${id}`} data-picture={id}>
      <div className="help-figure__art" role="img" aria-label={PICTURE_ALT[id]}>
        <div inert aria-hidden="true">
          {children}
        </div>
      </div>
      {caption && <figcaption className="help-figure__caption">{caption}</figcaption>}
    </figure>
  )
}

function StepPictures({ id, faction }: { id: HelpStepId; faction: FactionId }) {
  switch (id) {
    case 'faction':
      return (
        <Picture id="faction">
          <FactionPicture />
        </Picture>
      )
    case 'special':
      return (
        <div className="help-figures">
          <Picture id="thumper" caption={`Thumper Strike: ${THUMPER_AREA}`}>
            <AreaPicture power="thumper" />
          </Picture>
          <Picture id="lasgun" caption={`Lasgun Strike: ${LASGUN_AREA}`}>
            <AreaPicture power="lasgun" />
          </Picture>
        </div>
      )
    case 'friends':
      return (
        <Picture id="friends">
          <LobbyPicture />
        </Picture>
      )
    default:
      return (
        <Picture id={id}>
          <DemoBoard scene={HELP_SCENES[id]} player={faction} />
        </Picture>
      )
  }
}

function Legend({ faction }: { faction: FactionId }) {
  const enemy = sceneFaction(HELP_SCENES.fire, faction)
  return (
    <section className="help-legend" aria-labelledby="help-legend-title">
      <h4 id="help-legend-title">Legend</h4>
      <ul>
        {LEGEND.map((item) => (
          <li key={item.id} data-legend={item.id}>
            <span role="img" aria-label={`${item.label} marker`} className="help-legend__art">
              <LegendIcon id={item.id} faction={enemy} />
            </span>
            <span>
              <strong>{item.label}:</strong> {item.text}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}

export function HowToPlay({
  onClose,
  initialStep = 0,
  initialTab = 'steps',
  faction: factionProp,
}: Props) {
  const count = HELP_STEPS.length
  const [tab, setTab] = useState<HelpTabId>(initialTab)
  const [step, setStep] = useState(() => Math.max(0, Math.min(count - 1, initialStep)))
  const faction = useMemo(() => factionProp ?? loadFaction(browserStorage()), [factionProp])
  const stepsRef = useRef<HTMLDivElement>(null)
  const quickRef = useRef<HTMLDivElement>(null)
  const tabRefs = useRef<Partial<Record<HelpTabId, HTMLButtonElement | null>>>({})
  const swipe = useRef<{ x: number; y: number } | null>(null)
  const current = HELP_STEPS[step]!

  useEffect(() => {
    stepsRef.current?.scrollTo?.({ top: 0 })
  }, [step])

  useEffect(() => {
    if (tab === 'quick') quickRef.current?.scrollTo?.({ top: 0 })
  }, [tab])

  const go = (next: number) => setStep(Math.max(0, Math.min(count - 1, next)))
  const atStart = step === 0
  const atEnd = step === count - 1

  const onTabKeyDown = (e: KeyboardEvent<HTMLButtonElement>, index: number) => {
    if (e.altKey || e.ctrlKey || e.metaKey) return
    const tabCount = HELP_TABS.length
    let nextIndex: number | null = null
    if (e.key === 'ArrowRight') nextIndex = (index + 1) % tabCount
    else if (e.key === 'ArrowLeft') nextIndex = (index - 1 + tabCount) % tabCount
    else if (e.key === 'Home') nextIndex = 0
    else if (e.key === 'End') nextIndex = tabCount - 1
    if (nextIndex === null) return
    e.preventDefault()
    e.stopPropagation()
    const nextTab = HELP_TABS[nextIndex]!.id
    audio.play('click')
    setTab(nextTab)
    tabRefs.current[nextTab]?.focus()
  }

  const onKeyDown = (e: KeyboardEvent) => {
    if (tab !== 'steps') return
    if ((e.target as HTMLElement | null)?.getAttribute?.('role') === 'tab') return
    const moves: Record<string, number> = {
      ArrowRight: step + 1,
      ArrowLeft: step - 1,
      Home: 0,
      End: count - 1,
    }
    const next = moves[e.key]
    if (next === undefined || e.altKey || e.ctrlKey || e.metaKey) return
    e.preventDefault()
    go(next)
  }

  const onPointerDown = (e: PointerEvent) => {
    swipe.current = e.pointerType === 'mouse' ? null : { x: e.clientX, y: e.clientY }
  }
  const onPointerUp = (e: PointerEvent) => {
    const start = swipe.current
    swipe.current = null
    if (!start) return
    const dx = e.clientX - start.x
    const dy = e.clientY - start.y
    if (Math.abs(dx) < SWIPE_MIN || Math.abs(dx) < Math.abs(dy) * 1.5) return
    go(step + (dx < 0 ? 1 : -1))
  }

  return (
    <Modal title="How to Play" onClose={onClose} className="help">
      <div className="help__frame" onKeyDown={onKeyDown}>
        <div className="help__tabs" role="tablist" aria-label="How to Play guides">
          {HELP_TABS.map((t, index) => {
            const selected = tab === t.id
            return (
              <button
                key={t.id}
                ref={(el) => {
                  tabRefs.current[t.id] = el
                }}
                type="button"
                id={`help-tab-${t.id}`}
                role="tab"
                className={`help__tab${selected ? ' is-active' : ''}`}
                aria-selected={selected}
                aria-controls={`help-panel-${t.id}`}
                tabIndex={selected ? 0 : -1}
                onClick={() => {
                  audio.play('click')
                  setTab(t.id)
                }}
                onKeyDown={(e) => onTabKeyDown(e, index)}
              >
                {t.label}
              </button>
            )
          })}
        </div>

        <div
          id="help-panel-steps"
          role="tabpanel"
          aria-labelledby="help-tab-steps"
          className="help__panel"
          hidden={tab !== 'steps'}
        >
          <div className="help__progress">
            <p className="help__count" aria-live="polite">
              Step {step + 1} of {count}: {current.title}
            </p>
            <div className="help__bar" aria-hidden="true">
              <span style={{ width: `${((step + 1) / count) * 100}%` }} />
            </div>
            <nav aria-label="Steps">
              <ol className="help__nav">
                {HELP_STEPS.map((s, i) => (
                  <li key={s.id}>
                    <SoundButton
                      className={`help__dot${i === step ? ' is-current' : ''}${i < step ? ' is-done' : ''}`}
                      aria-label={`Step ${i + 1}: ${s.title}`}
                      aria-current={i === step ? 'step' : undefined}
                      aria-controls={`help-step-${s.id}`}
                      onClick={() => go(i)}
                    >
                      {i + 1}
                    </SoundButton>
                  </li>
                ))}
              </ol>
            </nav>
          </div>
          <div
            ref={stepsRef}
            className="help__steps"
            onPointerDown={onPointerDown}
            onPointerUp={onPointerUp}
            onPointerCancel={() => (swipe.current = null)}
          >
            {HELP_STEPS.map((s, i) => (
              <section
                key={s.id}
                id={`help-step-${s.id}`}
                className="help__step"
                data-step={s.id}
                aria-labelledby={`help-step-${s.id}-title`}
                hidden={i !== step}
              >
                <h3 id={`help-step-${s.id}-title`} className="help__step-title">
                  <span className="help__step-num">{i + 1}.</span> {s.title}
                </h3>
                <StepPictures id={s.id} faction={faction} />
                <ul className="help__lines">
                  {s.lines.map((line) => (
                    <li key={line}>{line}</li>
                  ))}
                </ul>
                {s.id === 'fire' && (
                  <>
                    <section className="help__boulders" aria-labelledby="help-boulders-title">
                      <h4 id="help-boulders-title">Boulders</h4>
                      <ul>
                        {HELP_BOULDERS.map((line) => (
                          <li key={line}>{line}</li>
                        ))}
                      </ul>
                    </section>
                    <Legend faction={faction} />
                  </>
                )}
                {s.id === 'result' && (
                  <aside className="help-tips" aria-labelledby="help-tips-title">
                    <h4 id="help-tips-title">Quick tips</h4>
                    <ul>
                      {QUICK_TIPS.map((tip) => (
                        <li key={tip}>{tip}</li>
                      ))}
                    </ul>
                  </aside>
                )}
              </section>
            ))}
          </div>
        </div>

        <div
          ref={quickRef}
          id="help-panel-quick"
          role="tabpanel"
          aria-labelledby="help-tab-quick"
          className="help__panel help__panel--scroll"
          hidden={tab !== 'quick'}
        >
          {tab === 'quick' && <NewcomerGuide faction={faction} />}
        </div>

        <div className="help__footer">
          {tab === 'steps' && (
            <>
              <SoundButton
                className="btn btn--small"
                aria-disabled={atStart || undefined}
                sound={atStart ? null : 'click'}
                onClick={() => go(step - 1)}
              >
                Back
              </SoundButton>
              <SoundButton
                className="btn btn--small btn--primary"
                aria-disabled={atEnd || undefined}
                sound={atEnd ? null : 'click'}
                onClick={() => go(step + 1)}
              >
                Next
              </SoundButton>
            </>
          )}
          <SoundButton sound="back" className="btn btn--small help__close" onClick={onClose}>
            Close
          </SoundButton>
        </div>
      </div>
    </Modal>
  )
}
