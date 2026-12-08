import { MAX_CLUSTER, ROCK_COUNT } from '../game'

/**
 * Placement wording shared by the placement guide, the controls hint, the How to Play
 * modal and the README, so every surface describes the same controls.
 * Ships rotate with a click (or tap) or the R key, and Shuffle scatters the whole fleet.
 */
export const SHUFFLE_BUTTON = 'Shuffle'

export const SHUFFLE_TIP = `Short on time? Press ${SHUFFLE_BUTTON} to scatter the whole fleet clear of the boulders.`

export const GUIDE_STEPS_POINTER = [
  'Select a ship.',
  'Drag it onto the grid.',
  'Click it or press R to rotate.',
  'Press Start Battle when all ships are placed.',
] as const

export const GUIDE_STEPS_TOUCH = [
  'Tap a ship to select it.',
  'Drag it onto the grid.',
  'Tap it again to rotate.',
  'Press Start Battle when all ships are placed.',
] as const

export const HINT_POINTER = [
  'Drag a ship onto the grid to place it.',
  'Drag a placed ship to move it.',
  'Click a ship, or press R, to rotate it.',
] as const

export const HINT_TOUCH = 'Tap to select, drag to move, and tap again to rotate.'

/** Dock messages that depend on the input: touch screens have no R key and rotate with a tap. */
export const selectedPlacedMessage = (name: string, touch: boolean) =>
  touch
    ? `${name} selected. Drag to move or tap again to rotate.`
    : `${name} selected. Drag to move, click or press R to rotate.`

export const selectedUnplacedMessage = (name: string, touch: boolean) =>
  touch
    ? `${name} selected. Drag onto the grid or tap a cell to place it.`
    : `${name} selected. Drag onto the grid or click a cell to place it.`

export const allPlacedMessage = (touch: boolean) =>
  touch
    ? 'All ships are placed. Tap a ship to select it, then tap again to rotate or drag to move.'
    : 'All ships are placed. Click a ship to rotate it or drag to move.'

export const NO_SELECTION_ROTATE = 'Select a ship first, then press R to rotate it.'

export const HELP_PLACEMENT = [
  'Select a ship, then drag it onto the grid or click a cell to place it.',
  'Click a placed ship, or press R, to rotate it.',
  `On a touch screen: ${HINT_TOUCH}`,
  SHUFFLE_TIP,
] as const

export const BOULDER_RULES = [
  `Every match scatters ${ROCK_COUNT} rocks as boulders, in the same cells on both boards.`,
  `Rocks that touch side by side merge into one big boulder of up to ${MAX_CLUSTER} cells. Each cell is still its own target.`,
  'Ships cannot sit on a boulder.',
  'A shot that lands on a boulder is wasted, and your turn passes.',
] as const

/** Words that belong to removed controls and must not come back in any placement copy. */
export const RETIRED_CONTROL_WORDS = /Randomi[sz]e|Turn:|\bHorizontal\b|\bVertical\b|orientation/i
