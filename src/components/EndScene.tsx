import type { EndResult } from '../content/endMessages'

/** Decorative backdrop for the end screen: sunrise for a win, a sandworm for a loss or draw. */
export function EndScene({ result }: { result: EndResult }) {
  const win = result === 'win'
  return (
    <div className={`endscene endscene--${win ? 'sunrise' : 'worm'}`} aria-hidden="true">
      <div className="endscene__sky" />
      {win ? <div className="endscene__sun" /> : <div className="endscene__sand" />}
      {!win && <Sandworm />}
      <svg className="endscene__dunes" viewBox="0 0 1200 300" preserveAspectRatio="none">
        <path
          className="endscene__dune endscene__dune--far"
          d="M0 170 C150 120 260 150 380 135 C520 115 600 70 760 105 C900 135 1020 95 1200 120 V300 H0 Z"
        />
        <path
          className="endscene__dune endscene__dune--mid"
          d="M0 215 C120 185 240 200 360 178 C500 152 640 205 780 182 C930 158 1060 190 1200 172 V300 H0 Z"
        />
        <path
          className="endscene__dune endscene__dune--near"
          d="M0 262 C180 230 330 255 470 240 C640 220 780 262 950 246 C1060 236 1140 250 1200 244 V300 H0 Z"
        />
      </svg>
      <div className="endscene__drift endscene__drift--far" />
      <div className="endscene__drift endscene__drift--near" />
    </div>
  )
}

type Pt = readonly [number, number]

const SPINE: readonly [Pt, Pt, Pt, Pt] = [
  [118, 330],
  [96, 170],
  [196, 34],
  [304, 104],
]

function spineAt(t: number): { p: Pt; tan: Pt } {
  const [a, b, c, d] = SPINE
  const u = 1 - t
  const p: Pt = [
    u * u * u * a[0] + 3 * u * u * t * b[0] + 3 * u * t * t * c[0] + t * t * t * d[0],
    u * u * u * a[1] + 3 * u * u * t * b[1] + 3 * u * t * t * c[1] + t * t * t * d[1],
  ]
  const dx = 3 * u * u * (b[0] - a[0]) + 6 * u * t * (c[0] - b[0]) + 3 * t * t * (d[0] - c[0])
  const dy = 3 * u * u * (b[1] - a[1]) + 6 * u * t * (c[1] - b[1]) + 3 * t * t * (d[1] - c[1])
  const len = Math.hypot(dx, dy) || 1
  return { p, tan: [dx / len, dy / len] }
}

const halfWidth = (t: number) => 64 - 20 * t

/** Left and right edge of the body at t, plus the spine point and its tangent. */
function slice(t: number) {
  const { p, tan } = spineAt(t)
  const w = halfWidth(t)
  const n: Pt = [-tan[1], tan[0]]
  return {
    p,
    tan,
    w,
    l: [p[0] + n[0] * w, p[1] + n[1] * w] as Pt,
    r: [p[0] - n[0] * w, p[1] - n[1] * w] as Pt,
  }
}

const f = (n: number) => n.toFixed(1)
const STEPS = Array.from({ length: 41 }, (_, i) => i / 40)
const BODY_PATH = (() => {
  const s = STEPS.map(slice)
  const left = s.map((x) => `${f(x.l[0])} ${f(x.l[1])}`)
  const right = s.map((x) => `${f(x.r[0])} ${f(x.r[1])}`).reverse()
  return `M${left.join(' L')} L${right.join(' L')} Z`
})()
const RINGS = Array.from({ length: 13 }, (_, i) => {
  const t = 0.1 + i * 0.065
  const { l, r, tan, w } = slice(t)
  const mid: Pt = [(l[0] + r[0]) / 2 - tan[0] * w * 0.32, (l[1] + r[1]) / 2 - tan[1] * w * 0.32]
  return { t, d: `M${f(l[0])} ${f(l[1])} Q ${f(mid[0])} ${f(mid[1])} ${f(r[0])} ${f(r[1])}` }
})
const MAW = (() => {
  const { p, tan, w } = slice(1)
  return {
    cx: p[0],
    cy: p[1],
    rx: w * 1.12,
    ry: w * 0.5,
    deg: (Math.atan2(tan[1], tan[0]) * 180) / Math.PI + 90,
  }
})()
const CASCADES = [0.8, 0.9, 0.97].map((t) => {
  const { r } = slice(t)
  return `M${f(r[0])} ${f(r[1])} C${f(r[0] + 4)} ${f(r[1] + 50)} ${f(r[0] - 2)} ${f(r[1] + 120)} ${f(r[0] + 3)} 300`
})

/**
 * Original drawing of a film-style sandworm: a vast, dust-coloured ringed body rearing out of the dunes
 * in a long arc, its round maw tipped toward the sand and lined with rows of needle teeth around a
 * glowing throat, with sand streaming off its underside and a dust cloud boiling up from the base.
 */
function Sandworm() {
  const teethRows = [
    { k: 0.92, n: 34 },
    { k: 0.7, n: 26 },
    { k: 0.48, n: 18 },
  ]
  return (
    <svg className="endscene__worm" viewBox="0 0 400 300">
      <defs>
        <linearGradient id="worm-skin" x1="0" y1="0" x2="1" y2="0.35">
          <stop offset="0" stopColor="#1c140f" />
          <stop offset="0.38" stopColor="#4a3a2d" />
          <stop offset="0.72" stopColor="#77604a" />
          <stop offset="1" stopColor="#c08552" />
        </linearGradient>
        <linearGradient id="worm-haze" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0.25" stopColor="#a7471c" stopOpacity="0" />
          <stop offset="1" stopColor="#b5562a" stopOpacity="0.85" />
        </linearGradient>
        <radialGradient id="worm-throat" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#ffbf6a" />
          <stop offset="0.16" stopColor="#d0601e" />
          <stop offset="0.48" stopColor="#4a160c" />
          <stop offset="1" stopColor="#140705" />
        </radialGradient>
        <linearGradient
          id="worm-fall"
          gradientUnits="userSpaceOnUse"
          x1="0"
          y1="90"
          x2="0"
          y2="290"
        >
          <stop offset="0" stopColor="#ecbe88" stopOpacity="0.9" />
          <stop offset="1" stopColor="#ecbe88" stopOpacity="0" />
        </linearGradient>
        <filter id="worm-hide" x="0" y="0" width="100%" height="100%">
          <feTurbulence
            type="fractalNoise"
            baseFrequency="0.05 0.6"
            numOctaves="3"
            seed="7"
            result="n"
          />
          <feColorMatrix
            in="n"
            type="matrix"
            values="0 0 0 0 0.08  0 0 0 0 0.05  0 0 0 0 0.03  0 0 0 -1.6 1.15"
            result="grain"
          />
          <feComposite in="grain" in2="SourceGraphic" operator="in" result="hide" />
          <feMerge>
            <feMergeNode in="SourceGraphic" />
            <feMergeNode in="hide" />
          </feMerge>
        </filter>
        <filter id="worm-dust" x="-30%" y="-80%" width="160%" height="260%">
          <feGaussianBlur stdDeviation="8" />
        </filter>
      </defs>
      {/* Drawn rearing to the right, then mirrored so the maw faces away from the panel. */}
      <g transform="translate(400 0) scale(-1 1)">
        <path
          className="endscene__worm-body"
          d={BODY_PATH}
          fill="url(#worm-skin)"
          filter="url(#worm-hide)"
        />
        {RINGS.map(({ t, d }, i) => (
          <g key={t}>
            <path className="endscene__worm-ring" d={d} strokeWidth={i % 3 === 0 ? 6 : 3.5} />
            <path className="endscene__worm-ring-lit" d={d} transform="translate(1.5 3)" />
          </g>
        ))}
        <path d={BODY_PATH} fill="url(#worm-haze)" />
        <g
          className="endscene__maw"
          transform={`translate(${f(MAW.cx)} ${f(MAW.cy)}) rotate(${f(MAW.deg)})`}
        >
          <ellipse className="endscene__worm-lip" rx={f(MAW.rx + 5)} ry={f(MAW.ry + 4)} />
          <ellipse rx={f(MAW.rx)} ry={f(MAW.ry)} fill="url(#worm-throat)" />
          {teethRows.map(({ k, n }) =>
            Array.from({ length: n }, (_, i) => {
              const a = (i / n) * Math.PI * 2
              const c = Math.cos(a)
              const sn = Math.sin(a)
              const inner = k - 0.2
              return (
                <path
                  key={`${k}-${i}`}
                  className="endscene__worm-tooth"
                  d={`M${f(c * MAW.rx * k)} ${f(sn * MAW.ry * k)} L${f(c * MAW.rx * inner)} ${f(sn * MAW.ry * inner)}`}
                  strokeWidth={f(k * 2)}
                />
              )
            }),
          )}
        </g>
        <g className="endscene__cascade">
          {CASCADES.map((d) => (
            <g key={d}>
              <path className="endscene__cascade-sheet" d={d} />
              <path className="endscene__cascade-grain" d={d} />
            </g>
          ))}
        </g>
        <g className="endscene__spray" filter="url(#worm-dust)">
          <ellipse cx="120" cy="292" rx="140" ry="30" />
          <ellipse cx="70" cy="268" rx="62" ry="30" />
          <ellipse cx="168" cy="262" rx="50" ry="26" />
          <ellipse cx="300" cy="286" rx="70" ry="22" />
        </g>
      </g>
    </svg>
  )
}
