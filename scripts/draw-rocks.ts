/**
 * Draws the boulder art in src/assets/rocks: one SVG for every orientation of every cluster
 * shape (single, domino, line and L of 3, and the line, square, L, T and S of 4), so each boulder
 * is one piece of art with no seams and light always falls from the top left.
 * Run `npx tsx scripts/draw-rocks.ts` after changing it.
 */
import { readdirSync, rmSync, writeFileSync } from 'node:fs'
import {
  artName,
  CLUSTER_SHAPES,
  fixedPoses,
  transformCells,
  CANONICAL_CELLS,
} from '../src/game/rockClusters'
import type { ArtPose } from '../src/game/rockClusters'
import type { Coord } from '../src/game/types'

const CELL = 100
type P = { x: number; y: number }

/** Outline of a polyomino as corner points, clockwise on screen. */
function corners(cells: readonly Coord[]): P[] {
  const edges = new Map<string, [P, P]>()
  const key = (a: P, b: P) => `${a.x},${a.y}>${b.x},${b.y}`
  for (const { r, c } of cells) {
    const [x, y] = [c * CELL, r * CELL]
    const quad: P[] = [
      { x, y },
      { x: x + CELL, y },
      { x: x + CELL, y: y + CELL },
      { x, y: y + CELL },
    ]
    quad.forEach((a, i) => {
      const b = quad[(i + 1) % 4]!
      if (edges.has(key(b, a))) edges.delete(key(b, a))
      else edges.set(key(a, b), [a, b])
    })
  }
  const next = new Map([...edges.values()].map(([a, b]) => [`${a.x},${a.y}`, b]))
  const start = [...edges.values()][0]![0]
  const loop: P[] = [start]
  for (let p = next.get(`${start.x},${start.y}`)!; p.x !== start.x || p.y !== start.y;) {
    loop.push(p)
    p = next.get(`${p.x},${p.y}`)!
  }
  // Drop points in the middle of a straight side.
  return loop.filter((p, i) => {
    const a = loop[(i + loop.length - 1) % loop.length]!
    const b = loop[(i + 1) % loop.length]!
    return !((a.x === p.x && p.x === b.x) || (a.y === p.y && p.y === b.y))
  })
}

const unit = (a: P, b: P): P => {
  const len = Math.hypot(b.x - a.x, b.y - a.y)
  return { x: (b.x - a.x) / len, y: (b.y - a.y) / len }
}
/** Inward normal of a clockwise edge on screen (y down). */
const inward = (d: P): P => ({ x: -d.y, y: d.x })

/** Moves every side of the outline inward by `m`. */
function inset(loop: readonly P[], m: number): P[] {
  return loop.map((p, i) => {
    const a = loop[(i + loop.length - 1) % loop.length]!
    const b = loop[(i + 1) % loop.length]!
    const n1 = inward(unit(a, p))
    const n2 = inward(unit(p, b))
    return { x: p.x + m * (n1.x + n2.x), y: p.y + m * (n1.y + n2.y) }
  })
}

const isConvex = (a: P, p: P, b: P) => {
  const d1 = unit(a, p)
  const d2 = unit(p, b)
  return d1.x * d2.y - d1.y * d2.x > 0
}

/** Dense points along the outline with rounded corners: big radii outside, softer fillets inside. */
function rounded(loop: readonly P[], convexR: number, concaveR: number, step = 4): P[] {
  const out: P[] = []
  loop.forEach((p, i) => {
    const a = loop[(i + loop.length - 1) % loop.length]!
    const b = loop[(i + 1) % loop.length]!
    const nextCorner = loop[(i + 2) % loop.length]!
    const R = isConvex(a, p, b) ? convexR : concaveR
    const Rnext = isConvex(p, b, nextCorner) ? convexR : concaveR
    const d1 = unit(a, p)
    const d2 = unit(p, b)
    const len = Math.hypot(b.x - p.x, b.y - p.y)
    const r1 = Math.min(R, Math.hypot(p.x - a.x, p.y - a.y) / 2)
    const r2 = Math.min(R, len / 2)
    const from = { x: p.x - d1.x * r1, y: p.y - d1.y * r1 }
    const to = { x: p.x + d2.x * r2, y: p.y + d2.y * r2 }
    const n = Math.max(4, Math.ceil((r1 + r2) / step))
    for (let k = 0; k <= n; k++) {
      const t = k / n
      out.push({
        x: (1 - t) ** 2 * from.x + 2 * (1 - t) * t * p.x + t ** 2 * to.x,
        y: (1 - t) ** 2 * from.y + 2 * (1 - t) * t * p.y + t ** 2 * to.y,
      })
    }
    const end = len - Math.min(Rnext, len / 2)
    for (let s = r2 + step; s < end; s += step) out.push({ x: p.x + d2.x * s, y: p.y + d2.y * s })
  })
  return out
}

/** Small deterministic numbers in 0..1 so the art is the same on every run. */
function noise(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0
    return s / 2 ** 32
  }
}

/** Pushes each point along its outward normal by a few smooth waves, so the stone looks hewn. */
function weather(points: readonly P[], seed: number, amp: number): P[] {
  const rnd = noise(seed)
  const waves = [3 + Math.floor(rnd() * 3), 7 + Math.floor(rnd() * 4), 13 + Math.floor(rnd() * 5)]
  const phases = waves.map(() => rnd() * Math.PI * 2)
  const weights = [1, 0.55, 0.3]
  const lengths = [0]
  for (let i = 1; i <= points.length; i++) {
    const a = points[i - 1]!
    const b = points[i % points.length]!
    lengths.push(lengths[i - 1]! + Math.hypot(b.x - a.x, b.y - a.y))
  }
  const total = lengths[points.length]!
  return points.map((p, i) => {
    const a = points[(i + points.length - 1) % points.length]!
    const b = points[(i + 1) % points.length]!
    const n = inward(unit(a, b))
    const t = lengths[i]! / total
    const off = waves.reduce(
      (sum, k, w) => sum + weights[w]! * Math.sin(2 * Math.PI * k * t + phases[w]!),
      0,
    )
    return { x: p.x - n.x * amp * off, y: p.y - n.y * amp * off }
  })
}

const fmt = (v: number) => String(Math.round(v * 10) / 10)
const pathOf = (points: readonly P[]) =>
  `M${points.map((p) => `${fmt(p.x)} ${fmt(p.y)}`).join('L')}Z`

/** A crack that wanders between two points, with a little sideways jitter. */
function crack(a: P, b: P, rnd: () => number, bends = 3, jitter = 9): string {
  const d = unit(a, b)
  const n = inward(d)
  const pts: P[] = [a]
  for (let i = 1; i < bends; i++) {
    const t = i / bends
    const off = (rnd() - 0.5) * 2 * jitter
    pts.push({ x: a.x + (b.x - a.x) * t + n.x * off, y: a.y + (b.y - a.y) * t + n.y * off })
  }
  pts.push(b)
  return `M${pts.map((p) => `${fmt(p.x)} ${fmt(p.y)}`).join('L')}`
}

const centre = ({ r, c }: Coord): P => ({ x: (c + 0.5) * CELL, y: (r + 0.5) * CELL })

/** Cracks run across cell borders, so a cluster reads as one stone, not several. */
function cracks(cells: readonly Coord[], rnd: () => number): string[] {
  const paths: string[] = []
  const pad = 26
  if (cells.length === 1) {
    paths.push(crack({ x: 30, y: 38 }, { x: 64, y: 58 }, rnd, 3, 6))
    paths.push(crack({ x: 52, y: 50 }, { x: 46, y: 74 }, rnd, 2, 4))
    return paths
  }
  const inCells = (p: P) =>
    cells.some(
      ({ r, c }) =>
        p.x >= c * CELL + pad &&
        p.x <= (c + 1) * CELL - pad &&
        p.y >= r * CELL + pad &&
        p.y <= (r + 1) * CELL - pad,
    )
  cells.forEach((cell, i) => {
    for (const other of cells.slice(i + 1)) {
      if (Math.abs(cell.r - other.r) + Math.abs(cell.c - other.c) !== 1) continue
      const a = centre(cell)
      const b = centre(other)
      const n = inward(unit(a, b))
      const shift = (rnd() - 0.5) * 30
      const from = {
        x: a.x + (b.x - a.x) * 0.2 + n.x * shift,
        y: a.y + (b.y - a.y) * 0.2 + n.y * shift,
      }
      const to = {
        x: a.x + (b.x - a.x) * 0.8 - n.x * shift,
        y: a.y + (b.y - a.y) * 0.8 - n.y * shift,
      }
      if (inCells(from) && inCells(to)) paths.push(crack(from, to, rnd))
    }
  })
  // A short branch off each cell's middle.
  for (const cell of cells) {
    if (rnd() < 0.4) continue
    const a = centre(cell)
    const angle = rnd() * Math.PI * 2
    const b = { x: a.x + Math.cos(angle) * 20, y: a.y + Math.sin(angle) * 20 }
    if (inCells(b)) paths.push(crack(a, b, rnd, 2, 4))
  }
  return paths
}

/** Pits and grit on the stone, kept well inside the boulder. */
function speckles(
  cells: readonly Coord[],
  rnd: () => number,
): { p: P; r: number; light: boolean }[] {
  return cells.flatMap(({ r, c }) =>
    Array.from({ length: 3 }, () => ({
      p: { x: c * CELL + 24 + rnd() * 52, y: r * CELL + 24 + rnd() * 52 },
      r: 1.4 + rnd() * 1.8,
      light: rnd() < 0.5,
    })),
  )
}

function drawBoulder(pose: ArtPose & { key: string }, seed: number): string {
  const cells = transformCells(CANONICAL_CELLS[pose.shape], pose.turns, pose.flip)
  const cols = Math.max(...cells.map((p) => p.c)) + 1
  const rows = Math.max(...cells.map((p) => p.r)) + 1
  const loop = corners(cells)
  const body = pathOf(weather(rounded(inset(loop, 3), 28, 14, 9), seed, 2.2))
  const crown = pathOf(weather(rounded(inset(loop, 24), 20, 10, 9), seed + 1, 3))
  const peak = pathOf(weather(rounded(inset(loop, 36), 12, 6, 9), seed + 2, 2))
  const rnd = noise(seed * 31 + 7)
  const lines = cracks(cells, rnd)
  const dots = speckles(cells, rnd)
  const w = cols * CELL
  const h = rows * CELL
  const box = `x="-10" y="-10" width="${w + 20}" height="${h + 20}"`
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}" preserveAspectRatio="none" data-layout="${pose.key}">
  <!-- Arrakis Battleship boulder (${pose.shape}, ${pose.key}), original art drawn by scripts/draw-rocks.ts. -->
  <defs>
    <clipPath id="stone"><path d="${body}"/></clipPath>
    <filter id="blur" ${box} filterUnits="userSpaceOnUse"><feGaussianBlur stdDeviation="6"/></filter>
    <filter id="edge" ${box} filterUnits="userSpaceOnUse"><feGaussianBlur stdDeviation="3"/></filter>
    <mask id="shade" maskUnits="userSpaceOnUse" ${box}>
      <rect ${box} fill="#fff"/>
      <path d="${body}" transform="translate(-20 -22)" fill="#000" filter="url(#edge)"/>
    </mask>
    <mask id="light" maskUnits="userSpaceOnUse" ${box}>
      <rect ${box} fill="#fff"/>
      <path d="${body}" transform="translate(10 11)" fill="#000" filter="url(#edge)"/>
    </mask>
  </defs>
  <path d="${body}" fill="#7f6a56"/>
  <g clip-path="url(#stone)">
    <path d="${crown}" transform="translate(-5 -6)" fill="#ad967c" filter="url(#blur)"/>
    <path d="${peak}" transform="translate(-7 -8)" fill="#c2ab8f" opacity="0.7" filter="url(#blur)"/>
    <rect ${box} fill="#e0cdae" opacity="0.6" mask="url(#light)"/>
    <rect ${box} fill="#2a1b11" opacity="0.7" mask="url(#shade)"/>
${dots.map(({ p, r, light }) => `    <circle cx="${fmt(p.x)}" cy="${fmt(p.y)}" r="${fmt(r)}" fill="${light ? '#d2bea2' : '#3f2e20'}" opacity="0.5"/>`).join('\n')}
  </g>
  <g fill="none" stroke-linecap="round" stroke-linejoin="round">
${lines.map((d) => `    <path d="${d}" stroke="#d9c6a8" stroke-opacity="0.55" stroke-width="2" transform="translate(1.4 1.4)"/>\n    <path d="${d}" stroke="#2b1d14" stroke-width="2.6"/>`).join('\n')}
  </g>
  <path d="${body}" fill="none" stroke="#24180f" stroke-width="3.5" stroke-linejoin="round"/>
</svg>
`
}

const dir = new URL('../src/assets/rocks/', import.meta.url)
for (const file of readdirSync(dir)) if (file.endsWith('.svg')) rmSync(new URL(file, dir))
let count = 0
CLUSTER_SHAPES.forEach((shape, i) => {
  fixedPoses(shape).forEach((pose, j) => {
    writeFileSync(new URL(`${artName(pose)}.svg`, dir), drawBoulder(pose, 11 + i * 17 + j * 5))
    count++
  })
})
console.log(`Drew ${count} boulders in src/assets/rocks`)
