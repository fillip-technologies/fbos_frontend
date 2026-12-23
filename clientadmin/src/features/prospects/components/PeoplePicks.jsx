import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import '@/features/prospects/prospects.css'
import { prospectsApi } from '@/features/prospects/api.js'
import { groupPicksByCountry, personName, prospectErrorMessage } from '@/features/prospects/rules.js'
import { invalidate } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'

// The ticking and saving of people found through Apollo, shared by Find people and "Find people here" on a company.
// Each pick keeps the country of the search it came from, so a person is never saved under another search's country.
// `parentProspectId` links the saved people to the company they were found at.
export function usePeoplePicks({ orgId, parentProspectId = null, busy = false }) {
  const [picked, setPicked] = useState(() => new Map())
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState(null)
  const [saved, setSaved] = useState(null)
  const savingNow = useRef(false)

  const mark = (r, country) => ({ person: r, country: country || null })
  const toggle = (r, country) =>
    setPicked((prev) => {
      const next = new Map(prev)
      if (next.has(r.apollo_id)) next.delete(r.apollo_id)
      else next.set(r.apollo_id, mark(r, country))
      return next
    })
  const togglePage = (rows, country, allTicked) =>
    setPicked((prev) => {
      const next = new Map(prev)
      rows.forEach((r) => (allTicked ? next.delete(r.apollo_id) : next.set(r.apollo_id, mark(r, country))))
      return next
    })
  const clear = () => setPicked(new Map())

  // Saves every pick; `onSaved(ids)` gets a Map of apollo id → prospect id for the ones saved or already saved.
  async function save(onSaved) {
    if (savingNow.current || busy) return
    savingNow.current = true
    setSaving(true)
    setSaveError(null)
    try {
      const created = []
      const existing = []
      for (const group of groupPicksByCountry([...picked.values()])) {
        const body = { country: group.country, people: group.people }
        if (parentProspectId) body.parent_prospect_id = parentProspectId
        const answer = await prospectsApi.saveFound(orgId, body)
        created.push(...answer.created)
        existing.push(...answer.existing)
      }
      onSaved?.(new Map([...created, ...existing].map((p) => [p.source_ref, p.id])), { created, existing })
      setSaved({ created: created.length, existing: existing.length })
      setPicked(new Map())
      invalidate(['prospects', orgId])
    } catch (err) {
      setSaveError(err)
    } finally {
      savingNow.current = false
      setSaving(false)
    }
  }

  return { picked, saving, saveError, saved, setSaved, toggle, togglePage, clear, save }
}

export function PeopleTable({ rows, picks, disabled, country }) {
  const pickable = rows.filter((r) => !r.prospect_id)
  const allTicked = pickable.length > 0 && pickable.every((r) => picks.picked.has(r.apollo_id))
  const off = disabled || picks.saving
  return (
    <table>
      <thead>
        <tr>
          <th style={{ width: 36 }}>
            <input type="checkbox" aria-label="Select the people on this page" checked={allTicked} disabled={pickable.length === 0 || off} onChange={() => picks.togglePage(pickable, country, allTicked)} />
          </th>
          <th>Person</th>
          <th>Job title</th>
          <th>Company</th>
          <th>Apollo has</th>
          <th>Saved</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.apollo_id}>
            <td>
              {!r.prospect_id && (
                <input type="checkbox" aria-label={`Select ${personName(r)}`} checked={picks.picked.has(r.apollo_id)} disabled={off} onChange={() => picks.toggle(r, country)} />
              )}
            </td>
            <td style={{ fontWeight: 600 }}>{personName(r)}</td>
            <td>{r.title || <span className="muted">—</span>}</td>
            <td>{r.organization_name || <span className="muted">—</span>}</td>
            <td className="muted small">{[r.has_email && 'email', r.has_direct_phone && 'phone'].filter(Boolean).join(' and ') || 'nothing yet'}</td>
            <td>{r.prospect_id ? <Link to={`/prospects/${r.prospect_id}`}>Already saved</Link> : <span className="muted">—</span>}</td>
          </tr>
        ))}
      </tbody>
    </table>
  )
}

export function PickBar({ picks, disabled, onSave }) {
  const n = picks.picked.size
  if (n === 0) return null
  return (
    <div className="bulk-bar" role="group" aria-label="Save the picked people">
      <div className="toolbar" style={{ marginBottom: 0 }}>
        <strong>{n} picked</strong>
        <button className="btn" type="button" disabled={picks.saving || disabled || n > 100} aria-busy={picks.saving} onClick={onSave}>
          {picks.saving ? 'Saving…' : `Save ${n === 1 ? 'this person' : `these ${n}`} as prospects`}
        </button>
        <button className="btn secondary" type="button" disabled={picks.saving} onClick={picks.clear}>Clear</button>
        {n > 100 && <span className="overdue small">At most 100 at a time: untick some.</span>}
        {[...picks.picked.values()].some((x) => !x.country) && <span className="muted small">Some were found without a country, so they will be saved with an unknown country (blocked).</span>}
      </div>
    </div>
  )
}

export function SaveMessages({ picks }) {
  return (
    <>
      <ErrorBanner error={picks.saveError} message={prospectErrorMessage(picks.saveError)} />
      {picks.saved && (
        <div className="alert success" role="status">
          {picks.saved.created > 0 ? `${picks.saved.created} saved as prospects.` : 'Nothing new to save.'}
          {picks.saved.existing > 0 && ` ${picks.saved.existing} ${picks.saved.existing === 1 ? 'was' : 'were'} saved before.`}{' '}
          <Link to="/prospects">Open the prospects</Link>
        </div>
      )}
    </>
  )
}
