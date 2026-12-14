import { useState } from 'react'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { meetingsApi } from '@/features/management/api.js'
import { personName } from '@/features/management/utils.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import RecipientField from '@/shared/components/RecipientField.jsx'
import { formatDateTime } from '@/shared/utils/format.js'

function PdfOpenButton({ label, load, className = 'btn secondary small-btn' }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  async function open() {
    setError(null)
    setBusy(true)
    const tab = window.open('', '_blank')
    try {
      const url = URL.createObjectURL(await load())
      if (tab) tab.location.href = url
      else window.location.assign(url)
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (err) {
      tab?.close()
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button type="button" className={className} onClick={open} disabled={busy} aria-busy={busy}>
        {busy ? 'Opening…' : label}
      </button>
      {error && <ErrorBanner error={error} />}
    </>
  )
}

export default function MeetingMinutesTab({ orgId, meeting, onUpdated }) {
  const { user: me } = useAuth()
  const isChair = Boolean(me?.id && meeting.chair?.id === me.id)
  const isOrganizer = Boolean(me?.id && meeting.organizer?.id === me.id)
  const canManage = hasAccess(me, ACCESS.manageMeetings)
  const canSyncTasks = isChair || me?.id === meeting.minute_taker?.id || canManage
  const canEmail = isChair || isOrganizer

  const versions = meeting.minutes_versions || []
  const guests = (meeting.attendees || []).filter((a) => Boolean(a.external_email))
  const failedTasks = (meeting.action_items || []).filter((a) => a.task_sync === 'failed')
  const latestMissingDoc = versions.find((v) => !v.document_id)

  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [submitWarning, setSubmitWarning] = useState(null)
  const [pdfNotStoredBanner, setPdfNotStoredBanner] = useState(false)
  const [sendBackOpen, setSendBackOpen] = useState(false)
  const [sendBackNote, setSendBackNote] = useState('')
  const [reopenOpen, setReopenOpen] = useState(false)
  const [reopenReason, setReopenReason] = useState('')
  const [emailDialog, setEmailDialog] = useState(null) // null | { version, selectedGuests: string[], extraEmails: string[] }

  async function handleSubmit(allowEmpty = false) {
    setError(null)
    setSubmitWarning(null)
    setBusy(true)
    try {
      const updated = await meetingsApi.submitMinutes(orgId, meeting.id, { allow_empty: allowEmpty })
      onUpdated(updated)
    } catch (err) {
      if (err?.code === 'MINUTES_INCOMPLETE') {
        setSubmitWarning(err)
      } else {
        setError(err)
      }
    } finally {
      setBusy(false)
    }
  }

  async function handleApprove() {
    setError(null)
    setPdfNotStoredBanner(false)
    setBusy(true)
    try {
      const updated = await meetingsApi.approveMinutes(orgId, meeting.id)
      if (updated.pdf_stored === false) setPdfNotStoredBanner(true)
      onUpdated(updated)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  async function handleSendBack(e) {
    e.preventDefault()
    if (!sendBackNote.trim()) return
    setError(null)
    setBusy(true)
    try {
      const updated = await meetingsApi.sendBackMinutes(orgId, meeting.id, { note: sendBackNote.trim() })
      setSendBackOpen(false)
      setSendBackNote('')
      onUpdated(updated)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  async function handleReopen(e) {
    e.preventDefault()
    if (!reopenReason.trim()) return
    setError(null)
    setBusy(true)
    try {
      const updated = await meetingsApi.reopenMinutes(orgId, meeting.id, { reason: reopenReason.trim() })
      setReopenOpen(false)
      setReopenReason('')
      onUpdated(updated)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  async function handleStorePdf(version) {
    setError(null)
    setBusy(true)
    try {
      const updated = await meetingsApi.storeVersionPdf(orgId, meeting.id, version)
      setPdfNotStoredBanner(false)
      onUpdated(updated)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  async function handleSyncTasks() {
    setError(null)
    setBusy(true)
    try {
      const updated = await meetingsApi.syncActionTasks(orgId, meeting.id)
      onUpdated(updated)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  async function handleSyncHistory() {
    setError(null)
    setBusy(true)
    try {
      const updated = await meetingsApi.syncHistory(orgId, meeting.id)
      onUpdated(updated)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  function openEmailModal(version) {
    setError(null)
    setEmailDialog({
      version,
      extraEmails: [],
    })
  }

  async function handleSendEmail(e) {
    e.preventDefault()
    if (!emailDialog) return
    if (guests.length === 0 && emailDialog.extraEmails.length === 0) {
      setError({ message: 'Add at least one recipient email address.' })
      return
    }
    setError(null)
    setBusy(true)
    try {
      const updated = await meetingsApi.sendVersionEmail(orgId, meeting.id, emailDialog.version, {
        extra_emails: emailDialog.extraEmails,
      })
      setEmailDialog(null)
      onUpdated(updated)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  const missingAtt = submitWarning?.details?.detail?.meta?.missing_attendance
  const missingItems = submitWarning?.details?.detail?.meta?.missing_agenda_items || []

  return (
    <div>
      <ErrorBanner error={error} />

      {meeting.review_note && meeting.status === 'held' && (
        <div className="alert warn" style={{ marginBottom: 16 }}>
          <strong>Sent back by chair:</strong> {meeting.review_note}
        </div>
      )}

      {submitWarning && (
        <div className="alert warn" style={{ marginBottom: 16 }}>
          <div><strong>Cannot submit minutes yet:</strong></div>
          <ul style={{ margin: '6px 0 8px 18px' }}>
            {missingAtt && <li>Mark at least one attendee as Present on the Attendance tab.</li>}
            {missingItems.map((item) => (
              <li key={item.id}>Missing proceedings on agenda item: <strong>{item.title}</strong></li>
            ))}
          </ul>
          {!missingAtt && missingItems.length > 0 && (
            <button type="button" className="btn secondary small-btn" disabled={busy} onClick={() => handleSubmit(true)}>
              Submit anyway (allow empty proceedings)
            </button>
          )}
        </div>
      )}

      {(pdfNotStoredBanner || latestMissingDoc) && (
        <div className="alert warn" style={{ marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <span>
            Approved minutes PDF (v{latestMissingDoc?.version ?? meeting.current_minutes_version}) was not stored in Documents yet.
          </span>
          {(isChair || canManage) && latestMissingDoc && (
            <button
              type="button"
              className="btn small-btn"
              disabled={busy}
              onClick={() => handleStorePdf(latestMissingDoc.version)}
            >
              Retry store PDF
            </button>
          )}
        </div>
      )}

      {failedTasks.length > 0 && (
        <div className="alert warn" style={{ marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <span>
            {failedTasks.length} action item{failedTasks.length === 1 ? '' : 's'} failed to sync to Delivery.
          </span>
          {canSyncTasks && (
            <button type="button" className="btn small-btn" disabled={busy} onClick={handleSyncTasks}>
              Retry task sync
            </button>
          )}
        </div>
      )}

      {meeting.history_sync === 'failed' && (
        <div className="alert warn" style={{ marginBottom: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <span>{"Not added to the customer's history yet."}</span>
          {canSyncTasks && (
            <button type="button" className="btn small-btn" disabled={busy} onClick={handleSyncHistory}>
              Retry
            </button>
          )}
        </div>
      )}

      <div className="panel" style={{ marginBottom: 16 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <div>
            <h3 style={{ margin: '0 0 4px' }}>Minutes workflow</h3>
            <p className="muted small" style={{ margin: 0 }}>
              {meeting.status === 'scheduled' && 'Meeting has not started or attendance/notes have not been recorded yet.'}
              {meeting.status === 'held' && 'Ready for the minute-taker or chair to complete and submit for approval.'}
              {meeting.status === 'minutes_review' && 'Submitted and locked. Waiting for the chair to approve or send back.'}
              {meeting.status === 'approved' && `Approved (version ${meeting.current_minutes_version}). Chair can reopen if amendments are needed.`}
              {meeting.status === 'cancelled' && 'This meeting was cancelled.'}
            </p>
          </div>
          <div className="row-actions" style={{ margin: 0 }}>
            <PdfOpenButton label="Preview PDF" load={() => meetingsApi.previewPdf(orgId, meeting.id)} />
            {meeting.can_take_minutes && (meeting.status === 'held' || meeting.status === 'scheduled') && (
              <button
                type="button"
                className="btn"
                disabled={busy}
                aria-busy={busy}
                onClick={() => handleSubmit(false)}
              >
                Submit for approval
              </button>
            )}
            {meeting.status === 'minutes_review' && isChair && (
              <>
                <button
                  type="button"
                  className="btn secondary"
                  disabled={busy}
                  onClick={() => { setError(null); setSendBackOpen(true) }}
                >
                  Send back with note
                </button>
                <button
                  type="button"
                  className="btn"
                  disabled={busy}
                  aria-busy={busy}
                  onClick={handleApprove}
                >
                  Approve minutes
                </button>
              </>
            )}
            {meeting.status === 'approved' && isChair && (
              <button
                type="button"
                className="btn secondary"
                disabled={busy}
                onClick={() => { setError(null); setReopenOpen(true) }}
              >
                Reopen
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="panel">
        <h3 style={{ marginTop: 0 }}>Approved versions ({versions.length})</h3>
        {versions.length === 0 ? (
          <p className="muted small" style={{ margin: 0 }}>No approved minutes versions yet.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Version</th>
                <th>Approved by</th>
                <th>Approved on</th>
                <th>Notes &amp; email status</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {versions.map((v) => (
                <tr key={v.id}>
                  <td><strong>v{v.version}</strong></td>
                  <td>{personName(v.approver)}</td>
                  <td>{formatDateTime(v.approved_at)}</td>
                  <td className="small">
                    {v.reopen_reason && <div>Reopened: {v.reopen_reason}</div>}
                    {v.sent_at ? (
                      <div className="muted">
                        Sent {formatDateTime(v.sent_at)} to {(v.sent_to || []).join(', ')}
                      </div>
                    ) : (
                      <span className="muted">Not emailed</span>
                    )}
                  </td>
                  <td className="right">
                    <div className="row-actions" style={{ justifyContent: 'flex-end', margin: 0 }}>
                      <PdfOpenButton
                        label="Open PDF"
                        load={() => meetingsApi.versionPdf(orgId, meeting.id, v.version)}
                      />
                      {!v.document_id && (isChair || canManage) && (
                        <button
                          type="button"
                          className="btn secondary small-btn"
                          disabled={busy}
                          onClick={() => handleStorePdf(v.version)}
                        >
                          Save PDF
                        </button>
                      )}
                      {canEmail && (
                        <button
                          type="button"
                          className="btn small-btn"
                          disabled={busy}
                          onClick={() => openEmailModal(v.version)}
                        >
                          Send by email
                        </button>
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {sendBackOpen && (
        <Dialog title="Send minutes back" onClose={() => setSendBackOpen(false)}>
          <form onSubmit={handleSendBack}>
            <ErrorBanner error={error} />
            <div className="field">
              <label htmlFor="sb-note">Note for the minute-taker *</label>
              <textarea
                id="sb-note"
                required
                rows={3}
                value={sendBackNote}
                onChange={(e) => setSendBackNote(e.target.value)}
                placeholder="Explain what needs to be updated or clarified…"
              />
            </div>
            <div className="dialog-actions">
              <button type="button" className="btn secondary" onClick={() => setSendBackOpen(false)}>Cancel</button>
              <button type="submit" className="btn" disabled={busy || !sendBackNote.trim()} aria-busy={busy}>
                Send back
              </button>
            </div>
          </form>
        </Dialog>
      )}

      {reopenOpen && (
        <Dialog title="Reopen approved minutes" onClose={() => setReopenOpen(false)}>
          <form onSubmit={handleReopen}>
            <ErrorBanner error={error} />
            <p className="muted small" style={{ marginTop: 0 }}>
              Earlier approved versions stay unchanged. Re-approving after edits creates version {meeting.current_minutes_version + 1}.
            </p>
            <div className="field">
              <label htmlFor="ro-reason">Reason for reopening *</label>
              <textarea
                id="ro-reason"
                required
                rows={3}
                value={reopenReason}
                onChange={(e) => setReopenReason(e.target.value)}
                placeholder="Why do these minutes need amendments?"
              />
            </div>
            <div className="dialog-actions">
              <button type="button" className="btn secondary" onClick={() => setReopenOpen(false)}>Cancel</button>
              <button type="submit" className="btn" disabled={busy || !reopenReason.trim()} aria-busy={busy}>
                Reopen minutes
              </button>
            </div>
          </form>
        </Dialog>
      )}

      {emailDialog && (
        <Dialog title={`Email approved minutes (v${emailDialog.version})`} onClose={() => setEmailDialog(null)}>
          <form onSubmit={handleSendEmail}>
            <ErrorBanner error={error} />
            <p className="muted small" style={{ marginTop: 0 }}>
              Internal attendees receive in-app notifications automatically. The approved v{emailDialog.version} PDF is attached to the email.
            </p>

            {guests.length > 0 && (
              <div className="field">
                <span>External guests (included automatically)</span>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginTop: 6 }}>
                  {guests.map((g) => (
                    <label key={g.id} className="muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13 }}>
                      <input type="checkbox" checked disabled />
                      <span>
                        {g.external_name ? `${g.external_name} (${g.external_email})` : g.external_email}
                      </span>
                    </label>
                  ))}
                </div>
              </div>
            )}

            <RecipientField
              id="extra-emails"
              label={guests.length > 0 ? 'Extra email addresses' : 'Recipient email addresses'}
              required={guests.length === 0}
              values={emailDialog.extraEmails}
              onAdd={(addr) =>
                setEmailDialog((prev) => ({
                  ...prev,
                  extraEmails: prev.extraEmails.includes(addr) ? prev.extraEmails : [...prev.extraEmails, addr],
                }))
              }
              onRemove={(addr) =>
                setEmailDialog((prev) => ({
                  ...prev,
                  extraEmails: prev.extraEmails.filter((x) => x !== addr),
                }))
              }
            />

            <div className="dialog-actions">
              <button type="button" className="btn secondary" onClick={() => setEmailDialog(null)}>Cancel</button>
              <button type="submit" className="btn" disabled={busy} aria-busy={busy}>
                {busy ? 'Sending…' : 'Send email'}
              </button>
            </div>
          </form>
        </Dialog>
      )}
    </div>
  )
}
