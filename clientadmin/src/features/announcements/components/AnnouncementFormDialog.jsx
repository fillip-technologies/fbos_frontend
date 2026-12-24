import { useEffect, useMemo, useRef, useState } from 'react'
import { ACCESS, hasAccess, isClientAdmin } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { unitTree } from '@/features/access/permissions.js'
import { announcementsApi } from '@/features/announcements/api.js'
import {
  ANNOUNCEMENT_LABELS,
  MAX_FILES,
  MAX_MESSAGE_LENGTH,
  MAX_TITLE_LENGTH,
  announcementErrorMessage,
  announcementFieldErrors,
  audiencePreviewText,
  buildAnnouncementTimingUpdate,
  expandScopedUnitIds,
  formatFileSize,
  postScopeInfo,
  toNaiveApiDateTime,
  toNaiveDateTimeInput,
  validateAnnouncementFile,
} from '@/features/announcements/utils.js'
import { orgUnitsApi } from '@/features/org-units/api.js'
import { usersApi } from '@/features/users/api.js'
import { invalidate, useLookup } from '@/shared/api/useQuery.js'
import { listAll } from '@/shared/api/query.js'
import { IDENTITY } from '@/shared/api/paths.js'
import Dialog from '@/shared/components/Dialog.jsx'

let nextPendingId = 1

function initialForm(announcement, timeZone, defaultEveryone = true) {
  if (!announcement) {
    return {
      title: '',
      message: '',
      label: 'info',
      audience_kind: defaultEveryone ? 'everyone' : 'units',
      audience_unit_ids: [],
      audience_user_ids: [],
      send_mode: 'now',
      publish_at: '',
      ends_at: '',
      confirm_again: false,
    }
  }
  return {
    title: announcement.title || '',
    message: announcement.message || '',
    label: announcement.label || 'info',
    audience_kind: announcement.audience_kind || 'everyone',
    audience_unit_ids: [...(announcement.audience_unit_ids || [])],
    audience_user_ids: [...(announcement.audience_user_ids || [])],
    send_mode: announcement.status === 'scheduled' && announcement.publish_at ? 'schedule' : 'now',
    publish_at: toNaiveDateTimeInput(announcement.publish_at, timeZone),
    ends_at: toNaiveDateTimeInput(announcement.ends_at, timeZone),
    confirm_again: false,
  }
}

export default function AnnouncementFormDialog({ orgId, timeZone, announcement = null, onClose, onSaved }) {
  const { user } = useAuth()
  const isEditing = Boolean(announcement)
  const isPublished = announcement?.status === 'published'
  const audienceLocked = isPublished

  // Scope check: only possible when user is client_admin or holds identity.user_permission.read.
  const canCheckOwnPerms = Boolean(orgId && user?.id && !isClientAdmin(user) && hasAccess(user, ACCESS.viewUserAccess))
  const myPermsQuery = useLookup(
    ['my-permissions', orgId, user?.id],
    ({ signal }) => usersApi.permissions(orgId, user.id, { signal }),
    { enabled: canCheckOwnPerms },
  )
  const scopeInfo = useMemo(
    () => postScopeInfo(user, myPermsQuery.data?.permissions),
    [user, myPermsQuery.data],
  )
  const showEveryoneOption = isPublished
    ? announcement?.audience_kind === 'everyone'
    : scopeInfo.canPostEveryone !== false

  const [form, setForm] = useState(() => initialForm(announcement, timeZone, scopeInfo.canPostEveryone !== false))
  const initialDatesRef = useRef({ publish_at: form.publish_at, ends_at: form.ends_at })
  const [savedDraft, setSavedDraft] = useState(announcement)
  const [uploadedFiles, setUploadedFiles] = useState(() => announcement?.files || [])
  const [pendingFiles, setPendingFiles] = useState([]) // [{ id, file, status, error }]
  const [fileError, setFileError] = useState(null)
  const [peopleSearch, setPeopleSearch] = useState('')
  const [preview, setPreview] = useState(null)
  const [previewError, setPreviewError] = useState(null)
  const [previewLoading, setPreviewLoading] = useState(false)
  const [submitError, setSubmitError] = useState(null)
  const [fieldErrors, setFieldErrors] = useState({})
  const [busyAction, setBusyAction] = useState(null) // 'now' | 'schedule' | 'draft' | 'save' | 'file' | null
  const [dirtyList, setDirtyList] = useState(false)
  const fileInputRef = useRef(null)

  // If async permission lookup discovers the poster is unit-limited, switch off "everyone".
  useEffect(() => {
    if (!isEditing && !savedDraft && scopeInfo.canPostEveryone === false && form.audience_kind === 'everyone') {
      setForm((prev) => ({ ...prev, audience_kind: 'units' }))
    }
  }, [isEditing, savedDraft, scopeInfo.canPostEveryone, form.audience_kind])

  const canReadUnits = hasAccess(user, ACCESS.orgUnits)
  const canReadUsers = hasAccess(user, ACCESS.users)

  const unitsQuery = useLookup(
    ['org-units', orgId],
    ({ signal }) => orgUnitsApi.listAll(orgId, { signal }),
    { enabled: Boolean(orgId && canReadUnits && !audienceLocked) },
  )
  const usersQuery = useLookup(
    ['users-active', orgId],
    ({ signal }) => listAll(`${IDENTITY}/users`, orgId, { status: 'active' }, { signal }),
    { enabled: Boolean(orgId && canReadUsers && !audienceLocked) },
  )

  const allUnits = useMemo(
    () => unitTree((unitsQuery.data ?? []).filter((u) => u.status === 'active')),
    [unitsQuery.data],
  )
  const visibleUnits = useMemo(() => {
    if (scopeInfo.canPostEveryone === false && scopeInfo.directUnitIds.length > 0) {
      const allowed = expandScopedUnitIds(allUnits, scopeInfo.directUnitIds)
      return allUnits.filter((u) => allowed.has(u.id))
    }
    return allUnits
  }, [allUnits, scopeInfo.canPostEveryone, scopeInfo.directUnitIds])

  const filteredUsers = useMemo(() => {
    const list = usersQuery.data ?? []
    const term = peopleSearch.trim().toLowerCase()
    if (!term) return list
    return list.filter((u) => {
      const name = String(u.full_name || u.name || '').toLowerCase()
      const email = String(u.email || '').toLowerCase()
      return name.includes(term) || email.includes(term)
    })
  }, [usersQuery.data, peopleSearch])

  const audienceReady =
    !audienceLocked &&
    (form.audience_kind === 'everyone' ||
      (form.audience_kind === 'units' && form.audience_unit_ids.length > 0) ||
      (form.audience_kind === 'people' && form.audience_user_ids.length > 0))

  // Live audience preview (debounced, aborted on change/unmount).
  useEffect(() => {
    if (!audienceReady || !orgId) {
      setPreview(null)
      setPreviewError(null)
      setPreviewLoading(false)
      return undefined
    }
    const controller = new AbortController()
    const timer = setTimeout(async () => {
      setPreviewLoading(true)
      setPreviewError(null)
      try {
        const res = await announcementsApi.previewAudience(
          orgId,
          {
            audience_kind: form.audience_kind,
            audience_unit_ids: form.audience_kind === 'units' ? form.audience_unit_ids : [],
            audience_user_ids: form.audience_kind === 'people' ? form.audience_user_ids : [],
          },
          { signal: controller.signal },
        )
        setPreview(res)
      } catch (err) {
        if (controller.signal.aborted) return
        setPreview(null)
        setPreviewError(err)
      } finally {
        if (!controller.signal.aborted) setPreviewLoading(false)
      }
    }, 350)
    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [
    orgId,
    audienceReady,
    form.audience_kind,
    form.audience_unit_ids,
    form.audience_user_ids,
  ])

  const totalFiles = uploadedFiles.length + pendingFiles.length
  const tzLabel = timeZone || 'company time'

  const setField = (key, value) => {
    setForm((prev) => ({ ...prev, [key]: value }))
    setFieldErrors((prev) => (prev[key] ? { ...prev, [key]: undefined } : prev))
  }

  const toggleId = (key, id) => {
    setForm((prev) => {
      const has = prev[key].includes(id)
      return { ...prev, [key]: has ? prev[key].filter((item) => item !== id) : [...prev[key], id] }
    })
  }

  function handleSelectFiles(event) {
    setFileError(null)
    const files = Array.from(event.target.files || [])
    event.target.value = ''
    if (files.length === 0) return

    const accepted = []
    let count = uploadedFiles.length + pendingFiles.length
    for (const file of files) {
      const problem = validateAnnouncementFile(file, count)
      if (problem) {
        setFileError(problem)
        continue
      }
      accepted.push({ id: `p-${nextPendingId++}`, file, status: 'pending', error: null })
      count += 1
    }
    if (accepted.length > 0) {
      setPendingFiles((prev) => [...prev, ...accepted])
    }
  }

  function removePendingFile(pendingId) {
    setPendingFiles((prev) => prev.filter((item) => item.id !== pendingId))
  }

  async function removeUploadedFile(fileId) {
    if (!savedDraft?.id) return
    setBusyAction('file')
    setFileError(null)
    try {
      await announcementsApi.deleteFile(orgId, savedDraft.id, fileId)
      setUploadedFiles((prev) => prev.filter((f) => f.id !== fileId))
      setDirtyList(true)
    } catch (err) {
      setFileError(announcementErrorMessage(err, 'Could not remove that file.'))
    } finally {
      setBusyAction(null)
    }
  }

  function validateForm(mode) {
    const errors = {}
    if (!form.title.trim()) errors.title = 'Enter a title.'
    else if (form.title.trim().length > MAX_TITLE_LENGTH) errors.title = `Title must be ${MAX_TITLE_LENGTH} characters or fewer.`

    if (!form.message.trim()) errors.message = 'Enter a message.'
    else if (form.message.length > MAX_MESSAGE_LENGTH) errors.message = `Message must be ${MAX_MESSAGE_LENGTH} characters or fewer.`

    if (!audienceLocked) {
      if (form.audience_kind === 'units' && form.audience_unit_ids.length === 0) {
        errors.audience = 'Choose at least one department.'
      }
      if (form.audience_kind === 'people' && form.audience_user_ids.length === 0) {
        errors.audience = 'Choose at least one person.'
      }
    }

    if (mode === 'schedule' && !toNaiveApiDateTime(form.publish_at)) {
      errors.publish_at = 'Choose when to send this announcement.'
    }
    return errors
  }

  async function uploadPendingFiles(announcementId) {
    if (pendingFiles.length === 0) return { ok: true, newlyUploaded: [] }
    const newlyUploaded = []
    let failedAny = false

    for (const item of pendingFiles) {
      setPendingFiles((prev) =>
        prev.map((p) => (p.id === item.id ? { ...p, status: 'uploading', error: null } : p)),
      )
      try {
        const stored = await announcementsApi.uploadFile(orgId, announcementId, item.file)
        newlyUploaded.push(stored)
        setUploadedFiles((prev) => [...prev, stored])
        setPendingFiles((prev) => prev.filter((p) => p.id !== item.id))
      } catch (err) {
        failedAny = true
        const msg = announcementErrorMessage(err, 'Upload failed. Try again.')
        setPendingFiles((prev) =>
          prev.map((p) => (p.id === item.id ? { ...p, status: 'failed', error: msg } : p)),
        )
      }
    }
    return { ok: !failedAny, newlyUploaded }
  }

  async function runSubmit(mode) {
    setSubmitError(null)
    setFieldErrors({})
    const localErrors = validateForm(mode)
    if (Object.keys(localErrors).length > 0) {
      setFieldErrors(localErrors)
      return
    }

    setBusyAction(mode)
    try {
      let target = savedDraft
      let publishAction
      if (!target) {
        const endsAtNaive = form.ends_at ? toNaiveApiDateTime(form.ends_at) : null
        // Always create as a draft first so no announcement is published/scheduled if file upload fails.
        target = await announcementsApi.create(orgId, {
          title: form.title.trim(),
          message: form.message,
          label: form.label,
          audience_kind: form.audience_kind,
          audience_unit_ids: form.audience_kind === 'units' ? form.audience_unit_ids : [],
          audience_user_ids: form.audience_kind === 'people' ? form.audience_user_ids : [],
          ends_at: endsAtNaive,
        })
        initialDatesRef.current = { publish_at: '', ends_at: form.ends_at }
        publishAction = buildAnnouncementTimingUpdate({
          status: target.status,
          mode,
          publishAt: form.publish_at,
          endsAt: form.ends_at,
          initialPublishAt: initialDatesRef.current.publish_at,
          initialEndsAt: initialDatesRef.current.ends_at,
        }).publishAction
        setSavedDraft(target)
        setDirtyList(true)
      } else {
        const timing = buildAnnouncementTimingUpdate({
          status: target.status,
          mode,
          publishAt: form.publish_at,
          endsAt: form.ends_at,
          initialPublishAt: initialDatesRef.current.publish_at,
          initialEndsAt: initialDatesRef.current.ends_at,
        })
        publishAction = timing.publishAction

        if (isPublished) {
          target = await announcementsApi.update(orgId, target.id, {
            title: form.title.trim(),
            message: form.message,
            label: form.label,
            ...timing.patchFields,
            confirm_again: form.label === 'must_read' ? Boolean(form.confirm_again) : false,
          })
        } else {
          target = await announcementsApi.update(orgId, target.id, {
            title: form.title.trim(),
            message: form.message,
            label: form.label,
            audience_kind: form.audience_kind,
            audience_unit_ids: form.audience_kind === 'units' ? form.audience_unit_ids : [],
            audience_user_ids: form.audience_kind === 'people' ? form.audience_user_ids : [],
            ...timing.patchFields,
          })
        }
        if ('ends_at' in timing.patchFields) {
          initialDatesRef.current = { ...initialDatesRef.current, ends_at: form.ends_at }
        }
        if ('publish_at' in timing.patchFields && timing.patchFields.publish_at === null) {
          initialDatesRef.current = { ...initialDatesRef.current, publish_at: '' }
        }
        setSavedDraft(target)
        setDirtyList(true)
      }

      // Upload pending files BEFORE publishing or scheduling.
      if (pendingFiles.length > 0) {
        const result = await uploadPendingFiles(target.id)
        if (!result.ok) {
          setSubmitError({
            message:
              'Your draft is saved, but some files failed to upload. Retry or remove them before sending.',
          })
          return
        }
      }

      if (publishAction.kind === 'now') {
        target = await announcementsApi.publish(orgId, target.id)
      } else if (publishAction.kind === 'schedule') {
        target = await announcementsApi.publish(orgId, target.id, { publish_at: publishAction.publish_at })
      }

      invalidate(['announcements', orgId])
      invalidate(['announcement', orgId, target.id])
      invalidate(['announcement-mine', orgId, target.id])
      onSaved(target)
    } catch (err) {
      setFieldErrors(announcementFieldErrors(err))
      setSubmitError(err)
    } finally {
      setBusyAction(null)
    }
  }

  function handleClose() {
    if (dirtyList) {
      invalidate(['announcements', orgId])
      if (savedDraft?.id) invalidate(['announcement', orgId, savedDraft.id])
    }
    onClose()
  }

  const busy = busyAction !== null
  const primaryAction = isPublished
    ? 'save'
    : form.send_mode === 'schedule'
      ? 'schedule'
      : 'now'
  const primaryLabel = isPublished
    ? 'Save changes'
    : pendingFiles.some((f) => f.status === 'failed')
      ? form.send_mode === 'schedule'
        ? 'Retry upload and schedule'
        : 'Retry upload and send'
      : form.send_mode === 'schedule'
        ? 'Schedule'
        : 'Send now'

  const dialogTitle = isPublished
    ? 'Edit announcement'
    : savedDraft && !isEditing
      ? 'Finish draft announcement'
      : isEditing
        ? 'Edit draft announcement'
        : 'New announcement'

  return (
    <Dialog title={dialogTitle} onClose={handleClose} wide>
      <form
        className="ann-form-grid"
        onSubmit={(e) => {
          e.preventDefault()
          runSubmit(primaryAction)
        }}
        noValidate
      >
        {submitError && (
          <div className="alert error" role="alert">
            {announcementErrorMessage(submitError)}
          </div>
        )}

        {savedDraft && !isEditing && !isPublished && pendingFiles.length > 0 && (
          <div className="alert info" role="status">
            Draft saved. Upload the remaining files below before sending so no duplicate notice is created.
          </div>
        )}

        <div className="field">
          <label htmlFor="ann-title">Title</label>
          <input
            id="ann-title"
            type="text"
            required
            maxLength={MAX_TITLE_LENGTH}
            value={form.title}
            onChange={(e) => setField('title', e.target.value)}
            placeholder="e.g. Ethnic dress tomorrow, optional"
            disabled={busy}
          />
          {fieldErrors.title && <div className="field-error">{fieldErrors.title}</div>}
        </div>

        <div className="field">
          <label htmlFor="ann-message">Message</label>
          <textarea
            id="ann-message"
            rows={5}
            required
            maxLength={MAX_MESSAGE_LENGTH}
            value={form.message}
            onChange={(e) => setField('message', e.target.value)}
            placeholder="Write the notice in plain language. Paste http:// or https:// links to make them clickable."
            disabled={busy}
          />
          <div className={`ann-counter${form.message.length >= MAX_MESSAGE_LENGTH ? ' is-limit' : ''}`}>
            {form.message.length} / {MAX_MESSAGE_LENGTH}
          </div>
          {fieldErrors.message && <div className="field-error">{fieldErrors.message}</div>}
        </div>

        <fieldset className="field" style={{ border: 'none', margin: 0, padding: 0 }}>
          <legend style={{ fontWeight: 500, fontSize: 13, marginBottom: 8 }}>Label</legend>
          <div className="ann-label-options">
            {ANNOUNCEMENT_LABELS.map((item) => {
              const selected = form.label === item.value
              return (
                <label key={item.value} className={`ann-label-option${selected ? ' is-selected' : ''}`}>
                  <input
                    type="radio"
                    name="ann-label"
                    value={item.value}
                    checked={selected}
                    onChange={() => setField('label', item.value)}
                    disabled={busy}
                  />
                  <span>
                    <strong>{item.label}</strong>
                    <small>{item.description}</small>
                  </span>
                </label>
              )
            })}
          </div>
        </fieldset>

        {isPublished && form.label === 'must_read' && (
          <label className="inline-check">
            <input
              type="checkbox"
              checked={form.confirm_again}
              onChange={(e) => setField('confirm_again', e.target.checked)}
              disabled={busy}
            />
            <span>Ask everyone to confirm again?</span>
          </label>
        )}

        <fieldset className="field" style={{ border: 'none', margin: 0, padding: 0 }}>
          <legend style={{ fontWeight: 500, fontSize: 13, marginBottom: 8 }}>Audience</legend>
          {audienceLocked ? (
            <p className="muted small" style={{ margin: 0 }}>
              The audience is locked after publishing.
              {announcement?.audience_kind === 'everyone'
                ? ' Sent to everyone.'
                : announcement?.audience_kind === 'units'
                  ? ` Sent to ${announcement.audience_unit_ids?.length || 0} selected department${announcement.audience_unit_ids?.length === 1 ? '' : 's'}.`
                  : ` Sent to ${announcement.audience_user_ids?.length || 0} selected ${announcement.audience_user_ids?.length === 1 ? 'person' : 'people'}.`}
            </p>
          ) : (
            <>
              <div className="ann-audience-options">
                {showEveryoneOption && (
                  <label className="inline-check">
                    <input
                      type="radio"
                      name="ann-audience"
                      value="everyone"
                      checked={form.audience_kind === 'everyone'}
                      onChange={() => setField('audience_kind', 'everyone')}
                      disabled={busy}
                    />
                    <span>Everyone</span>
                  </label>
                )}
                <label className="inline-check">
                  <input
                    type="radio"
                    name="ann-audience"
                    value="units"
                    checked={form.audience_kind === 'units'}
                    onChange={() => setField('audience_kind', 'units')}
                    disabled={busy}
                  />
                  <span>Departments</span>
                </label>
                <label className="inline-check">
                  <input
                    type="radio"
                    name="ann-audience"
                    value="people"
                    checked={form.audience_kind === 'people'}
                    onChange={() => setField('audience_kind', 'people')}
                    disabled={busy}
                  />
                  <span>Selected people</span>
                </label>
              </div>

              {form.audience_kind === 'units' && (
                <div>
                  {!canReadUnits ? (
                    <p className="muted small" style={{ margin: 0 }}>
                      You need company structure read access to pick departments.
                    </p>
                  ) : unitsQuery.loading ? (
                    <p className="muted small" style={{ margin: 0 }}>Loading departments…</p>
                  ) : visibleUnits.length === 0 ? (
                    <p className="muted small" style={{ margin: 0 }}>No active departments available.</p>
                  ) : (
                    <div className="ann-picker-box" role="group" aria-label="Departments">
                      {visibleUnits.map((unit) => (
                        <label
                          key={unit.id}
                          className="inline-check"
                          style={{ paddingLeft: unit.depth * 14 }}
                        >
                          <input
                            type="checkbox"
                            checked={form.audience_unit_ids.includes(unit.id)}
                            onChange={() => toggleId('audience_unit_ids', unit.id)}
                            disabled={busy}
                          />
                          <span>
                            {unit.name} <span className="muted small">({unit.unit_type})</span>
                          </span>
                        </label>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {form.audience_kind === 'people' && (
                <div>
                  {!canReadUsers ? (
                    <p className="muted small" style={{ margin: 0 }}>
                      You need user directory read access to pick people.
                    </p>
                  ) : (
                    <>
                      <input
                        type="search"
                        aria-label="Search people"
                        placeholder="Search people by name or email"
                        value={peopleSearch}
                        onChange={(e) => setPeopleSearch(e.target.value)}
                        style={{ marginBottom: 8 }}
                        disabled={busy}
                      />
                      {usersQuery.loading ? (
                        <p className="muted small" style={{ margin: 0 }}>Loading people…</p>
                      ) : filteredUsers.length === 0 ? (
                        <p className="muted small" style={{ margin: 0 }}>No matching people found.</p>
                      ) : (
                        <div className="ann-picker-box" role="group" aria-label="People">
                          {filteredUsers.map((person) => {
                            const label = person.full_name || person.name || person.email
                            return (
                              <label key={person.id} className="inline-check">
                                <input
                                  type="checkbox"
                                  checked={form.audience_user_ids.includes(person.id)}
                                  onChange={() => toggleId('audience_user_ids', person.id)}
                                  disabled={busy}
                                />
                                <span>
                                  {label}
                                  {person.email && label !== person.email && (
                                    <span className="muted small"> · {person.email}</span>
                                  )}
                                </span>
                              </label>
                            )
                          })}
                        </div>
                      )}
                      {form.audience_user_ids.length > 0 && (
                        <div className="hint">
                          {form.audience_user_ids.length} {form.audience_user_ids.length === 1 ? 'person' : 'people'} selected
                        </div>
                      )}
                    </>
                  )}
                </div>
              )}

              {fieldErrors.audience && <div className="field-error">{fieldErrors.audience}</div>}
              {fieldErrors.audience_kind && <div className="field-error">{fieldErrors.audience_kind}</div>}
              {fieldErrors.audience_unit_ids && <div className="field-error">{fieldErrors.audience_unit_ids}</div>}
              {fieldErrors.audience_user_ids && <div className="field-error">{fieldErrors.audience_user_ids}</div>}

              {previewLoading && (
                <div className="ann-preview-note muted">Checking how many people will receive this…</div>
              )}
              {!previewLoading && preview && (
                <div className="ann-preview-note" role="status">
                  {audiencePreviewText(preview)}
                </div>
              )}
              {!previewLoading && previewError && (
                <div className="alert error" role="alert" style={{ marginTop: 8 }}>
                  {announcementErrorMessage(previewError)}
                </div>
              )}
            </>
          )}
        </fieldset>

        <div className="field">
          <label htmlFor="ann-files">Files (optional)</label>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <input
              ref={fileInputRef}
              id="ann-files"
              type="file"
              multiple
              accept=".pdf,image/png,image/jpeg,image/gif,image/webp"
              onChange={handleSelectFiles}
              disabled={busy || totalFiles >= MAX_FILES}
            />
            <span className="muted small">
              PDF or image, up to 10 MB each ({totalFiles} of {MAX_FILES}).
            </span>
          </div>
          {fileError && <div className="field-error">{fileError}</div>}

          {(uploadedFiles.length > 0 || pendingFiles.length > 0) && (
            <ul className="ann-files">
              {uploadedFiles.map((file) => (
                <li key={file.id} className="ann-file-row">
                  <div className="ann-file-info">
                    <span className="ann-file-name">{file.name}</span>
                    <span className="ann-file-meta">{formatFileSize(file.size_bytes)} · Uploaded</span>
                  </div>
                  <button
                    type="button"
                    className="btn secondary small-btn"
                    disabled={busy}
                    onClick={() => removeUploadedFile(file.id)}
                  >
                    Remove
                  </button>
                </li>
              ))}
              {pendingFiles.map((item) => (
                <li key={item.id} className="ann-file-row">
                  <div className="ann-file-info">
                    <span className="ann-file-name">{item.file.name}</span>
                    <span className="ann-file-meta">
                      {formatFileSize(item.file.size)} ·{' '}
                      {item.status === 'uploading'
                        ? 'Uploading…'
                        : item.status === 'failed'
                          ? 'Upload failed'
                          : 'Ready to upload'}
                    </span>
                    {item.error && <span className="ann-file-error">{item.error}</span>}
                  </div>
                  <button
                    type="button"
                    className="btn secondary small-btn"
                    disabled={busy}
                    onClick={() => removePendingFile(item.id)}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <fieldset className="field" style={{ border: 'none', margin: 0, padding: 0 }}>
          <legend style={{ fontWeight: 500, fontSize: 13, marginBottom: 8 }}>Timing ({tzLabel})</legend>
          {!isPublished && (
            <div className="ann-audience-options">
              <label className="inline-check">
                <input
                  type="radio"
                  name="ann-send-mode"
                  value="now"
                  checked={form.send_mode === 'now'}
                  onChange={() => setField('send_mode', 'now')}
                  disabled={busy}
                />
                <span>Send now</span>
              </label>
              <label className="inline-check">
                <input
                  type="radio"
                  name="ann-send-mode"
                  value="schedule"
                  checked={form.send_mode === 'schedule'}
                  onChange={() => setField('send_mode', 'schedule')}
                  disabled={busy}
                />
                <span>Schedule for later</span>
              </label>
            </div>
          )}

          <div className="ann-timing-row">
            {!isPublished && form.send_mode === 'schedule' && (
              <div className="field">
                <label htmlFor="ann-publish-at">Send at ({tzLabel})</label>
                <input
                  id="ann-publish-at"
                  type="datetime-local"
                  value={form.publish_at}
                  onChange={(e) => setField('publish_at', e.target.value)}
                  disabled={busy}
                  required
                />
                {fieldErrors.publish_at && <div className="field-error">{fieldErrors.publish_at}</div>}
              </div>
            )}

            <div className="field">
              <label htmlFor="ann-ends-at">End date (optional, {tzLabel})</label>
              <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                <input
                  id="ann-ends-at"
                  type="datetime-local"
                  value={form.ends_at}
                  onChange={(e) => setField('ends_at', e.target.value)}
                  disabled={busy}
                  style={{ flex: 1 }}
                />
                {form.ends_at && (
                  <button
                    type="button"
                    className="btn secondary small-btn"
                    onClick={() => setField('ends_at', '')}
                    disabled={busy}
                  >
                    Clear
                  </button>
                )}
              </div>
              <div className="hint">Without an end date, it stays visible until someone ends it.</div>
              {fieldErrors.ends_at && <div className="field-error">{fieldErrors.ends_at}</div>}
            </div>
          </div>
        </fieldset>

        <div className="ann-form-foot">
          <button type="button" className="btn secondary" onClick={handleClose} disabled={busy}>
            Cancel
          </button>
          {!isPublished && (
            <button
              type="button"
              className="btn secondary"
              disabled={busy}
              aria-busy={busyAction === 'draft'}
              onClick={() => runSubmit('draft')}
            >
              {busyAction === 'draft' ? 'Saving…' : 'Save draft'}
            </button>
          )}
          <button
            type="submit"
            className="btn"
            disabled={busy}
            aria-busy={busyAction === primaryAction}
          >
            {busyAction === primaryAction ? 'Working…' : primaryLabel}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
