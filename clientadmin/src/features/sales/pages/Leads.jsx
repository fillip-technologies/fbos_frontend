import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { leadsApi } from '@/features/sales/api.js'
import { marketSegmentsApi } from '@/features/customers/api.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { invalidate, useLookup, useQuery } from '@/shared/api/useQuery.js'
import { SearchBox } from '@/features/customers/components/ListFilters.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import Pager from '@/shared/components/Pager.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import MoreMenu from '@/shared/components/MoreMenu.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { todayIso } from '@/shared/utils/dates.js'
import { formatDate } from '@/shared/utils/format.js'
import useLeadPeople from '@/features/sales/useLeadPeople.js'
import { LEAD_SOURCE_LABELS, LEAD_STATUSES, OPEN_LEAD_STATUSES, OUTREACH_LABEL, humanize, leadSourceLabel } from '@/features/sales/utils.js'

// `q`: code, contact name, email, phone or company (the API matches it from 2 characters).
const NO_FILTERS = { q: '', status: '', source: '', market_segment_id: '' }
// Unclaimed: waiting for someone to take them. Mine: the ones I handle. Follow-ups: calls due today or earlier.
const TABS = [
  ['unclaimed', 'Unclaimed'],
  ['mine', 'Mine'],
  ['follow_ups', 'Follow-ups due'],
  ['all', 'All'],
]

// The most leads one assignment takes (the API's limit).
const MAX_ASSIGN = 100

function tabFilters(tab, me) {
  if (tab === 'unclaimed') return { unclaimed: true }
  if (tab === 'mine') return { owner_user_id: me?.id }
  if (tab === 'follow_ups') return { owner_user_id: me?.id, follow_up_due: todayIso() }
  return {}
}

export default function Leads() {
  const navigate = useNavigate()
  const { user: me } = useAuth()
  const { orgId, activeOrg } = useActiveOrg()
  const { people, personName } = useLeadPeople(orgId)
  const canWork = hasAccess(me, ACCESS.manageLeads)
  // Sales managers tick unclaimed open leads and give them all to one person.
  const canAssign = hasAccess(me, ACCESS.assignLeads)

  // Home's "Needs you" links straight to a tab (?tab=unclaimed, ?tab=follow_ups).
  const [searchParams] = useSearchParams()
  const [tab, setTab] = useState(() => (TABS.some(([key]) => key === searchParams.get('tab')) ? searchParams.get('tab') : 'all'))
  const [filters, setFilters] = useState(() => ({ ...NO_FILTERS, market_segment_id: searchParams.get('market_segment_id') || '' }))
  const { data: segments = [] } = useLookup(
    ['market-segments', orgId, false],
    ({ signal }) => marketSegmentsApi.list(orgId, {}, { signal }).catch(() => []),
    { enabled: Boolean(orgId) },
  )
  const [page, setPage] = useState(1)
  const [pageSize, setPageSize] = useState(25)
  const [claiming, setClaiming] = useState(null)
  const [claimError, setClaimError] = useState(null)
  // Ticked leads (ids), kept across pages, tabs and filters until assigned or cleared.
  const [selected, setSelected] = useState(() => new Set())
  const [assignTo, setAssignTo] = useState('')
  const [assignReason, setAssignReason] = useState('')
  const [assigning, setAssigning] = useState(false)
  const [assignError, setAssignError] = useState(null)
  const [assignedNote, setAssignedNote] = useState(null)

  const params = { ...filters, ...tabFilters(tab, me) }
  const { data, error, loading, refreshing, reload } = useQuery(
    ['leads', orgId, { page, pageSize, params }],
    ({ signal }) => leadsApi.list(orgId, { limit: pageSize, page, ...params }, { signal }),
    { enabled: Boolean(orgId), keepPrevious: true }
  )
  const leads = data?.data ?? []
  const total = data?.page?.total ?? null
  const today = todayIso()

  // Assigning from the Unclaimed tab can empty its last page: step back to the last page with rows.
  useEffect(() => {
    if (total != null && page > 1 && (page - 1) * pageSize >= total) setPage(Math.max(1, Math.ceil(total / pageSize)))
  }, [total, page, pageSize])

  const selectable = (l) => canAssign && !l.owner && OPEN_LEAD_STATUSES.includes(l.status)
  const selectableOnPage = leads.filter(selectable)
  const allOnPageTicked = selectableOnPage.length > 0 && selectableOnPage.every((l) => selected.has(l.id))

  function resetPaging() {
    setPage(1)
  }

  function toggle(id) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  function togglePage() {
    setSelected((prev) => {
      const next = new Set(prev)
      selectableOnPage.forEach((l) => (allOnPageTicked ? next.delete(l.id) : next.add(l.id)))
      return next
    })
  }

  function clearSelection() {
    setSelected(new Set())
    setAssignError(null)
  }

  async function assignSelected(e) {
    e.preventDefault()
    setAssignError(null)
    setAssignedNote(null)
    setAssigning(true)
    try {
      const body = { lead_ids: [...selected], to_user_id: assignTo, reason: assignReason.trim() || null }
      const { assigned } = await leadsApi.assign(orgId, body)
      setAssignedNote(`${assigned.length} ${assigned.length === 1 ? 'lead' : 'leads'} assigned to ${personName(assignTo) || 'them'}.`)
      setSelected(new Set())
      setAssignTo('')
      setAssignReason('')
    } catch (err) {
      setAssignError(err)
      // Untick the leads that can't be assigned any more, so trying again assigns the rest.
      const refused = new Set((err?.details?.detail?.meta?.leads ?? []).map((l) => l.id))
      if (refused.size) setSelected((prev) => new Set([...prev].filter((id) => !refused.has(id))))
    } finally {
      invalidate(['leads', orgId])
      invalidate(['lead', orgId])
      setAssigning(false)
    }
  }
  const setFilter = (k, v) => {
    resetPaging()
    setFilters((f) => ({ ...f, [k]: v }))
  }

  async function claim(e, lead) {
    e.stopPropagation()
    setClaimError(null)
    setClaiming(lead.id)
    try {
      await leadsApi.claim(orgId, lead.id)
      invalidate(['leads', orgId])
      invalidate(['lead', orgId])
    } catch (err) {
      setClaimError(err)
      invalidate(['leads', orgId])
    } finally {
      setClaiming(null)
    }
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Leads</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Enquiries for {activeOrg ? `“${activeOrg.name}”` : 'this company'}. Claim one, log your calls, then qualify
            the good ones into a customer and an opportunity.
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher onChange={() => { resetPaging(); setSelected(new Set()); setAssignedNote(null) }} />
          {hasAccess(me, ACCESS.importLeads) && (
            <MoreMenu>
              <Link className="more-menu-item" to="/leads/import">Import from CSV</Link>
            </MoreMenu>
          )}
          {canWork && <Link className="btn" to="/leads/new">+ New lead</Link>}
        </div>
      </div>

      <div className="version-tabs" role="tablist">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            className={`version-tab${tab === key ? ' active' : ''}`}
            onClick={() => {
              resetPaging()
              setTab(key)
            }}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="toolbar">
        <SearchBox value={filters.q} placeholder="Search name, phone, email or company" onChange={(q) => setFilter('q', q)} />
        <select value={filters.status} onChange={(e) => setFilter('status', e.target.value)}>
          <option value="">All statuses</option>
          {LEAD_STATUSES.map((s) => (
            <option key={s} value={s}>{humanize(s)}</option>
          ))}
        </select>
        <select value={filters.source} onChange={(e) => setFilter('source', e.target.value)}>
          <option value="">Any source</option>
          {Object.entries(LEAD_SOURCE_LABELS).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
        <select aria-label="Market segment" value={filters.market_segment_id} onChange={(e) => setFilter('market_segment_id', e.target.value)}>
          <option value="">All segments</option>
          <option value="none">No segment</option>
          {segments.map((s) => (
            <option key={s.id} value={s.id}>{s.name}</option>
          ))}
        </select>
        {(filters.q || filters.status || filters.source || filters.market_segment_id) && (
          <button type="button" className="btn secondary small-btn" onClick={() => { resetPaging(); setFilters(NO_FILTERS) }}>
            Clear filters
          </button>
        )}
      </div>

      <ErrorBanner error={claimError || error} onRetry={claimError ? undefined : reload} />
      <div className={`panel${refreshing ? ' is-refreshing' : ''}`} style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              {canAssign && (
                <th style={{ width: 36 }}>
                  <input
                    type="checkbox"
                    aria-label="Select the unclaimed leads on this page"
                    title="Only unclaimed open leads can be selected"
                    checked={allOnPageTicked}
                    disabled={selectableOnPage.length === 0}
                    onChange={togglePage}
                  />
                </th>
              )}
              <th>Lead</th>
              <th>Company</th>
              <th>Source</th>
              <th>{OUTREACH_LABEL}</th>
              <th>Status</th>
              <th>Next follow-up</th>
              <th>Added</th>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <TableSkeleton cols={canAssign ? 8 : 7} />
            ) : leads.length === 0 ? (
              <tr>
                <td colSpan={canAssign ? 8 : 7} className="center-note">
                  {filters.q ? `No leads match “${filters.q}”.` : tab === 'unclaimed' ? 'No leads are waiting to be claimed.' : tab === 'follow_ups' ? 'No follow-ups due.' : canWork ? 'No leads yet. Use “+ New lead”, or wait for website enquiries to arrive.' : 'No leads found.'}
                </td>
              </tr>
            ) : (
              leads.map((l) => {
                const open = OPEN_LEAD_STATUSES.includes(l.status)
                const overdue = open && l.next_follow_up_on && l.next_follow_up_on <= today
                return (
                  <tr key={l.id} onClick={() => navigate(`/leads/${l.id}`)}>
                    {canAssign && (
                      <td onClick={(e) => e.stopPropagation()}>
                        {selectable(l) && (
                          <input
                            type="checkbox"
                            aria-label={`Select ${l.contact_name || l.code}`}
                            checked={selected.has(l.id)}
                            onChange={() => toggle(l.id)}
                          />
                        )}
                      </td>
                    )}
                    <td>
                      <div style={{ fontWeight: 600 }}>{l.contact_name}</div>
                      <div className="muted small">
                        <span className="mono">{l.code}</span>
                        {(l.contact_email || l.contact_phone) && ` · ${l.contact_email || l.contact_phone}`}
                      </div>
                      {l.market_segment_name && <div className="muted small">Segment: {l.market_segment_name}</div>}
                    </td>
                    <td>{l.company_name || <span className="muted">—</span>}</td>
                    <td>{leadSourceLabel(l.source)}</td>
                    <td>
                      {l.owner ? (
                        personName(l.owner.id) || <span className="muted">Someone</span>
                      ) : open && canWork ? (
                        <button
                          type="button"
                          className="btn secondary small-btn"
                          disabled={claiming === l.id}
                          aria-busy={claiming === l.id}
                          onClick={(e) => claim(e, l)}
                        >
                          Claim
                        </button>
                      ) : (
                        <span className="muted">Unclaimed</span>
                      )}
                    </td>
                    <td><StatusBadge status={l.status} /></td>
                    <td className={`small ${overdue ? 'overdue' : 'muted'}`}>
                      {open && l.next_follow_up_on ? formatDate(l.next_follow_up_on) : '—'}
                    </td>
                    <td className="muted small">{formatDate(l.created_at.slice(0, 10))}</td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>
      {canAssign && selected.size > 0 && (
        <form
          className="panel"
          onSubmit={assignSelected}
          aria-label="Assign selected leads"
          // Pinned to the bottom of the screen and one line high, so ticking rows never moves them.
          style={{ position: 'sticky', bottom: 12, zIndex: 5, marginTop: 16, padding: '10px 14px', boxShadow: '0 8px 24px rgba(0, 0, 0, 0.25)' }}
        >
          {assignError && <ErrorBanner error={assignError} />}
          <div className="toolbar" style={{ marginBottom: 0 }}>
            <strong>{selected.size} selected</strong>
            {selected.size > MAX_ASSIGN && <span className="overdue small">At most {MAX_ASSIGN} at a time: untick some.</span>}
            <label htmlFor="bulk-assign-to" className="muted small">Assign to</label>
            <select id="bulk-assign-to" required value={assignTo} onChange={(e) => setAssignTo(e.target.value)}>
              <option value="">— Choose —</option>
              {people.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
            <input
              aria-label="Reason (optional)"
              maxLength={1000}
              placeholder="Reason (optional, goes into each lead's history)"
              value={assignReason}
              onChange={(e) => setAssignReason(e.target.value)}
              style={{ flex: '1 1 220px' }}
            />
            <button className="btn" type="submit" disabled={assigning || !assignTo || selected.size > MAX_ASSIGN} aria-busy={assigning}>
              Assign {selected.size === 1 ? 'lead' : `${selected.size} leads`}
            </button>
            <button type="button" className="btn secondary" onClick={clearSelection} disabled={assigning}>Clear</button>
          </div>
        </form>
      )}
      {assignedNote && <p className="muted small" role="status">{assignedNote}</p>}

      <Pager
        page={page}
        pageSize={pageSize}
        total={total}
        disabled={loading || refreshing}
        onPage={setPage}
        onPageSize={(size) => {
          setPageSize(size)
          resetPaging()
        }}
      />
    </div>
  )
}
