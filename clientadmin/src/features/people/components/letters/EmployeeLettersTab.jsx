import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useCursorPaging } from '@/shared/api/usePaging.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import Pager from '@/shared/components/Pager.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { getLetters } from '../../api.js'
import { letterStatusLabel } from '../../letters.js'
import { formatDate } from '../../utils.js'
import FileOldLetterDialog from './FileOldLetterDialog.jsx'
import '../../letters.css'

// Employee Profile -> Letters tab (requires people.letter.read).
export default function EmployeeLettersTab({ orgId, workerId, workerName, canManage, canSeePay, canSeeDiscipline = false }) {
  const paging = useCursorPaging(25)
  const [uploadOpen, setUploadOpen] = useState(false)
  const [notice, setNotice] = useState('')

  const query = useQuery(
    ['letters', orgId, { worker_id: workerId, limit: paging.limit, cursor: paging.cursor }],
    ({ signal }) => getLetters({ worker_id: workerId, limit: paging.limit, cursor: paging.cursor }, { signal }),
    { enabled: Boolean(orgId && workerId), keepPrevious: true },
  )
  const rows = useMemo(() => (Array.isArray(query.data?.data) ? query.data.data : []), [query.data])

  return (
    <div>
      <div className="page-head" style={{ marginBottom: 12 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: 16 }}>Letters</h2>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Letters prepared, issued and filed for {workerName || 'this employee'}.
          </p>
        </div>
        {canManage && (
          <button
            type="button"
            className="btn small-btn"
            onClick={() => {
              setNotice('')
              setUploadOpen(true)
            }}
          >
            Add an old letter
          </button>
        )}
      </div>

      <ErrorBanner error={query.error} onRetry={query.reload} />
      {notice && <div className="alert success" role="status">{notice}</div>}

      {query.loading && !query.data ? (
        <TableSkeleton rows={4} cols={4} />
      ) : (
        <>
          <div className={`panel${query.refreshing ? ' is-refreshing' : ''}`} style={{ padding: 0, overflowX: 'auto' }}>
            <table className="table-plain">
              <thead>
                <tr>
                  <th>Type and subject</th>
                  <th>Number</th>
                  <th>Date</th>
                  <th>Status</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={4} className="center-note">
                      No letters on file for this employee yet.
                    </td>
                  </tr>
                ) : (
                  rows.map((letter) => {
                    const dateValue = letter.issued_at || letter.letter_date || letter.created_at
                    return (
                      <tr key={letter.id}>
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

      {uploadOpen && (
        <FileOldLetterDialog
          workerId={workerId}
          workerName={workerName}
          canSeePay={canSeePay}
          canSeeDiscipline={canSeeDiscipline}
          onClose={() => setUploadOpen(false)}
          onSaved={(saved) => {
            setUploadOpen(false)
            invalidate(['letters', orgId])
            setNotice(`Filed "${saved.subject}".`)
          }}
        />
      )}
    </div>
  )
}
