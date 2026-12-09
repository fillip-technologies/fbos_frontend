import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { reportsApi } from '@/features/insights/reportsApi.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDateTime } from '@/shared/utils/format.js'

export default function Reports() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const [params, setParams] = useSearchParams()
  const canRun = hasAccess(user, ACCESS.runReports)
  const tab = params.get('tab') === 'runs' ? 'runs' : 'catalog'
  const [statusFilter, setStatusFilter] = useState('')
  const [busyCode, setBusyCode] = useState(null)
  const [notice, setNotice] = useState(null)
  const [runError, setRunError] = useState(null)

  const reports = useQuery(['insight-reports', orgId], (o) => reportsApi.list(orgId, { limit: 50 }, o), { enabled: Boolean(orgId) })
  const runs = useQuery(
    ['insight-report-runs', orgId, statusFilter],
    (o) => reportsApi.runs(orgId, { limit: 50, status: statusFilter || undefined }, o),
    { enabled: Boolean(orgId) },
  )

  const defs = reports.data?.data ?? []
  const runRows = runs.data?.data ?? []

  const setTab = (next) => setParams(next === 'runs' ? { tab: 'runs' } : {}, { replace: true })

  async function queueRun(def) {
    setBusyCode(def.code)
    setRunError(null)
    setNotice(null)
    try {
      const created = await reportsApi.run(orgId, def.code, { parameters: {}, format: 'csv' })
      setNotice(`Queued report run ${created.id} (${created.status}). Check Run history for status.`)
      invalidate(['insight-report-runs', orgId])
      setTab('runs')
    } catch (err) {
      setRunError(err)
    } finally {
      setBusyCode(null)
    }
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Reports</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Configured analytics report definitions and execution history.
          </p>
        </div>
        <div className="row-actions"><OrgSwitcher /></div>
      </div>

      <div className="alert info" style={{ marginBottom: 16 }}>
        Report runs are queued asynchronously; automatic background execution depends on the scheduled report worker.
      </div>
      {notice && <div className="alert success">{notice}</div>}
      <ErrorBanner error={runError || reports.error || runs.error} onRetry={() => { reports.reload(); runs.reload() }} />

      <div className="version-tabs" role="tablist" aria-label="Reports tabs" style={{ marginBottom: 16 }}>
        <button type="button" role="tab" aria-selected={tab === 'catalog'} className={`version-tab${tab === 'catalog' ? ' active' : ''}`} onClick={() => setTab('catalog')}>
          Definitions ({defs.length})
        </button>
        <button type="button" role="tab" aria-selected={tab === 'runs'} className={`version-tab${tab === 'runs' ? ' active' : ''}`} onClick={() => setTab('runs')}>
          Run history ({runRows.length})
        </button>
      </div>

      {tab === 'catalog' ? (
        <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
          <table>
            <thead>
              <tr>
                <th>Report</th>
                <th>Dataset</th>
                <th>Schedule</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {reports.loading ? (
                <TableSkeleton cols={4} />
              ) : defs.length === 0 ? (
                <tr><td colSpan={4} className="center-note">No report definitions configured for this organization.</td></tr>
              ) : (
                defs.map((d) => (
                  <tr key={d.id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{d.name}</div>
                      <div className="muted small mono">{d.code}</div>
                    </td>
                    <td className="mono small">{d.dataset}</td>
                    <td className="small muted">{d.schedule_rule || 'Manual only'}</td>
                    <td style={{ textAlign: 'right' }}>
                      {canRun && (
                        <button type="button" className="btn secondary small-btn" disabled={busyCode === d.code} onClick={() => queueRun(d)}>
                          {busyCode === d.code ? 'Queueing…' : 'Queue CSV run'}
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div>
          <div className="toolbar" style={{ marginBottom: 12 }}>
            <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter runs by status">
              <option value="">All statuses</option>
              <option value="queued">Queued</option>
              <option value="running">Running</option>
              <option value="completed">Completed</option>
              <option value="failed">Failed</option>
            </select>
          </div>
          <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
            <table>
              <thead>
                <tr>
                  <th>Report code</th>
                  <th>Status</th>
                  <th>Started</th>
                  <th>Finished</th>
                  <th>Output</th>
                  <th>Error</th>
                </tr>
              </thead>
              <tbody>
                {runs.loading ? (
                  <TableSkeleton cols={6} />
                ) : runRows.length === 0 ? (
                  <tr><td colSpan={6} className="center-note">No report runs recorded yet.</td></tr>
                ) : (
                  runRows.map((r) => (
                    <tr key={r.id}>
                      <td className="mono">{r.report_code}</td>
                      <td>
                        <StatusBadge
                          status={r.status === 'completed' ? 'done' : r.status === 'failed' ? 'failed' : r.status === 'running' ? 'in_progress' : 'draft'}
                          label={r.status}
                        />
                      </td>
                      <td className="small muted">{r.started_at ? formatDateTime(r.started_at) : '—'}</td>
                      <td className="small muted">{r.finished_at ? formatDateTime(r.finished_at) : '—'}</td>
                      <td className="small">{r.output?.file_name || r.output?.document_id || '—'}</td>
                      <td className="small" style={r.error ? { color: 'var(--danger)' } : undefined}>{r.error || '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
