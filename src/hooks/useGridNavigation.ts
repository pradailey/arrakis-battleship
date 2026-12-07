import type { KeyboardEvent } from 'react'
import { useCallback, useRef, useState } from 'react'
import type { Coord } from '../game'
import { BOARD_SIZE } from '../game'

const MOVES: Record<string, Coord> = {
  ArrowUp: { r: -1, c: 0 },
  ArrowDown: { r: 1, c: 0 },
  ArrowLeft: { r: 0, c: -1 },
  ArrowRight: { r: 0, c: 1 },
}

const clamp = (n: number) => Math.min(BOARD_SIZE - 1, Math.max(0, n))

/** Roving tabindex for a 10x10 grid of buttons: one Tab stop, arrow keys move focus. */
export function useGridNavigation(onMove?: (coord: Coord) => void) {
  const [focus, setFocus] = useState<Coord>({ r: 0, c: 0 })
  const refs = useRef(new Map<number, HTMLButtonElement>())

  const register = useCallback(
    (coord: Coord) => (el: HTMLButtonElement | null) => {
      const key = coord.r * BOARD_SIZE + coord.c
      if (el) refs.current.set(key, el)
      else refs.current.delete(key)
    },
    [],
  )

  const onKeyDown = useCallback(
    (event: KeyboardEvent<HTMLElement>, from: Coord) => {
      let next: Coord | null = null
      const move = MOVES[event.key]
      if (move) next = { r: clamp(from.r + move.r), c: clamp(from.c + move.c) }
      else if (event.key === 'Home') next = { r: from.r, c: 0 }
      else if (event.key === 'End') next = { r: from.r, c: BOARD_SIZE - 1 }
      if (!next) return
      event.preventDefault()
      setFocus(next)
      refs.current.get(next.r * BOARD_SIZE + next.c)?.focus()
      onMove?.(next)
    },
    [onMove],
  )

  const isTabStop = (coord: Coord) => coord.r === focus.r && coord.c === focus.c

  return { register, onKeyDown, isTabStop, setFocus }
}
