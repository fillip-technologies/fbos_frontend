import { useState } from 'react'
import '@/features/prospects/prospects.css'
import { prospectsApi } from '@/features/prospects/api.js'
import {
  SOURCE_HELP,
  SOURCE_ORDER,
  ONLY_COUNTRY,
  moneyWords,
  sourceBody,
  sourceFields,
  sourceForm,
  sourceLabel,
  sourceNotes,
  sourceProblems,
} from '@/features/prospects/company.js'
import KeyHint from '@/features/prospects/components/KeyHint.jsx'
import { COUNTRY_CODES, countryName, prospectErrorMessage } from '@/features/prospects/rules.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'

// The registers that need a key the company adds itself.
const KEYED = new Set(['opencorporates', 'companies_house'])

function SourceCard({ setting, rules, canManage, orgId, open, onToggle }) {
  const source = setting.source
  const shown = sourceFields(source)
  const [form, setForm] = useState(() => sourceForm(setting))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [problems, setProblems] = useState({})
  const [note, setNote] = useState(null)
  const set = (key, value) => {
    setForm((f) => ({ ...f, [key]: value }))
    setNote(null)
  }
  // The missing-key warning is shown once, at the top of the card.
  const notes = sourceNotes(source, form, rules, { ...setting, configured: true })
  const readOnly = !canManage
  const only = ONLY_COUNTRY[source]
  const id = (key) => `src-${source}-${key}`

  async function save(e) {
    e.preventDefault()
    if (busy) return
    const found = sourceProblems(source, form)
    setProblems(found)
    if (Object.keys(found).length) return
    setBusy(true)
    setError(null)
    setNote(null)
    try {
      const saved = await prospectsApi.saveSource(orgId, source, sourceBody(source, form, setting))
      setForm(sourceForm(saved))
      invalidate(['prospect-sources', orgId])
      setNote('Saved.')
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  const cost = moneyWords(setting.monthly_cost, setting.cost_currency)
  const summary = source === 'apollo' ? (cost ? `${cost} a month` : 'No monthly cost typed') : `${setting.enabled ? 'On' : 'Off'}${cost ? ` · ${cost} a month` : ''}`
  const toggleCountry = (code) => set('countries', form.countries.includes(code) ? form.countries.filter((c) => c !== code) : [...form.countries, code])

  return (
    <div className="source-card">
      <button type="button" className="source-head" aria-expanded={open} aria-controls={id('body')} onClick={onToggle}>
        <span>
          <strong>{sourceLabel(source)}</strong>
          <span className="muted small" style={{ display: 'block' }}>{SOURCE_HELP[source]}</span>
        </span>
        <span className="small source-state">
          {source !== 'apollo' && setting.configured === false ? <span className="overdue">{KEYED.has(source) ? 'Key not added' : 'Not set up on the server'}</span> : null}
          <span className="muted">{summary}</span>
        </span>
      </button>
      {open && (
        <form id={id('body')} className="source-body" onSubmit={save}>
          {source !== 'apollo' && setting.configured === false && (
            <div className="alert warning">
              {KEYED.has(source) ? <>This source’s key isn’t added yet, so it can’t run even when it is on. <KeyHint /></> : 'This source isn’t set up on the server yet, so it can’t run even when it is on. Ask whoever runs the server.'}
            </div>
          )}
          <ErrorBanner error={error} message={prospectErrorMessage(error)} />
          <fieldset disabled={readOnly || busy} style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
            {shown.enabled && (
              <label className="check-line">
                <input type="checkbox" checked={form.enabled} onChange={(e) => set('enabled', e.target.checked)} />
                Run every day
              </label>
            )}
            <div className="grid-2" style={{ marginTop: 8 }}>
              {only && (
                <div className="field">
                  <span className="detail-label">Country</span>
                  <div className="detail-value">{countryName(only)} only</div>
                </div>
              )}
              {shown.regions && (
                <div className="field">
                  <label htmlFor={id('regions')}>Only these places</label>
                  <input id={id('regions')} value={form.regions} onChange={(e) => set('regions', e.target.value)} placeholder="Pune, Maharashtra" />
                  <div className="muted small">Kept only if the address mentions one of them. Leave empty for all. Separate with commas.</div>
                </div>
              )}
              {shown.keywords && (
                <div className="field">
                  <label htmlFor={id('keywords')}>Only these kinds of business</label>
                  <input id={id('keywords')} value={form.keywords} onChange={(e) => set('keywords', e.target.value)} placeholder="solar, restaurant" />
                  <div className="muted small">Kept only if the name or industry has one of these words. Leave empty for all.</div>
                </div>
              )}
              {shown.codes && (
                <div className="field">
                  <label htmlFor={id('codes')}>Industry codes</label>
                  <input id={id('codes')} value={form.codes} onChange={(e) => set('codes', e.target.value)} placeholder="47110, 56101" />
                  <div className="muted small">In the register’s own format. Leave empty for all.</div>
                </div>
              )}
              {shown.tlds && (
                <div className="field">
                  <label htmlFor={id('tlds')}>Website endings to watch</label>
                  <input id={id('tlds')} value={form.tlds} aria-invalid={Boolean(problems.tlds)} onChange={(e) => set('tlds', e.target.value)} placeholder="in, co.in, co.uk" />
                  {problems.tlds ? <div className="field-error">{problems.tlds}</div> : <div className="muted small">For example in, co.in or co.uk.</div>}
                </div>
              )}
              {shown.max && (
                <div className="field">
                  <label htmlFor={id('max')}>Most new prospects in one run</label>
                  <input id={id('max')} inputMode="numeric" value={form.max} aria-invalid={Boolean(problems.max)} onChange={(e) => set('max', e.target.value)} />
                  {problems.max ? <div className="field-error">{problems.max}</div> : <div className="muted small">From 1 to 5,000. The next run carries on where this one stopped.</div>}
                </div>
              )}
              <div className="field">
                <label htmlFor={id('cost')}>What it costs a month</label>
                <div style={{ display: 'flex', gap: 8 }}>
                  <input id={id('cost')} inputMode="decimal" value={form.cost} aria-invalid={Boolean(problems.cost)} onChange={(e) => set('cost', e.target.value)} placeholder="12000" style={{ maxWidth: 140 }} />
                  <input id={id('currency')} aria-label="Currency" value={form.currency} maxLength={3} aria-invalid={Boolean(problems.currency)} onChange={(e) => set('currency', e.target.value.toUpperCase())} placeholder="INR" style={{ maxWidth: 80 }} />
                </div>
                {problems.cost || problems.currency ? (
                  <div className="field-error">{problems.cost || problems.currency}</div>
                ) : (
                  <div className="muted small">Typed by you, to compare with the results. It is not read from any bill.</div>
                )}
              </div>
            </div>
            {shown.countries && (
              <fieldset className="field" style={{ border: 0, padding: 0, margin: '8px 0 0', minWidth: 0 }}>
                <legend style={{ padding: 0, marginBottom: 4, fontWeight: 600, fontSize: 13 }}>Countries to ask for</legend>
                <div className="check-grid">
                  {[...new Set([...COUNTRY_CODES, ...form.countries])].map((code) => (
                    <label key={code}>
                      <input type="checkbox" checked={form.countries.includes(code)} onChange={() => toggleCountry(code)} />
                      {countryName(code)}
                    </label>
                  ))}
                </div>
              </fieldset>
            )}
          </fieldset>
          {notes.map((n) => (
            <div key={n} className="alert warning" role="status" style={{ marginTop: 12, marginBottom: 0 }}>{n}</div>
          ))}
          {canManage ? (
            <div className="row-actions" style={{ marginTop: 12 }}>
              <button className="btn" type="submit" disabled={busy} aria-busy={busy}>{busy ? 'Saving…' : 'Save'}</button>
              {note && <span className="muted small" role="status">{note}</span>}
            </div>
          ) : (
            <p className="muted small" style={{ margin: '12px 0 0' }}>Only a prospecting manager can change these.</p>
          )}
        </form>
      )}
    </div>
  )
}

// Where prospects come from: which registers and watched websites run every day, and what each costs.
export default function SourceSettings({ canManage, rules }) {
  const { orgId } = useActiveOrg()
  const { data, error, loading, reload } = useQuery(['prospect-sources', orgId], ({ signal }) => prospectsApi.sources(orgId, { signal }), { enabled: Boolean(orgId) })
  const [openSource, setOpenSource] = useState(null)
  const list = [...(data || [])].sort((a, b) => SOURCE_ORDER.indexOf(a.source) - SOURCE_ORDER.indexOf(b.source))
  return (
    <div className="panel">
      <div className="section-head">
        <div>
          <h2 style={{ fontSize: 17 }}>Where prospects come from</h2>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            New companies and websites are fetched every day for the sources that are on. A country that is blocked in the rules below is skipped.
          </p>
        </div>
      </div>
      <ErrorBanner error={error} onRetry={reload} message={prospectErrorMessage(error)} />
      {loading ? (
        <PanelSkeleton lines={4} />
      ) : (
        <div className="source-list">
          {list.map((s) => (
            <SourceCard key={s.source} setting={s} rules={rules} canManage={canManage} orgId={orgId} open={openSource === s.source} onToggle={() => setOpenSource(openSource === s.source ? null : s.source)} />
          ))}
          {!error && list.length === 0 && <p className="center-note">No sources to show.</p>}
        </div>
      )}
    </div>
  )
}
