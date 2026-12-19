import './fx.css'

// Visual effects for the sign-in pages, rebuilt in plain CSS after the Aceternity / Animmaster
// patterns (aurora, meteors, text generate, infinite marquee). Each is decoration
// only: aria-hidden where it carries no content, and still under reduced motion.

// Slow drifting colour light. Place inside a positioned, overflow-hidden parent.
export function Aurora({ className = '' }) {
  return (
    <div className={`fx-aurora ${className}`} aria-hidden="true">
      <span />
      <span />
      <span />
    </div>
  )
}

// Thin streaks falling at an angle. Positions are fixed per index, so renders stay stable.
export function Meteors({ count = 14 }) {
  return (
    <div className="fx-meteors" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <span
          key={i}
          style={{
            '--x': `${(i * 37) % 100}%`,
            '--delay': `${((i * 7) % 10) * 0.6}s`,
            '--dur': `${4 + ((i * 3) % 5)}s`,
          }}
        />
      ))}
    </div>
  )
}

// Words that arrive one after another, out of a blur. The sentence stays one text
// node for screen readers; the animated copy is hidden from them.
export function TextReveal({ text, as: Tag = 'span', className = '', delay = 0, step = 70 }) {
  const words = String(text || '').split(/\s+/).filter(Boolean)
  return (
    <Tag className={`fx-reveal ${className}`}>
      <span className="fx-sr">{text}</span>
      <span aria-hidden="true">
        {words.map((word, i) => (
          <span key={`${word}-${i}`} className="fx-reveal-word" style={{ '--d': `${delay + i * step}ms` }}>
            {word}
            {i < words.length - 1 ? ' ' : ''}
          </span>
        ))}
      </span>
    </Tag>
  )
}

// An endless strip of items. The list is drawn twice so the loop has no seam.
export function Marquee({ items, className = '' }) {
  const list = Array.isArray(items) ? items : []
  return (
    <div className={`fx-marquee ${className}`}>
      <div className="fx-marquee-track">
        {[0, 1].map((copy) => (
          <ul key={copy} aria-hidden={copy === 1 ? 'true' : undefined}>
            {list.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        ))}
      </div>
    </div>
  )
}
