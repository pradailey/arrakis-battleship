import type { ReactNode } from 'react'
import { useEffect, useId, useRef } from 'react'
import { audio } from '../audio'

type Props = {
  title: string
  onClose?: () => void
  children: ReactNode
  className?: string
}

const FOCUSABLE = 'button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])'

export function Modal({ title, onClose, children, className = '' }: Props) {
  const titleId = useId()
  const ref = useRef<HTMLDivElement>(null)
  const onCloseRef = useRef(onClose)
  useEffect(() => {
    onCloseRef.current = onClose
  })

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    const first = ref.current?.querySelector<HTMLElement>(FOCUSABLE)
    first?.focus()
    return () => previous?.focus?.()
  }, [])

  return (
    <div className="modal-backdrop">
      <div
        ref={ref}
        className={`modal ${className}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
        onKeyDown={(e) => {
          if (e.key === 'Escape' && onCloseRef.current) {
            e.stopPropagation()
            audio.play('back')
            onCloseRef.current()
          }
          if (e.key !== 'Tab') return
          const items = [...(ref.current?.querySelectorAll<HTMLElement>(FOCUSABLE) ?? [])]
          const firstItem = items[0]
          const lastItem = items.at(-1)
          if (!firstItem || !lastItem) return
          if (e.shiftKey && document.activeElement === firstItem) {
            e.preventDefault()
            lastItem.focus()
          } else if (!e.shiftKey && document.activeElement === lastItem) {
            e.preventDefault()
            firstItem.focus()
          }
        }}
      >
        <h2 id={titleId} className="modal__title">
          {title}
        </h2>
        {children}
      </div>
    </div>
  )
}
