import { useState } from 'react'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { DOCUMENT_SUBJECTS, documentCategoriesApi, uploadDocument } from '@/features/documents/api.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { completeTrainingEnrollment } from '../../api.js'
import { buildCompletionPayload } from '../../training.js'
import { workerDisplayName } from '../../utils.js'

const PREFERRED_CATEGORY = 'employee_record'
const FALLBACK_CATEGORY = 'attachment'

function addMonthsIso(isoDate, months) {
  if (!isoDate || !months) return ''
  const dt = new Date(`${isoDate}T00:00:00Z`)
  if (Number.isNaN(dt.getTime())) return ''
  dt.setUTCMonth(dt.getUTCMonth() + Number(months))
  return dt.toISOString().slice(0, 10)
}

export default function CompleteEnrollmentDialog({ orgId, enrollment, validityMonths, onClose, onSaved }) {
  const { user } = useAuth()
  const canUpload = hasAccess(user, ACCESS.uploadDocuments)
  const today = new Date().toISOString().slice(0, 10)

  const [form, setForm] = useState({
    result: 'completed',
    score: enrollment?.score ?? '',
    certificate_number: enrollment?.certificate_number || '',
    certificate_issued_on: enrollment?.certificate_issued_on || today,
    certificate_expires_on:
      enrollment?.certificate_expires_on || (validityMonths ? addMonthsIso(today, validityMonths) : ''),
  })
  const [file, setFile] = useState(null)
  const [problem, setProblem] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  const onIssuedChange = (value) => {
    setForm((f) => ({
      ...f,
      certificate_issued_on: value,
      certificate_expires_on: validityMonths && value ? addMonthsIso(value, validityMonths) : f.certificate_expires_on,
    }))
  }

  const pickCategory = async () => {
    const res = await documentCategoriesApi.list(orgId)
    const cats = res?.data ?? res?.items ?? res ?? []
    return cats.find((c) => c.code === PREFERRED_CATEGORY)?.code
      || cats.find((c) => c.code === FALLBACK_CATEGORY)?.code
      || cats[0]?.code
      || FALLBACK_CATEGORY
  }

  const submit = async (e) => {
    e.preventDefault()
    const { body, problem: found } = buildCompletionPayload(form)
    setProblem(found || '')
    if (found) return

    setBusy(true)
    setError(null)
    try {
      let documentId = enrollment?.certificate_document_id || null
      if (file && canUpload && body.result === 'completed') {
        const categoryCode = await pickCategory()
        const doc = await uploadDocument(orgId, file, {
          categoryCode,
          title: `${enrollment.course_code || 'Training'} certificate`,
          subjectType: DOCUMENT_SUBJECTS.employee,
          subjectId: enrollment.worker_id,
          linkRole: 'certificate',
        })
        documentId = doc?.id || doc?.document_id || documentId
      }
      const saved = await completeTrainingEnrollment(enrollment.id, {
        ...body,
        certificate_document_id: documentId,
      })
      onSaved(saved)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog title={`Record result · ${workerDisplayName(enrollment?.worker)}`} onClose={onClose}>
      <form onSubmit={submit}>
        <ErrorBanner error={error} />
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div className="field">
            <label htmlFor="comp-result">Outcome</label>
            <select id="comp-result" value={form.result} onChange={(e) => setForm((f) => ({ ...f, result: e.target.value }))}>
              <option value="completed">Completed</option>
              <option value="failed">Failed</option>
            </select>
          </div>
          <div className="field">
            <label htmlFor="comp-score">Score % (optional)</label>
            <input
              id="comp-score"
              type="number"
              min="0"
              max="100"
              step="0.5"
              value={form.score}
              onChange={(e) => setForm((f) => ({ ...f, score: e.target.value }))}
            />
          </div>
        </div>

        {form.result === 'failed' ? (
          <p className="muted small">A failed result has no certificate.</p>
        ) : (
        <>
        <div className="field">
          <label htmlFor="comp-cert-num">Certificate number (optional)</label>
          <input
            id="comp-cert-num"
            value={form.certificate_number}
            maxLength={100}
            onChange={(e) => setForm((f) => ({ ...f, certificate_number: e.target.value }))}
          />
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div className="field">
            <label htmlFor="comp-issued">Issued on</label>
            <input
              id="comp-issued"
              type="date"
              value={form.certificate_issued_on}
              onChange={(e) => onIssuedChange(e.target.value)}
            />
          </div>
          <div className="field">
            <label htmlFor="comp-expires">Expires on (optional)</label>
            <input
              id="comp-expires"
              type="date"
              value={form.certificate_expires_on}
              onChange={(e) => setForm((f) => ({ ...f, certificate_expires_on: e.target.value }))}
            />
          </div>
        </div>

        <div className="field">
          <label htmlFor="comp-file">Certificate file (optional)</label>
          {canUpload ? (
            <input
              id="comp-file"
              type="file"
              accept=".pdf,.png,.jpg,.jpeg,.webp"
              onChange={(e) => setFile(e.target.files?.[0] || null)}
            />
          ) : (
            <p className="muted small" style={{ margin: 0 }}>You need access to upload documents to attach a certificate file.</p>
          )}
        </div>
        </>
        )}

        {problem && <div className="field-error" role="alert" style={{ marginBottom: 8 }}>{problem}</div>}
        <div className="row-actions" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
          <button type="button" className="btn secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="btn" disabled={busy} aria-busy={busy}>Save completion</button>
        </div>
      </form>
    </Dialog>
  )
}
