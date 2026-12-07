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

/** Original drawing: a ringed, segmented worm arching out of the sand with an open maw. */
function Sandworm() {
  const segments = [0, 1, 2, 3, 4, 5]
  return (
    <svg className="endscene__worm" viewBox="0 0 400 300">
      <defs>
        <linearGradient id="worm-skin" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#9a6a43" />
          <stop offset="0.55" stopColor="#6b4329" />
          <stop offset="1" stopColor="#3d2416" />
        </linearGradient>
        <radialGradient id="worm-throat" cx="0.5" cy="0.5" r="0.5">
          <stop offset="0" stopColor="#1a0705" />
          <stop offset="0.7" stopColor="#5c1a0c" />
          <stop offset="1" stopColor="#c4521a" />
        </radialGradient>
      </defs>
      {/* Drawn rising to the right, then mirrored so the maw faces away from the panel. */}
      <g transform="translate(400 0) scale(-1 1)">
        <path
          d="M40 300 C40 180 120 90 230 70 C300 58 345 80 360 110 L330 128 C315 110 290 102 250 108 C165 122 110 200 110 300 Z"
          fill="url(#worm-skin)"
        />
        {segments.map((i) => {
          const t = (i + 1) / (segments.length + 1)
          const x = 75 + t * 175
          const y = 290 - Math.sin(t * Math.PI * 0.62) * 205
          return (
            <path
              key={i}
              className="endscene__worm-ring"
              d={`M${x - 34 + t * 12} ${y + 14 - t * 20} q ${28 + t * 8} ${-10 - t * 6} ${58 - t * 6} ${10 + t * 18}`}
            />
          )
        })}
        <g className="endscene__maw" transform="translate(348 116) rotate(-28)">
          <ellipse rx="46" ry="34" fill="#7a4a2c" />
          <ellipse rx="38" ry="27" fill="url(#worm-throat)" />
          {Array.from({ length: 14 }, (_, i) => {
            const a = (i / 14) * Math.PI * 2
            const x = Math.cos(a) * 36
            const y = Math.sin(a) * 25
            const ix = Math.cos(a) * 27
            const iy = Math.sin(a) * 18
            return (
              <path
                key={i}
                d={`M${x.toFixed(1)} ${y.toFixed(1)} L${ix.toFixed(1)} ${iy.toFixed(1)}`}
                stroke="#f6e7c8"
                strokeWidth="3"
                strokeLinecap="round"
              />
            )
          })}
        </g>
        <path
          className="endscene__spray"
          d="M20 300 C60 262 90 270 120 300 M120 300 C140 280 170 286 180 300"
        />
      </g>
    </svg>
  )
}
