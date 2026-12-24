import { useMemo, useRef, useState } from 'react'
import { friendlyMessage, getFieldErrors } from '@/shared/api/errors.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import {
  DEFAULT_CGPA_OUT_OF,
  DOCUMENT_NOTE_MAX,
  EDUCATION_LEVELS,
  EXTRA_DOCUMENT_TYPES,
  MARKS_TYPES,
  buildCertificatePayload,
  buildDocumentPayload,
  buildEducationPayload,
  educationFieldsForLevel,
  initialCertificateForm,
  initialDocumentForm,
  initialEducationForm,
  isCredentialsFormDirty,
  runSequentialUploads,
  validateCertificateForm,
  validateDocumentForm,
  validateEducationForm,
  validatePendingFiles,
} from '../../credentials.js'
import Field from '../Field.jsx'
import { readFileAsBase64 } from '../letters/readBase64.js'
import CountedTextarea from '../warnings/CountedTextarea.jsx'
import FileQueuePicker, { createQueueItems } from './FileQueuePicker.jsx'
import '../../credentials.css'

const TITLES = {
  education: { create: 'Add education', edit: 'Edit education' },
  certificate: { create: 'Add certificate', edit: 'Edit certificate' },
  document: { create: 'Add document', edit: 'Edit document' },
}

function makeInitialForm(kind, entry) {
  if (kind === 'education') return initialEducationForm(entry)
  if (kind === 'certificate') return initialCertificateForm(entry)
  return initialDocumentForm(entry)
}

function validateForm(kind, form) {
  if (kind === 'education') return validateEducationForm(form)
  if (kind === 'certificate') return validateCertificateForm(form)
  return validateDocumentForm(form)
}

function buildPayload(kind, form, { isCreate, canMarkHrOnly }) {
  if (kind === 'education') return buildEducationPayload(form, { isCreate })
  if (kind === 'certificate') return buildCertificatePayload(form)
  return buildDocumentPayload(form, { canMarkHrOnly })
}

export default function EntryFormDialog({
  kind,
  entry = null,
  client,
  canMarkHrOnly = false,
  onClose,
  onDone,
}) {
  const isEdit = Boolean(entry)
  const initialForm = useMemo(() => makeInitialForm(kind, entry), [kind, entry])
  const [form, setForm] = useState(initialForm)
  const [savedEntry, setSavedEntry] = useState(entry)
  const [entrySaved, setEntrySaved] = useState(false)
  const [queue, setQueue] = useState([])
  const [progress, setProgress] = useState(null)
  const [clientErrors, setClientErrors] = useState({})
  const [fileLimitError, setFileLimitError] = useState('')
  const [serverError, setServerError] = useState(null)
  const [saving, setSaving] = useState(false)
  const [discardAsk, setDiscardAsk] = useState(false)
  const busyRef = useRef(false)

  // Once an entry is saved in this dialog session, skip re-saving so retrying failed files never duplicates or re-sends it.
  const existingFileCount = Array.isArray(savedEntry?.files) ? savedEntry.files.length : 0
  const serverFieldErrors = getFieldErrors(serverError)
  const errOf = (field) => clientErrors[field] || serverFieldErrors[field]
  const failedItems = queue.filter((i) => i.status === 'failed')
  const sentItems = queue.filter((i) => i.status === 'sent')
  const isVerifiedBefore = entry?.status === 'verified'
  const eduRules = kind === 'education' ? educationFieldsForLevel(form.level) : null
  const hrOnlyBlockedByEmployee =
    kind === 'document' &&
    isEdit &&
    Boolean(entry?.created_by_self)

  const dirty = !entrySaved
    ? isCredentialsFormDirty(form, initialForm, queue)
    : queue.some((i) => i.status !== 'sent')

  const updateField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }))
    setClientErrors((prev) => {
      if (!prev[key]) return prev
      const next = { ...prev }
      delete next[key]
      return next
    })
    if (discardAsk) setDiscardAsk(false)
  }

  function requestClose() {
    if (saving || busyRef.current) return
    if (dirty && !discardAsk) {
      setDiscardAsk(true)
      return
    }
    if (entrySaved) {
      onDone(savedEntry, { isEdit, partial: failedItems.length > 0 })
    } else {
      onClose()
    }
  }

  function handleAddFiles(fileList) {
    const additions = createQueueItems(fileList, { defaultLabel: kind === 'education' ? 'marksheet' : 'file' })
    setQueue((prev) => [...prev, ...additions])
    setFileLimitError('')
    if (discardAsk) setDiscardAsk(false)
  }

  function handleLabelChange(itemId, label) {
    setQueue((prev) => prev.map((item) => (item.id === itemId ? { ...item, label } : item)))
  }

  function handleRemoveItem(itemId) {
    setQueue((prev) => prev.filter((item) => item.id !== itemId))
    setFileLimitError('')
  }

  async function handleSubmit(e) {
    e.preventDefault()
    if (busyRef.current) return

    setServerError(null)
    setFileLimitError('')
    setDiscardAsk(false)

    // Validate entry fields only if we haven't already saved it during this session.
    if (!entrySaved) {
      const nextErrors = validateForm(kind, form)
      if (Object.keys(nextErrors).length > 0) {
        setClientErrors(nextErrors)
        return
      }
      setClientErrors({})
    }

    // Validate queued files before creating or updating the entry.
    const unsent = queue.filter((i) => i.status !== 'sent')
    const fileChecks = validatePendingFiles(unsent, existingFileCount, {
      requireLabel: kind === 'education',
    })
    if (fileChecks.limit || fileChecks.byId) {
      setFileLimitError(fileChecks.limit || '')
      if (fileChecks.byId) {
        setQueue((prev) =>
          prev.map((item) =>
            fileChecks.byId[item.id] ? { ...item, error: fileChecks.byId[item.id] } : item,
          ),
        )
      }
      return
    }

    busyRef.current = true
    setSaving(true)
    try {
      let target = savedEntry
      if (!entrySaved) {
        const payload = buildPayload(kind, form, {
          isCreate: !isEdit,
          canMarkHrOnly: canMarkHrOnly && !hrOnlyBlockedByEmployee,
        })
        target = isEdit
          ? await client.update(kind, entry.id, payload)
          : await client.create(kind, payload)
        setSavedEntry(target)
        setEntrySaved(true)
      }

      if (unsent.length === 0) {
        onDone(target, { isEdit })
        return
      }

      const result = await runSequentialUploads({
        items: queue,
        formatError: (err) => friendlyMessage(err),
        onUpdate: (nextQueue, prog) => {
          setQueue(nextQueue)
          setProgress(prog)
        },
        uploadOne: async (item) => {
          const contentBase64 = await readFileAsBase64(item.file)
          return client.uploadFile(kind, target.id, {
            label: kind === 'education' ? item.label : 'file',
            file_name: item.file.name,
            content_base64: contentBase64,
          })
        },
      })
      setProgress(null)
      if (result.latestEntry) {
        target = result.latestEntry
        setSavedEntry(target)
      }
      setQueue(result.items)

      if (result.allSent) {
        onDone(target, { isEdit })
      }
    } catch (err) {
      setProgress(null)
      setServerError(err)
    } finally {
      busyRef.current = false
      setSaving(false)
    }
  }

  const title = entrySaved
    ? 'Finish uploading files'
    : TITLES[kind][isEdit ? 'edit' : 'create']

  const submitLabel = entrySaved
    ? 'Retry failed files'
    : isEdit
      ? 'Save changes'
      : 'Save'

  return (
    <Dialog title={title} onClose={requestClose} wide>
      <form onSubmit={handleSubmit} noValidate>
        {isVerifiedBefore && !entrySaved && (
          <div className="alert warning" role="note" style={{ marginBottom: 14 }}>
            Changing a verified entry sends it back to <strong>To verify</strong>.
          </div>
        )}

        {entrySaved && failedItems.length > 0 && (
          <div className="alert warning" role="alert" style={{ marginBottom: 14 }}>
            The entry was saved{sentItems.length > 0 ? ` with ${sentItems.length} ${sentItems.length === 1 ? 'file' : 'files'}` : ''}.{' '}
            {failedItems.length} {failedItems.length === 1 ? 'file failed' : 'files failed'} to upload. Retry to send only the failed files.
          </div>
        )}

        <ErrorBanner error={serverError} />

        {!entrySaved && kind === 'education' && (
          <div className="grid-2" style={{ marginBottom: 14 }}>
            <Field label="Level" required error={errOf('level')}>
              <select
                value={form.level}
                onChange={(e) => updateField('level', e.target.value)}
                autoFocus
              >
                {EDUCATION_LEVELS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </Field>

            <Field label={eduRules.institutionLabel} required error={errOf('institution')}>
              <input
                type="text"
                value={form.institution}
                maxLength={255}
                onChange={(e) => updateField('institution', e.target.value)}
              />
            </Field>

            {eduRules.showBoard && (
              <Field label="Board" required error={errOf('board')}>
                <input
                  type="text"
                  value={form.board}
                  maxLength={150}
                  onChange={(e) => updateField('board', e.target.value)}
                  placeholder="e.g. CBSE, ICSE, State Board"
                />
              </Field>
            )}

            {eduRules.showStream && (
              <Field label="Stream" error={errOf('stream')}>
                <input
                  type="text"
                  value={form.stream}
                  maxLength={100}
                  onChange={(e) => updateField('stream', e.target.value)}
                  placeholder="e.g. Science, Commerce, Arts"
                />
              </Field>
            )}

            {eduRules.showDegree && (
              <Field label="Degree name" required error={errOf('degree')}>
                <input
                  type="text"
                  value={form.degree}
                  maxLength={150}
                  onChange={(e) => updateField('degree', e.target.value)}
                  placeholder="e.g. B.Tech, MBA, Diploma in Electrical"
                />
              </Field>
            )}

            {eduRules.showSpecialisation && (
              <Field label="Specialisation" error={errOf('specialisation')}>
                <input
                  type="text"
                  value={form.specialisation}
                  maxLength={150}
                  onChange={(e) => updateField('specialisation', e.target.value)}
                  placeholder="e.g. Computer Science"
                />
              </Field>
            )}

            <Field label="Start year" error={errOf('start_year')}>
              <input
                type="number"
                inputMode="numeric"
                min={1950}
                max={new Date().getFullYear() + 10}
                value={form.start_year}
                onChange={(e) => updateField('start_year', e.target.value)}
                placeholder="e.g. 2018"
              />
            </Field>

            {!form.still_studying && (
              <Field label="End year" error={errOf('end_year')}>
                <input
                  type="number"
                  inputMode="numeric"
                  min={1950}
                  max={new Date().getFullYear() + 10}
                  value={form.end_year}
                  onChange={(e) => updateField('end_year', e.target.value)}
                  placeholder="e.g. 2021"
                />
              </Field>
            )}

            <div className="field full">
              <label className="cred-check" htmlFor="cred-still-studying">
                <input
                  id="cred-still-studying"
                  type="checkbox"
                  checked={form.still_studying}
                  onChange={(e) => {
                    const checked = e.target.checked
                    setForm((prev) => ({ ...prev, still_studying: checked, end_year: checked ? '' : prev.end_year }))
                    setClientErrors((prev) => {
                      if (!prev.end_year) return prev
                      const next = { ...prev }
                      delete next.end_year
                      return next
                    })
                    if (discardAsk) setDiscardAsk(false)
                  }}
                />
                <span>Still studying</span>
              </label>
            </div>

            <Field label="Marks" error={errOf('marks_type')}>
              <select
                value={form.marks_type}
                onChange={(e) => {
                  const nextType = e.target.value
                  setForm((prev) => ({
                    ...prev,
                    marks_type: nextType,
                    marks_value: nextType ? prev.marks_value : '',
                    marks_out_of: nextType === 'cgpa' ? (prev.marks_out_of || String(DEFAULT_CGPA_OUT_OF)) : String(DEFAULT_CGPA_OUT_OF),
                  }))
                  if (discardAsk) setDiscardAsk(false)
                }}
              >
                {MARKS_TYPES.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </Field>

            {form.marks_type === 'percent' && (
              <Field label="Percentage" error={errOf('marks_value')}>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  max={100}
                  value={form.marks_value}
                  onChange={(e) => updateField('marks_value', e.target.value)}
                  placeholder="e.g. 82"
                />
              </Field>
            )}

            {form.marks_type === 'cgpa' && (
              <>
                <Field label="CGPA" error={errOf('marks_value')}>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    value={form.marks_value}
                    onChange={(e) => updateField('marks_value', e.target.value)}
                    placeholder="e.g. 8.4"
                  />
                </Field>
                <Field label="Out of" error={errOf('marks_out_of')}>
                  <input
                    type="number"
                    step="0.01"
                    min={0.01}
                    value={form.marks_out_of}
                    onChange={(e) => updateField('marks_out_of', e.target.value)}
                    placeholder="10"
                  />
                </Field>
              </>
            )}

            <Field label="Roll number" error={errOf('roll_number')}>
              <input
                type="text"
                maxLength={100}
                value={form.roll_number}
                onChange={(e) => updateField('roll_number', e.target.value)}
              />
            </Field>
          </div>
        )}

        {!entrySaved && kind === 'certificate' && (
          <div className="grid-2" style={{ marginBottom: 14 }}>
            <Field label="Certificate name" required full error={errOf('name')}>
              <input
                type="text"
                maxLength={255}
                value={form.name}
                onChange={(e) => updateField('name', e.target.value)}
                autoFocus
              />
            </Field>
            <Field label="Issued by" error={errOf('issued_by')}>
              <input
                type="text"
                maxLength={255}
                value={form.issued_by}
                onChange={(e) => updateField('issued_by', e.target.value)}
              />
            </Field>
            <Field label="Certificate number" error={errOf('certificate_number')}>
              <input
                type="text"
                maxLength={100}
                value={form.certificate_number}
                onChange={(e) => updateField('certificate_number', e.target.value)}
              />
            </Field>
            <Field label="Issue date" error={errOf('issued_on')}>
              <input
                type="date"
                value={form.issued_on}
                onChange={(e) => updateField('issued_on', e.target.value)}
              />
            </Field>
            <Field label="Expiry date" error={errOf('expires_on')}>
              <input
                type="date"
                value={form.expires_on}
                onChange={(e) => updateField('expires_on', e.target.value)}
              />
            </Field>
            <Field label="Verification link" full hint="Optional. Must start with http:// or https://." error={errOf('link')}>
              <input
                type="url"
                maxLength={500}
                value={form.link}
                onChange={(e) => updateField('link', e.target.value)}
                placeholder="https://..."
              />
            </Field>
          </div>
        )}

        {!entrySaved && kind === 'document' && (
          <div className="grid-2" style={{ marginBottom: 14 }}>
            <Field label="Document name" required error={errOf('name')}>
              <input
                type="text"
                maxLength={255}
                value={form.name}
                onChange={(e) => updateField('name', e.target.value)}
                autoFocus
              />
            </Field>
            <Field label="Type" required error={errOf('document_type')}>
              <select
                value={form.document_type}
                onChange={(e) => updateField('document_type', e.target.value)}
              >
                {EXTRA_DOCUMENT_TYPES.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Issue date" error={errOf('issued_on')}>
              <input
                type="date"
                value={form.issued_on}
                onChange={(e) => updateField('issued_on', e.target.value)}
              />
            </Field>
            <Field label="Expiry date" error={errOf('expires_on')}>
              <input
                type="date"
                value={form.expires_on}
                onChange={(e) => updateField('expires_on', e.target.value)}
              />
            </Field>
            <Field label="Note" full error={errOf('note')}>
              <CountedTextarea
                rows={4}
                maxLength={DOCUMENT_NOTE_MAX}
                value={form.note}
                onChange={(e) => updateField('note', e.target.value)}
              />
            </Field>
            {canMarkHrOnly && (
              <div className="field full">
                <label className="cred-check" htmlFor="cred-hr-only">
                  <input
                    id="cred-hr-only"
                    type="checkbox"
                    checked={form.hr_only}
                    disabled={hrOnlyBlockedByEmployee}
                    onChange={(e) => updateField('hr_only', e.target.checked)}
                  />
                  <span>
                    HR only
                    <span className="cred-check-help">
                      {hrOnlyBlockedByEmployee
                        ? 'Added by the employee, so it cannot be hidden from them.'
                        : 'The employee will not see this.'}
                    </span>
                  </span>
                </label>
                {errOf('hr_only') && <div className="field-error" role="alert">{errOf('hr_only')}</div>}
              </div>
            )}
          </div>
        )}

        <FileQueuePicker
          id={`cred-files-${kind}`}
          items={queue}
          existingCount={existingFileCount}
          requireLabel={kind === 'education'}
          disabled={saving}
          progress={progress}
          limitError={fileLimitError}
          onAddFiles={handleAddFiles}
          onLabelChange={handleLabelChange}
          onRemoveItem={handleRemoveItem}
        />

        {discardAsk && (
          <div className="warn-discard-bar" role="alert">
            <span className="small">
              <strong>Discard unsaved changes?</strong> What you entered will be lost.
            </span>
            <div className="row-actions" style={{ margin: 0 }}>
              <button type="button" className="btn secondary small-btn" onClick={() => setDiscardAsk(false)}>
                Keep editing
              </button>
              <button
                type="button"
                className="btn danger small-btn"
                onClick={() => (entrySaved ? onDone(savedEntry, { isEdit, partial: true }) : onClose())}
              >
                Discard
              </button>
            </div>
          </div>
        )}

        <div className="dialog-actions">
          <button type="button" className="btn secondary" onClick={requestClose} disabled={saving}>
            {entrySaved ? 'Close' : 'Cancel'}
          </button>
          <button type="submit" className="btn" disabled={saving} aria-busy={saving}>
            {saving ? 'Saving…' : submitLabel}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
