import { useState } from 'react'
import { Link } from 'react-router-dom'
import { approvalRequestsApi, myWorkApi } from '@/features/approvals/api.js'
import {
  MY_WORK_FILTERS,
  MY_WORK_SECTIONS,
  filterMyWorkItems,
  groupMyWorkByDay,
  isOverdueMyWorkItem,
  myWorkCountFor,
  recordLabelFor,
  recordRouteFor,
  sourceMeta,
} from '@/features/delivery/myWork.js'
import { TASK_PRIORITY_LABELS, TASK_STATUS_LABELS, formatDay } from '@/features/delivery/utils.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import '@/features/delivery/my-work.css'
import StatusBadge from '@/shared/components/StatusBadge.jsx'

function SourceIcon({ source }) {
  const props = {
    width: 14,
    height: 14,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: 'currentColor',
    strokeWidth: 2,
    strokeLinecap: 'round',
    strokeLinejoin: 'round',
    'aria-hidden': true,
    style: { flexShrink: 0 },
  }
  if (source === 'sales') {
    return (
      <svg {...props}>
        <rect x="2" y="7" width="20" height="14" rx="2" />
        <path d="M16 7V5a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v2" />
      </svg>
    )
  }
  if (source === 'hiring') {
    return (
      <svg {...props}>
        <circle cx="9" cy="8" r="3.5" />
        <path d="M2.5 20a6.5 6.5 0 0 1 13 0" />
        <path d="M17 11l2 2 3-3" />
      </svg>
    )
  }
  if (source === 'decisions') {
    return (
      <svg {...props}>
        <path d="M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6l7-3z" />
        <path d="M9 12l2 2 4-4" />
      </svg>
    )
  }
  return (
    <svg {...props}>
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M8 10l2.5 2.5L15 8" />
    </svg>
  )
}

// Unified My Work list (T5-6): open tasks + live approvals/role-changes/reviews with source filters.
export default function MyWorkUnified({ orgId }) {
  const [sourceFilter, setSourceFilter] = useState('all')
  const [busyId, setBusyId] = useState(null)
  const [actionError, setActionError] = useState(null)

  const { data, error, loading, refreshing, reload } = useQuery(
    ['my-work', orgId],
    ({ signal }) => myWorkApi.list(orgId, { limit: 150 }, { signal }),
    { enabled: Boolean(orgId) }
  )

  const allItems = data?.data ?? []
  const items = filterMyWorkItems(allItems, sourceFilter)
  const counts = data?.counts
  const degraded = data?.sources && Object.values(data.sources).some((s) => s && s !== 'ok')

  async function quickApprove(item) {
    if (!window.confirm(`Approve "${item.title}"?`)) return
    setBusyId(item.id)
    setActionError(null)
    try {
      await approvalRequestsApi.decide(orgId, item.id, {
        decision: 'approve',
        ...(item.version != null ? { subject_version: item.version } : {}),
      })
      invalidate(['my-work', orgId])
      invalidate(['attention', orgId])
      reload()
    } catch (err) {
      setActionError(err)
    } finally {
      setBusyId(null)
    }
  }

  const groups = groupMyWorkByDay(items)

  const renderRow = (item) => {
                const meta = sourceMeta(item.source)
                const recRoute = recordRouteFor(item)
                const recLabel = recordLabelFor(item)
                const overdue = isOverdueMyWorkItem(item)
                const statusLabel = item.step
                  ? item.step
                  : item.status
                    ? (TASK_STATUS_LABELS[item.status] || item.status.replace(/_/g, ' '))
                    : 'Waiting decision'
                return (
                  <tr key={`${item.kind}-${item.id}`} style={{ cursor: 'default' }}>
                    <td style={{ whiteSpace: 'nowrap' }}>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontSize: 13 }}>
                        <SourceIcon source={item.source} />
                        <span>{meta.label}</span>
                      </span>
                    </td>
                    <td>
                      <div style={{ fontWeight: 600 }}>
                        <Link to={item.link}>{item.title}</Link>
                      </div>
                      <div className="muted small">
                        {item.code && <><span className="mono">{item.code}</span>{' · '}</>}
                        {item.requested_by?.name && <>From {item.requested_by.name}{' · '}</>}
                        {item.amount != null && `${item.currency || ''} ${item.amount}`.trim()}
                      </div>
                    </td>
                    <td className="small">
                      {recRoute && recLabel ? (
                        <Link to={recRoute}>{recLabel}</Link>
                      ) : recLabel ? (
                        <span className="muted">{recLabel}</span>
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                    <td>
                      <StatusBadge status={item.status || meta.tone} label={statusLabel} />
                      {item.priority && TASK_PRIORITY_LABELS[item.priority] && (
                        <span className="muted small" style={{ marginLeft: 6 }}>
                          {TASK_PRIORITY_LABELS[item.priority]}
                        </span>
                      )}
                    </td>
                    <td
                      className={overdue ? 'small' : 'muted small'}
                      style={overdue ? { color: 'var(--danger)', fontWeight: 600, whiteSpace: 'nowrap' } : { whiteSpace: 'nowrap' }}
                    >
                      {item.due ? formatDay(item.due) : 'No date'}
                    </td>
                    <td className="right" style={{ whiteSpace: 'nowrap' }}>
                      <div className="row-actions" style={{ justifyContent: 'flex-end' }}>
                        {item.can_decide && (
                          <button
                            type="button"
                            className="btn small-btn"
                            disabled={busyId === item.id}
                            onClick={() => quickApprove(item)}
                          >
                            {busyId === item.id ? 'Approving…' : 'Approve'}
                          </button>
                        )}
                        <Link className="btn secondary small-btn" to={item.link}>
                          {item.source === 'decisions' ? 'Review' : 'Open'}
                        </Link>
                      </div>
                    </td>
                  </tr>
                )
  }

  return (
    <section style={{ marginTop: 14 }}>
      <div className="page-head" style={{ marginBottom: 10 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 17 }}>Your open work and decisions</h2>
          <p className="muted small" style={{ margin: '2px 0 0' }}>
            Every task, review, and approval waiting on you, nearest deadline first.
          </p>
        </div>
        <button type="button" className="btn secondary small-btn" onClick={reload} disabled={loading || refreshing}>
          Refresh
        </button>
      </div>

      <div className="segmented" role="tablist" aria-label="Filter my work by area" style={{ marginBottom: 12, flexWrap: 'wrap' }}>
        {MY_WORK_FILTERS.map((f) => {
          const count = myWorkCountFor(counts, allItems, f.key)
          return (
            <button
              key={f.key}
              type="button"
              role="tab"
              aria-selected={sourceFilter === f.key}
              className={sourceFilter === f.key ? 'active' : ''}
              onClick={() => setSourceFilter(f.key)}
              style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
            >
              {f.key !== 'all' && <SourceIcon source={f.key} />}
              <span>{f.label}</span>
              <span className="muted small">({count})</span>
            </button>
          )
        })}
      </div>

      {degraded && (
        <p className="muted small" style={{ margin: '0 0 10px' }}>
          Some items could not be loaded right now; showing everything else available.
        </p>
      )}
      <ErrorBanner error={error || actionError} onRetry={reload} />

      {loading ? (
        <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
          <table>
            <tbody><TableSkeleton cols={6} /></tbody>
          </table>
        </div>
      ) : items.length === 0 ? (
        <div className="panel center-note">
          {sourceFilter === 'all' ? 'Nothing waiting on you. Nice.' : 'Nothing waiting in this area.'}
        </div>
      ) : (
        <div className={`mywork-sections${refreshing ? ' is-refreshing' : ''}`}>
          {MY_WORK_SECTIONS.filter((sec) => groups[sec.key].length > 0).map((sec) => (
            <details key={sec.key} className={`mywork-section ${sec.key}`} open={!['later', 'nodate'].includes(sec.key)}>
              <summary>
                <span className="mywork-section-title">{sec.title}</span>
                <span className="mywork-section-count">{groups[sec.key].length}</span>
                <span className="muted small mywork-section-hint">{sec.hint}</span>
              </summary>
              <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
                <table>
                  <thead>
            <tr>
              <th>Area</th>
              <th>Item</th>
              <th>Related record</th>
              <th>Status</th>
              <th>Due / waiting</th>
              <th className="right">Action</th>
            </tr>
                  </thead>
                  <tbody>
                    {groups[sec.key].map(renderRow)}
                  </tbody>
                </table>
              </div>
            </details>
          ))}
        </div>
      )}
    </section>
  )
}
