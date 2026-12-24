import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import '@/features/prospects/prospects.css'
import { prospectsApi } from '@/features/prospects/api.js'
import {
  COUNTRY_CODES,
  NO_FILTERS,
  PAGE_SIZES,
  PROSPECT_SOURCES,
  STATUS_LABELS,
  bulkFailures,
  bulkSelectable,
  countryName,
  filtersFromSearch,
  filtersToSearch,
  hasFilters,
  listParams,
  placeLine,
  prospectCaps,
  prospectErrorMessage,
  prospectTitle,
  utcDate,
} from '@/features/prospects/rules.js'
import { CountryCell, DoNotContactNote, EmailLink, PhoneLink, ProspectStatus } from '@/features/prospects/components/ProspectBits.jsx'
import useLeadPeople from '@/features/sales/useLeadPeople.js'
import { leadSourceLabel } from '@/features/sales/utils.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import FirstSteps from '@/features/prospects/components/FirstSteps.jsx'
import Pager from '@/shared/components/Pager.jsx'
import SearchBox from '@/shared/components/SearchBox.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import { formatDate } from '@/shared/utils/format.js'

// The most prospects one shortlist or reject takes (the API's limit).
const MAX_BULK = 100

export default function Prospects() {
  const navigate = useNavigate()
  const { user: me } = useAuth()
  const { orgId } = useActiveOrg()
  const caps = prospectCaps(me)
  const { people, personName } = useLeadPeople(orgId)
  const [searchParams, setSearchParams] = useSearchParams()
  const { filters, page, size } = useMemo(() => filtersFromSearch(searchParams), [searchParams])

  // Ticked prospects (id -> the row as it was ticked), kept across pages and filters until changed or cleared.
  const [selected, setSelected] = useState(() => new Map())
  const [rejecting, setRejecting] = useState(false)
  const [reason, setReason] = useState('')
  const [changing, setChanging] = useState(false)
  const [changeError, setChangeError] = useState(null)
  const [failures, setFailures] = useState([])
  const [note, setNote] = useState(null)

  const params = listParams(filters, page, size)
  const { data, error, loading, refreshing, reload } = useQuery(
    ['prospects', orgId, params],
    ({ signal }) => prospectsApi.list(orgId, params, { signal }),
    { enabled: Boolean(orgId), keepPrevious: true },
  )
  const rows = data?.data ?? []
  const total = data?.page?.total ?? null

  const go = (nextFilters, nextPage = 1, nextSize = size) => setSearchParams(filtersToSearch(nextFilters, nextPage, nextSize), { replace: true })
  const setFilter = (key, value) => go({ ...filters, [key]: value })

  // The last page can empty (a filter, a shortlist): step back to the last page with rows.
  useEffect(() => {
    if (total != null && page > 1 && (page - 1) * size >= total) go(filters, Math.max(1, Math.ceil(total / size)))
  }, [total, page, size])

  const selectableOnPage = rows.filter((p) => bulkSelectable(p, caps))
  const allOnPageTicked = selectableOnPage.length > 0 && selectableOnPage.every((p) => selected.has(p.id))

  function toggle(p) {
    setSelected((prev) => {
      const next = new Map(prev)
      if (next.has(p.id)) next.delete(p.id)
      else next.set(p.id, p)
      return next
    })
  }

  function togglePage() {
    setSelected((prev) => {
      const next = new Map(prev)
      selectableOnPage.forEach((p) => (allOnPageTicked ? next.delete(p.id) : next.set(p.id, p)))
      return next
    })
  }

  function clearSelection() {
    setSelected(new Map())
    setRejecting(false)
    setReason('')
    setChangeError(null)
    setFailures([])
  }

  async function change(status) {
    if (changing) return
    setChangeError(null)
    setFailures([])
    setNote(null)
    setChanging(true)
    const ticked = [...selected.values()]
    try {
      const { updated } = await prospectsApi.changeStatuses(orgId, ticked.map((p) => p.id), status, status === 'rejected' ? reason.trim() : null)
      const n = updated.length
      setNote(`${n} ${n === 1 ? 'prospect' : 'prospects'} ${status === 'rejected' ? 'rejected' : 'shortlisted'}.`)
      setSelected(new Map())
      setRejecting(false)
      setReason('')
    } catch (err) {
      setChangeError(err)
      const failed = bulkFailures(err, ticked)
      setFailures(failed)
      // Untick the ones that can't change, so trying again changes the rest.
      if (failed.length) {
        const refused = new Set(failed.map((f) => f.id))
        setSelected((prev) => new Map([...prev].filter(([id]) => !refused.has(id))))
      }
    } finally {
      invalidate(['prospects', orgId])
      invalidate(['prospect', orgId])
      setChanging(false)
    }
  }

  const colSpan = caps.write ? 8 : 7
  const filtered = hasFilters(filters)

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Prospects</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            New businesses to approach. Shortlist the good ones, find their contact, then add them as leads.
          </p>
        </div>
        <div className="row-actions">
          <Link className="btn secondary" to="/prospects/runs">Runs</Link>
          <Link className="btn secondary" to="/prospects/results">Results</Link>
          <Link className="btn secondary" to="/settings/prospecting">Prospecting setup</Link>
          {caps.write && <Link className="btn" to="/prospects/find">Find people</Link>}
        </div>
      </div>

      <FirstSteps />

      <div className="toolbar">
        <SearchBox value={filters.q} placeholder="Search company, person, email, website or city" onChange={(q) => setFilter('q', q)} />
        <select aria-label="Status" value={filters.status} onChange={(e) => setFilter('status', e.target.value)}>
          <option value="">All statuses</option>
          {Object.entries(STATUS_LABELS).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
        <select aria-label="Source" value={filters.source} onChange={(e) => setFilter('source', e.target.value)}>
          <option value="">Any source</option>
          {Object.keys(PROSPECT_SOURCES).map((value) => (
            <option key={value} value={value}>{leadSourceLabel(value)}</option>
          ))}
        </select>
        <select aria-label="Country" value={filters.country} onChange={(e) => setFilter('country', e.target.value)}>
          <option value="">Any country</option>
          <option value="unknown">Unknown</option>
          {COUNTRY_CODES.map((code) => (
            <option key={code} value={code}>{countryName(code)}</option>
          ))}
          {filters.country && filters.country !== 'unknown' && !COUNTRY_CODES.includes(filters.country) && (
            <option value={filters.country}>{countryName(filters.country)}</option>
          )}
        </select>
        <select aria-label="Handled by" value={filters.owner} onChange={(e) => setFilter('owner', e.target.value)}>
          <option value="">Anyone</option>
          {me?.id && <option value={me.id}>Me</option>}
          {people.filter((p) => p.id !== me?.id).map((p) => (
            <option key={p.id} value={p.id}>{p.name}</option>
          ))}
          {filters.owner && filters.owner !== me?.id && !people.some((p) => p.id === filters.owner) && (
            <option value={filters.owner}>{personName(filters.owner) || 'Someone'}</option>
          )}
        </select>
        <select aria-label="Contact details" value={filters.contact} onChange={(e) => setFilter('contact', e.target.value)}>
          <option value="">Any contact details</option>
          <option value="yes">Has an email or phone</option>
          <option value="no">No email or phone yet</option>
        </select>
        {filtered && (
          <button type="button" className="btn secondary small-btn" onClick={() => go(NO_FILTERS)}>
            Clear filters
          </button>
        )}
      </div>
      {filters.q && filters.q.length < 2 && <p className="muted small" role="status">Type at least 2 characters to search.</p>}

      {changeError && (
        <div className="alert error" role="alert">
          <div>{prospectErrorMessage(changeError) || 'That could not be done.'}</div>
          {failures.length > 0 && (
            <ul style={{ margin: '8px 0 0', paddingLeft: 18 }}>
              {failures.map((f) => (
                <li key={f.id}>{f.name}: {f.why}.</li>
              ))}
            </ul>
          )}
          {failures.length > 0 && <div className="small" style={{ marginTop: 8 }}>They were unticked. Press the button again to change the others.</div>}
        </div>
      )}
      <ErrorBanner error={error} onRetry={reload} message={prospectErrorMessage(error)} />
      <div className={`panel${refreshing ? ' is-refreshing' : ''}`} style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              {caps.write && (
                <th style={{ width: 36 }}>
                  <input
                    type="checkbox"
                    aria-label="Select the prospects on this page"
                    title="Prospects already added as leads, or handled by someone else, can’t be selected"
                    checked={allOnPageTicked}
                    disabled={selectableOnPage.length === 0}
                    onChange={togglePage}
                  />
                </th>
              )}
              <th>Prospect</th>
              <th>Place</th>
              <th>Source</th>
              <th>Contact</th>
              <th>Status</th>
              <th>Handled by</th>
              <th>Added</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <TableSkeleton cols={colSpan} />
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={colSpan} className="center-note">
                  {error
                    ? 'The list could not be loaded.'
                    : filtered
                      ? 'No prospects match these filters.'
                      : caps.write
                        ? 'No prospects yet. Use “Find people” to search Apollo and save the ones worth a look.'
                        : 'No prospects yet.'}
                </td>
              </tr>
            ) : (
              rows.map((p) => (
                <tr key={p.id} onClick={() => navigate(`/prospects/${p.id}`)}>
                  {caps.write && (
                    <td onClick={(e) => e.stopPropagation()}>
                      {bulkSelectable(p, caps) && (
                        <input type="checkbox" aria-label={`Select ${prospectTitle(p)}`} checked={selected.has(p.id)} onChange={() => toggle(p)} />
                      )}
                    </td>
                  )}
                  <td>
                    <Link to={`/prospects/${p.id}`} style={{ fontWeight: 600 }} onClick={(e) => e.stopPropagation()}>
                      {prospectTitle(p)}
                    </Link>
                    <div className="muted small">
                      {[p.contact_name, p.contact_title].filter(Boolean).join(', ') || (p.kind === 'company' ? 'Company' : p.kind === 'domain' ? 'Website' : '')}
                    </div>
                    <DoNotContactNote prospect={p} />
                  </td>
                  <td>
                    <CountryCell prospect={p} />
                    {placeLine({ city: p.city, region: p.region }) && <div className="muted small">{placeLine({ city: p.city, region: p.region })}</div>}
                  </td>
                  <td>{leadSourceLabel(p.source)}</td>
                  <td onClick={(e) => e.stopPropagation()}>
                    {p.contact_email || p.contact_phone ? (
                      <>
                        {p.contact_email && <div><EmailLink value={p.contact_email} /></div>}
                        {p.contact_phone && <div><PhoneLink value={p.contact_phone} /></div>}
                      </>
                    ) : (
                      <span className="muted">—</span>
                    )}
                  </td>
                  <td><ProspectStatus status={p.status} /></td>
                  <td>{p.owner_user_id ? personName(p.owner_user_id) || <span className="muted">Someone</span> : <span className="muted">Nobody</span>}</td>
                  <td className="muted small">{formatDate(utcDate(p.created_at))}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {caps.write && selected.size > 0 && (
        <form
          className="bulk-bar"
          aria-label="Change the selected prospects"
          onSubmit={(e) => {
            e.preventDefault()
            if (rejecting) change('rejected')
          }}
        >
          <div className="toolbar" style={{ marginBottom: 0 }}>
            <strong>{selected.size} selected</strong>
            {selected.size > MAX_BULK && <span className="overdue small">At most {MAX_BULK} at a time: untick some.</span>}
            {rejecting ? (
              <>
                <label htmlFor="bulk-reason" className="muted small">Reason for all of them</label>
                <input
                  id="bulk-reason"
                  required
                  autoFocus
                  maxLength={512}
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  placeholder="For example: not our kind of customer"
                  style={{ flex: '1 1 220px' }}
                />
                <button className="btn danger" type="submit" disabled={changing || !reason.trim() || selected.size > MAX_BULK} aria-busy={changing}>
                  Reject {selected.size === 1 ? 'prospect' : `${selected.size} prospects`}
                </button>
                <button type="button" className="btn secondary" disabled={changing} onClick={() => setRejecting(false)}>Back</button>
              </>
            ) : (
              <>
                <button type="button" className="btn" disabled={changing || selected.size > MAX_BULK} aria-busy={changing} onClick={() => change('shortlisted')}>
                  Shortlist
                </button>
                <button type="button" className="btn secondary" disabled={changing} onClick={() => setRejecting(true)}>Reject…</button>
                <button type="button" className="btn secondary" disabled={changing} onClick={clearSelection}>Clear</button>
              </>
            )}
          </div>
        </form>
      )}
      {note && <p className="muted small" role="status">{note}</p>}

      <Pager
        page={page}
        pageSize={size}
        total={total}
        disabled={loading || refreshing}
        onPage={(n) => go(filters, n)}
        onPageSize={(s) => go(filters, 1, PAGE_SIZES.includes(s) ? s : PAGE_SIZES[0])}
      />
    </div>
  )
}
