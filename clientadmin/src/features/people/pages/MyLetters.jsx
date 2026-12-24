import { useMemo, useState } from 'react'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { useCursorPaging } from '@/shared/api/usePaging.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import Pager from '@/shared/components/Pager.jsx'
import { PanelSkeleton, TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { acknowledgeMyLetter, getMyLetter, getMyLetterFile, getMyLetters } from '../api.js'
import LetterFileButton from '../components/letters/LetterFileButton.jsx'
import MyExplanationRequests from '../components/warnings/MyExplanationRequests.jsx'
import {
  ackMethodLabel,
  canAcknowledgeMyLetter,
  countWaitingLetters,
  isWaitingForAcknowledgement,
  isWarningLetter,
  letterStatusLabel,
} from '../letters.js'
import { formatDate, formatDateTime } from '../utils.js'
import '../letters.css'

function MyLetterViewDialog({ orgId, letterId, onSelectLetter, onRequestAck, onClose }) {
  const [error, setError] = useState(null)
  const query = useQuery(
    ['my-letter', orgId, letterId],
    ({ signal }) => getMyLetter(letterId, { signal }),
    { enabled: Boolean(orgId && letterId) },
  )
  const letter = query.data

  return (
    <Dialog title={letter?.subject || 'Letter'} onClose={onClose} wide>
      <ErrorBanner error={query.error || error} onRetry={query.reload} />
      {query.loading && !letter ? (
        <PanelSkeleton panels={1} lines={6} />
      ) : letter ? (
        <>
          <div className="row-actions wrap" style={{ justifyContent: 'space-between', alignItems: 'center', margin: '0 0 14px' }}>
            <div className="small muted">
              {letter.type_label}
              {letter.number && <> · <span className="mono">{letter.number}</span></>}
              {' · '}
              <StatusBadge status={letter.status} label={letterStatusLabel(letter.status)} />
            </div>
            <div className="row-actions" style={{ margin: 0 }}>
              {letter.has_file && (
                <LetterFileButton
                  label="Open PDF"
                  loadLink={() => getMyLetterFile(letter.id)}
                  onError={setError}
                />
              )}
              {canAcknowledgeMyLetter(letter) && (
                <button
                  type="button"
                  className="btn small-btn"
                  onClick={() => onRequestAck(letter)}
                >
                  I acknowledge receiving this letter
                </button>
              )}
            </div>
          </div>

          {isWarningLetter(letter) && canAcknowledgeMyLetter(letter) && (
            <div className="alert warning" role="note" style={{ marginBottom: 14 }}>
              This confirms you received the letter, not that you agree with it.
            </div>
          )}

          {(letter.replaces_id || letter.replaced_by_id) && (
            <div className="alert" style={{ marginBottom: 14 }}>
              {letter.replaces_id && (
                <div>
                  Replaces an earlier letter.{' '}
                  <button type="button" className="link-btn" onClick={() => onSelectLetter(letter.replaces_id)}>
                    Open replaced letter
                  </button>
                </div>
              )}
              {letter.replaced_by_id && (
                <div>
                  A newer version replaces this letter.{' '}
                  <button type="button" className="link-btn" onClick={() => onSelectLetter(letter.replaced_by_id)}>
                    Open replacement letter
                  </button>
                </div>
              )}
            </div>
          )}

          <dl className="ltr-meta-grid" style={{ marginBottom: 14 }}>
            <div>
              <dt>Date</dt>
              <dd>{letter.issued_at ? formatDateTime(letter.issued_at) : letter.letter_date ? formatDate(letter.letter_date) : '—'}</dd>
            </div>
            <div>
              <dt>Number</dt>
              <dd className="mono">{letter.number || '—'}</dd>
            </div>
          </dl>

          {letter.status === 'filed' ? (
            <p className="muted small" style={{ margin: '0 0 14px' }}>
              This letter is kept as a file. Use Open PDF to read it.
            </p>
          ) : (
            <div className="panel" style={{ marginBottom: 14, background: 'var(--surface-2)' }}>
              <p className="ltr-paper">{letter.body}</p>
            </div>
          )}

          {(letter.acknowledgements || []).length > 0 && (
            <div>
              <h3 style={{ fontSize: 14, margin: '0 0 8px' }}>Acknowledgement</h3>
              <ul className="ltr-ack-list">
                {letter.acknowledgements.map((ack) => (
                  <li key={ack.id} className="ltr-ack-item">
                    <strong>{ackMethodLabel(ack.method)}</strong>
                    <div className="muted small">{formatDateTime(ack.acknowledged_at)}</div>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </>
      ) : null}

      <div className="dialog-actions">
        <button type="button" className="btn secondary" onClick={onClose}>
          Close
        </button>
      </div>
    </Dialog>
  )
}

export default function MyLetters() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const paging = useCursorPaging(25)

  const query = useQuery(
    ['my-letters', orgId, user?.id, { limit: paging.limit, cursor: paging.cursor }],
    ({ signal }) => getMyLetters({ limit: paging.limit, cursor: paging.cursor }, { signal }),
    { enabled: Boolean(orgId), keepPrevious: true },
  )
  const rows = useMemo(() => (Array.isArray(query.data?.data) ? query.data.data : []), [query.data])
  const waitingCount = useMemo(() => countWaitingLetters(rows), [rows])
  const firstWaiting = useMemo(() => rows.find(isWaitingForAcknowledgement) || null, [rows])

  const [viewingId, setViewingId] = useState(null)
  const [ackTarget, setAckTarget] = useState(null)
  const [acking, setAcking] = useState(false)
  const [actionError, setActionError] = useState(null)
  const [notice, setNotice] = useState('')

  async function confirmAck() {
    if (!ackTarget) return
    setActionError(null)
    setNotice('')
    setAcking(true)
    try {
      const updated = await acknowledgeMyLetter(ackTarget.id)
      invalidate(['my-letters', orgId])
      invalidate(['my-letter', orgId, ackTarget.id])
      setAckTarget(null)
      setNotice(`Acknowledged "${updated.subject || updated.type_label}".`)
    } catch (err) {
      if (err) setActionError(err)
    } finally {
      setAcking(false)
    }
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>My letters</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Official letters issued to you. Open the PDF and confirm when you have received one.
          </p>
        </div>
      </div>

      <MyExplanationRequests orgId={orgId} userId={user?.id} />

      <ErrorBanner error={query.error || actionError} onRetry={query.reload} />
      {notice && <div className="alert success" role="status">{notice}</div>}

      {waitingCount > 0 && (
        <div className="ltr-my-waiting-card" role="status">
          <div>
            <strong>
              {waitingCount === 1
                ? '1 letter is waiting for your acknowledgement'
                : `${waitingCount} letters are waiting for your acknowledgement`}
            </strong>
            <span className="small">
              Open the letter to read it, then confirm you received it.
            </span>
          </div>
          {firstWaiting && (
            <button
              type="button"
              className="btn small-btn"
              onClick={() => {
                setActionError(null)
                setViewingId(firstWaiting.id)
              }}
            >
              Review and acknowledge
            </button>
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
                  <th>Letter</th>
                  <th>Number</th>
                  <th>Date</th>
                  <th>Status</th>
                  <th className="right">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="center-note">
                      You have no letters yet.
                    </td>
                  </tr>
                ) : (
                  rows.map((letter) => {
                    const waiting = isWaitingForAcknowledgement(letter)
                    const canAck = canAcknowledgeMyLetter(letter)
                    const dateValue = letter.issued_at || letter.letter_date
                    return (
                      <tr key={letter.id} className={waiting ? 'ltr-row-waiting' : undefined}>
                        <td>
                          <button
                            type="button"
                            className="link-btn ltr-row-link"
                            style={{ textAlign: 'left', padding: 0 }}
                            onClick={() => {
                              setActionError(null)
                              setViewingId(letter.id)
                            }}
                          >
                            {letter.subject}
                          </button>
                          <div className="muted small">
                            {letter.type_label}
                            {waiting && <span> · Waiting for your acknowledgement</span>}
                          </div>
                        </td>
                        <td className="mono">{letter.number || <span className="muted">—</span>}</td>
                        <td className="ltr-date">{dateValue ? formatDate(dateValue) : <span className="muted">—</span>}</td>
                        <td><StatusBadge status={letter.status} label={letterStatusLabel(letter.status)} /></td>
                        <td className="right">
                          <div className="row-actions wrap" style={{ justifyContent: 'flex-end', margin: 0 }}>
                            {letter.has_file && (
                              <LetterFileButton
                                label="Open PDF"
                                loadLink={() => getMyLetterFile(letter.id)}
                                onError={setActionError}
                              />
                            )}
                            {canAck && (
                              <button
                                type="button"
                                className="btn small-btn"
                                onClick={() => {
                                  setActionError(null)
                                  setAckTarget(letter)
                                }}
                              >
                                I acknowledge receiving this letter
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
          <Pager {...paging.pagerProps(query.data)} disabled={query.loading || query.refreshing} />
        </>
      )}

      {viewingId && (
        <MyLetterViewDialog
          orgId={orgId}
          letterId={viewingId}
          onSelectLetter={(nextId) => setViewingId(nextId)}
          onRequestAck={(letter) => {
            setActionError(null)
            setAckTarget(letter)
          }}
          onClose={() => setViewingId(null)}
        />
      )}

      {ackTarget && (
        <Dialog title="Acknowledge this letter?" onClose={() => !acking && setAckTarget(null)}>
          <p className="dialog-intro">
            Confirm that you have received <strong>{ackTarget.subject || ackTarget.type_label}</strong>. Your name, the date and time, and a fingerprint of the file will be recorded.
          </p>
          {isWarningLetter(ackTarget) && (
            <div className="alert warning" role="note" style={{ marginBottom: 14 }}>
              This confirms you received the letter, not that you agree with it.
            </div>
          )}
          <ErrorBanner error={actionError} />
          <div className="dialog-actions">
            <button type="button" className="btn secondary" onClick={() => setAckTarget(null)} disabled={acking}>
              Cancel
            </button>
            <button type="button" className="btn" onClick={confirmAck} disabled={acking} aria-busy={acking}>
              {acking ? 'Saving…' : 'I acknowledge receiving this letter'}
            </button>
          </div>
        </Dialog>
      )}
    </div>
  )
}
