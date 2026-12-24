import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import '@/features/prospects/prospects.css'
import { prospectsApi } from '@/features/prospects/api.js'
import KeyHint from '@/features/prospects/components/KeyHint.jsx'
import {
  COUNTRY_CODES,
  EMPTY_SEARCH,
  SENIORITIES,
  SEARCH_PAGE_SIZE,
  SIZE_RANGES,
  countryName,
  formFromFilters,
  prospectErrorMessage,
  searchFilters,
  searchIsEmpty,
  searchProblem,
  searchWarning,
} from '@/features/prospects/rules.js'
import { PeopleTable, PickBar, SaveMessages, usePeoplePicks } from '@/features/prospects/components/PeoplePicks.jsx'
import useProspecting from '@/features/prospects/useProspecting.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import Pager from '@/shared/components/Pager.jsx'

// Apollo answers 500 pages at most.
const MAX_PAGES = 500

function CheckGroup({ legend, options, value, onChange }) {
  const toggle = (key) => onChange(value.includes(key) ? value.filter((v) => v !== key) : [...value, key])
  return (
    <fieldset className="field" style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
      <legend style={{ padding: 0, marginBottom: 4, fontWeight: 600, fontSize: 13 }}>{legend}</legend>
      <div className="check-grid">
        {options.map(([key, label]) => (
          <label key={key}>
            <input type="checkbox" checked={value.includes(key)} onChange={() => toggle(key)} />
            {label}
          </label>
        ))}
      </div>
    </fieldset>
  )
}

export default function FindPeople() {
  const { orgId } = useActiveOrg()
  const { apolloConfigured } = useProspecting()
  const [form, setForm] = useState(EMPTY_SEARCH)
  const set = (key, value) => {
    setFormProblem(null)
    setForm((f) => ({ ...f, [key]: value }))
  }

  // The search being shown: what was asked (so paging repeats it, not what is typed now), and the answer.
  const [shown, setShown] = useState(null)
  const [searching, setSearching] = useState(false)
  const [error, setError] = useState(null)
  const [formProblem, setFormProblem] = useState(null)
  const searchingNow = useRef(false)

  const picks = usePeoplePicks({ orgId, busy: searching })
  const { setSaved } = picks
  const saving = picks.saving

  const [searchName, setSearchName] = useState('')
  const [savingSearch, setSavingSearch] = useState(false)
  const [searchNote, setSearchNote] = useState(null)
  const [searchError, setSearchError] = useState(null)
  const [removing, setRemoving] = useState(null)

  const { data: saveds = [], error: savedsError, reload: reloadSaveds } = useQuery(
    ['prospect-searches', orgId],
    ({ signal }) => prospectsApi.searches(orgId, { signal }),
    { enabled: Boolean(orgId) },
  )

  async function run(filters, page, perPage, fresh = false) {
    if (searchingNow.current || picks.saving) return
    searchingNow.current = true
    setSearching(true)
    setError(null)
    try {
      const result = await prospectsApi.search(orgId, { filters, page, per_page: perPage })
      setShown({ filters, page, perPage, result })
      // A new search: nobody picked from an earlier one stays picked.
      if (fresh) picks.clear()
    } catch (err) {
      setError(err)
    } finally {
      searchingNow.current = false
      setSearching(false)
    }
  }

  function submit(e) {
    e.preventDefault()
    setSaved(null)
    const problem = searchProblem(form)
    if (problem) {
      setFormProblem(problem)
      return
    }
    if (searchIsEmpty(form)) {
      setFormProblem('Choose at least one thing to search for, such as a country or a job title.')
      return
    }
    setFormProblem(null)
    run(searchFilters(form), 1, SEARCH_PAGE_SIZE, true)
  }

  function rerun(search) {
    const next = formFromFilters(search.filters)
    setForm(next)
    setSaved(null)
    setFormProblem(null)
    run(searchFilters(next), 1, SEARCH_PAGE_SIZE, true)
  }

  const results = shown?.result.results ?? []

  const country = shown?.result.country || null
  // The results saved now say so, with a link: the saved ones' Apollo id is their `source_ref`.
  const markSaved = (ids) =>
    setShown((s) => ({ ...s, result: { ...s.result, results: s.result.results.map((r) => (ids.has(r.apollo_id) ? { ...r, prospect_id: ids.get(r.apollo_id) } : r)) } }))

  async function saveThisSearch(e) {
    e.preventDefault()
    if (savingSearch) return
    const problem = searchProblem(form)
    if (problem) {
      setSearchError(null)
      setSearchNote(null)
      setFormProblem(problem)
      return
    }
    setSavingSearch(true)
    setSearchError(null)
    setSearchNote(null)
    try {
      await prospectsApi.saveSearch(orgId, { name: searchName.trim(), source: 'apollo', filters: searchFilters(form) })
      setSearchNote(`Saved as “${searchName.trim()}”.`)
      setSearchName('')
      invalidate(['prospect-searches', orgId])
    } catch (err) {
      setSearchError(err)
    } finally {
      setSavingSearch(false)
    }
  }

  async function removeSearch(search) {
    setSearchError(null)
    setRemoving(search.id)
    try {
      await prospectsApi.removeSearch(orgId, search.id)
      invalidate(['prospect-searches', orgId])
    } catch (err) {
      setSearchError(err)
    } finally {
      setRemoving(null)
    }
  }

  const total = shown ? Math.min(shown.result.total_entries, MAX_PAGES * shown.perPage) : null
  const warning = searchWarning(form)
  const websiteProblem = searchProblem(form)

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Find people</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Search Apollo for people at businesses you’d like to sell to. Searching is free and shows no email or phone: you only pay when you reveal a contact on a saved prospect.
          </p>
        </div>
        <div className="row-actions">
          <Link className="btn secondary" to="/prospects">← Back to prospects</Link>
        </div>
      </div>

      {!apolloConfigured && (
        <div className="alert warning" role="status">
          Apollo isn’t set up for this company yet, so searching is switched off. <KeyHint />
        </div>
      )}

      <form className="panel" onSubmit={submit} aria-label="Search for people">
        <div className="grid-2">
          <div className="field">
            <label htmlFor="fp-country">Country</label>
            <select id="fp-country" value={form.country} onChange={(e) => set('country', e.target.value)}>
              <option value="">Any country</option>
              {COUNTRY_CODES.map((code) => (
                <option key={code} value={code}>{countryName(code)}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="fp-cities">City or state</label>
            <input id="fp-cities" value={form.cities} onChange={(e) => set('cities', e.target.value)} placeholder="Pune, Mumbai" />
            <div className="muted small">Separate several with commas.</div>
          </div>
          <div className="field">
            <label htmlFor="fp-titles">Job titles</label>
            <input id="fp-titles" value={form.titles} onChange={(e) => set('titles', e.target.value)} placeholder="Founder, Marketing head" />
          </div>
          <div className="field">
            <label htmlFor="fp-websites">Company website</label>
            <input id="fp-websites" value={form.websites} aria-invalid={Boolean(formProblem && websiteProblem)} aria-describedby="fp-websites-help" onChange={(e) => set('websites', e.target.value)} placeholder="acme.com" />
            {formProblem && websiteProblem ? (
              <div id="fp-websites-help" className="field-error">{websiteProblem}</div>
            ) : (
              <div id="fp-websites-help" className="muted small">To find people at one company.</div>
            )}
          </div>
          <div className="field" style={{ gridColumn: '1 / -1' }}>
            <label htmlFor="fp-keywords">Keywords</label>
            <input id="fp-keywords" value={form.keywords} onChange={(e) => set('keywords', e.target.value)} placeholder="solar, restaurant" />
          </div>
        </div>
        <div style={{ display: 'grid', gap: 16, marginTop: 8 }}>
          <CheckGroup legend="Level" options={SENIORITIES} value={form.seniorities} onChange={(v) => set('seniorities', v)} />
          <CheckGroup legend="Company size (employees)" options={SIZE_RANGES} value={form.sizes} onChange={(v) => set('sizes', v)} />
        </div>
        {warning && <div className="alert warning" role="status" style={{ marginTop: 16, marginBottom: 0 }}>{warning}</div>}
        {formProblem && !websiteProblem && <div className="alert error" role="alert" style={{ marginTop: 16, marginBottom: 0 }}>{formProblem}</div>}
        <div className="row-actions" style={{ marginTop: 16 }}>
          <button className="btn" type="submit" disabled={searching || saving || !apolloConfigured} aria-busy={searching}>
            {searching ? 'Searching…' : 'Search'}
          </button>
          <button type="button" className="btn secondary" disabled={searching || saving} onClick={() => { setForm(EMPTY_SEARCH); setFormProblem(null) }}>
            Clear
          </button>
        </div>
      </form>

      <ErrorBanner error={error} message={prospectErrorMessage(error)} />

      <SaveMessages picks={picks} />
      {shown && (
        <div className="panel" style={{ padding: 0, overflowX: 'auto' }} aria-busy={searching}>
          <div className="section-head" style={{ padding: '16px 18px 0' }}>
            <div>
              <h2 style={{ fontSize: 17 }}>
                {shown.result.total_entries === 0 ? 'No people found' : `${shown.result.total_entries.toLocaleString('en-IN')} people found`}
              </h2>
              <p className="muted small" style={{ margin: '4px 0 0' }}>
                {shown.result.country ? `Searched in ${countryName(shown.result.country)}. ` : 'Searched in any country. '}
                Names are partly hidden and contacts aren’t shown: save the ones you want, then reveal their contact from the prospect.
              </p>
            </div>
          </div>
          {results.length > 0 && <PeopleTable rows={results} picks={picks} disabled={searching} country={country} />}
          <div style={{ padding: '0 18px 16px' }}>
            <Pager
              page={shown.page}
              pageSize={shown.perPage}
              total={total}
              disabled={searching || saving}
              onPage={(n) => run(shown.filters, n, shown.perPage)}
              onPageSize={(size) => run(shown.filters, 1, size)}
            />
          </div>
        </div>
      )}

      <PickBar picks={picks} disabled={searching} onSave={() => picks.save(markSaved)} />

      <div className="panel">
        <div className="section-head">
          <div>
            <h2 style={{ fontSize: 17 }}>Saved searches</h2>
            <p className="muted small" style={{ margin: '4px 0 0' }}>Keep the search above to run it again later.</p>
          </div>
        </div>
        <form className="toolbar" onSubmit={saveThisSearch}>
          <label htmlFor="fp-search-name" className="muted small">Name this search</label>
          <input id="fp-search-name" required maxLength={255} value={searchName} onChange={(e) => setSearchName(e.target.value)} placeholder="Pune founders" />
          <button className="btn secondary" type="submit" disabled={savingSearch || !searchName.trim() || searchIsEmpty(form)} aria-busy={savingSearch}>
            Save search
          </button>
        </form>
        <ErrorBanner error={searchError || savedsError} onRetry={searchError ? undefined : reloadSaveds} message={prospectErrorMessage(searchError || savedsError)} />
        {searchNote && <p className="muted small" role="status">{searchNote}</p>}
        {saveds.length === 0 ? (
          <p className="muted small" style={{ marginBottom: 0 }}>No saved searches yet.</p>
        ) : (
          <ul className="matches-list">
            {saveds.map((s) => (
              <li key={s.id} className="row-actions" style={{ justifyContent: 'space-between' }}>
                <span style={{ fontWeight: 600 }}>{s.name}</span>
                <span className="row-actions">
                  <button type="button" className="btn secondary small-btn" disabled={searching || saving || !apolloConfigured} onClick={() => rerun(s)}>Run again</button>
                  <button type="button" className="btn secondary small-btn" disabled={removing === s.id} aria-busy={removing === s.id} onClick={() => removeSearch(s)}>
                    Remove
                  </button>
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  )
}
