import { useMemo, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { useCursorPaging } from '@/shared/api/usePaging.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import Pager from '@/shared/components/Pager.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { getDisciplinaryCases } from '../api.js'
import ReportIncidentDialog from '../components/warnings/ReportIncidentDialog.jsx'
import WarningDurationSetting from '../components/warnings/WarningDurationSetting.jsx'
import { formatDate } from '../utils.js'
import {
  CASE_CATEGORIES,
  CASE_STATUS_TABS,
  activeWarningState,
  caseCategoryLabel,
  caseDecisionLabel,
  caseStatusLabel,
} from '../warnings.js'
import '../letters.css'
import '../warnings.css'

const VALID_STATUSES = new Set(CASE_STATUS_TABS.map((t) => t.value))

export default function Warnings() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const navigate = useNavigate()
  const [search, setSearch] = useSearchParams()

  const canManage = hasAccess(user, ACCESS.manageWarnings)
  const canEditDuration = canManage && hasAccess(user, ACCESS.manageJobDescriptions)

  const rawStatus = search.get('status')
  const status = rawStatus !== null && VALID_STATUSES.has(rawStatus) ? rawStatus : ''
  const category = search.get('category') || ''
  const activeOnly = search.get('active') === 'true'

  const paging = useCursorPaging(25)
  const [reportOpen, setReportOpen] = useState(false)

  const query = useQuery(
    [
      'disciplinary-cases',
      orgId,
      { status, category, active: activeOnly ? true : undefined, limit: paging.limit, cursor: paging.cursor },
    ],
    ({ signal }) =>
      getDisciplinaryCases(
        {
          status: status || undefined,
          category: category || undefined,
          active: activeOnly ? true : undefined,
          limit: paging.limit,
          cursor: paging.cursor,
        },
        { signal },
      ),
    { enabled: Boolean(orgId), keepPrevious: true },
  )

  const rows = useMemo(() => (Array.isArray(query.data?.data) ? query.data.data : []), [query.data])

  function updateFilter(patch) {
    const next = new URLSearchParams(search)
    for (const [k, v] of Object.entries(patch)) {
      if (v === '' || v === false || v === null || v === undefined) {
        next.delete(k)
      } else {
        next.set(k, String(v))
      }
    }
    setSearch(next, { replace: true })
    paging.reset()
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Warnings</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Incidents, replies and warnings, with what to do next.
          </p>
        </div>
        {canManage && (
          <div className="row-actions" style={{ margin: 0 }}>
            <button type="button" className="btn small-btn" onClick={() => setReportOpen(true)}>
              Report an incident
            </button>
          </div>
        )}
      </div>

      <div className="tab-bar" role="tablist" aria-label="Filter cases by step" style={{ marginBottom: 12 }}>
        {CASE_STATUS_TABS.map((tab) => {
          const active = status === tab.value
          return (
            <button
              key={tab.value || 'all'}
              type="button"
              role="tab"
              aria-selected={active}
              className={active ? 'active' : undefined}
              onClick={() => updateFilter({ status: tab.value })}
            >
              {tab.label}
            </button>
          )
        })}
      </div>

      <div className="ltr-toolbar">
        <div className="ltr-filters">
          <select
            aria-label="Filter by category"
            value={category}
            onChange={(e) => updateFilter({ category: e.target.value })}
          >
            <option value="">All categories</option>
            {CASE_CATEGORIES.map((c) => (
              <option key={c.value} value={c.value}>{c.label}</option>
            ))}
          </select>

          <label className="warn-toggle">
            <input
              type="checkbox"
              checked={activeOnly}
              onChange={(e) => updateFilter({ active: e.target.checked })}
            />
            <span>Active warnings</span>
          </label>
        </div>
      </div>

      <ErrorBanner error={query.error} onRetry={query.reload} />

      {query.loading && !query.data ? (
        <TableSkeleton cols={6} />
      ) : (
        <>
          <div className={`panel${query.refreshing ? ' is-refreshing' : ''}`} style={{ padding: 0, overflowX: 'auto' }}>
            <table className="table-plain">
              <thead>
                <tr>
                  <th>Case</th>
                  <th>Employee</th>
                  <th>Category</th>
                  <th>Incident date</th>
                  <th>Step</th>
                  <th>Next or outcome</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="center-note">
                      {activeOnly
                        ? 'No active warnings right now.'
                        : status || category
                          ? 'No cases match these filters.'
                          : 'No disciplinary cases reported yet.'}
                    </td>
                  </tr>
                ) : (
                  rows.map((item) => {
                    const wState = activeWarningState(item)
                    return (
                      <tr key={item.id}>
                        <td>
                          <Link className="ltr-row-link mono" to={`/people/warnings/${item.id}`}>
                            {item.code}
                          </Link>
                        </td>
                        <td>
                          <Link className="ltr-row-link" to={`/people/warnings/${item.id}`}>
                            {item.worker_name}
                          </Link>
                          {item.worker_code && (
                            <div className="muted small mono">{item.worker_code}</div>
                          )}
                        </td>
                        <td>{caseCategoryLabel(item.category)}</td>
                        <td className="ltr-date">{formatDate(item.incident_date)}</td>
                        <td><StatusBadge status={item.status} label={caseStatusLabel(item.status)} /></td>
                        <td>
                          {item.status === 'reported' && (
                            <span className="small muted">Ask for explanation</span>
                          )}
                          {item.status === 'awaiting_reply' && (
                            <span className="small">
                              {item.reply_overdue ? (
                                <span style={{ display: 'inline-flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                                  <StatusBadge status="warn-overdue" label="Overdue" />
                                  <span>Due <span className="ltr-date">{formatDate(item.reply_due_date)}</span></span>
                                </span>
                              ) : item.reply_due_date ? (
                                <>Reply due <span className="ltr-date">{formatDate(item.reply_due_date)}</span></>
                              ) : (
                                'Waiting for reply'
                              )}
                            </span>
                          )}
                          {item.status === 'replied' && (
                            <span className="small">Ready to decide</span>
                          )}
                          {item.status === 'decided' && (
                            <span className="small">
                              {wState === 'active' ? (
                                <span style={{ display: 'inline-flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                                  <StatusBadge status="warn-active" label="Active" />
                                  <span>
                                    {caseDecisionLabel(item.decision)} · until <span className="ltr-date">{formatDate(item.active_until)}</span>
                                  </span>
                                </span>
                              ) : wState === 'expired' ? (
                                <span className="muted">
                                  {caseDecisionLabel(item.decision)} · expired <span className="ltr-date">{formatDate(item.active_until)}</span>
                                </span>
                              ) : wState === 'pending_issue' ? (
                                <span>{caseDecisionLabel(item.decision)} · letter not issued</span>
                              ) : (
                                caseDecisionLabel(item.decision)
                              )}
                            </span>
                          )}
                          {item.status === 'withdrawn' && (
                            <span className="small muted">Withdrawn</span>
                          )}
                        </td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
          <Pager {...paging.pagerProps(query.data)} disabled={query.loading || query.refreshing} />
        </>
      )}

      {canEditDuration && <WarningDurationSetting orgId={orgId} />}

      {reportOpen && (
        <ReportIncidentDialog
          orgId={orgId}
          onClose={() => setReportOpen(false)}
          onSaved={(saved) => {
            setReportOpen(false)
            invalidate(['disciplinary-cases', orgId])
            navigate(`/people/warnings/${saved.id}`)
          }}
        />
      )}
    </div>
  )
}
