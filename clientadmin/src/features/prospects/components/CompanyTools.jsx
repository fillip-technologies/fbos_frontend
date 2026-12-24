import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import '@/features/prospects/prospects.css'
import { prospectsApi } from '@/features/prospects/api.js'
import { PeopleTable, PickBar, SaveMessages, usePeoplePicks } from '@/features/prospects/components/PeoplePicks.jsx'
import KeyHint from '@/features/prospects/components/KeyHint.jsx'
import SpendDialog from '@/features/prospects/components/SpendDialog.jsx'
import { WebsiteLink } from '@/features/prospects/components/ProspectBits.jsx'
import { companySite, peopleSearchBody, typedDomain, websiteOutcome } from '@/features/prospects/company.js'
import { SENIORITIES, countryName, prospectErrorMessage, prospectTitle } from '@/features/prospects/rules.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import Pager from '@/shared/components/Pager.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'

// "Check website": reads the company's own website for an email and phone (free; it can take about 20 seconds).
function CheckWebsite({ orgId, prospect, canWork, onChanged }) {
  const site = companySite(prospect)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [outcome, setOutcome] = useState(null)
  const [settingCountry, setSettingCountry] = useState(false)
  const [refreshed, setRefreshed] = useState(false)
  const lock = useRef(false)

  async function check() {
    if (lock.current) return
    lock.current = true
    setBusy(true)
    setError(null)
    setOutcome(null)
    try {
      const result = await prospectsApi.websiteCheck(orgId, prospect.id)
      onChanged(result.prospect)
      setOutcome(websiteOutcome(result))
    } catch (err) {
      setError(err)
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  // The country decides who may be contacted, so it is set only when the person says so, through the usual edit.
  async function setCountry(code) {
    if (settingCountry) return
    setSettingCountry(true)
    setError(null)
    setRefreshed(false)
    try {
      const next = await prospectsApi.update(orgId, prospect.id, prospect.version, { country: code })
      onChanged(next)
      setOutcome((o) => ({ ...(o || {}), suggestCountry: null, countrySet: code }))
    } catch (err) {
      setError(err)
      // Someone changed the prospect meanwhile: show what is there now, so pressing again works.
      if (err?.code === 'VERSION_CONFLICT') {
        try {
          onChanged(await prospectsApi.get(orgId, prospect.id))
          setRefreshed(true)
        } catch { /* the error above stays */ }
      }
    } finally {
      setSettingCountry(false)
    }
  }

  const why = !canWork ? 'Someone else handles this prospect.' : !site ? 'Add a website first: use Edit details.' : null
  return (
    <div className="inline-panel">
      <h3>Website</h3>
      <p className="muted small" style={{ margin: '0 0 8px' }}>
        Reads the company’s own website for an email and a phone number to fill in. It is free, and can take about 20 seconds.
      </p>
      <ErrorBanner error={error} message={refreshed ? 'Someone changed this prospect while you were looking. It is shown as it is now: press the button again if you still want this.' : prospectErrorMessage(error)} />
      {outcome?.text && <div className={`alert ${outcome.tone === 'success' ? 'success' : outcome.tone === 'info' ? 'info' : 'warning'}`} role="status">{outcome.text}</div>}
      {outcome?.suggestCountry && !prospect.country && (
        <div className="alert info" role="status">
          The website looks like it is in {countryName(outcome.suggestCountry)}. The country decides who may be contacted, so it is not set by itself.{' '}
          <button type="button" className="btn secondary small-btn" disabled={settingCountry || !canWork} aria-busy={settingCountry} onClick={() => setCountry(outcome.suggestCountry)}>
            Set the country to {countryName(outcome.suggestCountry)}
          </button>
        </div>
      )}
      {outcome?.countrySet && (
        <div className="alert success" role="status">
          The country is now {countryName(outcome.countrySet)}. If an earlier check left something out because of the country, check again.
        </div>
      )}
      <div className="row-actions">
        <button type="button" className="btn secondary" disabled={busy || Boolean(why)} aria-busy={busy} onClick={check}>
          {busy ? 'Reading the website…' : outcome ? 'Check website again' : 'Check website'}
        </button>
        {site && <span className="muted small"><WebsiteLink value={site} /></span>}
        {busy && <span className="muted small" role="status">This can take about 20 seconds.</span>}
        {why && <span className="muted small">{why}</span>}
      </div>
    </div>
  )
}

// "Find people here": Apollo's free search for the people at the company's website. Without one, type it, or ask
// Apollo for companies of that name (1 credit) and pick the right one: it is never picked for the person.
function FindPeopleHere({ orgId, prospect, canWork, canSpend, apolloConfigured, onSaved }) {
  const site = companySite(prospect)
  const known = typedDomain(site)
  const [titles, setTitles] = useState('')
  const [levels, setLevels] = useState([])
  const [typed, setTyped] = useState('')
  const [typedProblem, setTypedProblem] = useState(null)
  const [shown, setShown] = useState(null) // { domain, page, perPage, result }
  const [companies, setCompanies] = useState(null) // { page, result }
  const [chosen, setChosen] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [asking, setAsking] = useState(false)
  const lock = useRef(false)
  const picks = usePeoplePicks({ orgId, parentProspectId: prospect.id, busy })
  const country = prospect.country || null

  async function searchPeople(domain, page = 1, perPage = 25) {
    if (lock.current || picks.saving) return
    lock.current = true
    setBusy(true)
    setError(null)
    try {
      const result = await prospectsApi.peopleSearch(orgId, prospect.id, peopleSearchBody({ titles, seniorities: levels, domain: domain || '', page, perPage }))
      setShown({ domain: result.domain || domain || known, page, perPage, result })
      if (page === 1) picks.clear()
    } catch (err) {
      setError(err)
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  function searchTyped(e) {
    e.preventDefault()
    const domain = typedDomain(typed)
    if (!domain) {
      setTypedProblem(typed.trim() ? `“${typed.trim()}” isn’t a website. Use one like acme.com.` : 'Type the company’s website, like acme.com.')
      return
    }
    setTypedProblem(null)
    searchPeople(domain)
  }

  // The paid step: candidates only, never picked for the person.
  async function searchByName() {
    const result = await prospectsApi.peopleSearch(orgId, prospect.id, peopleSearchBody({ byName: true, page: 1, perPage: 25 }))
    return result
  }

  const markSaved = (ids, { created }) => {
    setShown((s) => s && { ...s, result: { ...s.result, people: s.result.people.map((r) => (ids.has(r.apollo_id) ? { ...r, prospect_id: ids.get(r.apollo_id) } : r)) } })
    onSaved(created)
  }

  const off = !canWork || !apolloConfigured
  const people = shown?.result.people ?? []
  const domainToSearch = known || ''

  return (
    <div className="inline-panel">
      <h3>Find people here</h3>
      <p className="muted small" style={{ margin: '0 0 8px' }}>
        Search Apollo for the people who work at this company. Searching is free and shows no email or phone: you only pay when you reveal a contact on a saved person.
      </p>
      {!apolloConfigured && <div className="alert warning">Apollo isn’t set up for this company yet, so searching is switched off. <KeyHint /></div>}
      {!canWork && <div className="alert info">Someone else handles this prospect, so only they or a sales manager can search from it.</div>}
      <ErrorBanner error={error} message={prospectErrorMessage(error)} />
      <div className="grid-2">
        <div className="field">
          <label htmlFor="fh-titles">Job titles</label>
          <input id="fh-titles" value={titles} onChange={(e) => setTitles(e.target.value)} placeholder="Founder, Marketing head" />
        </div>
        <fieldset className="field" style={{ border: 0, padding: 0, margin: 0, minWidth: 0 }}>
          <legend style={{ padding: 0, marginBottom: 4, fontWeight: 600, fontSize: 13 }}>Level</legend>
          <div className="check-grid">
            {SENIORITIES.map(([key, label]) => (
              <label key={key}>
                <input type="checkbox" checked={levels.includes(key)} onChange={() => setLevels((l) => (l.includes(key) ? l.filter((x) => x !== key) : [...l, key]))} />
                {label}
              </label>
            ))}
          </div>
        </fieldset>
      </div>

      {domainToSearch ? (
        <div className="row-actions" style={{ marginTop: 12 }}>
          <button type="button" className="btn" disabled={busy || off || picks.saving} aria-busy={busy} onClick={() => searchPeople(domainToSearch)}>
            {busy ? 'Searching…' : `Find people at ${domainToSearch}`}
          </button>
        </div>
      ) : (
        <div style={{ marginTop: 12 }}>
          <p className="muted small" style={{ margin: '0 0 8px' }}>This company has no website we can search by. Type its website, or ask Apollo for companies with this name.</p>
          <form className="field" onSubmit={searchTyped}>
            <label htmlFor="fh-site">Company website</label>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <input id="fh-site" style={{ flex: '1 1 220px' }} value={typed} aria-invalid={Boolean(typedProblem)} onChange={(e) => { setTyped(e.target.value); setTypedProblem(null) }} placeholder="acme.com" />
              <button type="submit" className="btn" disabled={busy || off || picks.saving} aria-busy={busy}>{busy ? 'Searching…' : 'Find people'}</button>
            </div>
            {typedProblem && <div className="field-error">{typedProblem}</div>}
          </form>
          <div className="row-actions" style={{ marginTop: 8 }}>
            <button type="button" className="btn secondary" disabled={busy || off || !canSpend} title={!canSpend ? 'You may not spend Apollo credits.' : undefined} onClick={() => setAsking(true)}>
              Search Apollo for “{prospectTitle(prospect)}” (1 credit)
            </button>
            {!canSpend && <span className="muted small">You may not spend Apollo credits.</span>}
          </div>
          {companies && (
            <fieldset className="field" style={{ border: 0, padding: 0, margin: '12px 0 0', minWidth: 0 }}>
              <legend style={{ padding: 0, marginBottom: 6, fontWeight: 600, fontSize: 13 }}>
                {companies.result.companies.length === 0 ? 'Apollo knows no company with this name' : 'Which of these is the company? Nothing is picked for you.'}
              </legend>
              <ul className="matches-list">
                {companies.result.companies.map((c) => (
                  <li key={c.apollo_organization_id}>
                    <label className="candidate-row">
                      <input type="radio" name="fh-company" disabled={!c.primary_domain} checked={chosen === c.apollo_organization_id} onChange={() => setChosen(c.apollo_organization_id)} />
                      <span>
                        <strong>{c.name}</strong>
                        <span className="muted small"> · {c.primary_domain || 'no website known'}</span>
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
              {companies.result.companies.length > 0 && (
                <div className="row-actions">
                  <button
                    type="button"
                    className="btn"
                    disabled={busy || !chosen}
                    onClick={() => searchPeople(companies.result.companies.find((c) => c.apollo_organization_id === chosen)?.primary_domain)}
                  >
                    Find people at the chosen company
                  </button>
                  <span className="muted small">This search is free.</span>
                </div>
              )}
            </fieldset>
          )}
        </div>
      )}

      <SaveMessages picks={picks} />
      {shown && (
        <div style={{ marginTop: 16, overflowX: 'auto' }} aria-busy={busy}>
          <h4 style={{ margin: '0 0 4px', fontSize: 15 }}>
            {shown.result.total_entries === 0 ? 'No people found' : `${shown.result.total_entries.toLocaleString('en-IN')} people found at ${shown.domain}`}
          </h4>
          {people.length > 0 && (
            <>
              <p className="muted small" style={{ margin: '0 0 8px' }}>
                Names are partly hidden and contacts aren’t shown. People you save are linked to this company{country ? ` and take its country (${countryName(country)})` : ', and have an unknown country (blocked) until it is set'}.
              </p>
              <PeopleTable rows={people} picks={picks} disabled={busy} country={country} />
              <Pager page={shown.page} pageSize={shown.perPage} total={Math.min(shown.result.total_entries, 500 * shown.perPage)} disabled={busy || picks.saving} onPage={(n) => searchPeople(shown.domain, n, shown.perPage)} onPageSize={(size) => searchPeople(shown.domain, 1, size)} />
            </>
          )}
        </div>
      )}
      <PickBar picks={picks} disabled={busy} onSave={() => picks.save(markSaved)} />

      {asking && (
        <SpendDialog
          title="Search Apollo for the company"
          kind="company"
          intro={`Ask Apollo for companies named “${prospectTitle(prospect)}”. You then pick the right one; nothing is picked for you.`}
          confirmLabel="Search for the company (1 credit)"
          run={searchByName}
          onDone={(result) => {
            setAsking(false)
            setCompanies({ result })
            setChosen('')
            invalidate(['prospect-credits', orgId])
          }}
          onClose={(unknown) => {
            setAsking(false)
            if (unknown) invalidate(['prospect-credits', orgId])
          }}
        />
      )}
    </div>
  )
}

const PEOPLE_PAGE = 25

// The people saved from this company, read from the server so they are still there after a reload.
function PeopleAtCompany({ orgId, prospect }) {
  const [page, setPage] = useState(1)
  const { data, error, loading, fetching, reload } = useQuery(
    ['prospects', orgId, 'people-at', prospect.id, page],
    ({ signal }) => prospectsApi.list(orgId, { parent_prospect_id: prospect.id, page, limit: PEOPLE_PAGE }, { signal }),
    { enabled: Boolean(orgId), keepPrevious: true },
  )
  const rows = data?.data ?? []
  const total = data?.page?.total ?? rows.length
  if (!loading && !error && rows.length === 0 && page === 1) return null
  return (
    <div className="inline-panel" aria-busy={fetching}>
      <h3>People at this company</h3>
      <ErrorBanner error={error} onRetry={reload} message={prospectErrorMessage(error)} />
      {total > PEOPLE_PAGE && <p className="muted small" style={{ margin: '0 0 8px' }}>{total.toLocaleString('en-IN')} people in all.</p>}
      {loading ? (
        <PanelSkeleton lines={2} />
      ) : (
        <ul className="matches-list">
          {rows.map((p) => (
            <li key={p.id}>
              <Link to={`/prospects/${p.id}`}>{p.contact_name || prospectTitle(p)}</Link>
              {p.contact_title ? <span className="muted small"> · {p.contact_title}</span> : null}
              {p.country ? <span className="muted small"> · {countryName(p.country)}</span> : null}
            </li>
          ))}
        </ul>
      )}
      {total > PEOPLE_PAGE && <Pager page={page} pageSize={PEOPLE_PAGE} total={total} disabled={loading || fetching} onPage={setPage} />}
    </div>
  )
}

// The two tools on a company or website prospect (for people who may write), and the people saved from it (for everyone who may read).
export default function CompanyTools({ orgId, prospect, canWork, caps, apolloConfigured, onChanged }) {
  return (
    <div style={{ display: 'grid', gap: 16, marginTop: 16 }}>
      {caps.write && <CheckWebsite orgId={orgId} prospect={prospect} canWork={canWork} onChanged={onChanged} />}
      {caps.write && (
        <FindPeopleHere orgId={orgId} prospect={prospect} canWork={canWork} canSpend={caps.spend} apolloConfigured={apolloConfigured} onSaved={() => invalidate(['prospects', orgId])} />
      )}
      <PeopleAtCompany orgId={orgId} prospect={prospect} />
    </div>
  )
}
