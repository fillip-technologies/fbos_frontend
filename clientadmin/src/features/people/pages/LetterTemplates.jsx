import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { getFieldErrors } from '@/shared/api/errors.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import useLeaveWarning from '@/shared/utils/useLeaveWarning.js'
import {
  getLetterTemplates,
  previewLetterTemplate,
  resetLetterTemplate,
  saveLetterTemplate,
} from '../api.js'
import Field from '../components/Field.jsx'
import LetterPdfPreviewDialog from '../components/letters/LetterPdfPreviewDialog.jsx'
import { insertAtCursor } from '../letters.js'
import useUserNames from '../useUserNames.js'
import { formatDateTime } from '../utils.js'
import '../letters.css'

export default function LetterTemplates() {
  const { orgId } = useActiveOrg()
  const { nameOf } = useUserNames(orgId)

  const query = useQuery(
    ['letter-templates', orgId],
    ({ signal }) => getLetterTemplates({ signal }),
    { enabled: Boolean(orgId), live: false },
  )
  const templates = Array.isArray(query.data) ? query.data : []

  const [selectedType, setSelectedType] = useState('')
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [saving, setSaving] = useState(false)
  const [resetting, setResetting] = useState(false)
  const [resetOpen, setResetOpen] = useState(false)
  const [pendingType, setPendingType] = useState(null)
  const [previewSnapshot, setPreviewSnapshot] = useState(null)
  const [clientErrors, setClientErrors] = useState({})
  const [actionError, setActionError] = useState(null)
  const [notice, setNotice] = useState('')

  const subjectRef = useRef(null)
  const bodyRef = useRef(null)
  // Remember where the cursor last sat inside subject or body so clicking a field chip inserts there.
  const cursorRef = useRef({ target: 'body', start: null, end: null })

  const active = templates.find((t) => t.letter_type === selectedType) || templates[0] || null

  // Reset selection when switching organization.
  useEffect(() => {
    setSelectedType('')
    setPendingType(null)
    setPreviewSnapshot(null)
    setResetOpen(false)
    setActionError(null)
    setClientErrors({})
    setNotice('')
  }, [orgId])

  // Load the active template into the form when it changes or reloads from the server.
  useEffect(() => {
    if (!active) return
    if (selectedType !== active.letter_type) setSelectedType(active.letter_type)
    setSubject(active.subject || '')
    setBody(active.body || '')
    setClientErrors({})
    cursorRef.current = { target: 'body', start: (active.body || '').length, end: (active.body || '').length }
  }, [active?.letter_type, active?.version, active?.is_default, active?.subject, active?.body])

  const dirty = Boolean(active) && (subject !== (active.subject || '') || body !== (active.body || ''))
  useLeaveWarning(dirty, 'You have unsaved changes to this letter template. Leave without saving?')

  const fieldErrors = { ...getFieldErrors(actionError), ...clientErrors }

  function recordCursor(target, el) {
    if (!el) return
    cursorRef.current = {
      target,
      start: typeof el.selectionStart === 'number' ? el.selectionStart : el.value.length,
      end: typeof el.selectionEnd === 'number' ? el.selectionEnd : el.value.length,
    }
  }

  function insertField(fieldName) {
    const token = `{{${fieldName}}}`
    const { target, start, end } = cursorRef.current
    const isSubject = target === 'subject'
    const current = isSubject ? subject : body
    const next = insertAtCursor(current, token, start, end)

    if (isSubject) {
      setSubject(next.value)
      if (clientErrors.subject) setClientErrors((prev) => ({ ...prev, subject: undefined }))
    } else {
      setBody(next.value)
      if (clientErrors.body) setClientErrors((prev) => ({ ...prev, body: undefined }))
    }

    cursorRef.current = { target, start: next.caret, end: next.caret }
    const ref = isSubject ? subjectRef : bodyRef
    requestAnimationFrame(() => {
      const el = ref.current
      if (!el) return
      el.focus()
      if (typeof el.setSelectionRange === 'function') {
        el.setSelectionRange(next.caret, next.caret)
      }
    })
  }

  function validateForm() {
    const next = {}
    if (!subject.trim()) next.subject = 'Enter a subject.'
    if (!body.trim()) next.body = 'Enter the letter wording.'
    setClientErrors(next)
    return Object.keys(next).length === 0
  }

  function requestSelectType(letterType) {
    if (!active || letterType === active.letter_type) return
    if (dirty) {
      setPendingType(letterType)
      return
    }
    setActionError(null)
    setNotice('')
    setSelectedType(letterType)
  }

  function openPreview() {
    if (!active) return
    setActionError(null)
    setNotice('')
    if (!validateForm()) return
    setPreviewSnapshot({
      letterType: active.letter_type,
      label: active.label,
      subject: subject.trim(),
      body: body.trim(),
    })
  }

  const loadPreviewBlob = useCallback(
    ({ signal }) =>
      previewLetterTemplate(
        previewSnapshot.letterType,
        { subject: previewSnapshot.subject, body: previewSnapshot.body },
        { signal },
      ),
    [previewSnapshot],
  )

  async function handleSave(e) {
    e.preventDefault()
    if (!active) return
    setActionError(null)
    setNotice('')
    if (!validateForm()) return
    setSaving(true)
    try {
      const saved = await saveLetterTemplate(active.letter_type, {
        subject: subject.trim(),
        body: body.trim(),
      })
      const nextList = templates.map((t) => (t.letter_type === saved.letter_type ? saved : t))
      query.setData(nextList)
      invalidate(['letter-templates', orgId])
      setNotice('Template saved. Changes affect new letters only.')
    } catch (err) {
      setActionError(err)
    } finally {
      setSaving(false)
    }
  }

  async function confirmReset() {
    if (!active) return
    setActionError(null)
    setNotice('')
    setResetting(true)
    try {
      await resetLetterTemplate(active.letter_type)
      setResetOpen(false)
      invalidate(['letter-templates', orgId])
      await query.reload()
      setNotice('Restored the standard wording. Changes affect new letters only.')
    } catch (err) {
      setActionError(err)
    } finally {
      setResetting(false)
    }
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Letter templates</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Standard wording for new HR letters. Changes affect new letters only.
          </p>
        </div>
        <div className="row-actions" style={{ margin: 0 }}>
          <Link className="btn secondary small-btn" to="/people/letters">
            Back to letters
          </Link>
        </div>
      </div>

      <ErrorBanner error={query.error || actionError} onRetry={query.reload} />
      {notice && <div className="alert success" role="status">{notice}</div>}

      {query.loading && !query.data ? (
        <PanelSkeleton panels={1} lines={8} />
      ) : templates.length === 0 ? (
        <div className="panel center-note">
          No editable letter templates are available yet.
        </div>
      ) : (
        <>
          {templates.length > 1 && (
            <div className="tab-bar" role="tablist" aria-label="Letter templates" style={{ marginBottom: 14 }}>
              {templates.map((t) => {
                const selected = active?.letter_type === t.letter_type
                return (
                  <button
                    key={t.letter_type}
                    type="button"
                    role="tab"
                    aria-selected={selected}
                    className={selected ? 'active' : undefined}
                    onClick={() => requestSelectType(t.letter_type)}
                  >
                    {t.label}
                  </button>
                )
              })}
            </div>
          )}

          {active && (
            <div className="ltr-template-layout">
              <form className="panel" onSubmit={handleSave}>
                <div className="row-actions" style={{ justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 14 }}>
                  <div>
                    <h2 style={{ fontSize: 17, margin: 0 }}>{active.label}</h2>
                    <p className="muted small" style={{ margin: '4px 0 0' }}>
                      {active.is_default
                        ? 'Using the standard wording.'
                        : `Custom wording · version ${active.version}${active.updated_at ? ` · updated ${formatDateTime(active.updated_at)}` : ''}${active.updated_by ? ` by ${nameOf(active.updated_by, 'another HR user')}` : ''}.`}
                    </p>
                  </div>
                  {dirty && <span className="small" style={{ color: 'var(--amber-fg)' }}>Unsaved changes</span>}
                </div>

                <Field label="Subject" required error={fieldErrors.subject}>
                  <input
                    ref={subjectRef}
                    type="text"
                    maxLength={255}
                    value={subject}
                    onFocus={(e) => recordCursor('subject', e.target)}
                    onSelect={(e) => recordCursor('subject', e.target)}
                    onKeyUp={(e) => recordCursor('subject', e.target)}
                    onChange={(e) => {
                      setSubject(e.target.value)
                      recordCursor('subject', e.target)
                      if (clientErrors.subject) setClientErrors((prev) => ({ ...prev, subject: undefined }))
                    }}
                  />
                </Field>

                <Field label="Letter wording" required error={fieldErrors.body}>
                  <textarea
                    ref={bodyRef}
                    rows={15}
                    maxLength={20000}
                    value={body}
                    onFocus={(e) => recordCursor('body', e.target)}
                    onSelect={(e) => recordCursor('body', e.target)}
                    onKeyUp={(e) => recordCursor('body', e.target)}
                    onChange={(e) => {
                      setBody(e.target.value)
                      recordCursor('body', e.target)
                      if (clientErrors.body) setClientErrors((prev) => ({ ...prev, body: undefined }))
                    }}
                  />
                </Field>

                <p className="muted small" style={{ margin: '0 0 14px' }}>
                  Changes affect new letters only. Existing drafts and issued letters keep their wording.
                </p>

                <div className="row-actions wrap" style={{ justifyContent: 'space-between', margin: 0 }}>
                  <button
                    type="button"
                    className="btn secondary"
                    onClick={() => {
                      setActionError(null)
                      setResetOpen(true)
                    }}
                    disabled={active.is_default || resetting || saving}
                  >
                    Use the standard wording
                  </button>
                  <div className="row-actions" style={{ margin: 0 }}>
                    <button
                      type="button"
                      className="btn secondary"
                      onClick={openPreview}
                      disabled={saving || resetting}
                    >
                      Preview
                    </button>
                    <button
                      type="submit"
                      className="btn"
                      disabled={!dirty || saving || resetting}
                      aria-busy={saving}
                    >
                      {saving ? 'Saving…' : 'Save template'}
                    </button>
                  </div>
                </div>
              </form>

              <aside className="panel" aria-labelledby="ltr-fields-heading">
                <h2 id="ltr-fields-heading" style={{ fontSize: 15, margin: '0 0 6px' }}>Fields to insert</h2>
                <p className="muted small" style={{ margin: 0 }}>
                  Select a field to insert it at your cursor in the subject or letter wording.
                </p>
                {(active.fields || []).length === 0 ? (
                  <p className="muted small" style={{ margin: '10px 0 0' }}>No merge fields for this letter type.</p>
                ) : (
                  <div className="ltr-field-list">
                    {active.fields.map((f) => (
                      <button
                        key={f.name}
                        type="button"
                        className="ltr-field-chip"
                        onMouseDown={(e) => e.preventDefault()}
                        onClick={() => insertField(f.name)}
                        aria-label={`Insert ${f.label} (${f.name})`}
                      >
                        <span>{f.label}</span>
                        <code>{`{{${f.name}}}`}</code>
                      </button>
                    ))}
                  </div>
                )}
              </aside>
            </div>
          )}
        </>
      )}

      {previewSnapshot && (
        <LetterPdfPreviewDialog
          title={`Preview: ${previewSnapshot.label}`}
          note="Sample preview on your company letterhead using example values."
          loadBlob={loadPreviewBlob}
          onClose={() => setPreviewSnapshot(null)}
        />
      )}

      {resetOpen && active && (
        <Dialog title="Use the standard wording?" onClose={() => !resetting && setResetOpen(false)}>
          <p className="dialog-intro">
            This replaces your custom wording for {active.label.toLowerCase()} with the standard wording. Existing drafts and issued letters are not changed.
          </p>
          <ErrorBanner error={actionError} />
          <div className="dialog-actions">
            <button type="button" className="btn secondary" onClick={() => setResetOpen(false)} disabled={resetting}>
              Cancel
            </button>
            <button type="button" className="btn danger" onClick={confirmReset} disabled={resetting} aria-busy={resetting}>
              {resetting ? 'Resetting…' : 'Use standard wording'}
            </button>
          </div>
        </Dialog>
      )}

      {pendingType && (
        <Dialog title="Discard unsaved changes?" onClose={() => setPendingType(null)}>
          <p className="dialog-intro">
            You have unsaved changes to this template. Switching templates will discard them.
          </p>
          <div className="dialog-actions">
            <button type="button" className="btn secondary" onClick={() => setPendingType(null)}>
              Keep editing
            </button>
            <button
              type="button"
              className="btn danger"
              onClick={() => {
                setActionError(null)
                setNotice('')
                setSelectedType(pendingType)
                setPendingType(null)
              }}
            >
              Discard changes
            </button>
          </div>
        </Dialog>
      )}
    </div>
  )
}
