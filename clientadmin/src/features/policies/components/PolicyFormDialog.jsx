import { useMemo, useState } from 'react'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { policiesApi, policyLookups } from '@/features/policies/api.js'
import StepsEditor from '@/features/policies/components/StepsEditor.jsx'
import {
  buildPolicyUpdateBody,
  canEditPolicyText,
  latestPolicyVersion,
  sortedTreeUnits,
  validateAndNormalizeSteps,
} from '@/features/policies/policies.js'
import { useLookup, useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { DetailSkeleton } from '@/shared/components/Skeleton.jsx'

function toInitialForm(mode, policy, fallbackOwnerId) {
  if (mode === 'create' || !policy) {
    return {
      code: '',
      title: '',
      kind: 'sop',
      acknowledgement_required: true,
      ackTouched: false,
      owner_user_id: fallbackOwnerId || '',
      owner_unit_id: '',
      audience_unit_ids: [],
      category: '',
      summary: '',
      content: '',
      steps: [],
      effective_from: '',
      review_by: '',
      publish: false,
    }
  }
  const latest = latestPolicyVersion(policy)
  const sourceVersion = mode === 'edit' && latest?.status === 'draft' ? latest : null
  const textSrc = sourceVersion || policy
  return {
    code: policy.code || '',
    title: policy.title || '',
    kind: textSrc.kind || policy.kind || 'policy',
    acknowledgement_required: Boolean(policy.acknowledgement_required),
    ackTouched: true,
    owner_user_id: policy.owner_user_id || '',
    owner_unit_id: policy.owner_unit_id || '',
    audience_unit_ids: policy.audience_unit_ids ?? [],
    category: textSrc.category || '',
    summary: textSrc.summary || '',
    content: textSrc.content || '',
    steps: (textSrc.steps ?? []).map((s, idx) => ({
      no: s.no ?? idx + 1,
      title: s.title || '',
      detail: s.detail || '',
      role: s.role || '',
    })),
    // A new version takes effect when it is published (or on the date given), never on the live version's date.
    effective_from: mode === 'new-version' ? '' : textSrc.effective_from || '',
    review_by: textSrc.review_by || '',
    publish: false,
  }
}

export default function PolicyFormDialog({ orgId, mode = 'create', policyId = null, initialPolicy = null, onClose, onSaved }) {
  const { user } = useAuth()
  const needsFullDetail = mode !== 'create' && Boolean(policyId) && !(initialPolicy?.versions?.length > 0)
  const detailQuery = useQuery(
    ['policy-detail', orgId, policyId],
    ({ signal }) => policiesApi.get(orgId, policyId, { signal }),
    { enabled: Boolean(orgId && needsFullDetail) },
  )
  const policy = detailQuery.data ?? initialPolicy

  if (needsFullDetail && detailQuery.loading && !detailQuery.data) {
    return (
      <Dialog title={mode === 'new-version' ? 'New version' : 'Edit policy / SOP'} onClose={onClose} wide>
        <DetailSkeleton />
      </Dialog>
    )
  }

  return (
    <PolicyFormBody
      key={`${mode}-${policy?.id ?? 'new'}-${policy?.versions?.length ?? 0}`}
      orgId={orgId}
      user={user}
      mode={mode}
      policy={policy}
      loadError={detailQuery.error}
      onClose={onClose}
      onSaved={onSaved}
    />
  )
}

function PolicyFormBody({ orgId, user, mode, policy, loadError, onClose, onSaved }) {
  const [form, setForm] = useState(() => toInitialForm(mode, policy, user?.id))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  const canReadUnits = hasAccess(user, ACCESS.orgUnits)
  const canReadUsers = hasAccess(user, ACCESS.users)
  const unitsQuery = useLookup(['org-units', orgId], ({ signal }) => policyLookups.units(orgId, { signal }), {
    enabled: Boolean(orgId && canReadUnits),
  })
  const usersQuery = useLookup(['users-active', orgId], ({ signal }) => policyLookups.users(orgId, { signal }), {
    enabled: Boolean(orgId && canReadUsers),
  })

  const units = useMemo(
    () => sortedTreeUnits((unitsQuery.data ?? []).filter((u) => u.status === 'active')),
    [unitsQuery.data],
  )
  const users = usersQuery.data ?? []

  const isCreate = mode === 'create'
  const isEdit = mode === 'edit'
  const isNewVersion = mode === 'new-version'
  const allowTextEdit = isCreate || isNewVersion || canEditPolicyText(policy, user)
  const showMetadataFields = isCreate || isEdit

  const setField = (key, val) => setForm((prev) => ({ ...prev, [key]: val }))

  const toggleAudienceUnit = (unitId) => {
    setForm((prev) => {
      const exists = prev.audience_unit_ids.includes(unitId)
      return {
        ...prev,
        audience_unit_ids: exists
          ? prev.audience_unit_ids.filter((id) => id !== unitId)
          : [...prev.audience_unit_ids, unitId],
      }
    })
  }

  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      let saved
      if (isCreate) {
        const { steps, problem } = validateAndNormalizeSteps(form.steps)
        if (problem) {
          setError(new Error(problem))
          setSaving(false)
          return
        }
        saved = await policiesApi.create(orgId, {
          code: form.code.trim(),
          title: form.title.trim(),
          kind: form.kind,
          category: form.category.trim() || null,
          summary: form.summary.trim() || null,
          content: form.content.trim() || null,
          steps,
          effective_from: form.effective_from || null,
          review_by: form.review_by || null,
          owner_user_id: form.owner_user_id || null,
          owner_unit_id: form.owner_unit_id || null,
          audience_unit_ids: form.audience_unit_ids,
          acknowledgement_required: Boolean(form.acknowledgement_required),
          publish: Boolean(form.publish),
        })
      } else if (isEdit) {
        const { body, problem } = buildPolicyUpdateBody(form, { editText: allowTextEdit })
        if (problem) {
          setError(new Error(problem))
          setSaving(false)
          return
        }
        saved = await policiesApi.update(orgId, policy.id, body)
      } else {
        const { steps, problem } = validateAndNormalizeSteps(form.steps)
        if (problem) {
          setError(new Error(problem))
          setSaving(false)
          return
        }
        saved = await policiesApi.createVersion(orgId, policy.id, {
          category: form.category.trim() || null,
          summary: form.summary.trim() || null,
          content: form.content.trim() || null,
          steps: steps ?? [],
          effective_from: form.effective_from || null,
          review_by: form.review_by || null,
          publish: Boolean(form.publish),
        })
      }
      onSaved(saved)
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  const dialogTitle = isCreate
    ? 'New policy / SOP'
    : isNewVersion
      ? `New version · ${policy?.code}`
      : `Edit · ${policy?.code}`

  return (
    <Dialog title={dialogTitle} onClose={onClose} wide>
      <form onSubmit={submit}>
        <ErrorBanner error={error || loadError} />

        {isEdit && !allowTextEdit && (
          <div className="alert info" style={{ marginBottom: 12 }}>
            The latest version is published, so its text, steps, and dates are locked. Metadata edits save immediately; use <strong>New version</strong> to revise the procedure.
          </div>
        )}

        {showMetadataFields && (
          <>
            {isCreate && (
              <div className="field">
                <label htmlFor="p-code">Code</label>
                <input
                  id="p-code"
                  required
                  maxLength={100}
                  placeholder="e.g. SOP-OPS-01"
                  value={form.code}
                  onChange={(e) => setField('code', e.target.value)}
                />
              </div>
            )}

            <div className="field">
              <label htmlFor="p-title">Title</label>
              <input
                id="p-title"
                required
                maxLength={255}
                value={form.title}
                onChange={(e) => setField('title', e.target.value)}
              />
            </div>

            <div className="form-row">
              {allowTextEdit && (
                <div className="field">
                  <label htmlFor="p-kind">Kind</label>
                  <select
                    id="p-kind"
                    value={form.kind}
                    onChange={(e) => {
                      const nextKind = e.target.value
                      setForm((prev) => ({
                        ...prev,
                        kind: nextKind,
                        acknowledgement_required: prev.ackTouched ? prev.acknowledgement_required : nextKind === 'sop',
                      }))
                    }}
                  >
                    <option value="sop">SOP</option>
                    <option value="policy">Policy</option>
                  </select>
                </div>
              )}

              {canReadUsers && (
                <div className="field">
                  <label htmlFor="p-owner">Owner</label>
                  <select
                    id="p-owner"
                    value={form.owner_user_id}
                    onChange={(e) => setField('owner_user_id', e.target.value)}
                  >
                    <option value="">— Select owner —</option>
                    {users.map((u) => (
                      <option key={u.id} value={u.id}>{u.name}</option>
                    ))}
                  </select>
                </div>
              )}

              {canReadUnits && (
                <div className="field">
                  <label htmlFor="p-owner-unit">Owning unit (optional)</label>
                  <select
                    id="p-owner-unit"
                    value={form.owner_unit_id}
                    onChange={(e) => setField('owner_unit_id', e.target.value)}
                  >
                    <option value="">— None —</option>
                    {units.map((u) => (
                      <option key={u.id} value={u.id}>
                        {'\u00a0\u00a0'.repeat(u.depth)}{u.name}
                      </option>
                    ))}
                  </select>
                </div>
              )}
            </div>

            {canReadUnits && (
              <div className="field">
                <label>Audience (leave empty for everyone in the company)</label>
                <div className="sop-audience-box">
                  {units.length === 0 ? (
                    <span className="muted small">No active units found.</span>
                  ) : (
                    units.map((u) => (
                      <label key={u.id} className="inline-check" style={{ paddingLeft: u.depth * 14 }}>
                        <input
                          type="checkbox"
                          checked={form.audience_unit_ids.includes(u.id)}
                          onChange={() => toggleAudienceUnit(u.id)}
                        />
                        <span>{u.name} <span className="muted small">({u.unit_type})</span></span>
                      </label>
                    ))
                  )}
                </div>
                <div className="hint">
                  {form.audience_unit_ids.length === 0
                    ? 'Applies to everyone in the company.'
                    : `Applies to ${form.audience_unit_ids.length} selected unit${form.audience_unit_ids.length === 1 ? '' : 's'} and their teams below.`}
                </div>
              </div>
            )}

            <label className="inline-check" style={{ marginBottom: 14 }}>
              <input
                type="checkbox"
                checked={form.acknowledgement_required}
                onChange={(e) =>
                  setForm((prev) => ({ ...prev, acknowledgement_required: e.target.checked, ackTouched: true }))
                }
              />
              Require staff sign-off on each published version
            </label>
          </>
        )}

        {allowTextEdit && (
          <>
            <div className="form-row">
              <div className="field">
                <label htmlFor="p-cat">Category (optional)</label>
                <input
                  id="p-cat"
                  maxLength={100}
                  placeholder="e.g. Operations, Security"
                  value={form.category}
                  onChange={(e) => setField('category', e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="p-eff">Effective from</label>
                <input
                  id="p-eff"
                  type="date"
                  value={form.effective_from}
                  onChange={(e) => setField('effective_from', e.target.value)}
                />
              </div>
              <div className="field">
                <label htmlFor="p-rev">Next review date</label>
                <input
                  id="p-rev"
                  type="date"
                  value={form.review_by}
                  onChange={(e) => setField('review_by', e.target.value)}
                />
              </div>
            </div>

            <div className="field">
              <label htmlFor="p-sum">Summary</label>
              <input
                id="p-sum"
                maxLength={2000}
                placeholder="One-line purpose or scope"
                value={form.summary}
                onChange={(e) => setField('summary', e.target.value)}
              />
            </div>

            <StepsEditor steps={form.steps} onChange={(next) => setField('steps', next)} />

            <div className="field">
              <label htmlFor="p-body">Guidance text</label>
              <textarea
                id="p-body"
                rows={6}
                maxLength={50000}
                value={form.content}
                onChange={(e) => setField('content', e.target.value)}
              />
              <div className="hint">
                Formatting: blank line for a new paragraph, <code># </code> / <code>## </code> for headings, <code>- </code> for bullet lists, and <code>https://</code> links.
              </div>
            </div>
          </>
        )}

        {(isCreate || isNewVersion) && (
          <label className="inline-check" style={{ marginBottom: 14 }}>
            <input
              type="checkbox"
              checked={form.publish}
              onChange={(e) => setField('publish', e.target.checked)}
            />
            {isNewVersion ? 'Publish immediately (supersedes current live version)' : 'Publish immediately'}
          </label>
        )}

        <div className="row-actions">
          <button type="button" className="btn secondary" onClick={onClose}>Cancel</button>
          <button className="btn" disabled={saving} aria-busy={saving}>
            {saving ? 'Saving…' : isCreate ? 'Create' : isNewVersion ? 'Create version' : 'Save changes'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
