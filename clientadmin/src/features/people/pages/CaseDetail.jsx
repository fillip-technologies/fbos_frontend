import { useEffect, useMemo, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { DetailSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { getDisciplinaryCase } from '../api.js'
import AskExplanationDialog from '../components/warnings/AskExplanationDialog.jsx'
import DecideCaseDialog from '../components/warnings/DecideCaseDialog.jsx'
import EditCaseDialog from '../components/warnings/EditCaseDialog.jsx'
import RecordReplyDialog from '../components/warnings/RecordReplyDialog.jsx'
import WithdrawCaseDialog from '../components/warnings/WithdrawCaseDialog.jsx'
import { LETTER_TYPE_LABELS, letterStatusLabel } from '../letters.js'
import useUserNames from '../useUserNames.js'
import { formatDate, formatDateTime } from '../utils.js'
import {
  activeWarningState,
  buildCaseActivity,
  caseCategoryLabel,
  caseDecisionLabel,
  caseNextStep,
  caseStatusLabel,
  formatMonths,
} from '../warnings.js'
import '../letters.css'
import '../warnings.css'

export default function CaseDetail() {
  const { id } = useParams()
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const { nameOf } = useUserNames(orgId)

  const canReadLetters = hasAccess(user, ACCESS.letters)

  const query = useQuery(
    ['disciplinary-case', orgId, id],
    ({ signal }) => getDisciplinaryCase(id, { signal }),
    { enabled: Boolean(orgId && id) },
  )
  const item = query.data

  const [dialog, setDialog] = useState(null) // 'edit' | 'ask' | 'reply' | 'decide' | 'withdraw'
  const [notice, setNotice] = useState('')

  useEffect(() => {
    setDialog(null)
    setNotice('')
  }, [id])

  const activity = useMemo(() => buildCaseActivity(item), [item])

  if (query.loading && !item) {
    return <DetailSkeleton />
  }

  if (!item) {
    return (
      <div>
        <p className="small" style={{ margin: '0 0 12px' }}>
          <Link to="/people/warnings">← Warnings</Link>
        </p>
        <ErrorBanner error={query.error} onRetry={query.reload} />
      </div>
    )
  }

  const actions = item.actions || {}
  const letters = Array.isArray(item.letters) ? item.letters : []
  const earlierWarnings = Array.isArray(item.earlier_active_warnings) ? item.earlier_active_warnings : []
  const hasNoticeDraft = letters.some((l) => l.letter_type === 'explanation_notice' && l.status === 'draft')
  const nextStep = caseNextStep(item, { currentUserId: user?.id, canReadLetters })
  const wState = activeWarningState(item)
  // Worth saying only while a decision is still to come, and not twice.
  const showBlockedReason =
    Boolean(actions.decide_blocked_reason) &&
    !['decided', 'withdrawn'].includes(item.status) &&
    actions.decide_blocked_reason !== nextStep?.summary

  function onCaseSaved(updated, message) {
    query.setData(updated)
    invalidate(['disciplinary-cases', orgId])
    invalidate(['letters', orgId])
    invalidate(['letter', orgId])
    setDialog(null)
    setNotice(message)
  }

  return (
    <div>
      <p className="small" style={{ margin: '0 0 12px' }}>
        <Link to="/people/warnings">← Warnings</Link>
      </p>

      <div className="page-head">
        <div>
          <h1 style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
            <span className="mono">{item.code}</span>
            <StatusBadge status={item.status} label={caseStatusLabel(item.status)} />
            {wState === 'active' && <StatusBadge status="warn-active" label="Active warning" />}
            {wState === 'expired' && <StatusBadge status="warn-expired" label="Expired" />}
          </h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            {caseCategoryLabel(item.category)} for{' '}
            <Link to={`/people/employees/${item.worker_id}?employee_tab=warnings`}>{item.worker_name}</Link>
            {item.worker_code && <> · <span className="mono">{item.worker_code}</span></>}
            {' · '}Incident <span className="ltr-date">{formatDate(item.incident_date)}</span>
          </p>
        </div>

        <div className="row-actions wrap" style={{ margin: 0 }}>
          {actions.edit && (
            <button type="button" className="btn secondary small-btn" onClick={() => setDialog('edit')}>
              Edit
            </button>
          )}
          {actions.withdraw && (
            <button type="button" className="btn danger-outline small-btn" onClick={() => setDialog('withdraw')}>
              Withdraw
            </button>
          )}
        </div>
      </div>

      <ErrorBanner error={query.error} onRetry={query.reload} />
      {notice && <div className="alert success" role="status">{notice}</div>}

      {/* Next step box */}
      {nextStep && (
        <section className={`warn-next-box tone-${nextStep.tone}`} aria-labelledby="warn-next-heading">
          <div>
            <div className="warn-next-label">
              {['outcome', 'withdrawn'].includes(nextStep.kind) ? 'Outcome' : 'Next step'}
            </div>
            <h2 id="warn-next-heading" className="warn-next-title">{nextStep.title}</h2>
            <p className="warn-next-summary">
              {nextStep.summary}
              {nextStep.kind === 'waiting' && nextStep.dueDate && (
                <>
                  {' '}Reply due <span className="ltr-date"><strong>{formatDate(nextStep.dueDate)}</strong></span>
                  {nextStep.overdue && <> (overdue)</>}.
                </>
              )}
              {nextStep.kind === 'outcome' && nextStep.activeUntil && (
                <>
                  {' '}
                  {nextStep.warningState === 'active' ? 'Active until ' : 'Expired on '}
                  <span className="ltr-date"><strong>{formatDate(nextStep.activeUntil)}</strong></span>.
                </>
              )}
            </p>
            {nextStep.kind === 'issue_notice' && (
              <p className="small muted" style={{ margin: '6px 0 0' }}>
                Correcting the case details also rewrites this draft, so manual changes to the letter text are lost.
                {!nextStep.canOpenLetter && ' Someone with access to letters must issue it.'}
              </p>
            )}
            {nextStep.kind === 'issue_warning' && (
              <p className="small muted" style={{ margin: '6px 0 0' }}>
                {nextStep.isReporter
                  ? 'You reported this incident, so someone else must check and issue the warning letter.'
                  : !nextStep.canOpenLetter
                    ? 'Someone with access to letters must check and issue the warning letter.'
                    : 'Open the draft letter to check the wording and issue it.'}
              </p>
            )}
            {showBlockedReason && (
              <p className="small" style={{ margin: '8px 0 0', color: 'var(--ink-2)' }}>
                {actions.decide_blocked_reason}
              </p>
            )}
          </div>

          <div className="warn-next-actions">
            {nextStep.kind === 'ask_explanation' && nextStep.canAsk && (
              <button type="button" className="btn small-btn" onClick={() => setDialog('ask')}>
                Ask for an explanation
              </button>
            )}
            {nextStep.kind === 'issue_notice' && (
              <>
                {nextStep.canOpenLetter && (
                  <Link className="btn small-btn" to={`/people/letters/${nextStep.letterId}`}>
                    Open request letter
                  </Link>
                )}
                {nextStep.canChangeDueDate && (
                  <button type="button" className="btn secondary small-btn" onClick={() => setDialog('ask')}>
                    Change due date
                  </button>
                )}
              </>
            )}
            {nextStep.kind === 'waiting' && nextStep.canRecordReply && (
              <button type="button" className="btn secondary small-btn" onClick={() => setDialog('reply')}>
                Record a paper reply
              </button>
            )}
            {nextStep.kind === 'decide' && (
              <>
                <button type="button" className="btn small-btn" onClick={() => setDialog('decide')}>
                  Decide
                </button>
                {nextStep.canRecordReply && (
                  <button type="button" className="btn secondary small-btn" onClick={() => setDialog('reply')}>
                    Record a paper reply
                  </button>
                )}
              </>
            )}
            {nextStep.kind === 'issue_warning' && nextStep.canOpenLetter && !nextStep.isReporter && (
              <Link className="btn small-btn" to={`/people/letters/${nextStep.letterId}`}>
                Open warning letter
              </Link>
            )}
          </div>
        </section>
      )}

      <div className="warn-section-grid">
        <div className="warn-stack">
          {/* Incident */}
          <section className="panel" aria-labelledby="case-incident-heading">
            <h2 id="case-incident-heading" style={{ fontSize: 16, margin: '0 0 12px' }}>Incident</h2>
            <dl className="ltr-meta-grid" style={{ marginBottom: 14 }}>
              <div>
                <dt>Employee</dt>
                <dd>
                  <Link to={`/people/employees/${item.worker_id}?employee_tab=warnings`}>{item.worker_name}</Link>
                  {item.worker_code && <span className="muted small mono"> ({item.worker_code})</span>}
                </dd>
              </div>
              <div>
                <dt>Category</dt>
                <dd>{caseCategoryLabel(item.category)}</dd>
              </div>
              <div>
                <dt>Incident date</dt>
                <dd className="ltr-date">{formatDate(item.incident_date)}</dd>
              </div>
              {item.reply_due_date && (
                <div>
                  <dt>Reply due date</dt>
                  <dd className="ltr-date">
                    {formatDate(item.reply_due_date)}
                    {item.reply_overdue && (
                      <span style={{ marginLeft: 8 }}><StatusBadge status="warn-overdue" label="Overdue" /></span>
                    )}
                  </dd>
                </div>
              )}
            </dl>
            <div className="small muted" style={{ marginBottom: 4 }}>What happened (shown to the employee)</div>
            <p className="warn-text-block">{item.description}</p>
          </section>

          {/* Private note */}
          <section className="panel" aria-labelledby="case-note-heading">
            <div className="row-actions" style={{ justifyContent: 'space-between', alignItems: 'center', margin: '0 0 8px' }}>
              <h2 id="case-note-heading" style={{ fontSize: 16, margin: 0 }}>Private note</h2>
              <span className="warn-private-tag" style={{ margin: 0 }}>Only HR sees this</span>
            </div>
            {item.internal_note ? (
              <div className="warn-private-box">
                <p className="warn-text-block">{item.internal_note}</p>
              </div>
            ) : (
              <p className="muted small" style={{ margin: 0 }}>No private note recorded.</p>
            )}
          </section>

          {/* Reply */}
          {(item.reply_text || item.replied_at || item.status === 'awaiting_reply' || item.status === 'decided') && (
            <section className="panel" aria-labelledby="case-reply-heading">
              <div className="row-actions" style={{ justifyContent: 'space-between', alignItems: 'baseline', margin: '0 0 8px' }}>
                <h2 id="case-reply-heading" style={{ fontSize: 16, margin: 0 }}>Employee reply</h2>
                {item.replied_at && (
                  <span className="small muted">
                    {formatDateTime(item.replied_at)}
                    {item.reply_recorded_by
                      ? ` · written down by ${nameOf(item.reply_recorded_by, 'HR')}`
                      : ' · sent by employee'}
                  </span>
                )}
              </div>
              {item.reply_text ? (
                <p className="warn-text-block">{item.reply_text}</p>
              ) : (
                <p className="muted small" style={{ margin: 0 }}>
                  {item.status === 'awaiting_reply' ? 'No reply received yet.' : 'No reply was received.'}
                </p>
              )}
            </section>
          )}

          {/* Decision */}
          {item.decision && (
            <section className="panel" aria-labelledby="case-decision-heading">
              <div className="row-actions" style={{ justifyContent: 'space-between', alignItems: 'center', margin: '0 0 10px' }}>
                <h2 id="case-decision-heading" style={{ fontSize: 16, margin: 0 }}>Decision</h2>
                {wState === 'active' && (
                  <StatusBadge status="warn-active" label={`Active until ${formatDate(item.active_until)}`} />
                )}
                {wState === 'expired' && (
                  <StatusBadge status="warn-expired" label={`Expired ${formatDate(item.active_until)}`} />
                )}
                {wState === 'pending_issue' && (
                  <StatusBadge status="draft" label="Waiting for warning letter" />
                )}
              </div>
              <dl className="ltr-meta-grid" style={{ marginBottom: 12 }}>
                <div>
                  <dt>Outcome</dt>
                  <dd>{caseDecisionLabel(item.decision)}</dd>
                </div>
                {item.active_months ? (
                  <div>
                    <dt>Active period</dt>
                    <dd>{formatMonths(item.active_months)}</dd>
                  </div>
                ) : null}
                {item.active_until && (
                  <div>
                    <dt>Active until</dt>
                    <dd className="ltr-date">{formatDate(item.active_until)}</dd>
                  </div>
                )}
                {item.decided_at && (
                  <div>
                    <dt>Decided</dt>
                    <dd>{formatDateTime(item.decided_at)}</dd>
                  </div>
                )}
              </dl>
              {item.decision_reason && (
                <>
                  <div className="small muted" style={{ marginBottom: 4 }}>Reason (printed in the letter)</div>
                  <p className="warn-text-block">{item.decision_reason}</p>
                </>
              )}
            </section>
          )}

          {/* Withdrawal */}
          {item.status === 'withdrawn' && item.withdraw_reason && (
            <section className="panel" aria-labelledby="case-withdraw-heading">
              <h2 id="case-withdraw-heading" style={{ fontSize: 16, margin: '0 0 8px' }}>Withdrawal reason</h2>
              <p className="warn-text-block">{item.withdraw_reason}</p>
            </section>
          )}
        </div>

        <div className="warn-stack">
          {/* Letters */}
          <section className="panel" aria-labelledby="case-letters-heading">
            <h2 id="case-letters-heading" style={{ fontSize: 16, margin: '0 0 10px' }}>Letters</h2>
            {letters.length === 0 ? (
              <p className="muted small" style={{ margin: 0 }}>No letters created for this case yet.</p>
            ) : (
              <ul className="warn-earlier-list">
                {letters.map((letter) => (
                  <li key={letter.id} className="warn-earlier-item">
                    <div>
                      <div style={{ fontWeight: 500 }}>
                        {canReadLetters ? (
                          <Link className="ltr-row-link" to={`/people/letters/${letter.id}`}>
                            {LETTER_TYPE_LABELS[letter.letter_type] || letter.letter_type}
                          </Link>
                        ) : (
                          LETTER_TYPE_LABELS[letter.letter_type] || letter.letter_type
                        )}
                      </div>
                      <div className="small muted mono">{letter.number || 'Not numbered yet'}</div>
                    </div>
                    <StatusBadge status={letter.status} label={letterStatusLabel(letter.status)} />
                  </li>
                ))}
              </ul>
            )}
            {!canReadLetters && letters.length > 0 && (
              <p className="small muted" style={{ margin: '10px 0 0' }}>
                Someone with access to letters must open or issue these letters.
              </p>
            )}
          </section>

          {/* Earlier active warnings */}
          <section className="panel" aria-labelledby="case-earlier-heading">
            <h2 id="case-earlier-heading" style={{ fontSize: 16, margin: '0 0 10px' }}>Earlier active warnings</h2>
            {earlierWarnings.length === 0 ? (
              <p className="muted small" style={{ margin: 0 }}>No earlier active warnings on file.</p>
            ) : (
              <ul className="warn-earlier-list">
                {earlierWarnings.map((w) => (
                  <li key={w.id} className="warn-earlier-item">
                    <div>
                      <Link className="ltr-row-link mono" to={`/people/warnings/${w.id}`}>
                        {w.code}
                      </Link>
                      <div className="small muted">{caseDecisionLabel(w.decision)}</div>
                    </div>
                    <span className="small ltr-date">Until {formatDate(w.active_until)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {/* Activity: who did what and when */}
          <section className="panel" aria-labelledby="case-activity-heading">
            <h2 id="case-activity-heading" style={{ fontSize: 16, margin: '0 0 10px' }}>Activity</h2>
            {activity.length === 0 ? (
              <p className="muted small" style={{ margin: 0 }}>No activity recorded yet.</p>
            ) : (
              <ul className="warn-activity">
                {activity.map((ev) => (
                  <li key={ev.key}>
                    <div>
                      <div style={{ fontSize: 13.5, fontWeight: 500 }}>{ev.label}</div>
                      <div className="small muted">
                        {ev.userId
                          ? `By ${nameOf(ev.userId, 'another HR user')}`
                          : ev.note && ev.key === 'replied'
                            ? `By ${ev.note}`
                            : null}
                      </div>
                      {ev.key === 'withdrawn' && ev.note && (
                        <div className="small muted" style={{ marginTop: 2 }}>{ev.note}</div>
                      )}
                    </div>
                    <span className="small muted ltr-date">{formatDateTime(ev.at)}</span>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </div>
      </div>

      {dialog === 'edit' && (
        <EditCaseDialog
          caseItem={item}
          hasNoticeDraft={hasNoticeDraft}
          onClose={() => setDialog(null)}
          onSaved={(updated) => onCaseSaved(updated, 'Case details updated.')}
        />
      )}

      {dialog === 'ask' && (
        <AskExplanationDialog
          caseItem={item}
          hasNoticeDraft={hasNoticeDraft}
          onClose={() => setDialog(null)}
          onSaved={(updated) =>
            onCaseSaved(
              updated,
              hasNoticeDraft ? 'Reply due date updated.' : 'Request for explanation drafted.',
            )
          }
        />
      )}

      {dialog === 'reply' && (
        <RecordReplyDialog
          caseItem={item}
          onClose={() => setDialog(null)}
          onSaved={(updated) => onCaseSaved(updated, 'Paper reply saved.')}
        />
      )}

      {dialog === 'decide' && (
        <DecideCaseDialog
          caseItem={item}
          noReplyReceived={Boolean(nextStep?.noReplyReceived)}
          onClose={() => setDialog(null)}
          onSaved={(updated) => onCaseSaved(updated, 'Decision recorded.')}
        />
      )}

      {dialog === 'withdraw' && (
        <WithdrawCaseDialog
          caseItem={item}
          onClose={() => setDialog(null)}
          onSaved={(updated) => onCaseSaved(updated, 'Case withdrawn.')}
        />
      )}
    </div>
  )
}
