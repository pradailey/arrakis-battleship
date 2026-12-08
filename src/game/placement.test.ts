import { describe, expect, it } from 'vitest'
import { cellsOf, inBounds, validatePlacement } from './board'
import { FLEET } from './fleet'
import {
  applyFleet,
  clampOriginForOrientation,
  clearFleet,
  createPlacementState,
  dragOriginFromCell,
  isFleetComplete,
  movePlacedShip,
  placeSelectedShip,
  previewPlacement,
  rotatePlacedShip,
  rotateSelected,
  selectShip,
  shuffleFleet,
} from './placement'
import { createRng } from './rng'
import { generateRocks } from './rocks'
import type { Coord, PlacedShip } from './types'

const sandcrawler = FLEET[0]!
const carryall = FLEET[1]!
const ornithopter = FLEET[4]!

describe('placement state & selection', () => {
  it('starts with the first unplaced ship selected and filters rock-blocked initial ships', () => {
    const blocked: PlacedShip = { ...sandcrawler, origin: { r: 0, c: 0 }, orientation: 'h' }
    const clear: PlacedShip = { ...ornithopter, origin: { r: 5, c: 5 }, orientation: 'h' }
    const state = createPlacementState([{ r: 0, c: 2 }], [blocked, clear])
    expect(state.ships).toEqual([clear])
    expect(state.selectedId).toBe(sandcrawler.id)
    expect(state.orientation).toBe('h')
  })

  it('advances selection to the next unplaced ship after placing a new ship', () => {
    const initial = createPlacementState([])
    const placed = placeSelectedShip(initial, { r: 0, c: 0 })
    expect(placed.ok).toBe(true)
    if (!placed.ok) return
    expect(placed.moved).toBe(false)
    expect(placed.state.selectedId).toBe(carryall.id)
  })

  it('syncs orientation when selecting an already-placed ship', () => {
    const verticalShip: PlacedShip = { ...carryall, origin: { r: 2, c: 2 }, orientation: 'v' }
    const state = createPlacementState([], [verticalShip])
    expect(state.orientation).toBe('h')
    const selected = selectShip(state, carryall.id)
    expect(selected.selectedId).toBe(carryall.id)
    expect(selected.orientation).toBe('v')
  })

  it('ignores unknown ship ids on selectShip', () => {
    const state = createPlacementState([])
    expect(selectShip(state, 'nonexistent')).toBe(state)
  })

  it('tracks fleet completion across applyFleet and clearFleet', () => {
    const state = createPlacementState([])
    expect(isFleetComplete(state.ships)).toBe(false)
    const full: PlacedShip[] = FLEET.map((spec, i) => ({
      ...spec,
      origin: { r: i * 2, c: 0 },
      orientation: 'h',
    }))
    const applied = applyFleet(state, full)
    expect(isFleetComplete(applied.ships)).toBe(true)
    expect(applied.selectedId).toBeNull()
    const cleared = clearFleet(applied)
    expect(cleared.ships).toEqual([])
    expect(cleared.selectedId).toBe(FLEET[0]!.id)
  })
})

describe('invalid placement rejection & live preview', () => {
  it('rejects out-of-bounds placement and marks preview invalid', () => {
    const state = createPlacementState([])
    const preview = previewPlacement(state, { r: 0, c: 7 })
    expect(preview?.error).toBe('out-of-bounds')
    expect(preview?.inBoundsCells).toEqual([
      { r: 0, c: 7 },
      { r: 0, c: 8 },
      { r: 0, c: 9 },
    ])
    const res = placeSelectedShip(state, { r: 0, c: 7 })
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error).toBe('out-of-bounds')
  })

  it('rejects placement on a rock', () => {
    const state = createPlacementState([{ r: 0, c: 3 }])
    const preview = previewPlacement(state, { r: 0, c: 0 })
    expect(preview?.error).toBe('rock')
    const res = placeSelectedShip(state, { r: 0, c: 0 })
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error).toBe('rock')
  })

  it('rejects overlapping placement', () => {
    const existing: PlacedShip = { ...sandcrawler, origin: { r: 2, c: 2 }, orientation: 'h' }
    const state = createPlacementState([], [existing])
    const preview = previewPlacement(state, { r: 0, c: 4 }, { orientation: 'v' })
    expect(preview?.error).toBe('overlap')
    const res = placeSelectedShip(state, { r: 0, c: 4 }, { orientation: 'v' })
    expect(res.ok).toBe(false)
    if (!res.ok) expect(res.error).toBe('overlap')
  })
})

describe('moving a placed ship', () => {
  it('moves a placed ship to a valid open spot and keeps it selected', () => {
    const existing: PlacedShip = { ...sandcrawler, origin: { r: 0, c: 0 }, orientation: 'h' }
    const state = createPlacementState([], [existing])
    const moved = movePlacedShip(state, sandcrawler.id, { r: 4, c: 3 })
    expect(moved.ok).toBe(true)
    if (!moved.ok) return
    expect(moved.moved).toBe(true)
    expect(moved.ship.origin).toEqual({ r: 4, c: 3 })
    expect(moved.ship.orientation).toBe('h')
    expect(moved.state.selectedId).toBe(sandcrawler.id)
    expect(moved.state.ships).toHaveLength(1)
  })

  it('allows moving a placed ship onto cells it already occupied', () => {
    const existing: PlacedShip = { ...sandcrawler, origin: { r: 0, c: 0 }, orientation: 'h' }
    const state = createPlacementState([], [existing])
    const moved = movePlacedShip(state, sandcrawler.id, { r: 0, c: 1 })
    expect(moved.ok).toBe(true)
    if (!moved.ok) return
    expect(moved.ship.origin).toEqual({ r: 0, c: 1 })
  })

  it('rejects moving a placed ship onto a rock or another ship', () => {
    const s1: PlacedShip = { ...sandcrawler, origin: { r: 0, c: 0 }, orientation: 'h' }
    const s2: PlacedShip = { ...carryall, origin: { r: 3, c: 0 }, orientation: 'h' }
    const state = createPlacementState([{ r: 6, c: 2 }], [s1, s2])

    const onRock = movePlacedShip(state, sandcrawler.id, { r: 6, c: 0 })
    expect(onRock.ok).toBe(false)
    if (!onRock.ok) expect(onRock.error).toBe('rock')

    const onShip = movePlacedShip(state, sandcrawler.id, { r: 3, c: 2 })
    expect(onShip.ok).toBe(false)
    if (!onShip.ok) expect(onShip.error).toBe('overlap')
  })

  it('computes drag origin accounting for grab offset', () => {
    expect(dragOriginFromCell({ r: 4, c: 5 }, 2, 'h')).toEqual({ r: 4, c: 3 })
    expect(dragOriginFromCell({ r: 4, c: 5 }, 2, 'v')).toEqual({ r: 2, c: 5 })
  })
})

describe('rotation near edges', () => {
  it('clamps origin into bounds when rotating a vertical ship on the right edge', () => {
    const onRightEdge: PlacedShip = { ...sandcrawler, origin: { r: 0, c: 9 }, orientation: 'v' }
    const state = createPlacementState([], [onRightEdge])
    const res = rotatePlacedShip(state, sandcrawler.id)
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.clamped).toBe(true)
    expect(res.ship.orientation).toBe('h')
    expect(res.ship.origin).toEqual({ r: 0, c: 5 })
    expect(cellsOf(res.ship).every(inBounds)).toBe(true)
  })

  it('clamps origin into bounds when rotating a horizontal ship on the bottom edge', () => {
    const onBottomEdge: PlacedShip = { ...carryall, origin: { r: 9, c: 2 }, orientation: 'h' }
    const state = createPlacementState([], [onBottomEdge])
    const res = rotatePlacedShip(state, carryall.id)
    expect(res.ok).toBe(true)
    if (!res.ok) return
    expect(res.clamped).toBe(true)
    expect(res.ship.orientation).toBe('v')
    expect(res.ship.origin).toEqual({ r: 6, c: 2 })
    expect(cellsOf(res.ship).every(inBounds)).toBe(true)
  })

  it('rejects rotation near an edge when the clamped footprint hits a rock or another ship', () => {
    const onRightEdge: PlacedShip = { ...sandcrawler, origin: { r: 0, c: 9 }, orientation: 'v' }
    const rockBlocked = createPlacementState([{ r: 0, c: 6 }], [onRightEdge])
    const resRock = rotatePlacedShip(rockBlocked, sandcrawler.id)
    expect(resRock.ok).toBe(false)
    if (!resRock.ok) expect(resRock.error).toBe('rock')

    const blocker: PlacedShip = { ...ornithopter, origin: { r: 0, c: 5 }, orientation: 'v' }
    const shipBlocked = createPlacementState([], [onRightEdge, blocker])
    const resOverlap = rotatePlacedShip(shipBlocked, sandcrawler.id)
    expect(resOverlap.ok).toBe(false)
    if (!resOverlap.ok) expect(resOverlap.error).toBe('overlap')
  })

  it('rotates an unplaced selection orientation or a placed selected ship via rotateSelected', () => {
    const unplaced = createPlacementState([])
    const r1 = rotateSelected(unplaced)
    expect(r1.ok).toBe(true)
    expect('toggledOrientation' in r1 && r1.toggledOrientation).toBe('v')

    const placedShip: PlacedShip = { ...ornithopter, origin: { r: 4, c: 4 }, orientation: 'h' }
    const placedState = selectShip(createPlacementState([], [placedShip]), ornithopter.id)
    const r2 = rotateSelected(placedState)
    expect(r2.ok).toBe(true)
    if (r2.ok && 'ship' in r2) {
      expect(r2.ship.orientation).toBe('v')
      expect(r2.clamped).toBe(false)
    }
  })

  it('reports no-selection from rotateSelected once the whole fleet is placed and nothing is selected', () => {
    const state = shuffleFleet(createPlacementState([]), createRng(7))
    expect(state.selectedId).toBeNull()
    const result = rotateSelected(state)
    expect(result).toEqual({ ok: false, error: 'no-selection' })
  })

  it('clampOriginForOrientation keeps origins inside board bounds', () => {
    expect(clampOriginForOrientation({ r: 9, c: 9 }, 5, 'h')).toEqual({ r: 9, c: 5 })
    expect(clampOriginForOrientation({ r: 9, c: 9 }, 5, 'v')).toEqual({ r: 5, c: 9 })
    expect(clampOriginForOrientation({ r: -2, c: -1 }, 3, 'h')).toEqual({ r: 0, c: 0 })
  })
})

describe('shuffleFleet', () => {
  const layout = (ships: readonly PlacedShip[]) =>
    ships.map((s) => `${s.id}:${s.origin.r},${s.origin.c},${s.orientation}`).join('|')

  it('places the full fleet legally, clear of rocks, across 1,000 shuffles', () => {
    const rng = createRng(2026)
    for (let i = 0; i < 1000; i++) {
      const rocks: Coord[] = generateRocks(createRng(i))
      expect(rocks.length).toBeGreaterThan(0)
      const state = shuffleFleet(createPlacementState(rocks), rng)
      expect(state.ships).toHaveLength(FLEET.length)
      expect(isFleetComplete(state.ships)).toBe(true)
      const seen = new Set<string>()
      for (const ship of state.ships) {
        const others = state.ships.filter((s) => s.id !== ship.id)
        expect(validatePlacement(others, ship, rocks)).toBeNull()
        for (const cell of cellsOf(ship)) {
          expect(inBounds(cell)).toBe(true)
          expect(rocks.some((r) => r.r === cell.r && r.c === cell.c)).toBe(false)
          const k = `${cell.r},${cell.c}`
          expect(seen.has(k)).toBe(false)
          seen.add(k)
        }
      }
    }
  })

  it('produces a new layout on every consecutive shuffle', () => {
    const rng = createRng(7)
    let state = createPlacementState(generateRocks(createRng(7)))
    let previous = ''
    for (let i = 0; i < 200; i++) {
      state = shuffleFleet(state, rng)
      const next = layout(state.ships)
      expect(next).not.toBe(previous)
      previous = next
    }
  })

  it('resets a partially or manually placed fleet and keeps the rocks', () => {
    const rocks: Coord[] = [
      { r: 4, c: 4 },
      { r: 6, c: 1 },
    ]
    const manual: PlacedShip = { ...sandcrawler, origin: { r: 0, c: 0 }, orientation: 'h' }
    const start = selectShip(createPlacementState(rocks, [manual]), carryall.id)
    const state = shuffleFleet(start, createRng(1))
    expect(state.rocks).toEqual(rocks)
    expect(state.ships.map((s) => s.id).sort()).toEqual(FLEET.map((s) => s.id).sort())
    expect(state.selectedId).toBeNull()
    expect(state.ships.find((s) => s.id === sandcrawler.id)).not.toEqual(manual)
  })

  it('still returns the only legal layout when no other exists', () => {
    const rocks: Coord[] = []
    for (let r = 0; r < 10; r++) for (let c = 1; c < 10; c++) rocks.push({ r, c })
    const specs = [{ id: 'col', name: 'Column', size: 10 }]
    const first = shuffleFleet(createPlacementState(rocks, [], specs), createRng(3), specs)
    const again = shuffleFleet(first, createRng(4), specs)
    expect(again.ships).toEqual([{ ...specs[0]!, origin: { r: 0, c: 0 }, orientation: 'v' }])
  })
})
