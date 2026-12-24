import { useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { useCursorPaging } from '@/shared/api/usePaging.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import Pager from '@/shared/components/Pager.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { getLetters, issueManyLetters } from '../api.js'
import {
  ISSUE_MANY_MAX,
  LETTER_STATUS_TABS,
  formatIssueManyResults,
  letterStatusLabel,
  visibleLetterTypes,
} from '../letters.js'
import { formatDate } from '../utils.js'
import '../letters.css'

const VALID_STATUSES = new Set(LETTER_STATUS_TABS.map((t) => t.value))

export default function Letters() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const [search, setSearch] = useSearchParams()
  const canManage = hasAccess(user, ACCESS.manageLetters)
  const canSeeDiscipline = hasAccess(user, ACCESS.warnings)
  const typeOptions = useMemo(() => visibleLetterTypes({ canSeePay: true, canSeeDiscipline }), [canSeeDiscipline])

  const rawStatus = search.get('status')
  const status = rawStatus !== null && VALID_STATUSES.has(rawStatus) ? rawStatus : 'draft'
  const letterType = search.get('type') || ''
  const workerId = search.get('worker_id') || ''

  const paging = useCursorPaging(25)
  const [selected, setSelected] = useState([])
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [issuing, setIssuing] = useState(false)
  const [issueError, setIssueError] = useState(null)
  const [batchResult, setBatchResult] = useState(null)
  const issuingRef = useRef(false)

  const query = useQuery(
    ['letters', orgId, { status, type: letterType, worker_id: workerId, limit: paging.limit, cursor: paging.cursor }],
    ({ signal }) =>
      getLetters(
        {
          status: status || undefined,
          type: letterType || undefined,
          worker_id: workerId || undefined,
          limit: paging.limit,
          cursor: paging.cursor,
        },
        { signal },
      ),
    { enabled: Boolean(orgId), keepPrevious: true },
  )

  const rows = useMemo(() => (Array.isArray(query.data?.data) ? query.data.data : []), [query.data])
  const itemsById = useMemo(() => Object.fromEntries(rows.map((r) => [r.id, r])), [rows])
  const selectableDrafts = useMemo(
    () => (canManage ? rows.filter((r) => r.status === 'draft') : []),
    [canManage, rows],
  )
  const showSelection = canManage && selectableDrafts.length > 0
  const selectedSet = useMemo(() => new Set(selected), [selected])
  const allVisibleSelected =
    selectableDrafts.length > 0 &&
    selectableDrafts.every((r) => selectedSet.has(r.id))
  const atLimit = selected.length >= ISSUE_MANY_MAX

  function updateFilter(patch) {
    const next = new URLSearchParams(search)
    for (const [k, v] of Object.entries(patch)) {
      if (v === '' || v === null || v === undefined) {
        if (k === 'status') next.set('status', '')
        else next.delete(k)
      } else {
        next.set(k, v)
      }
    }
    setSearch(next, { replace: true })
    setSelected([])
    paging.reset()
  }

  function toggleOne(id) {
    setSelected((prev) => {
      if (prev.includes(id)) return prev.filter((item) => item !== id)
      if (prev.length >= ISSUE_MANY_MAX) return prev
      return [...prev, id]
    })
  }

  function toggleAllVisible() {
    if (allVisibleSelected) {
      const visibleIds = new Set(selectableDrafts.map((r) => r.id))
      setSelected((prev) => prev.filter((id) => !visibleIds.has(id)))
      return
    }
    setSelected((prev) => {
      const next = [...prev]
      for (const row of selectableDrafts) {
        if (next.length >= ISSUE_MANY_MAX) break
        if (!next.includes(row.id)) next.push(row.id)
      }
      return next
    })
  }

  async function confirmIssueSelected() {
    if (issuingRef.current || selected.length === 0) return
    issuingRef.current = true
    setIssuing(true)
    setIssueError(null)
    try {
      const res = await issueManyLetters(selected.slice(0, ISSUE_MANY_MAX))
      const summary = formatIssueManyResults(res?.results, itemsById)
      setBatchResult(summary)
      setConfirmOpen(false)
      setSelected([])
      invalidate(['letters', orgId])
      invalidate(['letter', orgId])
      invalidate(['disciplinary-cases', orgId])
      invalidate(['disciplinary-case', orgId])
    } catch (err) {
      setIssueError(err)
    } finally {
      issuingRef.current = false
      setIssuing(false)
    }
  }

  const colCount = showSelection ? 6 : 5

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Letters</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Letters waiting to be issued, and every letter sent.
          </p>
        </div>
        {canManage && (
          <div className="row-actions" style={{ margin: 0 }}>
            <Link className="btn secondary small-btn" to="/people/letter-templates">
              Letter templates
            </Link>
          </div>
        )}
      </div>

      <div className="tab-bar" role="tablist" aria-label="Filter letters by status" style={{ marginBottom: 12 }}>
        {LETTER_STATUS_TABS.map((tab) => {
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
            aria-label="Filter by letter type"
            value={letterType}
            onChange={(e) => updateFilter({ type: e.target.value })}
          >
            <option value="">All types</option>
            {typeOptions.map((t) => (
              <option key={t.code} value={t.code}>{t.label}</option>
            ))}
          </select>
          {workerId && (
            <button
              type="button"
              className="btn secondary small-btn"
              onClick={() => updateFilter({ worker_id: '' })}
            >
              One employee only · Show all
            </button>
          )}
        </div>

        {showSelection && selected.length > 0 && (
          <div className="row-actions" style={{ margin: 0 }}>
            <span className="small muted">
              {selected.length} selected{atLimit ? ` (max ${ISSUE_MANY_MAX})` : ''}
            </span>
            <button
              type="button"
              className="btn secondary small-btn"
              onClick={() => setSelected([])}
              disabled={issuing}
            >
              Clear
            </button>
            <button
              type="button"
              className="btn small-btn"
              onClick={() => {
                setIssueError(null)
                setConfirmOpen(true)
              }}
              disabled={issuing}
            >
              Issue selected
            </button>
          </div>
        )}
      </div>

      <ErrorBanner error={query.error} onRetry={query.reload} />
      {batchResult && (
        <div
          className={`alert ${batchResult.failed.length > 0 ? 'warning' : 'success'}`}
          role="status"
          style={{ marginBottom: 14 }}
        >
          <div className="row-actions" style={{ justifyContent: 'space-between', alignItems: 'center', margin: 0 }}>
            <strong>
              Issued {batchResult.succeeded.length} of {batchResult.succeeded.length + batchResult.failed.length} letters
              {batchResult.failed.length > 0 ? ` — ${batchResult.failed.length} failed` : '.'}
            </strong>
            <button type="button" className="link-btn" onClick={() => setBatchResult(null)}>
              Dismiss
            </button>
          </div>
          {batchResult.succeeded.length > 0 && (
            <ul className="ltr-result-list">
              {batchResult.succeeded.map((item) => (
                <li key={item.letterId}>
                  <Link to={`/people/letters/${item.letterId}`}>{item.label}</Link>
                  <span className="mono small">{item.number || 'Issued'}</span>
                </li>
              ))}
            </ul>
          )}
          {batchResult.failed.length > 0 && (
            <ul className="ltr-result-list" style={{ marginTop: 10 }}>
              {batchResult.failed.map((item) => (
                <li key={item.letterId}>
                  <Link to={`/people/letters/${item.letterId}`}>{item.label}</Link>
                  <span className="small">{item.reason}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {query.loading && !query.data ? (
        <TableSkeleton />
      ) : (
        <>
          <div className={`panel${query.refreshing ? ' is-refreshing' : ''}`} style={{ padding: 0, overflowX: 'auto' }}>
            <table className="table-plain">
              <thead>
                <tr>
                  {showSelection && (
                    <th className="ltr-check-col">
                      <input
                        type="checkbox"
                        aria-label="Select all drafts on this page"
                        checked={allVisibleSelected}
                        onChange={toggleAllVisible}
                      />
                    </th>
                  )}
                  <th>Employee</th>
                  <th>Type and subject</th>
                  <th>Number</th>
                  <th>Date</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={colCount} className="center-note">
                      {status === 'draft'
                        ? 'No draft letters are waiting to be issued.'
                        : 'No letters match these filters.'}
                    </td>
                  </tr>
                ) : (
                  rows.map((letter) => {
                    const isDraft = canManage && letter.status === 'draft'
                    const checked = selectedSet.has(letter.id)
                    const dateValue = letter.issued_at || letter.letter_date || letter.created_at
                    return (
                      <tr key={letter.id}>
                        {showSelection && (
                          <td className="ltr-check-col">
                            {isDraft && (
                              <input
                                type="checkbox"
                                aria-label={`Select ${letter.worker_name} — ${letter.subject}`}
                                checked={checked}
                                disabled={!checked && atLimit}
                                onChange={() => toggleOne(letter.id)}
                              />
                            )}
                          </td>
                        )}
                        <td>
                          <Link className="ltr-row-link" to={`/people/letters/${letter.id}`}>
                            {letter.worker_name}
                          </Link>
                          {letter.worker_code && (
                            <div className="muted small mono">{letter.worker_code}</div>
                          )}
                        </td>
                        <td>
                          <Link className="ltr-row-link" to={`/people/letters/${letter.id}`}>
                            {letter.subject}
                          </Link>
                          <div className="muted small">{letter.type_label}</div>
                        </td>
                        <td className="mono">{letter.number || <span className="muted">—</span>}</td>
                        <td className="ltr-date">{formatDate(dateValue)}</td>
                        <td><StatusBadge status={letter.status} label={letterStatusLabel(letter.status)} /></td>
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

      {confirmOpen && (
        <Dialog title={`Issue ${selected.length} ${selected.length === 1 ? 'letter' : 'letters'}?`} onClose={() => !issuing && setConfirmOpen(false)}>
          <p className="dialog-intro">
            These letters will be numbered, saved as PDFs and sent to the employees. Issued letters cannot be changed afterwards.
          </p>
          <ErrorBanner error={issueError} />
          <div className="dialog-actions">
            <button type="button" className="btn secondary" onClick={() => setConfirmOpen(false)} disabled={issuing}>
              Cancel
            </button>
            <button type="button" className="btn" onClick={confirmIssueSelected} disabled={issuing} aria-busy={issuing}>
              {issuing ? 'Issuing…' : 'Issue selected'}
            </button>
          </div>
        </Dialog>
      )}
    </div>
  )
}
