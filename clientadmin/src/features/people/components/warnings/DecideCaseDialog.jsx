import { useState } from 'react'
import { Link } from 'react-router-dom'
import { getFieldErrors } from '@/shared/api/errors.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import Field from '../Field.jsx'
import CountedTextarea from './CountedTextarea.jsx'
import { formatDate } from '../../utils.js'
import { decideDisciplinaryCase } from '../../api.js'
import {
  CASE_DECISION_OPTIONS,
  REASON_MAX,
  caseDecisionLabel,
  isWarningDecision,
  validateDecision,
} from '../../warnings.js'

export default function DecideCaseDialog({ caseItem, noReplyReceived, onClose, onSaved }) {
  const [decision, setDecision] = useState('')
  const [reason, setReason] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [clientErrors, setClientErrors] = useState({})
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)

  const fieldErrors = { ...getFieldErrors(error), ...clientErrors }
  const earlierWarnings = Array.isArray(caseItem.earlier_active_warnings) ? caseItem.earlier_active_warnings : []
  const selectedOption = CASE_DECISION_OPTIONS.find((opt) => opt.value === decision) || null

  function handleContinue(e) {
    e.preventDefault()
    const nextErrors = validateDecision({ decision, reason })
    if (Object.keys(nextErrors).length > 0) {
      setClientErrors(nextErrors)
      return
    }
    setClientErrors({})
    setError(null)
    setConfirming(true)
  }

  async function handleConfirm() {
    setError(null)
    setSaving(true)
    try {
      const updated = await decideDisciplinaryCase(caseItem.id, {
        decision,
        reason: reason.trim(),
      })
      onSaved(updated)
    } catch (err) {
      setError(err)
      setConfirming(false)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog
      title={confirming ? 'Confirm decision' : 'Decide this case'}
      onClose={() => !saving && onClose()}
      wide
    >
      {confirming ? (
        <>
          <p className="dialog-intro">
            You are recording <strong>{caseDecisionLabel(decision)}</strong> for{' '}
            <strong>{caseItem.worker_name}</strong> ({caseItem.code}).
          </p>
          <div className="warn-confirm-box">
            <div className="small muted" style={{ marginBottom: 4 }}>Decision</div>
            <div style={{ fontWeight: 600, marginBottom: 8 }}>{selectedOption?.label}</div>
            <div className="small muted" style={{ marginBottom: 4 }}>Reason (printed in the letter)</div>
            <p className="warn-text-block">{reason.trim()}</p>
          </div>
          <p className="small muted" style={{ margin: '0 0 14px' }}>
            {isWarningDecision(decision)
              ? 'A draft warning letter will be created. The warning counts only once someone issues that letter.'
              : 'No warning letter will be created. The employee will be informed that no action is taken.'}
          </p>
          <ErrorBanner error={error} />
          <div className="dialog-actions">
            <button type="button" className="btn secondary" onClick={() => setConfirming(false)} disabled={saving}>
              Go back
            </button>
            <button type="button" className="btn" onClick={handleConfirm} disabled={saving} aria-busy={saving}>
              {saving ? 'Saving…' : 'Confirm decision'}
            </button>
          </div>
        </>
      ) : (
        <form onSubmit={handleContinue}>
          <ErrorBanner error={error} />

          {noReplyReceived && (
            <div className="alert warning" role="status">
              <strong>No reply was received</strong> by the due date.
            </div>
          )}

          {earlierWarnings.length > 0 && (
            <div className="panel" style={{ marginBottom: 14, padding: '12px 14px', background: 'var(--surface-2)' }}>
              <div style={{ fontSize: 13.5, fontWeight: 600, marginBottom: 8 }}>
                Earlier active warnings ({earlierWarnings.length})
              </div>
              <ul className="warn-earlier-list">
                {earlierWarnings.map((w) => (
                  <li key={w.id} className="warn-earlier-item" style={{ background: 'var(--surface)' }}>
                    <span>
                      <Link className="mono" to={`/people/warnings/${w.id}`} target="_blank" rel="noopener noreferrer">
                        {w.code}
                      </Link>{' '}
                      · {caseDecisionLabel(w.decision)}
                    </span>
                    <span className="small muted ltr-date">Active until {formatDate(w.active_until)}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <Field label="Outcome" required error={fieldErrors.decision}>
            <div className="warn-choices" role="radiogroup" aria-label="Decision outcome">
              {CASE_DECISION_OPTIONS.map((opt) => {
                const selected = decision === opt.value
                return (
                  <label key={opt.value} className={`warn-choice${selected ? ' selected' : ''}`}>
                    <input
                      type="radio"
                      name="case-decision"
                      value={opt.value}
                      checked={selected}
                      onChange={() => {
                        setDecision(opt.value)
                        if (clientErrors.decision) setClientErrors((prev) => ({ ...prev, decision: undefined }))
                      }}
                    />
                    <span>
                      <span className="warn-choice-title">{opt.label}</span>
                      <span className="warn-choice-desc">{opt.description}</span>
                    </span>
                  </label>
                )
              })}
            </div>
          </Field>

          <Field
            label="Reason"
            required
            error={fieldErrors.reason}
            hint="This reason is printed in the letter."
          >
            <CountedTextarea
              rows={5}
              maxLength={REASON_MAX}
              value={reason}
              onChange={(e) => {
                setReason(e.target.value)
                if (clientErrors.reason) setClientErrors((prev) => ({ ...prev, reason: undefined }))
              }}
            />
          </Field>

          <div className="dialog-actions">
            <button type="button" className="btn secondary" onClick={onClose}>
              Cancel
            </button>
            <button type="submit" className="btn">
              Review decision
            </button>
          </div>
        </form>
      )}
    </Dialog>
  )
}
