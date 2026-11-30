import { abilitiesFor, serviceLabel } from '@/features/access/permissions.js'

// What a role (or a person's access) lets them do, in the questions people ask: "can they approve work?",
// "can they send invoices?". The ticked ones come first, in plain words; the technical list stays one click away.
export function Abilities({ codes, catalog }) {
  const rows = abilitiesFor(codes, catalog.map((p) => p.code))
  const yes = rows.filter((r) => r.state !== 'none')
  const no = rows.filter((r) => r.state === 'none')
  if (yes.length === 0) return <p className="muted small">Nothing yet. This role cannot do any of the everyday things.</p>
  return (
    <div className="small" style={{ marginTop: 8 }}>
      <div style={{ fontWeight: 600, marginBottom: 4 }}>This role can</div>
      <ul style={{ margin: 0, paddingLeft: 0, listStyle: 'none', columns: '2 260px' }}>
        {yes.map((r) => (
          <li key={r.key} style={{ breakInside: 'avoid', padding: '1px 0' }}>
            <span aria-hidden="true" style={{ color: 'var(--green-fg)', fontWeight: 700 }}>✓</span> {r.label}
            {r.state === 'some' && <span className="muted"> (part of it)</span>}
          </li>
        ))}
      </ul>
      {no.length > 0 && (
        <details style={{ marginTop: 6 }}>
          <summary className="muted">What it cannot do ({no.length})</summary>
          <ul style={{ margin: '4px 0 0', paddingLeft: 0, listStyle: 'none', columns: '2 260px' }}>
            {no.map((r) => (
              <li key={r.key} className="muted" style={{ breakInside: 'avoid', padding: '1px 0' }}>– {r.label}</li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}

// How much access, as a level with its own colour. It says how much, not whether it is good or bad:
// more access is more power, so no green or red here. Shares of everything the catalog offers.
export function accessLevel(count, total) {
  const share = total > 0 ? count / total : 0
  if (share >= 0.85) return { key: 'full', label: 'Full access', hint: 'Can do almost everything' }
  if (share >= 0.35) return { key: 'wide', label: 'Wide access', hint: 'Works across many areas' }
  if (share >= 0.1) return { key: 'limited', label: 'Limited access', hint: 'A few areas' }
  return { key: 'minimal', label: count === 0 ? 'No access' : 'Minimal access', hint: 'Only the basics' }
}

export function AccessLevel({ count, total }) {
  const level = accessLevel(count, total)
  return <span className={`ac-level ac-${level.key}`} title={`${level.hint} (${count} of ${total} permissions)`}>{level.label}</span>
}

// A person's or a role's permissions in plain words: one chip per area ("Delivery · 8 actions")
// instead of a wall of codes. The catalog says which area each code belongs to.
export default function AccessChips({ codes, catalog, empty = 'Nothing yet.' }) {
  const serviceOf = new Map(catalog.map((p) => [p.code, p.service]))
  const counts = new Map()
  for (const code of new Set(codes)) {
    const service = serviceOf.get(code) ?? code.split('.')[0]
    counts.set(service, (counts.get(service) ?? 0) + 1)
  }
  if (counts.size === 0) return <p className="muted small">{empty}</p>
  return (
    <div className="ac-chips">
      {[...counts].map(([service, n]) => (
        <span key={service} className="ac-chip">
          <strong>{serviceLabel(service)}</strong>
          <small>{n} {n === 1 ? 'action' : 'actions'}</small>
        </span>
      ))}
    </div>
  )
}
