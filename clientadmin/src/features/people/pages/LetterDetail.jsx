import { useCallback, useEffect, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { getFieldErrors } from '@/shared/api/errors.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { DetailSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import useLeaveWarning from '@/shared/utils/useLeaveWarning.js'
import {
  cancelLetter,
  getLetter,
  getLetterAcknowledgementFile,
  getLetterFile,
  issueLetter,
  previewLetterDraft,
  replaceLetter,
  updateLetterDraft,
} from '../api.js'
import Field from '../components/Field.jsx'
import LetterFileButton from '../components/letters/LetterFileButton.jsx'
import LetterPdfPreviewDialog from '../components/letters/LetterPdfPreviewDialog.jsx'
import RecordAckDialog from '../components/letters/RecordAckDialog.jsx'
import {
  ackMethodLabel,
  canIssueDraft,
  letterActions,
  letterStatusLabel,
} from '../letters.js'
import useUserNames from '../useUserNames.js'
import { formatDate, formatDateTime } from '../utils.js'
import '../letters.css'

export default function LetterDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { orgId } = useActiveOrg()
  const { nameOf } = useUserNames(orgId)

  const query = useQuery(
    ['letter', orgId, id],
    ({ signal }) => getLetter(id, { signal }),
    { enabled: Boolean(orgId && id) },
  )
  const letter = query.data

  const [editing, setEditing] = useState(false)
  const [draftSubject, setDraftSubject] = useState('')
  const [draftBody, setDraftBody] = useState('')
  const [saving, setSaving] = useState(false)
  const [actionError, setActionError] = useState(null)
  const [notice, setNotice] = useState('')
  const [previewOpen, setPreviewOpen] = useState(false)
  const [ackMethod, setAckMethod] = useState(null)
  const [confirmAction, setConfirmAction] = useState(null) // 'issue' | 'cancel' | 'replace' | 'remove'
  const [busyAction, setBusyAction] = useState(false)

  // Reset local editor/dialog state when navigating between letters (e.g., after Replace).
  useEffect(() => {
    setEditing(false)
    setPreviewOpen(false)
    setAckMethod(null)
    setConfirmAction(null)
    setActionError(null)
    setNotice('')
  }, [id])

  const dirty = editing && Boolean(letter) && (draftSubject !== letter.subject || draftBody !== letter.body)
  useLeaveWarning(dirty, 'You have unsaved changes to this draft letter. Leave without saving?')

  const loadPreviewBlob = useCallback(
    ({ signal }) => previewLetterDraft(id, { signal }),
    [id],
  )

  function startEditing() {
    if (!letter) return
    setActionError(null)
    setNotice('')
    setDraftSubject(letter.subject || '')
    setDraftBody(letter.body || '')
    setEditing(true)
  }

  function cancelEditing() {
    setEditing(false)
    setActionError(null)
  }

  async function saveDraft(e) {
    e.preventDefault()
    if (!letter) return
    setActionError(null)
    setNotice('')
    setSaving(true)
    try {
      const updated = await updateLetterDraft(letter.id, {
        subject: draftSubject.trim(),
        body: draftBody.trim(),
      })
      query.setData(updated)
      invalidate(['letters', orgId])
      setEditing(false)
      setNotice('Draft saved.')
    } catch (err) {
      setActionError(err)
    } finally {
      setSaving(false)
    }
  }

  async function runConfirmedAction() {
    if (!letter || !confirmAction) return
    setActionError(null)
    setNotice('')
    setBusyAction(true)
    try {
      if (confirmAction === 'issue') {
        const updated = await issueLetter(letter.id)
        query.setData(updated)
        invalidate(['letters', orgId])
        invalidate(['disciplinary-cases', orgId])
        invalidate(['disciplinary-case', orgId])
        setNotice(`Issued as ${updated.number || 'letter'}.`)
      } else if (confirmAction === 'cancel' || confirmAction === 'remove') {
        const updated = await cancelLetter(letter.id)
        query.setData(updated)
        invalidate(['letters', orgId])
        invalidate(['disciplinary-cases', orgId])
        invalidate(['disciplinary-case', orgId])
        setNotice(confirmAction === 'remove' ? 'Filed letter removed.' : 'Draft cancelled.')
      } else if (confirmAction === 'replace') {
        const replacement = await replaceLetter(letter.id)
        invalidate(['letters', orgId])
        invalidate(['letter', orgId, letter.id])
        invalidate(['disciplinary-cases', orgId])
        invalidate(['disciplinary-case', orgId])
        setConfirmAction(null)
        navigate(`/people/letters/${replacement.id}`)
        return
      }
      setConfirmAction(null)
    } catch (err) {
      setActionError(err)
    } finally {
      setBusyAction(false)
    }
  }

  const fieldErrors = getFieldErrors(actionError)

  if (query.loading && !letter) {
    return <DetailSkeleton />
  }

  if (!letter) {
    return (
      <div>
        <p className="small" style={{ margin: '0 0 12px' }}>
          <Link to="/people/letters">← Letters</Link>
        </p>
        <ErrorBanner error={query.error} onRetry={query.reload} />
      </div>
    )
  }

  const actions = letterActions(letter)
  const missingFields = Array.isArray(letter.missing_fields) ? letter.missing_fields : []
  const issueAllowed = canIssueDraft(letter, { dirty })
  const previewBlocked = dirty
  const confirmMeta = {
    issue: {
      title: 'Issue this letter?',
      intro: 'The letter will be numbered, saved as a PDF and sent to the employee. It cannot be changed afterwards.',
      label: 'Issue letter',
    },
    cancel: {
      title: 'Cancel this draft?',
      intro: 'This draft will be cancelled and will not be sent to the employee.',
      label: 'Cancel draft',
    },
    remove: {
      title: 'Remove this filed letter?',
      intro: 'This old letter will be marked cancelled and removed from the active record.',
      label: 'Remove letter',
    },
    replace: {
      title: 'Replace this letter?',
      intro: 'A new draft copy will be created so you can correct it. This letter stays on file until the replacement is issued.',
      label: 'Create replacement draft',
    },
  }[confirmAction]

  return (
    <div>
      <p className="small" style={{ margin: '0 0 12px' }}>
        <Link to="/people/letters">← Letters</Link>
      </p>

      <div className="page-head">
        <div>
          <h1 style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 10 }}>
            <span>{letter.subject || letter.type_label}</span>
            <StatusBadge status={letter.status} label={letterStatusLabel(letter.status)} />
          </h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            {letter.type_label} for{' '}
            <Link to={`/people/employees/${letter.worker_id}?employee_tab=letters`}>{letter.worker_name}</Link>
            {letter.number && <> · <span className="mono">{letter.number}</span></>}
          </p>
        </div>

        <div className="row-actions wrap" style={{ margin: 0 }}>
          {actions.edit && !editing && (
            <button type="button" className="btn secondary small-btn" onClick={startEditing}>
              Edit
            </button>
          )}
          {actions.preview && (
            <button
              type="button"
              className="btn secondary small-btn"
              onClick={() => setPreviewOpen(true)}
              disabled={previewBlocked}
              title={previewBlocked ? 'Save your changes before previewing.' : undefined}
            >
              Preview
            </button>
          )}
          {actions.issue && (
            <button
              type="button"
              className="btn small-btn"
              onClick={() => {
                setActionError(null)
                setConfirmAction('issue')
              }}
              disabled={!issueAllowed}
              title={
                dirty
                  ? 'Save your changes before issuing.'
                  : missingFields.length > 0
                    ? 'Fill in missing fields before issuing.'
                    : undefined
              }
            >
              Issue
            </button>
          )}
          {actions.cancel && (
            <button
              type="button"
              className="btn danger-outline small-btn"
              onClick={() => {
                setActionError(null)
                setConfirmAction('cancel')
              }}
            >
              Cancel
            </button>
          )}
          {actions.openFile && (
            <LetterFileButton
              label={letter.status === 'filed' ? 'Open' : 'Open PDF'}
              loadLink={() => getLetterFile(letter.id)}
              onError={setActionError}
            />
          )}
          {actions.replace && (
            <button
              type="button"
              className="btn secondary small-btn"
              onClick={() => {
                setActionError(null)
                setConfirmAction('replace')
              }}
            >
              Replace
            </button>
          )}
          {actions.recordPaper && (
            <button
              type="button"
              className="btn secondary small-btn"
              onClick={() => {
                setActionError(null)
                setAckMethod('paper')
              }}
            >
              Record paper copy
            </button>
          )}
          {actions.recordRefusal && (
            <button
              type="button"
              className="btn danger-outline small-btn"
              onClick={() => {
                setActionError(null)
                setAckMethod('refused')
              }}
            >
              Record refusal
            </button>
          )}
          {actions.remove && (
            <button
              type="button"
              className="btn danger-outline small-btn"
              onClick={() => {
                setActionError(null)
                setConfirmAction('remove')
              }}
            >
              Remove
            </button>
          )}
        </div>
      </div>

      <ErrorBanner error={query.error || actionError} onRetry={query.reload} />
      {notice && <div className="alert success" role="status">{notice}</div>}

      {letter.status === 'draft' && missingFields.length > 0 && (
        <div className="alert warning" role="alert">
          <strong>Cannot be issued yet.</strong> Fill in these missing fields first:{' '}
          <span className="mono">{missingFields.map((f) => `{{${f}}}`).join(', ')}</span>.
        </div>
      )}

      {dirty && (
        <div className="alert warning" role="status">
          You have unsaved changes. Save them before previewing or issuing this letter.
        </div>
      )}

      {(letter.replaces_id || letter.replaced_by_id) && (
        <div className="panel" style={{ marginBottom: 14, display: 'flex', flexWrap: 'wrap', gap: 16 }}>
          {letter.replaces_id && (
            <span className="small">
              Replaces an earlier letter: <Link to={`/people/letters/${letter.replaces_id}`}>Open replaced letter</Link>
            </span>
          )}
          {letter.replaced_by_id && (
            <span className="small">
              A replacement exists: <Link to={`/people/letters/${letter.replaced_by_id}`}>Open replacement letter</Link>
            </span>
          )}
        </div>
      )}

      <div className="panel" style={{ marginBottom: 14 }}>
        <dl className="ltr-meta-grid">
          <div>
            <dt>Employee</dt>
            <dd>
              <Link to={`/people/employees/${letter.worker_id}?employee_tab=letters`}>{letter.worker_name}</Link>
              {letter.worker_code && <span className="muted small mono"> ({letter.worker_code})</span>}
            </dd>
          </div>
          <div>
            <dt>Number</dt>
            <dd className="mono">{letter.number || <span className="muted">Assigned on issue</span>}</dd>
          </div>
          <div>
            <dt>Letter date</dt>
            <dd>{letter.letter_date ? formatDate(letter.letter_date) : <span className="muted">—</span>}</dd>
          </div>
          <div>
            <dt>Issued on</dt>
            <dd>{letter.issued_at ? formatDateTime(letter.issued_at) : <span className="muted">Not issued</span>}</dd>
          </div>
          <div>
            <dt>Issued by</dt>
            <dd>{letter.issued_by ? nameOf(letter.issued_by, 'Another HR user') : <span className="muted">—</span>}</dd>
          </div>
          {letter.template_version > 0 && (
            <div>
              <dt>Template version</dt>
              <dd>{letter.template_version}</dd>
            </div>
          )}
        </dl>
        {letter.file_sha256 && (
          <div style={{ marginTop: 12 }}>
            <div className="small muted">File SHA-256</div>
            <div className="ltr-sha">{letter.file_sha256}</div>
          </div>
        )}
      </div>

      <div className="panel" style={{ marginBottom: 14 }}>
        {editing ? (
          <form onSubmit={saveDraft}>
            <Field label="Subject" required error={fieldErrors.subject}>
              <input
                type="text"
                maxLength={255}
                value={draftSubject}
                onChange={(e) => setDraftSubject(e.target.value)}
              />
            </Field>
            <Field label="Letter wording" required error={fieldErrors.body}>
              <textarea
                rows={14}
                maxLength={20000}
                value={draftBody}
                onChange={(e) => setDraftBody(e.target.value)}
              />
            </Field>
            <div className="row-actions">
              <button type="button" className="btn secondary" onClick={cancelEditing} disabled={saving}>
                Cancel edit
              </button>
              <button type="submit" className="btn" disabled={saving || !dirty} aria-busy={saving}>
                {saving ? 'Saving…' : 'Save draft'}
              </button>
            </div>
          </form>
        ) : letter.status === 'filed' ? (
          <div>
            <h2 className="ltr-subject">{letter.subject}</h2>
            <p className="muted" style={{ margin: 0 }}>
              Old letter kept as an uploaded file. Open the file above to read it.
            </p>
          </div>
        ) : (
          <div>
            <h2 className="ltr-subject">{letter.subject}</h2>
            <p className="ltr-paper">{letter.body}</p>
          </div>
        )}
      </div>

      {letter.status !== 'draft' && letter.status !== 'filed' && (
        <div className="panel">
          <h2 style={{ fontSize: 16, margin: '0 0 12px' }}>Acknowledgements</h2>
          {(letter.acknowledgements || []).length === 0 ? (
            <p className="muted small" style={{ margin: 0 }}>
              {letter.status === 'issued'
                ? 'Waiting for the employee to acknowledge this letter.'
                : 'No acknowledgements recorded.'}
            </p>
          ) : (
            <ul className="ltr-ack-list">
              {letter.acknowledgements.map((ack) => (
                <li key={ack.id} className="ltr-ack-item">
                  <div className="ltr-ack-head">
                    <div>
                      <strong>{ackMethodLabel(ack.method)}</strong>
                      <div className="muted small">
                        {formatDateTime(ack.acknowledged_at)}
                        {ack.recorded_by && ` · recorded by ${nameOf(ack.recorded_by, 'a team member')}`}
                      </div>
                    </div>
                    {ack.has_scan && (
                      <LetterFileButton
                        label="Open scan"
                        loadLink={() => getLetterAcknowledgementFile(letter.id, ack.id)}
                        onError={setActionError}
                      />
                    )}
                  </div>
                  {ack.witness_name && (
                    <div className="small" style={{ marginTop: 6 }}>
                      <strong>Witness:</strong> {ack.witness_name}
                    </div>
                  )}
                  {ack.note && <p className="ltr-ack-note">{ack.note}</p>}
                  {ack.file_sha256 && <div className="ltr-sha" style={{ marginTop: 6 }}>{ack.file_sha256}</div>}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {previewOpen && (
        <LetterPdfPreviewDialog
          title={`Preview: ${letter.subject || letter.type_label}`}
          note="Draft preview on your company letterhead."
          loadBlob={loadPreviewBlob}
          onClose={() => setPreviewOpen(false)}
        />
      )}

      {ackMethod && (
        <RecordAckDialog
          letter={letter}
          method={ackMethod}
          onClose={() => setAckMethod(null)}
          onSaved={(updated) => {
            query.setData(updated)
            invalidate(['letters', orgId])
            setAckMethod(null)
            setNotice(ackMethod === 'refused' ? 'Refusal recorded.' : 'Paper handover recorded.')
          }}
        />
      )}

      {confirmAction && confirmMeta && (
        <Dialog title={confirmMeta.title} onClose={() => !busyAction && setConfirmAction(null)}>
          <p className="dialog-intro">{confirmMeta.intro}</p>
          <ErrorBanner error={actionError} />
          <div className="dialog-actions">
            <button type="button" className="btn secondary" onClick={() => setConfirmAction(null)} disabled={busyAction}>
              Close
            </button>
            <button
              type="button"
              className={`btn${confirmAction === 'cancel' || confirmAction === 'remove' ? ' danger' : ''}`}
              onClick={runConfirmedAction}
              disabled={busyAction}
              aria-busy={busyAction}
            >
              {busyAction ? 'Working…' : confirmMeta.label}
            </button>
          </div>
        </Dialog>
      )}
    </div>
  )
}
