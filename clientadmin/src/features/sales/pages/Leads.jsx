import { useEffect, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import '@/features/prospects/prospects.css'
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
import BulkEnrichDialog from '@/features/prospects/components/BulkEnrichDialog.jsx'
import KeyHint from '@/features/prospects/components/KeyHint.jsx'
import { bulkAssignDisabledReason, canAssignLeadRow, canEnrichLeadRow } from '@/features/prospects/enrich.js'
import { prospectCaps } from '@/features/prospects/access.js'
import useProspecting from '@/features/prospects/useProspecting.js'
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
  const { available: prospectingOpen, apolloConfigured } = useProspecting()
  const caps = prospectCaps(me)
  const canBulkEnrich = prospectingOpen && caps.spend
  const showCheckboxes = canAssign || canBulkEnrich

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
  // Ticked leads (id -> snapshot), kept across pages, tabs and filters until assigned, enriched or cleared.
  const [selected, setSelected] = useState(() => new Map())
  const [assignTo, setAssignTo] = useState('')
  const [assignReason, setAssignReason] = useState('')
  const [assigning, setAssigning] = useState(false)
  const [assignError, setAssignError] = useState(null)
  const [assignedNote, setAssignedNote] = useState(null)
  const [enrichOpen, setEnrichOpen] = useState(false)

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

  const selectable = (l) =>
    canAssignLeadRow(l, { canAssign, openStatuses: OPEN_LEAD_STATUSES }) ||
    canEnrichLeadRow(l, { available: prospectingOpen, canSpend: caps.spend, canAssign, userId: me?.id })
  const selectableOnPage = leads.filter(selectable)
  const allOnPageTicked = selectableOnPage.length > 0 && selectableOnPage.every((l) => selected.has(l.id))
  const selectedLeads = [...selected.values()]
  const assignDisabledReason = canAssign ? bulkAssignDisabledReason(selectedLeads, MAX_ASSIGN) : null
  const pickSummary = (l) => ({ id: l.id, contact_name: l.contact_name, code: l.code, owner: l.owner || null, status: l.status })

  function resetPaging() {
    setPage(1)
  }

  function toggle(lead) {
    setSelected((prev) => {
      const next = new Map(prev)
      if (next.has(lead.id)) next.delete(lead.id)
      else next.set(lead.id, pickSummary(lead))
      return next
    })
  }

  function togglePage() {
    setSelected((prev) => {
      const next = new Map(prev)
      selectableOnPage.forEach((l) => (allOnPageTicked ? next.delete(l.id) : next.set(l.id, pickSummary(l))))
      return next
    })
  }

  function clearSelection() {
    setSelected(new Map())
    setAssignError(null)
  }

  async function assignSelected(e) {
    e.preventDefault()
    if (assignDisabledReason) return
    setAssignError(null)
    setAssignedNote(null)
    setAssigning(true)
    try {
      const body = { lead_ids: [...selected.keys()], to_user_id: assignTo, reason: assignReason.trim() || null }
      const { assigned } = await leadsApi.assign(orgId, body)
      setAssignedNote(`${assigned.length} ${assigned.length === 1 ? 'lead' : 'leads'} assigned to ${personName(assignTo) || 'them'}.`)
      setSelected(new Map())
      setAssignTo('')
      setAssignReason('')
    } catch (err) {
      setAssignError(err)
      // Untick the leads that can't be assigned any more, so trying again assigns the rest.
      const refused = new Set((err?.details?.detail?.meta?.leads ?? []).map((l) => l.id))
      if (refused.size) {
        setSelected((prev) => {
          const next = new Map(prev)
          for (const id of refused) next.delete(id)
          return next
        })
      }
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
          <OrgSwitcher onChange={() => { resetPaging(); setSelected(new Map()); setAssignedNote(null); setEnrichOpen(false) }} />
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
              {showCheckboxes && (
                <th style={{ width: 36 }}>
                  <input
                    type="checkbox"
                    aria-label="Select the leads you can work on this page"
                    title={canAssign && !canBulkEnrich ? 'Only unclaimed open leads can be selected' : 'Select open leads you can work'}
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
              <TableSkeleton cols={showCheckboxes ? 8 : 7} />
            ) : leads.length === 0 ? (
              <tr>
                <td colSpan={showCheckboxes ? 8 : 7} className="center-note">
                  {filters.q ? `No leads match “${filters.q}”.` : tab === 'unclaimed' ? 'No leads are waiting to be claimed.' : tab === 'follow_ups' ? 'No follow-ups due.' : canWork ? 'No leads yet. Use “+ New lead”, or wait for website enquiries to arrive.' : 'No leads found.'}
                </td>
              </tr>
            ) : (
              leads.map((l) => {
                const open = OPEN_LEAD_STATUSES.includes(l.status)
                const overdue = open && l.next_follow_up_on && l.next_follow_up_on <= today
                return (
                  <tr key={l.id} onClick={() => navigate(`/leads/${l.id}`)}>
                    {showCheckboxes && (
                      <td onClick={(e) => e.stopPropagation()}>
                        {selectable(l) && (
                          <input
                            type="checkbox"
                            aria-label={`Select ${l.contact_name || l.code}`}
                            checked={selected.has(l.id)}
                            onChange={() => toggle(l)}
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
      {showCheckboxes && selected.size > 0 && (
        <form
          className="bulk-bar"
          onSubmit={assignSelected}
          aria-label="Actions for selected leads"
        >
          {assignError && <ErrorBanner error={assignError} />}
          <div className="bulk-bar-row">
            <strong>{selected.size} selected</strong>
            {selected.size > MAX_ASSIGN && <span className="overdue small">At most {MAX_ASSIGN} at a time: untick some.</span>}
            {canAssign && (
              <>
                <label htmlFor="bulk-assign-to" className="muted small">Assign to</label>
                <select id="bulk-assign-to" value={assignTo} disabled={Boolean(assignDisabledReason)} onChange={(e) => setAssignTo(e.target.value)}>
                  <option value="">— Choose —</option>
                  {people.map((p) => (
                    <option key={p.id} value={p.id}>{p.name}</option>
                  ))}
                </select>
                <input
                  aria-label="Reason (optional)"
                  maxLength={1000}
                  disabled={Boolean(assignDisabledReason)}
                  placeholder="Reason (optional, goes into each lead's history)"
                  value={assignReason}
                  onChange={(e) => setAssignReason(e.target.value)}
                  style={{ flex: '1 1 200px' }}
                />
                <button
                  className="btn secondary"
                  type="submit"
                  disabled={assigning || !assignTo || Boolean(assignDisabledReason)}
                  title={assignDisabledReason || undefined}
                  aria-busy={assigning}
                >
                  Assign
                </button>
              </>
            )}
            {canBulkEnrich && (
              <button
                type="button"
                className="btn"
                disabled={assigning || !apolloConfigured || selected.size > MAX_ASSIGN}
                title={!apolloConfigured ? 'Apollo isn’t set up for this company yet.' : undefined}
                onClick={() => setEnrichOpen(true)}
              >
                Enrich
              </button>
            )}
            <button type="button" className="btn secondary" onClick={clearSelection} disabled={assigning}>Clear</button>
          </div>
          {canAssign && assignDisabledReason && (
            <div className="muted small" style={{ marginTop: 6 }}>{assignDisabledReason}</div>
          )}
          {canBulkEnrich && !apolloConfigured && (
            <div className="muted small" style={{ marginTop: 6 }}>
              Apollo isn’t set up for this company yet. <KeyHint />
            </div>
          )}
        </form>
      )}
      {enrichOpen && (
        <BulkEnrichDialog
          orgId={orgId}
          leads={selectedLeads}
          canRevealMobile={caps.mobile}
          apolloConfigured={apolloConfigured}
          onFinished={() => {
            invalidate(['leads', orgId])
            invalidate(['prospect-credits', orgId])
          }}
          onClose={(result) => {
            setEnrichOpen(false)
            if (result) {
              setSelected(new Map())
              reload()
            }
          }}
        />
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
