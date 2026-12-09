import type { CSSProperties, ReactNode, RefObject } from 'react'
import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'

/** Gap between the tooltip and its button, and the least distance it keeps from the screen edge. */
const GAP_PX = 8
const EDGE_PX = 8

type Props = {
  id: string
  /** The button the tooltip describes; it is placed above it (below if there is no room). */
  anchor: RefObject<HTMLElement | null>
  open: boolean
  testId: string
  children: ReactNode
}

type Spot = { left: number; top: number; side: 'above' | 'below' }

const subscribe = () => () => {}

/**
 * A weapon tooltip rendered in a portal on document.body, above the boards, the animation layers
 * and their overlays, so no overflow can clip it and no board can cover it. While open it is
 * measured against its button and kept fully on screen. On the server (static markup) it renders
 * in place, hidden, so the text stays linked to its button.
 */
export function WeaponTooltip({ id, anchor, open, testId, children }: Props) {
  const tip = useRef<HTMLDivElement | null>(null)
  const [spot, setSpot] = useState<Spot | null>(null)
  const client = useSyncExternalStore(
    subscribe,
    () => true,
    () => false,
  )

  useLayoutEffect(() => {
    if (!open) return
    const place = () => {
      const a = anchor.current?.getBoundingClientRect()
      const t = tip.current
      if (!a || !t) return
      const w = t.offsetWidth
      const h = t.offsetHeight
      const vw = document.documentElement.clientWidth
      const vh = window.innerHeight
      const left = Math.min(Math.max(EDGE_PX, a.left + a.width / 2 - w / 2), vw - w - EDGE_PX)
      const above = a.top - GAP_PX - h
      const below = a.bottom + GAP_PX
      const side = above >= EDGE_PX || below + h > vh - EDGE_PX ? 'above' : 'below'
      const top = side === 'above' ? Math.max(EDGE_PX, above) : below
      setSpot({ left: Math.max(EDGE_PX, left), top, side })
    }
    place()
    window.addEventListener('resize', place)
    window.addEventListener('scroll', place, true)
    return () => {
      window.removeEventListener('resize', place)
      window.removeEventListener('scroll', place, true)
    }
  }, [open, anchor, children])

  const shown = open && spot !== null
  const style: CSSProperties | undefined = shown ? { left: spot.left, top: spot.top } : undefined
  const node = (
    <div
      ref={tip}
      id={id}
      role="tooltip"
      className={`weapon-tip${shown ? ' weapon-tip--shown' : ''}`}
      data-side={shown ? spot.side : undefined}
      data-testid={testId}
      style={style}
    >
      {children}
    </div>
  )
  return client ? createPortal(node, document.body) : node
}
