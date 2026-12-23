import { useState } from 'react'
import {
  CUSTOM_RANGE, departmentOptions, EMPTY_FILTERS, filterCount, periodProblem, settleFilters, STATUS_OPTIONS,
} from '@/features/ceo/filters.js'
import { periodFor, RANGES } from '@/features/ceo/utils.js'
import { channelLabel, DELIVERY_STATUSES } from '@/features/notifications/settingsUtils.js'

const capital = (text) => text.charAt(0).toUpperCase() + text.slice(1)
const dayFormat = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
const dayOf = (iso) => new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)))
const datesText = (from, to) => (from && to ? `${dayFormat.format(dayOf(from))} to ${dayFormat.format(dayOf(to))}` : '')

// What each status covers, said once under the two chips.
const STATUS_MEANS = 'At risk: amber projects, red KPIs, over budget. Delayed: late projects, overdue tasks.'

// The MIS's Filters, on the right of every tab. Folded, they show only what is applied and the period, so
// the rest of the rail stays in view; a click on the heading opens the form (the user's request,
// 2026-12-23). Changes are a draft until Apply; the chips at the top are what is applied, each removed on
// its own. The parent remounts the panel (by key) whenever the applied filters change, so the draft starts
// from them again and the panel folds after Apply. On the Delivery log the rail holds only the Filters,
// so there they start open.
export default function FilterPanel({ tab, applied, onApply, departments, departmentsFailed, organizations, events, channels, oneCompanyName }) {
  const [open, setOpen] = useState(tab === 'log')
  const [draft, setDraft] = useState(applied)
  const set = (key, value) => setDraft((d) => ({ ...d, [key]: value }))
  const problem = periodProblem(draft)
  const log = tab === 'log'
  const multiCompany = organizations.length > 1
  const deptOptions = departmentOptions(departments, draft.company)
  const orgName = (id) => organizations.find((o) => o.id === id)?.name
  const chips = appliedChips(applied, { orgName, departments, events })
  const rangeName = applied.range === CUSTOM_RANGE ? 'Your dates' : RANGES.find((r) => r.key === applied.range)?.label

  function pickRange(range) {
    // A preset fills the dates in, so picking dates starts from what was shown.
    const dates = range === CUSTOM_RANGE ? {} : periodFor(range)
    setDraft((d) => ({ ...d, range, ...dates }))
  }
  function typeDate(key, value) {
    setDraft((d) => ({ ...d, range: CUSTOM_RANGE, [key]: value }))
  }
  function pickCompany(company) {
    // A department belongs to one company: picking another company lets go of it.
    setDraft((d) => {
      const keep = !d.unit || (departments ?? []).some((row) => row.unit_id === d.unit && (!company || row.organization_id === company))
      return { ...d, company, unit: keep ? d.unit : '' }
    })
  }
  function toggleStatus(key) {
    setDraft((d) => ({ ...d, status: d.status.includes(key) ? d.status.filter((s) => s !== key) : [...d.status, key] }))
  }
  function apply(e) {
    e.preventDefault()
    if (problem) return
    onApply(settleFilters(draft, departments))
  }
  function reset() {
    // The period stays: every screen needs one, so it is not a filter to undo.
    onApply({ ...EMPTY_FILTERS, range: applied.range, from: applied.from, to: applied.to })
  }

  return (
    <aside className={`mis-filters${open ? '' : ' is-folded'}`} aria-label="Filters">
      <div className="mis-filters-head">
        <h2>
          <button type="button" className="mis-filters-toggle" aria-expanded={open} aria-controls="mis-filters-body" onClick={() => setOpen((o) => !o)}>
            <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 6h16M7 12h10M10 18h4" />
            </svg>
            Filters
            {chips.length > 0 && <span className="mis-count" aria-label={`${chips.length} applied`}>{chips.length}</span>}
            <span className="mis-toggle-text" aria-hidden="true">
              {open ? 'Hide' : 'Show'}
              <svg className="mis-chevron" viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M6 9l6 6 6-6" /></svg>
            </span>
          </button>
        </h2>
        {filterCount(applied) > 0 && <button type="button" className="mis-reset" onClick={reset}>Reset</button>}
      </div>

      {!open && !log && <span className="mis-caption">{rangeName ? `${rangeName} · ` : ''}{datesText(applied.from, applied.to)}</span>}

      {chips.length > 0 && (
        <ul className="mis-applied" aria-label="Applied filters">
          {chips.map((chip) => (
            <li key={chip.key}>
              <span>{chip.label}</span>
              <button type="button" aria-label={`Remove ${chip.label}`} onClick={() => onApply(chip.without(applied))}>
                <svg viewBox="0 0 24 24" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
              </button>
            </li>
          ))}
        </ul>
      )}

      {open && (
        <div className="mis-filters-body" id="mis-filters-body">
          <form className="mis-filters-form" onSubmit={apply}>
            {!log && (
              <label className="mis-search">
                <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
                  <circle cx="11" cy="11" r="7" /><path d="M20 20l-3.5-3.5" />
                </svg>
                <input type="search" value={draft.q} onChange={(e) => set('q', e.target.value)} aria-label="Search"
                  placeholder={tab === 'departments' ? 'Search departments' : 'Search departments or projects'} />
              </label>
            )}

            {!log && (
              <div className="mis-group" role="group" aria-labelledby="mis-period">
                <span className="mis-label" id="mis-period">Period</span>
                <div className="mis-chips">
                  {[...RANGES, { key: CUSTOM_RANGE, label: 'Pick dates' }].map((r) => (
                    <button key={r.key} type="button" className="mis-chip" aria-pressed={draft.range === r.key} onClick={() => pickRange(r.key)}>
                      {r.label}
                    </button>
                  ))}
                </div>
                {draft.range === CUSTOM_RANGE ? (
                  <div className="mis-daterange">
                    <label>
                      <span>From</span>
                      <input type="date" value={draft.from} max={draft.to || undefined} onChange={(e) => typeDate('from', e.target.value)} />
                    </label>
                    <label>
                      <span>To</span>
                      <input type="date" value={draft.to} min={draft.from || undefined} onChange={(e) => typeDate('to', e.target.value)} />
                    </label>
                  </div>
                ) : (
                  <span className="mis-caption">{datesText(draft.from, draft.to)}</span>
                )}
                {problem && <span className="mis-error" role="alert">{problem}</span>}
              </div>
            )}

            {!log && (
              <div className="mis-group" role="group" aria-labelledby="mis-status">
                <span className="mis-label" id="mis-status">Status</span>
                <div className="mis-chips">
                  {STATUS_OPTIONS.map((s) => (
                    <button key={s.key} type="button" className={`mis-chip mis-chip-${s.key}`} aria-pressed={draft.status.includes(s.key)} onClick={() => toggleStatus(s.key)}>
                      <i aria-hidden="true" />{s.label}
                    </button>
                  ))}
                </div>
                <span className="mis-caption">{STATUS_MEANS}</span>
              </div>
            )}

            {multiCompany && (
              <label className="mis-group">
                <span className="mis-label">Company</span>
                <select className="mis-select" value={draft.company} onChange={(e) => pickCompany(e.target.value)}>
                  <option value="">{log ? `As in the top bar${oneCompanyName ? ` (${oneCompanyName})` : ''}` : 'All companies'}</option>
                  {organizations.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
                </select>
              </label>
            )}

            {!log && (
              <label className="mis-group">
                <span className="mis-label">Department</span>
                <select className="mis-select" value={draft.unit} onChange={(e) => set('unit', e.target.value)} disabled={!departments}>
                  <option value="">{departments ? 'All departments' : departmentsFailed ? 'Departments can’t be loaded' : 'Loading departments…'}</option>
                  {deptOptions.map((row) => (
                    <option key={`${row.organization_id}:${row.unit_id}`} value={row.unit_id}>
                      {row.name}{multiCompany && !draft.company && orgName(row.organization_id) ? ` (${orgName(row.organization_id)})` : ''}
                    </option>
                  ))}
                </select>
              </label>
            )}

            {log && (
              <>
                <label className="mis-group">
                  <span className="mis-label">Event</span>
                  <select className="mis-select" value={draft.eventType} onChange={(e) => set('eventType', e.target.value)}>
                    <option value="">All events</option>
                    {events.map((ev) => <option key={ev.code} value={ev.code}>{ev.label}</option>)}
                  </select>
                </label>
                <label className="mis-group">
                  <span className="mis-label">Channel</span>
                  <select className="mis-select" value={draft.channelType} onChange={(e) => set('channelType', e.target.value)}>
                    <option value="">All channels</option>
                    {channels.map((c) => <option key={c.channel_type} value={c.channel_type}>{c.label || channelLabel(c.channel_type)}</option>)}
                  </select>
                </label>
                <label className="mis-group">
                  <span className="mis-label">Delivery status</span>
                  <select className="mis-select" value={draft.deliveryStatus} onChange={(e) => set('deliveryStatus', e.target.value)}>
                    <option value="">Any status</option>
                    {DELIVERY_STATUSES.map((s) => <option key={s} value={s}>{capital(s)}</option>)}
                  </select>
                </label>
              </>
            )}

            <button type="submit" className="btn mis-apply" disabled={Boolean(problem)}>Apply filters</button>
          </form>

          <p className="mis-caption">{HINTS[tab]}</p>
        </div>
      )}
    </aside>
  )
}

// The applied filters as removable chips (the period isn't one: it always applies).
function appliedChips(applied, { orgName, departments, events }) {
  const chips = []
  if (applied.q) chips.push({ key: 'q', label: `“${applied.q}”`, without: (f) => ({ ...f, q: '' }) })
  if (applied.company) {
    chips.push({ key: 'company', label: orgName(applied.company) ?? 'One company', without: (f) => ({ ...f, company: '', unit: '' }) })
  }
  if (applied.unit) {
    const name = (departments ?? []).find((row) => row.unit_id === applied.unit)?.name ?? 'One department'
    chips.push({ key: 'unit', label: name, without: (f) => ({ ...f, unit: '' }) })
  }
  for (const s of STATUS_OPTIONS) {
    if (applied.status.includes(s.key)) chips.push({ key: s.key, label: s.label, without: (f) => ({ ...f, status: f.status.filter((k) => k !== s.key) }) })
  }
  if (applied.eventType) {
    chips.push({ key: 'event', label: events.find((e) => e.code === applied.eventType)?.label ?? applied.eventType, without: (f) => ({ ...f, eventType: '' }) })
  }
  if (applied.channelType) chips.push({ key: 'channel', label: channelLabel(applied.channelType), without: (f) => ({ ...f, channelType: '' }) })
  if (applied.deliveryStatus) chips.push({ key: 'delivery', label: capital(applied.deliveryStatus), without: (f) => ({ ...f, deliveryStatus: '' }) })
  return chips
}

// What the filters change on each tab, since the period reaches every figure but the rest only some.
const HINTS = {
  overview: 'The period changes every figure. The other filters list what matches under the headline figures.',
  departments: 'The period changes every figure. The other filters narrow the table.',
  log: 'The delivery log is kept per company and has no period.',
}
