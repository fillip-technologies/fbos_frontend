import { useMemo, useState } from 'react'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { todayIso } from '@/shared/utils/dates.js'
import {
  getMyDisciplinaryCase,
  getMyDisciplinaryCases,
  replyToMyDisciplinaryCase,
} from '../../api.js'
import { formatDate, formatDateTime } from '../../utils.js'
import {
  REPLY_MAX,
  activeWarningState,
  caseCategoryLabel,
  caseDecisionLabel,
  isReplyLate,
  myCaseStatusLabel,
  validateMyReply,
} from '../../warnings.js'
import Field from '../Field.jsx'
import CountedTextarea from './CountedTextarea.jsx'
import '../../letters.css'
import '../../warnings.css'

function MyCaseDialog({ orgId, caseId, onClose, onReplied }) {
  const today = todayIso()
  const query = useQuery(
    ['my-disciplinary-case', orgId, caseId],
    ({ signal }) => getMyDisciplinaryCase(caseId, { signal }),
    { enabled: Boolean(orgId && caseId) },
  )
  const item = query.data

  const [replyText, setReplyText] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [discardAsk, setDiscardAsk] = useState(false)
  const [clientError, setClientError] = useState('')
  const [submitError, setSubmitError] = useState(null)
  const [sending, setSending] = useState(false)

  const hasUnsentReply = item?.status === 'awaiting_reply' && replyText.trim().length > 0
  const late = item ? isReplyLate(item, today) : false
  const warningState = item && item.status === 'closed' ? activeWarningState({ ...item, status: 'decided' }) : null

  function requestClose() {
    if (sending) return
    if (hasUnsentReply) {
      setDiscardAsk(true)
      return
    }
    onClose()
  }

  function handleReview(e) {
    e.preventDefault()
    setSubmitError(null)
    const errs = validateMyReply({ text: replyText })
    if (errs.text) {
      setClientError(errs.text)
      return
    }
    setClientError('')
    setDiscardAsk(false)
    setConfirming(true)
  }

  async function handleSend() {
    setSubmitError(null)
    setSending(true)
    try {
      const updated = await replyToMyDisciplinaryCase(caseId, { text: replyText.trim() })
      query.setData(updated)
      setConfirming(false)
      setReplyText('')
      onReplied(updated)
    } catch (err) {
      setSubmitError(err)
      setConfirming(false)
    } finally {
      setSending(false)
    }
  }

  return (
    <Dialog title={item ? `Request for explanation · ${item.code}` : 'Request for explanation'} onClose={requestClose} wide>
      <ErrorBanner error={query.error || submitError} onRetry={query.reload} />

      {query.loading && !item ? (
        <PanelSkeleton panels={1} lines={5} />
      ) : item ? (
        <>
          <dl className="ltr-meta-grid" style={{ marginBottom: 14 }}>
            <div>
              <dt>About</dt>
              <dd>{caseCategoryLabel(item.category)}</dd>
            </div>
            <div>
              <dt>Incident date</dt>
              <dd className="ltr-date">{formatDate(item.incident_date)}</dd>
            </div>
            <div>
              <dt>Due date</dt>
              <dd className="ltr-date">
                {item.reply_due_date ? formatDate(item.reply_due_date) : '—'}
                {late && <span style={{ marginLeft: 8 }}><StatusBadge status="warn-overdue" label="Late" /></span>}
              </dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd><StatusBadge status={item.status} label={myCaseStatusLabel(item.status)} /></dd>
            </div>
          </dl>

          <div className="panel" style={{ marginBottom: 14, background: 'var(--surface-2)' }}>
            <div className="small muted" style={{ marginBottom: 4 }}>Incident details</div>
            <p className="warn-text-block">{item.description}</p>
          </div>

          {item.status === 'awaiting_reply' && (
            confirming ? (
              <div>
                <p className="dialog-intro" style={{ marginBottom: 10 }}>
                  Send this reply? You can send your reply only once and cannot edit it afterwards.
                </p>
                {late && (
                  <div className="alert warning" role="status" style={{ marginBottom: 12 }}>
                    This reply is past the due date, so it will be recorded as late.
                  </div>
                )}
                <div className="warn-confirm-box">
                  <p className="warn-text-block">{replyText.trim()}</p>
                </div>
                <div className="dialog-actions">
                  <button type="button" className="btn secondary" onClick={() => setConfirming(false)} disabled={sending}>
                    Keep writing
                  </button>
                  <button type="button" className="btn" onClick={handleSend} disabled={sending} aria-busy={sending}>
                    {sending ? 'Sending…' : 'Send reply'}
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleReview}>
                {late && (
                  <div className="alert warning" role="status" style={{ marginBottom: 12 }}>
                    The due date has passed. You can still send your reply, and it will be marked as late.
                  </div>
                )}
                <Field
                  label="Write your reply"
                  required
                  error={clientError}
                  hint="You can send your reply only once."
                >
                  <CountedTextarea
                    rows={8}
                    maxLength={REPLY_MAX}
                    value={replyText}
                    onChange={(e) => {
                      setReplyText(e.target.value)
                      if (clientError) setClientError('')
                      if (discardAsk) setDiscardAsk(false)
                    }}
                  />
                </Field>

                {discardAsk && (
                  <div className="warn-discard-bar" role="alert">
                    <span className="small"><strong>Discard your unsent reply?</strong> What you typed will be lost.</span>
                    <div className="row-actions" style={{ margin: 0 }}>
                      <button type="button" className="btn secondary small-btn" onClick={() => setDiscardAsk(false)}>
                        Keep writing
                      </button>
                      <button type="button" className="btn danger small-btn" onClick={onClose}>
                        Discard reply
                      </button>
                    </div>
                  </div>
                )}

                <div className="dialog-actions">
                  <button type="button" className="btn secondary" onClick={requestClose}>
                    Close
                  </button>
                  <button type="submit" className="btn">
                    Review and send
                  </button>
                </div>
              </form>
            )
          )}

          {item.status !== 'awaiting_reply' && item.reply_text && (
            <div className="panel" style={{ marginBottom: 14 }}>
              <div className="row-actions" style={{ justifyContent: 'space-between', alignItems: 'baseline', margin: '0 0 6px' }}>
                <h3 style={{ fontSize: 14, margin: 0 }}>Your reply</h3>
                {item.replied_at && <span className="small muted">{formatDateTime(item.replied_at)}</span>}
              </div>
              <p className="warn-text-block">{item.reply_text}</p>
            </div>
          )}

          {item.status === 'closed' && item.decision && (
            <div className="panel" style={{ marginBottom: 14, background: 'var(--surface-2)' }}>
              <div className="row-actions" style={{ justifyContent: 'space-between', alignItems: 'center', margin: '0 0 8px' }}>
                <h3 style={{ fontSize: 14, margin: 0 }}>Outcome: {caseDecisionLabel(item.decision)}</h3>
                {warningState === 'active' && (
                  <StatusBadge status="warn-active" label={`Active until ${formatDate(item.active_until)}`} />
                )}
                {warningState === 'expired' && (
                  <StatusBadge status="warn-expired" label={`Expired ${formatDate(item.active_until)}`} />
                )}
              </div>
              {item.decision_reason && <p className="warn-text-block">{item.decision_reason}</p>}
            </div>
          )}

          {item.status !== 'awaiting_reply' && (
            <div className="dialog-actions">
              <button type="button" className="btn secondary" onClick={onClose}>
                Close
              </button>
            </div>
          )}
        </>
      ) : (
        <div className="dialog-actions">
          <button type="button" className="btn secondary" onClick={onClose}>
            Close
          </button>
        </div>
      )}
    </Dialog>
  )
}

export default function MyExplanationRequests({ orgId, userId }) {
  const today = todayIso()
  const [selectedId, setSelectedId] = useState(null)
  const [notice, setNotice] = useState('')

  const query = useQuery(
    ['my-disciplinary-cases', orgId, userId],
    ({ signal }) => getMyDisciplinaryCases({ limit: 50 }, { signal }),
    { enabled: Boolean(orgId) },
  )
  const rows = useMemo(() => (Array.isArray(query.data?.data) ? query.data.data : []), [query.data])

  // Render nothing while loading or when there are no requests (prompt: "shown only when there are cases").
  if (query.error) {
    return (
      <section className="warn-my-section">
        <ErrorBanner error={query.error} onRetry={query.reload} />
      </section>
    )
  }
  if (!query.data || rows.length === 0) return null

  return (
    <section className="warn-my-section" aria-labelledby="my-explanations-heading">
      <div className="page-head" style={{ marginBottom: 10 }}>
        <div>
          <h2 id="my-explanations-heading" style={{ fontSize: 17, margin: 0 }}>Requests for your explanation</h2>
          <p className="muted small" style={{ margin: '2px 0 0' }}>
            Respond in writing when asked, or view completed outcomes.
          </p>
        </div>
      </div>

      {notice && <div className="alert success" role="status">{notice}</div>}

      <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
        <table className="table-plain">
          <thead>
            <tr>
              <th>What it is about</th>
              <th>Due date</th>
              <th>Status</th>
              <th className="right">Action</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((item) => {
              const late = isReplyLate(item, today)
              const waiting = item.status === 'awaiting_reply'
              const warningState = item.status === 'closed' ? activeWarningState({ ...item, status: 'decided' }) : null
              return (
                <tr key={item.id} className={waiting ? 'ltr-row-waiting' : undefined}>
                  <td>
                    <button
                      type="button"
                      className="link-btn ltr-row-link"
                      style={{ textAlign: 'left', padding: 0 }}
                      onClick={() => {
                        setNotice('')
                        setSelectedId(item.id)
                      }}
                    >
                      {caseCategoryLabel(item.category)}
                    </button>
                    <div className="muted small">
                      <span className="mono">{item.code}</span> · Incident <span className="ltr-date">{formatDate(item.incident_date)}</span>
                    </div>
                    {item.status === 'closed' && item.decision && (
                      <div className="small" style={{ marginTop: 2 }}>
                        {caseDecisionLabel(item.decision)}
                        {warningState === 'active' && <> · active until <span className="ltr-date">{formatDate(item.active_until)}</span></>}
                        {warningState === 'expired' && <> · expired <span className="ltr-date">{formatDate(item.active_until)}</span></>}
                      </div>
                    )}
                  </td>
                  <td className="ltr-date">
                    {item.reply_due_date ? formatDate(item.reply_due_date) : <span className="muted">—</span>}
                    {late && (
                      <div style={{ marginTop: 2 }}>
                        <StatusBadge status="warn-overdue" label="Late" />
                      </div>
                    )}
                  </td>
                  <td><StatusBadge status={item.status} label={myCaseStatusLabel(item.status)} /></td>
                  <td className="right">
                    <button
                      type="button"
                      className={waiting ? 'btn small-btn' : 'btn secondary small-btn'}
                      onClick={() => {
                        setNotice('')
                        setSelectedId(item.id)
                      }}
                    >
                      {waiting ? 'Write your reply' : 'View'}
                    </button>
                  </td>
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>

      {selectedId && (
        <MyCaseDialog
          orgId={orgId}
          caseId={selectedId}
          onClose={() => setSelectedId(null)}
          onReplied={(updated) => {
            invalidate(['my-disciplinary-cases', orgId])
            invalidate(['my-disciplinary-case', orgId, updated.id])
            setNotice(`Your reply for ${updated.code} has been sent.`)
          }}
        />
      )}
    </section>
  )
}
