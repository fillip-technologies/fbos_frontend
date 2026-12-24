import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useCursorPaging } from '@/shared/api/usePaging.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import Pager from '@/shared/components/Pager.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { getDisciplinaryCases } from '../../api.js'
import { formatDate } from '../../utils.js'
import {
  activeWarningState,
  caseCategoryLabel,
  caseDecisionLabel,
  caseStatusLabel,
} from '../../warnings.js'
import ReportIncidentDialog from './ReportIncidentDialog.jsx'
import '../../letters.css'
import '../../warnings.css'

// Employee Work -> Warnings tab (requires people.discipline.read, hidden on own record).
export default function EmployeeWarningsTab({ orgId, workerId, workerName, canManage }) {
  const paging = useCursorPaging(25)
  const [reportOpen, setReportOpen] = useState(false)
  const [notice, setNotice] = useState('')

  const query = useQuery(
    ['disciplinary-cases', orgId, { worker_id: workerId, limit: paging.limit, cursor: paging.cursor }],
    ({ signal }) => getDisciplinaryCases({ worker_id: workerId, limit: paging.limit, cursor: paging.cursor }, { signal }),
    { enabled: Boolean(orgId && workerId), keepPrevious: true },
  )
  const rows = useMemo(() => (Array.isArray(query.data?.data) ? query.data.data : []), [query.data])

  return (
    <div>
      <div className="page-head" style={{ marginBottom: 12 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 16 }}>Warnings</h2>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Incidents, replies and warnings on file for {workerName || 'this employee'}.
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            className="btn small-btn"
            onClick={() => {
              setNotice('')
              setReportOpen(true)
            }}
          >
            Report an incident
          </button>
        )}
      </div>

      <ErrorBanner error={query.error} onRetry={query.reload} />
      {notice && <div className="alert success" role="status">{notice}</div>}

      {query.loading && !query.data ? (
        <TableSkeleton rows={4} cols={5} />
      ) : (
        <>
          <div className={`panel${query.refreshing ? ' is-refreshing' : ''}`} style={{ padding: 0, overflowX: 'auto' }}>
            <table className="table-plain">
              <thead>
                <tr>
                  <th>Case</th>
                  <th>Category</th>
                  <th>Incident date</th>
                  <th>Step</th>
                  <th>Outcome</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="center-note">
                      No cases on file for this employee.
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
                        <td>{caseCategoryLabel(item.category)}</td>
                        <td className="ltr-date">{formatDate(item.incident_date)}</td>
                        <td><StatusBadge status={item.status} label={caseStatusLabel(item.status)} /></td>
                        <td>
                          {wState === 'active' ? (
                            <span style={{ display: 'inline-flex', flexWrap: 'wrap', alignItems: 'center', gap: 6 }}>
                              <StatusBadge status="warn-active" label="Active" />
                              <span className="small">
                                {caseDecisionLabel(item.decision)} · until <span className="ltr-date">{formatDate(item.active_until)}</span>
                              </span>
                            </span>
                          ) : wState === 'expired' ? (
                            <span className="small muted">
                              {caseDecisionLabel(item.decision)} · expired <span className="ltr-date">{formatDate(item.active_until)}</span>
                            </span>
                          ) : item.decision ? (
                            <span className="small">{caseDecisionLabel(item.decision)}</span>
                          ) : item.reply_due_date && item.status === 'awaiting_reply' ? (
                            <span className="small">
                              {item.reply_overdue ? 'Reply overdue since ' : 'Reply due '}
                              <span className="ltr-date">{formatDate(item.reply_due_date)}</span>
                            </span>
                          ) : (
                            <span className="muted">—</span>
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

      {reportOpen && (
        <ReportIncidentDialog
          orgId={orgId}
          fixedWorkerId={workerId}
          fixedWorkerName={workerName}
          onClose={() => setReportOpen(false)}
          onSaved={(saved) => {
            setReportOpen(false)
            invalidate(['disciplinary-cases', orgId])
            setNotice(`Reported case ${saved.code}.`)
          }}
        />
      )}
    </div>
  )
}
