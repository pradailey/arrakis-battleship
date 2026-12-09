/*
 * Original artwork for the site background, drawn as inline SVG. The landscape uses a 1600 x 500
 * view box with the horizon at y = 120; the sky above it is a CSS gradient on .desert__sky.
 */

const DUNE_FLOOR = ' L1600 500 L0 500 Z'

/** Skylines, nearest last. Each sharp corner is a wind-carved crest. */
const FAR =
  'M0 132 C120 118 220 112 330 120 C430 127 520 108 640 112 C760 116 840 126 960 121 C1080 116 1180 104 1300 110 C1420 116 1520 124 1600 120'
const MID_FAR =
  'M0 190 C90 170 170 150 260 146 L270 147 C330 160 390 178 470 184 C560 176 640 158 720 152 L728 153 C800 166 880 182 980 186 C1080 180 1160 160 1250 150 L1258 151 C1330 166 1420 184 1600 178'
const MID =
  'M0 300 C120 270 230 240 360 226 L372 228 C450 250 540 282 640 290 C760 282 860 252 980 236 L992 238 C1080 262 1180 296 1290 300 C1380 290 1480 262 1600 250'
const NEAR =
  'M0 440 C140 410 260 384 400 376 L414 378 C520 410 640 450 780 462 C920 452 1040 420 1160 396 L1174 398 C1300 430 1440 462 1600 470'

/** Shaded slip faces below each crest, plus the long shadows they throw across the troughs. */
const MID_FAR_SHADE = [
  'M260 146 C170 150 90 170 0 190 L0 214 C100 196 190 172 260 146 Z',
  'M720 152 C640 158 560 176 470 184 L452 196 C560 192 650 176 720 152 Z',
  'M1250 150 C1160 160 1080 180 980 186 L962 198 C1080 196 1170 178 1250 150 Z',
]
const MID_SHADE = [
  'M360 226 C230 240 120 270 0 300 L0 360 C150 320 260 270 360 226 Z',
  'M980 236 C860 252 760 282 640 290 L600 304 C760 302 880 272 980 236 Z',
]
const NEAR_SHADE = [
  'M400 376 C260 384 140 410 0 440 L0 500 L60 500 C200 450 300 410 400 376 Z',
  'M1160 396 C1040 420 920 452 780 462 L800 500 L860 500 C960 460 1060 430 1160 396 Z',
]
const LONG_SHADOWS = [
  'M640 290 C560 300 470 310 340 316 C470 318 560 308 640 297 Z',
  'M1290 300 C1200 312 1110 322 990 328 C1110 330 1200 320 1290 306 Z',
  'M780 462 C700 470 610 478 480 484 C610 486 700 478 780 468 Z',
]

/** A small fixed starfield (x, y, radius, opacity) in a 1600 x 500 box; no randomness at render. */
const STARS: readonly (readonly [number, number, number, number])[] = [
  [70, 40, 1.1, 0.8],
  [190, 118, 0.7, 0.5],
  [260, 30, 0.9, 0.7],
  [338, 160, 0.6, 0.4],
  [420, 72, 1.3, 0.9],
  [505, 20, 0.7, 0.5],
  [585, 130, 0.8, 0.5],
  [660, 56, 0.6, 0.6],
  [744, 98, 1, 0.7],
  [812, 24, 0.7, 0.6],
  [880, 150, 0.6, 0.35],
  [956, 64, 1.2, 0.85],
  [1032, 18, 0.7, 0.55],
  [1104, 112, 0.8, 0.5],
  [1178, 44, 0.6, 0.6],
  [1250, 140, 0.7, 0.4],
  [1322, 26, 1, 0.75],
  [1398, 90, 0.7, 0.55],
  [1470, 52, 1.2, 0.8],
  [1545, 128, 0.6, 0.45],
  [128, 196, 0.6, 0.3],
  [470, 214, 0.6, 0.3],
  [1010, 210, 0.6, 0.3],
  [1420, 220, 0.6, 0.3],
]

export function DesertStars() {
  return (
    <svg className="desert__stars" viewBox="0 0 1600 500" preserveAspectRatio="xMidYMin slice">
      <g fill="#fff3df">
        {STARS.map(([x, y, r, o]) => (
          <circle key={`${x}-${y}`} cx={x} cy={y} r={r} opacity={o} />
        ))}
      </g>
    </svg>
  )
}

export function DesertLand() {
  return (
    <svg className="desert__land" viewBox="0 0 1600 500" preserveAspectRatio="xMidYMax slice">
      <defs>
        <linearGradient id="desert-horizon" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#f39a4a" stopOpacity="0" />
          <stop offset="0.5" stopColor="#f39a4a" stopOpacity="0.22" />
          <stop offset="1" stopColor="#ffc078" stopOpacity="0.75" />
        </linearGradient>
        <radialGradient
          id="desert-glow"
          cx="1010"
          cy="124"
          r="460"
          gradientUnits="userSpaceOnUse"
          gradientTransform="translate(1010 124) scale(1 0.27) translate(-1010 -124)"
        >
          <stop offset="0" stopColor="#ffd59a" stopOpacity="0.85" />
          <stop offset="0.18" stopColor="#ffab5a" stopOpacity="0.5" />
          <stop offset="0.55" stopColor="#e2702e" stopOpacity="0.16" />
          <stop offset="1" stopColor="#e2702e" stopOpacity="0" />
        </radialGradient>
        <radialGradient id="desert-sun" cx="0.45" cy="0.4" r="0.6">
          <stop offset="0" stopColor="#fff2d2" />
          <stop offset="0.6" stopColor="#ffcf86" />
          <stop offset="1" stopColor="#f5a04a" />
        </radialGradient>
        <linearGradient
          id="desert-far"
          x1="0"
          y1="100"
          x2="0"
          y2="220"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#c27560" />
          <stop offset="1" stopColor="#8e4639" />
        </linearGradient>
        <linearGradient
          id="desert-midfar"
          x1="0"
          y1="140"
          x2="0"
          y2="320"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#c36a3c" />
          <stop offset="1" stopColor="#80372a" />
        </linearGradient>
        <linearGradient
          id="desert-mid"
          x1="0"
          y1="220"
          x2="0"
          y2="420"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#cf7a3e" />
          <stop offset="1" stopColor="#8a3e22" />
        </linearGradient>
        <linearGradient
          id="desert-near"
          x1="0"
          y1="370"
          x2="0"
          y2="500"
          gradientUnits="userSpaceOnUse"
        >
          <stop offset="0" stopColor="#d88a46" />
          <stop offset="1" stopColor="#9a4a22" />
        </linearGradient>
        <linearGradient id="desert-haze" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffbe82" stopOpacity="0" />
          <stop offset="0.35" stopColor="#ffbe82" stopOpacity="0.38" />
          <stop offset="1" stopColor="#ffbe82" stopOpacity="0" />
        </linearGradient>
        <pattern id="desert-ripples" width="64" height="12" patternUnits="userSpaceOnUse">
          <path d="M0 8 Q16 3 32 7 T64 6" fill="none" stroke="#5e2512" strokeWidth="1" />
        </pattern>
      </defs>
      <rect width="1600" height="124" fill="url(#desert-horizon)" />
      <rect width="1600" height="500" fill="url(#desert-glow)" />
      <circle cx="1010" cy="124" r="58" fill="url(#desert-sun)" opacity="0.92" />
      <path d={FAR + DUNE_FLOOR} fill="url(#desert-far)" />
      <rect y="92" width="1600" height="120" fill="url(#desert-haze)" />
      <path d={MID_FAR + DUNE_FLOOR} fill="url(#desert-midfar)" />
      <g fill="#4e1e1c" opacity="0.5">
        {MID_FAR_SHADE.map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
      <path d={MID_FAR} fill="none" stroke="#ffcf8f" strokeOpacity="0.45" strokeWidth="1.2" />
      <rect y="150" width="1600" height="110" fill="url(#desert-haze)" opacity="0.6" />
      <path d={MID + DUNE_FLOOR} fill="url(#desert-mid)" />
      <g fill="#46170f" opacity="0.55">
        {[...MID_SHADE, ...LONG_SHADOWS.slice(0, 2)].map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
      <path d={MID} fill="none" stroke="#ffd29a" strokeOpacity="0.5" strokeWidth="1.4" />
      <path d={NEAR + DUNE_FLOOR} fill="url(#desert-near)" />
      <path d={NEAR + DUNE_FLOOR} fill="url(#desert-ripples)" opacity="0.22" />
      <g fill="#3e140a" opacity="0.55">
        {[...NEAR_SHADE, LONG_SHADOWS[2]!].map((d) => (
          <path key={d} d={d} />
        ))}
      </g>
      <path d={NEAR} fill="none" stroke="#ffd9a6" strokeOpacity="0.55" strokeWidth="1.6" />
    </svg>
  )
}

/** Wing blade specification for the parked ornithopter's folded dragonfly wings. */
type WingSpec = {
  side: 'far' | 'near'
  rootX: number
  rootY: number
  length: number
  angle: number
  width: number
}

const THOPTER_WINGS: readonly WingSpec[] = [
  // Far-side pair set: slightly higher and receded behind the dorsal housing
  { side: 'far', rootX: 84, rootY: 43, length: 64, angle: 26, width: 4.2 },
  { side: 'far', rootX: 78, rootY: 44, length: 62, angle: 20, width: 4.0 },
  { side: 'far', rootX: 72, rootY: 45, length: 58, angle: 14, width: 3.8 },
  // Near-side pair set: attached along the fuselage side, folded back and tilted up at rest
  { side: 'near', rootX: 90, rootY: 45, length: 68, angle: 21, width: 4.8 },
  { side: 'near', rootX: 83, rootY: 46, length: 65, angle: 15, width: 4.6 },
  { side: 'near', rootX: 76, rootY: 47, length: 60, angle: 9, width: 4.3 },
]

/** Narrow, translucent, veined dragonfly wing extending left (-x) from its root socket. */
function ThopterWing({ side, rootX, rootY, length, angle, width }: WingSpec) {
  const L = length
  const w = width
  const isNear = side === 'near'
  return (
    <g
      transform={`translate(${rootX} ${rootY}) rotate(${angle})`}
      opacity={isNear ? 0.92 : 0.56}
      data-part="wing"
      data-side={side}
    >
      {/* Translucent membrane */}
      <path
        d={`M0 0 L${-L * 0.14} ${-w * 0.48} L${-L * 0.86} ${-w * 0.42} Q${-L} ${-w * 0.12} ${-L} ${w * 0.12} Q${-L * 0.84} ${w * 0.62} ${-L * 0.18} ${w * 0.46} Z`}
        fill="url(#thopter-wing)"
        stroke={isNear ? '#451d22' : '#522528'}
        strokeWidth={isNear ? '0.85' : '0.65'}
      />
      {/* Rigid leading-edge spar */}
      <path
        d={`M0 -0.4 L${-L * 0.92} ${-w * 0.36}`}
        stroke={isNear ? '#341419' : '#4a2026'}
        strokeWidth={isNear ? '1.35' : '1'}
        strokeLinecap="round"
      />
      {/* Longitudinal vein and cross-veins */}
      <path
        d={`M${-L * 0.08} 0.4 L${-L * 0.88} ${w * 0.14} M${-L * 0.24} ${-w * 0.38} L${-L * 0.28} ${w * 0.44} M${-L * 0.46} ${-w * 0.38} L${-L * 0.5} ${w * 0.46} M${-L * 0.68} ${-w * 0.36} L${-L * 0.72} ${w * 0.38}`}
        fill="none"
        stroke={isNear ? '#c98e68' : '#b87d5c'}
        strokeOpacity={isNear ? 0.48 : 0.35}
        strokeWidth="0.6"
      />
    </g>
  )
}

/** A distant stocky, heavy ornithopter parked on a left dune ridge with folded dragonfly wings. */
export function DistantOrnithopter() {
  return (
    <svg className="desert__figure desert__thopter" viewBox="0 0 180 100" data-figure="ornithopter">
      <defs>
        <linearGradient id="thopter-wing" x1="1" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#b87858" stopOpacity="0.5" />
          <stop offset="0.55" stopColor="#e2aa80" stopOpacity="0.38" />
          <stop offset="1" stopColor="#ffd2a6" stopOpacity="0.24" />
        </linearGradient>
        <linearGradient id="thopter-canopy" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#f2c496" stopOpacity="0.72" />
          <stop offset="0.5" stopColor="#c7845e" stopOpacity="0.58" />
          <stop offset="1" stopColor="#6e3630" stopOpacity="0.72" />
        </linearGradient>
        <linearGradient id="thopter-hull" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#5a282c" />
          <stop offset="0.58" stopColor="#461d23" />
          <stop offset="1" stopColor="#35141a" />
        </linearGradient>
      </defs>

      {/* Dune ridge under the parked craft */}
      <path d="M0 100 C28 84 62 77 96 76 C132 76 160 83 180 100 Z" fill="#a8604c" />
      <path
        d="M16 92 C48 80 74 76.5 98 76.2 C126 76.5 148 81 168 91"
        fill="none"
        stroke="#d89268"
        strokeOpacity="0.45"
        strokeWidth="1.2"
      />

      {/* Ground shadow beneath the hull and skids */}
      <ellipse cx="92" cy="81" rx="44" ry="4.6" fill="#3a1618" opacity="0.48" data-part="shadow" />

      {/* Far-side folded dragonfly wings (3 blades) */}
      <g data-part="wings-far">
        {THOPTER_WINGS.filter((w) => w.side === 'far').map((w) => (
          <ThopterWing key={`far-${w.rootX}`} {...w} />
        ))}
      </g>

      {/* Sturdy landing gear planted in the sand */}
      <g
        fill="none"
        stroke="#38161c"
        strokeLinecap="round"
        strokeLinejoin="round"
        data-part="landing-gear"
      >
        {/* Aft and forward angled struts */}
        <path
          d="M72 68 L64 78.5 M78 68 L74 78.5 M108 68 L113 78.5 M114 68 L121 78.5"
          strokeWidth="2.4"
        />
        {/* Heavy landing skids / footpads resting in the sand */}
        <path d="M56 79 L83 79 M104 79 L131 79" strokeWidth="3.2" />
        <path
          d="M58 78.5 L81 78.5 M106 78.5 L129 78.5"
          stroke="#8a4c3c"
          strokeWidth="0.9"
          opacity="0.7"
        />
      </g>

      {/* Compact, muscular, angular fuselage */}
      <g data-part="fuselage">
        {/* Stubby boxy tail boom and vertical stabilizer */}
        <path d="M42 50 L58 48 L60 58 L44 56 Z" fill="#421c22" stroke="#2f1217" strokeWidth="0.8" />
        <path d="M38 43 L47 43 L50 51 L41 51 Z" fill="#4f2228" stroke="#2f1217" strokeWidth="0.7" />
        {/* Boxy rear cargo bay with angled loading ramp */}
        <path
          d="M56 47 L72 44 L72 68 L60 68 L54 61 Z"
          fill="#3f1a20"
          stroke="#2c1015"
          strokeWidth="0.8"
        />
        {/* Loading ramp seam */}
        <path
          d="M55 60 L66 60 L69 68"
          fill="none"
          stroke="#8f5342"
          strokeOpacity="0.45"
          strokeWidth="0.8"
        />
        {/* Main heavy armored hull */}
        <path
          d="M68 44 L104 43 L118 47 L132 57 L129 66 L116 70 L68 69 Z"
          fill="url(#thopter-hull)"
          stroke="#2d1016"
          strokeWidth="0.9"
        />
        {/* Dorsal wing-actuator housing */}
        <path
          d="M72 44 L76 39 L99 39 L104 43 Z"
          fill="#5c2b2e"
          stroke="#2f1217"
          strokeWidth="0.7"
        />
        {/* Side engine pod and recessed intake */}
        <g data-part="engine-pod">
          <path
            d="M74 52 L96 51 L99 58 L95 62 L74 62 L71 57 Z"
            fill="#5d2c2f"
            stroke="#2f1217"
            strokeWidth="0.8"
          />
          <path d="M93 52.5 L98 53.5 L97 60.5 L93 60.5 Z" fill="#280e13" />
          <path
            d="M77 55 L90 55 M77 58 L89 58"
            stroke="#8c4e3e"
            strokeOpacity="0.55"
            strokeWidth="0.8"
          />
        </g>
        {/* Armor panel lines */}
        <path
          d="M70 48 L104 47 M84 62 L84 69 M101 48 L101 69 M68 64 L118 65"
          fill="none"
          stroke="#270e13"
          strokeOpacity="0.75"
          strokeWidth="0.8"
        />
        <path
          d="M71 49 L102 48"
          fill="none"
          stroke="#c98a6a"
          strokeOpacity="0.35"
          strokeWidth="0.7"
        />
      </g>

      {/* Large glazed multi-pane cockpit canopy */}
      <g data-part="canopy">
        <path
          d="M105 46 L117 48 L130 57 L127 64 L114 65 L105 61 Z"
          fill="url(#thopter-canopy)"
          stroke="#321318"
          strokeWidth="1"
        />
        {/* Canopy mullions / structural frames */}
        <path
          d="M115 48 L113 64.5 M123 52.5 L120 64.5 M105 55 L129 58"
          fill="none"
          stroke="#321318"
          strokeWidth="1"
        />
        {/* Subtle twilight glare on upper glass */}
        <path d="M109 48.5 L116 50 L114 54 L108 53 Z" fill="#ffe1ba" opacity="0.42" />
      </g>

      {/* Light dusting of sand on lower hull, engine pod edge and landing gear */}
      <g fill="#d79668" opacity="0.42" data-part="dust">
        <path d="M62 66 Q84 64 108 67 L116 69.5 L64 69 Z" />
        <path d="M74 60 Q85 59 95 61.5 L74 62 Z" opacity="0.75" />
        <ellipse cx="69" cy="80.2" rx="14" ry="1.8" opacity="0.85" />
        <ellipse cx="118" cy="80.2" rx="14" ry="1.8" opacity="0.85" />
      </g>

      {/* Near-side folded dragonfly wings (3 blades) and root sockets */}
      <g data-part="wings-near">
        {THOPTER_WINGS.filter((w) => w.side === 'near').map((w) => (
          <ThopterWing key={`near-${w.rootX}`} {...w} />
        ))}
        <circle cx="90" cy="45" r="2.2" fill="#321318" stroke="#8a4a3a" strokeWidth="0.7" />
        <circle cx="83" cy="46" r="2.1" fill="#321318" stroke="#8a4a3a" strokeWidth="0.7" />
        <circle cx="76" cy="47" r="2.0" fill="#321318" stroke="#8a4a3a" strokeWidth="0.7" />
      </g>
    </svg>
  )
}

/** Armored sentry outline with its feet at (0, 0), about 34 units tall. */
function Sentry({
  pose,
  x,
  scale,
}: {
  pose: 'standing' | 'watching' | 'resting'
  x: number
  scale: number
}) {
  const body =
    pose === 'watching'
      ? 'M-3 -28 L3 -28 L6.5 -26 L7 -20 L5 -19.5 L4.5 -11 L5.5 -10 L3.5 0 L1 0 L1.2 -9 L-0.6 -9 L-1.5 0 L-4 0 L-3.5 -10 L-5 -11 L-5 -19.5 L-6.5 -21 L-5.5 -26.5 Z'
      : 'M-4 -28 L4 -28 L8.5 -26.5 L9.5 -21 L7 -20.5 L6 -12 L6.5 -10 L4 -10 L3.5 0 L1 0 L0.5 -9 L-0.5 -9 L-1 0 L-3.5 0 L-4 -10 L-6.5 -10 L-6 -12 L-7 -20.5 L-9.5 -21 L-8.5 -26.5 Z'
  const helmet =
    pose === 'watching'
      ? 'M-2.5 -33.5 Q1 -37 4.5 -33 L4 -28 L-3 -28 Z'
      : 'M-3.5 -33 Q0 -37 3.5 -33 L4 -28 L-4 -28 Z'
  return (
    <g transform={`translate(${x} 66) scale(${scale})`} data-pose={pose}>
      <path d={helmet} />
      <path d={body} />
      {pose === 'standing' && <rect x="9.6" y="-35" width="1.4" height="27" />}
      {pose === 'watching' && <path d="M3 -25 L8 -31.5 L9.2 -30.6 L5 -23 Z" />}
      {pose === 'resting' && <path d="M-8 -14 L9 -25 L9.8 -23.8 L-7.2 -12.8 Z" />}
      <g className="desert__trim">
        <rect x="-1" y="-25.5" width="2" height="9" />
        <rect x={pose === 'watching' ? -0.5 : -2.6} y="-31.2" width="5.2" height="1" />
        {pose !== 'watching' && <path d="M-9.5 -21.2 L-8.4 -26.4 L-6.8 -26 L-7.6 -21 Z" />}
      </g>
    </g>
  )
}

/** Three distant armored troops on a rocky ridge: two standing guard, one looking out. */
export function DistantTroops() {
  return (
    <svg className="desert__figure desert__troops" viewBox="0 0 120 84" data-figure="troops">
      <path
        d="M0 84 L6 74 L18 70 L30 68 L46 65 L62 64 L76 65 L92 68 L104 71 L114 75 L120 84 Z"
        fill="#5e2a28"
      />
      <path d="M30 68 L46 65 L50 70 L36 72 Z M76 65 L92 68 L86 72 Z" fill="#7a3a30" opacity="0.6" />
      <g fill="#24100f">
        <Sentry pose="standing" x={34} scale={1} />
        <Sentry pose="resting" x={58} scale={1.06} />
        <Sentry pose="watching" x={84} scale={0.97} />
      </g>
    </svg>
  )
}
