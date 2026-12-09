import type { ReactNode } from 'react'
import { LASGUN_AREA, THUMPER_AREA } from '../content/helpCopy'
import type { NewcomerPictureId, NewcomerSectionId } from '../content/newcomerCopy'
import {
  FACTIONS_NOTE,
  GLOSSARY,
  NEWCOMER_PICTURE_ALT,
  NEWCOMER_SECTIONS,
  QUICK_FACTS,
} from '../content/newcomerCopy'
import type { FactionId } from '../game/faction'
import { AreaPicture, DemoBoard, FactionPicture } from './HelpDemo'
import { HELP_SCENES } from './helpScenes'
import './NewcomerGuide.css'

function GuidePicture({
  id,
  caption,
  children,
}: {
  id: NewcomerPictureId
  caption?: string
  children: ReactNode
}) {
  return (
    <figure className={`help-figure help-figure--${id}`} data-newcomer-picture={id}>
      <div className="help-figure__art" role="img" aria-label={NEWCOMER_PICTURE_ALT[id]}>
        <div inert>{children}</div>
      </div>
      {caption && <figcaption className="help-figure__caption">{caption}</figcaption>}
    </figure>
  )
}

/** Static visual illustrating the host-and-guest room code flow. */
function RoomCodePicture() {
  return (
    <div className="newcomer-room">
      <div className="newcomer-room__card">
        <span className="newcomer-room__label">Host</span>
        <span className="newcomer-room__detail">Creates room</span>
      </div>
      <div className="newcomer-room__code" aria-hidden="true">
        <span className="newcomer-room__code-label">Room code</span>
        <span className="newcomer-room__code-value">DUNE5</span>
      </div>
      <div className="newcomer-room__card">
        <span className="newcomer-room__label">Friend</span>
        <span className="newcomer-room__detail">Joins &amp; picks faction</span>
      </div>
    </div>
  )
}

function SectionPicture({ id, faction }: { id: NewcomerSectionId; faction: FactionId }) {
  switch (id) {
    case 'overview':
      return (
        <GuidePicture id="overview">
          <FactionPicture />
        </GuidePicture>
      )
    case 'fleet':
      return (
        <GuidePicture id="fleet">
          <DemoBoard scene={HELP_SCENES.start} player={faction} />
        </GuidePicture>
      )
    case 'regular':
      return (
        <GuidePicture id="regular">
          <DemoBoard scene={HELP_SCENES.fire} player={faction} />
        </GuidePicture>
      )
    case 'special':
      return (
        <div className="help-figures">
          <GuidePicture id="thumper" caption={`Thumper Strike: ${THUMPER_AREA}`}>
            <AreaPicture power="thumper" />
          </GuidePicture>
          <GuidePicture id="lasgun" caption={`Lasgun Strike: ${LASGUN_AREA}`}>
            <AreaPicture power="lasgun" />
          </GuidePicture>
        </div>
      )
    case 'sandworms':
      return (
        <GuidePicture id="sandworms">
          <DemoBoard scene={HELP_SCENES.worm} player={faction} />
        </GuidePicture>
      )
    case 'winning':
      return (
        <GuidePicture id="winning">
          <DemoBoard scene={HELP_SCENES.sink} player={faction} />
        </GuidePicture>
      )
    case 'friend':
      return (
        <GuidePicture id="friend">
          <RoomCodePicture />
        </GuidePicture>
      )
  }
}

type Props = {
  faction: FactionId
}

/**
 * The "New to Dune? Quick Guide" tab panel: quick facts, 7 plain-English sections with real
 * static game-component visuals, and a one-line glossary of Dune terms used in the game.
 */
export function NewcomerGuide({ faction }: Props) {
  return (
    <div className="newcomer" data-testid="newcomer-guide">
      <aside className="newcomer-facts" aria-labelledby="newcomer-facts-title">
        <h3 id="newcomer-facts-title" className="newcomer-facts__title">
          Quick facts
        </h3>
        <dl className="newcomer-facts__grid">
          {QUICK_FACTS.map((fact) => (
            <div key={fact.label} className="newcomer-facts__item">
              <dt>{fact.label}</dt>
              <dd>{fact.value}</dd>
            </div>
          ))}
        </dl>
        <p className="newcomer-facts__note">{FACTIONS_NOTE}</p>
      </aside>

      <div className="newcomer-sections">
        {NEWCOMER_SECTIONS.map((section, index) => (
          <article
            key={section.id}
            className="newcomer-section"
            data-section={section.id}
            aria-labelledby={`newcomer-section-${section.id}`}
          >
            <h3 id={`newcomer-section-${section.id}`} className="newcomer-section__title">
              <span className="help__step-num">{index + 1}.</span> {section.title}
            </h3>
            <p className="newcomer-section__summary">{section.summary}</p>
            <ul className="newcomer-section__lines">
              {section.lines.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <SectionPicture id={section.id} faction={faction} />
          </article>
        ))}
      </div>

      <section className="newcomer-glossary" aria-labelledby="newcomer-glossary-title">
        <h3 id="newcomer-glossary-title" className="newcomer-glossary__title">
          Glossary
        </h3>
        <dl className="newcomer-glossary__list">
          {GLOSSARY.map((entry) => (
            <div key={entry.term} className="newcomer-glossary__item" data-term={entry.term}>
              <dt>{entry.term}</dt>
              <dd>{entry.definition}</dd>
            </div>
          ))}
        </dl>
      </section>
    </div>
  )
}
