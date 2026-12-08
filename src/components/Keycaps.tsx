import { Fragment, type ReactNode } from 'react'

const KEY = /\b(R|Enter)\b/

/** Renders copy text, wrapping key names (R, Enter) in key caps. */
export function Keycaps({ text }: { text: string }): ReactNode {
  return text.split(KEY).map((part, i) =>
    i % 2 === 1 ? (
      <kbd key={i} className="keycap">
        {part}
      </kbd>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    ),
  )
}
