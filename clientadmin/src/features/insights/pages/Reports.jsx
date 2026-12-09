import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { documentsApi } from '@/features/documents/api.js'
import ReportBuilderDialog from '@/features/insights/components/ReportBuilderDialog.jsx'
import {
  formatOptionLabel,
  hasActiveRuns,
  REPORT_POLL_INTERVAL_MS,
  runBadgeStatus,
  runStatusLabel,
  sortRunsNewestFirst,
  summarizeColumns,
  summarizeFilters,
} from '@/features/insights/reportBuilderUtils.js'
import { reportsApi } from '@/features/insights/reportsApi.js'
import '@/features/insights/insights.css'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { invalidate, useLookup, useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDateTime } from '@/shared/utils/format.js'

export default function Reports() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const [params, setParams] = useSearchParams()
  const canManage = hasAccess(user, ACCESS.manageReports)
  const canRun = hasAccess(user, ACCESS.runReports)
  const tab = params.get('tab') === 'runs' ? 'runs' : 'catalog'

  const [statusFilter, setStatusFilter] = useState('')
  const [busyCode, setBusyCode] = useState(null)
  const [downloadingId, setDownloadingId] = useState(null)
  const [deleting, setDeleting] = useState(false)
  const [builderState, setBuilderState] = useState({ open: false, report: null })
  const [deleteTarget, setDeleteTarget] = useState(null)
  const [recentRunIds, setRecentRunIds] = useState([])
  const [notice, setNotice] = useState(null)
  const [actionError, setActionError] = useState(null)

  const sources = useLookup(
    ['insight-report-sources', orgId],
    ({ signal }) => reportsApi.sources(orgId, { signal }),
    { enabled: Boolean(orgId) },
  )
  const reports = useQuery(
    ['insight-reports', orgId],
    ({ signal }) => reportsApi.list(orgId, { limit: 100 }, { signal }),
    { enabled: Boolean(orgId) },
  )
  const runs = useQuery(
    ['insight-report-runs', orgId, statusFilter],
    ({ signal }) => reportsApi.runs(orgId, { limit: 50, status: statusFilter || undefined }, { signal }),
    { enabled: Boolean(orgId), keepPrevious: true },
  )

  const sourceList = useMemo(() => sources.data ?? [], [sources.data])
  const sourcesByKey = useMemo(
    () => Object.fromEntries(sourceList.map((s) => [s.key, s])),
    [sourceList],
  )
  const defs = reports.data?.data ?? []
  const rawRunRows = runs.data?.data ?? []
  const runRows = useMemo(() => sortRunsNewestFirst(rawRunRows, recentRunIds), [rawRunRows, recentRunIds])
  const polling = Boolean(orgId) && hasActiveRuns(runRows)
  const { setData: setRunsData } = runs

  const setTab = (next) => setParams(next === 'runs' ? { tab: 'runs' } : {}, { replace: true })

  useEffect(() => {
    setBuilderState({ open: false, report: null })
    setDeleteTarget(null)
    setRecentRunIds([])
  }, [orgId])

  // Poll silently while any run is queued or running; stop as soon as all runs finish.
  useEffect(() => {
    if (!polling) return undefined
    const controller = new AbortController()
    const timer = setInterval(async () => {
      try {
        const next = await reportsApi.runs(
          orgId,
          { limit: 50, status: statusFilter || undefined },
          { signal: controller.signal, background: true },
        )
        setRunsData(next)
      } catch {
        // Ignore transient poll errors/aborts; user still has manual Refresh.
      }
    }, REPORT_POLL_INTERVAL_MS)
    return () => {
      controller.abort()
      clearInterval(timer)
    }
  }, [polling, orgId, statusFilter, setRunsData])

  async function saveReport(payload) {
    setActionError(null)
    const editing = builderState.report
    if (editing) {
      await reportsApi.update(orgId, editing.id, payload)
      setNotice(`Updated report "${payload.name}".`)
    } else {
      await reportsApi.create(orgId, payload)
      setNotice(`Saved report "${payload.name}".`)
    }
    invalidate(['insight-reports', orgId])
    setBuilderState({ open: false, report: null })
  }

  async function confirmDelete() {
    if (!deleteTarget) return
    setDeleting(true)
    setActionError(null)
    setNotice(null)
    try {
      await reportsApi.remove(orgId, deleteTarget.id)
      setNotice(`Deleted report "${deleteTarget.name}".`)
      invalidate(['insight-reports', orgId])
      invalidate(['insight-report-runs', orgId])
      setDeleteTarget(null)
    } catch (err) {
      setActionError(err)
      setDeleteTarget(null)
    } finally {
      setDeleting(false)
    }
  }

  async function queueRun(def) {
    setBusyCode(def.code)
    setActionError(null)
    setNotice(null)
    try {
      const created = await reportsApi.run(orgId, def.code, { parameters: {}, format: 'csv' })
      setRecentRunIds((prev) => [created.id, ...prev.slice(0, 19)])
      setStatusFilter('')
      setNotice(`Queued "${def.name}" CSV export. Status updates automatically once ready.`)
      invalidate(['insight-report-runs', orgId])
      setTab('runs')
    } catch (err) {
      setActionError(err)
    } finally {
      setBusyCode(null)
    }
  }

  async function downloadRunCsv(run) {
    if (!run.output?.document_id) return
    setDownloadingId(run.id)
    setActionError(null)
    try {
      const doc = await documentsApi.get(orgId, run.output.document_id)
      const versionNo = doc?.current_version?.version_no ?? 1
      const link = await documentsApi.downloadUrl(orgId, run.output.document_id, versionNo)
      window.open(link.url, '_blank', 'noopener')
    } catch (err) {
      setActionError(err)
    } finally {
      setDownloadingId(null)
    }
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Reports</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Build custom CSV reports from business records, queue exports, and download completed files.
          </p>
        </div>
        <div className="row-actions">
          {canManage && (
            <button
              type="button"
              className="btn"
              onClick={() => {
                setActionError(null)
                setNotice(null)
                setBuilderState({ open: true, report: null })
              }}
            >
              + New report
            </button>
          )}
          <OrgSwitcher />
        </div>
      </div>

      {notice && <div className="alert success">{notice}</div>}
      <ErrorBanner
        error={actionError || reports.error || runs.error || sources.error}
        onRetry={() => {
          reports.reload()
          runs.reload()
          sources.reload()
        }}
      />

      <div className="version-tabs" role="tablist" aria-label="Reports tabs" style={{ marginBottom: 16 }}>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'catalog'}
          className={`version-tab${tab === 'catalog' ? ' active' : ''}`}
          onClick={() => setTab('catalog')}
        >
          Saved reports ({defs.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'runs'}
          className={`version-tab${tab === 'runs' ? ' active' : ''}`}
          onClick={() => setTab('runs')}
        >
          Run history ({runRows.length})
        </button>
      </div>

      {tab === 'catalog' ? (
        <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
          <table>
            <thead>
              <tr>
                <th>Report</th>
                <th>Source</th>
                <th>Columns</th>
                <th>Filters</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {reports.loading ? (
                <TableSkeleton cols={5} />
              ) : defs.length === 0 ? (
                <tr>
                  <td colSpan={5} className="center-note">
                    <div>No saved reports yet for this organization.</div>
                    {canManage && (
                      <button
                        type="button"
                        className="btn secondary small-btn"
                        style={{ marginTop: 10 }}
                        onClick={() => setBuilderState({ open: true, report: null })}
                      >
                        Create your first report
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                defs.map((d) => {
                  const sourceKey = d.source || d.dataset
                  const sourceMeta = sourcesByKey[sourceKey]
                  const colCount = Array.isArray(d.columns) ? d.columns.length : 0
                  return (
                    <tr key={d.id}>
                      <td>
                        <div style={{ fontWeight: 600 }}>{d.name}</div>
                        <div className="muted small mono">{d.code}</div>
                      </td>
                      <td className="small">{sourceMeta?.label || formatOptionLabel(sourceKey)}</td>
                      <td className="small">
                        <div>{summarizeColumns(d.columns, sourceMeta)}</div>
                        {colCount > 0 && <div className="muted small">{colCount} columns</div>}
                      </td>
                      <td className="small muted">{summarizeFilters(d.filters, sourceMeta)}</td>
                      <td style={{ textAlign: 'right' }}>
                        <div className="row-actions" style={{ justifyContent: 'flex-end' }}>
                          {canRun && (
                            <button
                              type="button"
                              className="btn secondary small-btn"
                              disabled={busyCode === d.code}
                              onClick={() => queueRun(d)}
                            >
                              {busyCode === d.code ? 'Queueing…' : 'Run CSV'}
                            </button>
                          )}
                          {canManage && sourceMeta && (
                            <button
                              type="button"
                              className="btn secondary small-btn"
                              onClick={() => {
                                setActionError(null)
                                setNotice(null)
                                setBuilderState({ open: true, report: d })
                              }}
                            >
                              Edit
                            </button>
                          )}
                          {canManage && (
                            <button
                              type="button"
                              className="btn danger-outline small-btn"
                              onClick={() => {
                                setActionError(null)
                                setNotice(null)
                                setDeleteTarget(d)
                              }}
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div>
          <div className="toolbar" style={{ marginBottom: 12, justifyContent: 'space-between' }}>
            <div className="row-actions">
              <select
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                aria-label="Filter runs by status"
              >
                <option value="">All statuses</option>
                <option value="queued">Queued</option>
                <option value="running">Running</option>
                <option value="done">Done</option>
                <option value="failed">Failed</option>
              </select>
              {polling && <span className="rb-live-note">Updating status automatically…</span>}
            </div>
            <button
              type="button"
              className="btn secondary small-btn"
              onClick={() => runs.reload()}
              disabled={runs.fetching}
            >
              {runs.fetching ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>
          <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
            <table>
              <thead>
                <tr>
                  <th>Report</th>
                  <th>Status</th>
                  <th>Rows</th>
                  <th>Started</th>
                  <th>Finished</th>
                  <th>Download / Details</th>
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
                      <td>
                        <div style={{ fontWeight: 600 }}>{r.report_name || r.report_code}</div>
                        <div className="muted small mono">{r.report_code}</div>
                      </td>
                      <td>
                        <StatusBadge status={runBadgeStatus(r.status)} label={runStatusLabel(r.status)} />
                      </td>
                      <td className="small">{r.row_count != null ? r.row_count.toLocaleString() : '—'}</td>
                      <td className="small muted">{r.started_at ? formatDateTime(r.started_at) : '—'}</td>
                      <td className="small muted">{r.finished_at ? formatDateTime(r.finished_at) : '—'}</td>
                      <td>
                        {r.status === 'done' && r.output?.document_id ? (
                          <button
                            type="button"
                            className="btn secondary small-btn"
                            disabled={downloadingId === r.id}
                            onClick={() => downloadRunCsv(r)}
                          >
                            {downloadingId === r.id ? 'Preparing…' : 'Download CSV'}
                          </button>
                        ) : r.status === 'failed' ? (
                          <span className="rb-error-text">{r.error || 'Report could not be generated.'}</span>
                        ) : r.status === 'queued' ? (
                          <span className="muted small">Waiting in queue…</span>
                        ) : r.status === 'running' ? (
                          <span className="muted small">Generating CSV…</span>
                        ) : (
                          <span className="muted small">—</span>
                        )}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {builderState.open && (
        <ReportBuilderDialog
          key={builderState.report?.id || 'new'}
          report={builderState.report}
          sources={sourceList}
          sourcesLoading={sources.loading}
          sourcesError={sources.error}
          onReloadSources={() => sources.reload()}
          onSave={saveReport}
          onClose={() => setBuilderState({ open: false, report: null })}
        />
      )}

      {deleteTarget && (
        <Dialog title="Delete report" onClose={() => !deleting && setDeleteTarget(null)}>
          <p style={{ marginTop: 0 }}>
            Delete <strong>{deleteTarget.name}</strong>? Saved configuration and past run history for this report will be removed.
          </p>
          <div className="rb-dialog-actions">
            <button type="button" className="btn secondary" onClick={() => setDeleteTarget(null)} disabled={deleting}>
              Cancel
            </button>
            <button type="button" className="btn danger" onClick={confirmDelete} disabled={deleting}>
              {deleting ? 'Deleting…' : 'Delete report'}
            </button>
          </div>
        </Dialog>
      )}
    </div>
  )
}
