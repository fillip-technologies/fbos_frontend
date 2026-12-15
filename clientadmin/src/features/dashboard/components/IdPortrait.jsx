// A small cartoon portrait for the ID card, drawn in SVG: a boy, a girl, or a neutral figure when
// the employee record has no gender (or one that is neither). Used until real employee photos exist.
export function portraitKind(gender) {
  const g = String(gender || '').trim().toLowerCase()
  if (['female', 'f', 'woman', 'girl'].includes(g)) return 'girl'
  if (['male', 'm', 'man', 'boy'].includes(g)) return 'boy'
  return 'neutral'
}

const SKIN = '#f6d2b4'
const SKIN_SHADE = '#eab894'
const HAIR = '#5a3a24'
const SUIT = '#3a4657'

function Face() {
  return (
    <>
      <rect x="35" y="56" width="10" height="10" rx="3" fill={SKIN_SHADE} />
      <ellipse cx="22" cy="44" rx="3.2" ry="4.2" fill={SKIN} />
      <ellipse cx="58" cy="44" rx="3.2" ry="4.2" fill={SKIN} />
      <ellipse cx="40" cy="42" rx="17" ry="18" fill={SKIN} />
      <circle cx="33.5" cy="44" r="2.3" fill="#2b1d14" />
      <circle cx="46.5" cy="44" r="2.3" fill="#2b1d14" />
      <circle cx="34.2" cy="43.2" r="0.7" fill="#fff" />
      <circle cx="47.2" cy="43.2" r="0.7" fill="#fff" />
      <ellipse cx="29.5" cy="50" rx="3" ry="1.8" fill="#f4a0a0" opacity="0.7" />
      <ellipse cx="50.5" cy="50" rx="3" ry="1.8" fill="#f4a0a0" opacity="0.7" />
      <path d="M36 51.5q4 3.4 8 0" fill="none" stroke="#9a4a3a" strokeWidth="1.6" strokeLinecap="round" />
    </>
  )
}

function Boy() {
  return (
    <>
      <path d="M12 96c0-17 11-27 28-27s28 10 28 27z" fill={SUIT} />
      <path d="M33 69l7 12 7-12z" fill="#fff" />
      <path d="M38.6 72h2.8l1.2 3-1.4 14h-2.4l-1.4-14z" fill="#d23b3b" />
      <path d="M33 69l-6 4 9 13 4-5zM47 69l6 4-9 13-4-5z" fill="#2c3644" />
      <Face />
      <path d="M22.5 41c-1-13 6-21 17.5-21 11.5 0 18.5 8 17.5 21-2.5-5-5-8-9-9.5-5 3-14 4-21 1-2.5 2-4 5-5 8.5z" fill={HAIR} />
    </>
  )
}

function Girl() {
  return (
    <>
      <path d="M20 40c-3 14-2 26 2 34h36c4-8 5-20 2-34z" fill={HAIR} />
      <path d="M12 96c0-17 11-27 28-27s28 10 28 27z" fill="#c2577a" />
      <path d="M32 69q8 9 16 0" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" />
      <Face />
      <path d="M22 44c-2-15 5-24 18-24s20 9 18 24c-3-6-7-10-12-12-4 4-11 6-17 6-3 1-5 3-7 6z" fill={HAIR} />
      <circle cx="55" cy="30" r="3.4" fill="#f3b4c8" />
    </>
  )
}

function Neutral() {
  return (
    <>
      <path d="M12 96c0-17 11-27 28-27s28 10 28 27z" fill="#5b7aa0" />
      <rect x="35" y="56" width="10" height="10" rx="3" fill="#8fa6c2" />
      <circle cx="40" cy="42" r="17" fill="#8fa6c2" />
    </>
  )
}

export default function IdPortrait({ gender }) {
  const kind = portraitKind(gender)
  return (
    <svg className="hx-portrait" viewBox="0 0 80 96" role="img" aria-label="Employee photo placeholder">
      <rect width="80" height="96" fill="#bcdaf6" />
      {[18, 30, 42, 54, 66].map((y) => (
        <g key={y} fill="#8fbbe6">
          <rect x="4" y={y} width="12" height="2.4" rx="1.2" />
          <rect x="64" y={y} width="12" height="2.4" rx="1.2" />
        </g>
      ))}
      {kind === 'boy' && <Boy />}
      {kind === 'girl' && <Girl />}
      {kind === 'neutral' && <Neutral />}
    </svg>
  )
}
