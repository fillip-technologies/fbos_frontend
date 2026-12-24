import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import '@/features/prospects/prospects.css'
import { prospectsApi } from '@/features/prospects/api.js'
import {
  RUN_SOURCES,
  RUN_STATUS_TONE,
  RUN_STATUS_WORDS,
  moreToFetch,
  runCountries,
  runCountry,
  runFiltersFromSearch,
  runFiltersToSearch,
  runIsRunning,
  runParams,
  runReasonWords,
  runTrigger,
  sourceLabel,
  startRunError,
  ONLY_COUNTRY,
  SOURCE_ORDER,
} from '@/features/prospects/company.js'
import { countryName, prospectCaps, prospectErrorMessage, utcDate, count, COUNTRY_CODES } from '@/features/prospects/rules.js'
import KeyHint from '@/features/prospects/components/KeyHint.jsx'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import Pager from '@/shared/components/Pager.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDate, formatDateTime } from '@/shared/utils/format.js'

// How often the list refreshes, quietly, while a run is going.
const REFRESH_MS = 5000

function RunNow({ orgId, sources, onStarted }) {
  const [source, setSource] = useState('')
  const [country, setCountry] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const lock = useRef(false)
  const fixed = ONLY_COUNTRY[source]
  const chosen = fixed || country
  const setting = sources?.find((s) => s.source === source)
  const notSetUp = setting && setting.configured === false

  async function start(e) {
    e.preventDefault()
    if (lock.current || !source || !chosen) return
    lock.current = true
    setBusy(true)
    setError(null)
    try {
      const run = await prospectsApi.startRun(orgId, { source, country: chosen })
      onStarted(run)
    } catch (err) {
      setError(err)
      // Someone else's run is going, or it was just finished: show what is there now.
      if (err?.code === 'RUN_ALREADY_RUNNING') onStarted(null)
    } finally {
      lock.current = false
      setBusy(false)
    }
  }

  return (
    <form className="panel" onSubmit={start} aria-label="Run now">
      <h2 style={{ fontSize: 17 }}>Run now</h2>
      <p className="muted small" style={{ margin: '4px 0 12px' }}>
        Fetch new companies from a register now, without waiting for tomorrow. It carries on from where the last run stopped.
      </p>
      <ErrorBanner error={error} message={startRunError(error) || prospectErrorMessage(error)} />
      <div className="toolbar">
        <div className="field" style={{ margin: 0 }}>
          <label htmlFor="rn-source">Register</label>
          <select id="rn-source" value={source} onChange={(e) => { setSource(e.target.value); setCountry('') }}>
            <option value="">— Choose —</option>
            {RUN_SOURCES.map((s) => <option key={s} value={s}>{sourceLabel(s)}</option>)}
          </select>
        </div>
        <div className="field" style={{ margin: 0 }}>
          <label htmlFor="rn-country">Country</label>
          <select id="rn-country" value={chosen} disabled={!source || Boolean(fixed)} onChange={(e) => setCountry(e.target.value)}>
            <option value="">— Choose —</option>
            {runCountries(source).map((c) => <option key={c} value={c}>{countryName(c)}</option>)}
          </select>
        </div>
        <button className="btn" type="submit" disabled={busy || !source || !chosen || notSetUp} aria-busy={busy} style={{ alignSelf: 'end' }}>
          {busy ? 'Starting…' : 'Run now'}
        </button>
      </div>
      {notSetUp && <p className="muted small" style={{ margin: 0 }}>This register’s key isn’t added yet, so it can’t run. <KeyHint /></p>}
    </form>
  )
}

export default function ProspectRuns() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const caps = prospectCaps(user)
  const location = useLocation()
  const navigate = useNavigate()
  const parsed = runFiltersFromSearch(location.search)
  const filters = { source: parsed.source, country: parsed.country, status: parsed.status }
  const page = parsed.page
  const go = (next, nextPage = 1) => navigate(`/prospects/runs${runFiltersToSearch(next, nextPage)}`, { replace: true })

  const { data, error, loading, fetching, reload, setData } = useQuery(
    ['prospect-runs', orgId, filters.source, filters.country, filters.status, page],
    ({ signal }) => prospectsApi.runs(orgId, runParams(filters, page), { signal }),
    { enabled: Boolean(orgId), keepPrevious: true, staleTime: 0 },
  )
  const { data: sources } = useQuery(['prospect-sources', orgId], ({ signal }) => prospectsApi.sources(orgId, { signal }), { enabled: Boolean(orgId) && caps.manage })
  const runs = data?.data ?? []
  const total = data?.page?.total ?? 0
  const anyRunning = runs.some(runIsRunning)

  // While a run is going the list is refreshed by itself, quietly; it stops when none is running or the page closes.
  useEffect(() => {
    if (!anyRunning) return undefined
    const controller = new AbortController()
    const timer = setInterval(async () => {
      try {
        const next = await prospectsApi.runs(orgId, runParams(filters, page), { signal: controller.signal, background: true })
        setData(next)
        // A run that has just ended may have added prospects: the list and the results must not stay stale.
        if (!(next?.data ?? []).some(runIsRunning)) {
          invalidate(['prospects', orgId])
          invalidate(['prospect-results', orgId])
        }
      } catch {
        /* a missed refresh is fine: the next one tries again, and the list stays as it was */
      }
    }, REFRESH_MS)
    return () => {
      clearInterval(timer)
      controller.abort()
    }
    // The effect restarts when the filters or page change, so the timer always asks for what is shown.
  }, [anyRunning, orgId, filters.source, filters.country, filters.status, page, setData])

  const setFilter = (key, value) => go({ ...filters, [key]: value })
  const countries = [...new Set([...COUNTRY_CODES, 'ZZ', ...(filters.country ? [filters.country] : [])])]

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Runs</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Each time new companies were fetched from a register, and what came of it.
          </p>
        </div>
        <div className="row-actions">
          <Link className="btn secondary" to="/prospects/results">Results</Link>
          <Link className="btn secondary" to="/prospects">← Back to prospects</Link>
        </div>
      </div>

      {caps.manage && (
        <RunNow
          orgId={orgId}
          sources={sources}
          onStarted={() => {
            invalidate(['prospect-runs', orgId])
            go(NO_FILTERS)
          }}
        />
      )}

      <div className="toolbar" style={{ marginTop: 16 }}>
        <select aria-label="Source" value={filters.source} onChange={(e) => setFilter('source', e.target.value)}>
          <option value="">Any source</option>
          {SOURCE_ORDER.filter((s) => s !== 'apollo').map((s) => <option key={s} value={s}>{sourceLabel(s)}</option>)}
        </select>
        <select aria-label="Country" value={filters.country} onChange={(e) => setFilter('country', e.target.value)}>
          <option value="">Any country</option>
          {countries.map((c) => <option key={c} value={c}>{runCountry(c)}</option>)}
        </select>
        <select aria-label="Status" value={filters.status} onChange={(e) => setFilter('status', e.target.value)}>
          <option value="">Any status</option>
          {Object.entries(RUN_STATUS_WORDS).map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        {(filters.source || filters.country || filters.status) && <button type="button" className="btn secondary" onClick={() => go(NO_FILTERS)}>Clear filters</button>}
        {anyRunning && <span className="muted small" role="status">A run is going. This list refreshes by itself.</span>}
      </div>

      <ErrorBanner error={error} onRetry={reload} message={prospectErrorMessage(error)} />
      <div className="panel" style={{ padding: 0, overflowX: 'auto' }} aria-busy={fetching}>
        {loading ? (
          <div style={{ padding: 16 }}><PanelSkeleton lines={4} /></div>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Source</th>
                <th>Country</th>
                <th>How</th>
                <th>Status</th>
                <th className="num">Found</th>
                <th className="num">New</th>
                <th className="num">Already known</th>
                <th className="num">Filtered out</th>
              </tr>
            </thead>
            <tbody>
              {runs.length === 0 ? (
                <tr>
                  <td colSpan={9} className="center-note">
                    {error ? 'The runs couldn’t be loaded.' : filters.source || filters.country || filters.status ? 'No runs match these filters.' : 'No runs yet. Turn a source on under Prospecting setup, or run one now.'}
                  </td>
                </tr>
              ) : (
                runs.map((r) => {
                  const words = runReasonWords(r)
                  const more = moreToFetch(r)
                  return (
                    <tr key={r.id}>
                      <td>
                        <span style={{ whiteSpace: 'nowrap' }}>{formatDateTime(utcDate(r.started_at))}</span>
                        <div className="muted small" style={{ minWidth: 150 }}>
                          Dates asked for: <span style={{ whiteSpace: 'nowrap' }}>{formatDate(r.window_from)}</span> to <span style={{ whiteSpace: 'nowrap' }}>{formatDate(r.window_to)}</span>
                        </div>
                      </td>
                      <td>{sourceLabel(r.source)}</td>
                      <td>{runCountry(r.country)}</td>
                      <td>{runTrigger(r)}</td>
                      <td>
                        <StatusBadge status={RUN_STATUS_TONE[r.status] || 'draft'} label={RUN_STATUS_WORDS[r.status] || 'Unknown'} />
                        {words && <div className="muted small" style={{ maxWidth: 260 }}>{words}</div>}
                        {more && <div className="small" style={{ maxWidth: 260 }}>{more}</div>}
                      </td>
                      <td className="num">{count(r.found)}</td>
                      <td className="num">{count(r.created)}</td>
                      <td className="num">{count(r.already_known)}</td>
                      <td className="num">{count(r.filtered_out)}</td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        )}
      </div>
      <Pager page={page} pageSize={25} total={total} disabled={loading || fetching} onPage={(n) => go(filters, n)} />
    </div>
  )
}

const NO_FILTERS = { source: '', country: '', status: '' }
