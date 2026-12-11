import { useEffect, useId, useMemo, useState } from 'react'
import {
  compareJobDescriptions,
  deleteJobDescription,
  updateJobDescription,
} from '@/features/people/api.js'
import Field from '@/features/people/components/Field.jsx'
import '@/features/people/jobDescriptions.css'
import {
  draftChanged,
  draftProblems,
  emptyRequirement,
  emptyResponsibility,
  FREQUENCIES,
  moveItem,
  REQUIREMENT_KINDS,
  toDraftBody,
  toDraftForm,
  weightTotal,
  weightWarning,
} from '@/features/people/jobDescriptions.js'
import { getFieldErrors } from '@/shared/api/errors.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import JobDescriptionCompare from './JobDescriptionCompare.jsx'
import PublishDialog from './PublishDialog.jsx'

const MAX_RESPONSIBILITIES = 100
const MAX_REQUIREMENTS = 50

function DraftCompareDialog({ orgId, published, draft, dirty, onClose }) {
  const cmp = useQuery(
    ['job-description-compare', orgId, published.id, draft.id],
    ({ signal }) => compareJobDescriptions(published.id, draft.id, { signal }),
    { enabled: Boolean(published?.id && draft?.id), staleTime: 0 },
  )

  return (
    <Dialog title={`Compare v${published.version} with draft`} onClose={onClose} wide>
      {dirty && (
        <div className="alert info" style={{ marginBottom: 12 }}>
          Save the draft to compare your latest changes.
        </div>
      )}
      <ErrorBanner error={cmp.error} onRetry={cmp.reload} />
      {cmp.loading ? (
        <PanelSkeleton panels={1} lines={5} />
      ) : (
        <JobDescriptionCompare comparison={cmp.data} />
      )}
    </Dialog>
  )
}

// Form editor for a draft job description.
export default function JobDescriptionEditor({
  orgId,
  draft,
  published = null,
  designations = [],
  canPublish = false,
  holdersCount = null,
  jdEnabled = false,
  onSaved,
  onDiscarded,
  onPublished,
  onDirtyChange,
}) {
  const datalistId = useId()
  const [form, setForm] = useState(() => toDraftForm(draft))
  const [base, setBase] = useState(() => toDraftForm(draft))
  const [saving, setSaving] = useState(false)
  const [discarding, setDiscarding] = useState(false)
  const [error, setError] = useState(null)
  const [showCompare, setShowCompare] = useState(false)
  const [showPublish, setShowPublish] = useState(false)
  const [problems, setProblems] = useState([])

  useEffect(() => {
    const next = toDraftForm(draft)
    setForm(next)
    setBase(next)
    setError(null)
    setProblems([])
  }, [draft?.id, draft?.updated_at])

  const dirty = useMemo(() => draftChanged(form, base), [form, base])

  useEffect(() => {
    onDirtyChange?.(dirty)
  }, [dirty, onDirtyChange])

  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange])

  const areaSuggestions = useMemo(() => {
    const seen = new Set()
    const list = []
    for (const r of form.responsibilities) {
      const trimmed = String(r.area || '').trim()
      if (!trimmed) continue
      const key = trimmed.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      list.push(trimmed)
    }
    return list
  }, [form.responsibilities])

  const activeTargets = useMemo(
    () => (designations || []).filter((d) => d.status === 'active' && d.id !== draft?.job_profile_id),
    [designations, draft?.job_profile_id],
  )
  const selectedRetiredTarget = useMemo(() => {
    if (!form.reports_to_job_profile_id) return null
    if (activeTargets.some((d) => d.id === form.reports_to_job_profile_id)) return null
    return (designations || []).find((d) => d.id === form.reports_to_job_profile_id) || null
  }, [form.reports_to_job_profile_id, activeTargets, designations])

  const fieldErrors = getFieldErrors(error)
  const totalWeight = weightTotal(form.responsibilities)
  const warn = weightWarning(totalWeight)

  const setRespField = (index, name, value) => {
    setForm((prev) => ({
      ...prev,
      responsibilities: prev.responsibilities.map((row, idx) => (idx === index ? { ...row, [name]: value } : row)),
    }))
  }

  const moveResp = (index, delta) => {
    setForm((prev) => ({ ...prev, responsibilities: moveItem(prev.responsibilities, index, delta) }))
  }

  const removeResp = (index) => {
    setForm((prev) => ({ ...prev, responsibilities: prev.responsibilities.filter((_, idx) => idx !== index) }))
  }

  const addResp = () => {
    setForm((prev) => {
      if (prev.responsibilities.length >= MAX_RESPONSIBILITIES) return prev
      return { ...prev, responsibilities: [...prev.responsibilities, emptyResponsibility()] }
    })
  }

  const setReqField = (index, name, value) => {
    setForm((prev) => ({
      ...prev,
      requirements: prev.requirements.map((row, idx) => (idx === index ? { ...row, [name]: value } : row)),
    }))
  }

  const removeReq = (index) => {
    setForm((prev) => ({ ...prev, requirements: prev.requirements.filter((_, idx) => idx !== index) }))
  }

  const addReq = () => {
    setForm((prev) => {
      if (prev.requirements.length >= MAX_REQUIREMENTS) return prev
      return { ...prev, requirements: [...prev.requirements, emptyRequirement()] }
    })
  }

  const saveDraft = async () => {
    const found = draftProblems(form)
    setProblems(found)
    if (found.length > 0) return null
    setSaving(true)
    setError(null)
    try {
      const saved = await updateJobDescription(draft.id, toDraftBody(form))
      invalidate(['job-description-compare', orgId])
      const synced = toDraftForm(saved)
      setForm(synced)
      setBase(synced)
      onSaved?.(saved)
      return saved
    } catch (err) {
      setError(err)
      return null
    } finally {
      setSaving(false)
    }
  }

  const discardDraft = async () => {
    if (!window.confirm('Throw this draft away? The published version stays as it is.')) return
    setDiscarding(true)
    setError(null)
    try {
      await deleteJobDescription(draft.id)
      onDirtyChange?.(false)
      onDiscarded?.()
    } catch (err) {
      setError(err)
    } finally {
      setDiscarding(false)
    }
  }

  const startPublish = async () => {
    if (dirty) {
      const saved = await saveDraft()
      if (!saved) return
    }
    setShowPublish(true)
  }

  const busy = saving || discarding

  return (
    <div className="jd-editor">
      <div className="panel">
        <Field
          label="Why this job exists"
          hint="2 to 4 lines. Required to publish."
          error={fieldErrors.purpose}
        >
          <textarea
            rows={4}
            maxLength={4000}
            value={form.purpose}
            onChange={(e) => setForm({ ...form, purpose: e.target.value })}
          />
        </Field>
      </div>

      <div className="panel">
        <div className="jd-section-head">
          <h3>Responsibilities</h3>
          <span className="muted small">{form.responsibilities.length} / {MAX_RESPONSIBILITIES}</span>
        </div>

        <datalist id={datalistId}>
          {areaSuggestions.map((area) => (
            <option key={area} value={area} />
          ))}
        </datalist>

        {fieldErrors.responsibilities && (
          <div className="field-error" style={{ marginBottom: 10 }}>
            {fieldErrors.responsibilities}
          </div>
        )}

        <div className="jd-rows">
          {form.responsibilities.length === 0 && (
            <p className="muted small" style={{ margin: 0 }}>No responsibilities yet. Add at least one before publishing.</p>
          )}
          {form.responsibilities.map((row, i) => {
            const num = i + 1
            return (
              <div key={row.id || `new-${i}`} className="jd-row-card">
                <div className="jd-row-head">
                  <span className="jd-row-num">Responsibility {num}</span>
                  <div className="jd-row-controls">
                    <button
                      type="button"
                      className="btn secondary small-btn"
                      aria-label={`Move responsibility ${num} up`}
                      disabled={i === 0 || busy}
                      onClick={() => moveResp(i, -1)}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className="btn secondary small-btn"
                      aria-label={`Move responsibility ${num} down`}
                      disabled={i === form.responsibilities.length - 1 || busy}
                      onClick={() => moveResp(i, 1)}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      className="btn danger-outline small-btn"
                      aria-label={`Remove responsibility ${num}`}
                      disabled={busy}
                      onClick={() => removeResp(i)}
                    >
                      Remove
                    </button>
                  </div>
                </div>

                <Field id={`jd-resp-text-${i}`} label="Responsibility" required>
                  <textarea
                    rows={2}
                    maxLength={1000}
                    value={row.text}
                    onChange={(e) => setRespField(i, 'text', e.target.value)}
                    placeholder="What the person does and is accountable for"
                  />
                </Field>

                <div className="jd-row-fields">
                  <Field id={`jd-resp-area-${i}`} label="Area">
                    <input
                      maxLength={100}
                      list={datalistId}
                      value={row.area}
                      onChange={(e) => setRespField(i, 'area', e.target.value)}
                      placeholder="e.g. Delivery"
                    />
                  </Field>
                  <Field id={`jd-resp-freq-${i}`} label="How often">
                    <select value={row.frequency} onChange={(e) => setRespField(i, 'frequency', e.target.value)}>
                      <option value="">—</option>
                      {FREQUENCIES.map(([code, label]) => (
                        <option key={code} value={code}>{label}</option>
                      ))}
                    </select>
                  </Field>
                  <Field id={`jd-resp-weight-${i}`} label="Weight %">
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="any"
                      value={row.weight_pct}
                      onChange={(e) => setRespField(i, 'weight_pct', e.target.value)}
                      placeholder="0–100"
                    />
                  </Field>
                  <Field id={`jd-resp-measure-${i}`} label="Measured by">
                    <input
                      maxLength={255}
                      value={row.measure}
                      onChange={(e) => setRespField(i, 'measure', e.target.value)}
                      placeholder="e.g. Leads contacted within 24h"
                    />
                  </Field>
                  <Field id={`jd-resp-target-${i}`} label="Target">
                    <input
                      maxLength={100}
                      value={row.target}
                      onChange={(e) => setRespField(i, 'target', e.target.value)}
                      placeholder="e.g. 90%"
                    />
                  </Field>
                </div>
              </div>
            )
          })}
        </div>

        {totalWeight !== null && (
          <div className="jd-weight-line">
            <span>Total weight: {totalWeight}%</span>
            {warn && <span className="jd-weight-warn">{warn}</span>}
          </div>
        )}

        {form.responsibilities.length < MAX_RESPONSIBILITIES && (
          <div className="jd-add-wrap">
            <button type="button" className="btn secondary small-btn" onClick={addResp} disabled={busy}>
              + Add responsibility
            </button>
          </div>
        )}
      </div>

      <div className="panel">
        <div className="jd-section-head">
          <h3>Requirements</h3>
          <span className="muted small">{form.requirements.length} / {MAX_REQUIREMENTS}</span>
        </div>

        <div className="jd-rows">
          {form.requirements.length === 0 && (
            <p className="muted small" style={{ margin: 0 }}>No requirements added yet.</p>
          )}
          {form.requirements.map((row, i) => {
            const num = i + 1
            return (
              <div key={`req-${i}`} className="jd-row-card">
                <div className="jd-row-head">
                  <span className="jd-row-num">Requirement {num}</span>
                  <button
                    type="button"
                    className="btn danger-outline small-btn"
                    aria-label={`Remove requirement ${num}`}
                    disabled={busy}
                    onClick={() => removeReq(i)}
                  >
                    Remove
                  </button>
                </div>
                <div className="jd-req-grid">
                  <Field id={`jd-req-kind-${i}`} label="Kind">
                    <select value={row.kind} onChange={(e) => setReqField(i, 'kind', e.target.value)}>
                      {REQUIREMENT_KINDS.map(([code, label]) => (
                        <option key={code} value={code}>{label}</option>
                      ))}
                    </select>
                  </Field>
                  <Field id={`jd-req-text-${i}`} label="Requirement">
                    <input
                      maxLength={500}
                      value={row.text}
                      onChange={(e) => setReqField(i, 'text', e.target.value)}
                      placeholder="Qualification, skill, or background"
                    />
                  </Field>
                  <Field id={`jd-req-years-${i}`} label="Years">
                    <input
                      type="number"
                      min="0"
                      max="60"
                      step="1"
                      value={row.years}
                      onChange={(e) => setReqField(i, 'years', e.target.value)}
                      placeholder="—"
                    />
                  </Field>
                  <label className="inline-check">
                    <input
                      type="checkbox"
                      checked={row.required !== false}
                      onChange={(e) => setReqField(i, 'required', e.target.checked)}
                    />
                    Required
                  </label>
                </div>
              </div>
            )
          })}
        </div>

        {form.requirements.length < MAX_REQUIREMENTS && (
          <div className="jd-add-wrap">
            <button type="button" className="btn secondary small-btn" onClick={addReq} disabled={busy}>
              + Add requirement
            </button>
          </div>
        )}
      </div>

      <div className="panel">
        <div className="grid-2">
          <Field label="Reports to" error={fieldErrors.reports_to_job_profile_id}>
            <select
              value={form.reports_to_job_profile_id}
              onChange={(e) => setForm({ ...form, reports_to_job_profile_id: e.target.value })}
            >
              <option value="">Nobody</option>
              {activeTargets.map((d) => (
                <option key={d.id} value={d.id}>{d.title}</option>
              ))}
              {selectedRetiredTarget && (
                <option value={selectedRetiredTarget.id}>{selectedRetiredTarget.title} (Retired)</option>
              )}
            </select>
          </Field>
        </div>

        <Field label="Working conditions" error={fieldErrors.working_conditions}>
          <textarea
            rows={3}
            maxLength={4000}
            value={form.working_conditions}
            onChange={(e) => setForm({ ...form, working_conditions: e.target.value })}
            placeholder="Location, travel, shifts, field work"
          />
        </Field>
      </div>

      {problems.length > 0 && (
        <div className="alert error" role="alert">
          <div>
            {problems.map((p) => <div key={p}>{p}</div>)}
          </div>
        </div>
      )}
      <ErrorBanner error={error} />

      <div className="jd-sticky-bar no-print">
        <div className="jd-sticky-group">
          <button
            type="button"
            className="btn danger-outline"
            onClick={discardDraft}
            disabled={busy}
            aria-busy={discarding}
          >
            Discard draft
          </button>
          {published && (
            <button
              type="button"
              className="btn secondary"
              onClick={() => setShowCompare(true)}
              disabled={busy}
            >
              Compare with published
            </button>
          )}
        </div>

        <div className="jd-sticky-group">
          <button
            type="button"
            className={canPublish ? 'btn secondary' : 'btn'}
            onClick={saveDraft}
            disabled={!dirty || busy}
            aria-busy={saving}
          >
            {saving ? 'Saving...' : 'Save draft'}
          </button>
          {canPublish ? (
            <button
              type="button"
              className="btn"
              onClick={startPublish}
              disabled={busy}
            >
              Publish
            </button>
          ) : (
            <span className="muted small">HR publishes it.</span>
          )}
        </div>
      </div>

      {showCompare && published && (
        <DraftCompareDialog
          orgId={orgId}
          published={published}
          draft={draft}
          dirty={dirty}
          onClose={() => setShowCompare(false)}
        />
      )}

      {showPublish && (
        <PublishDialog
          draftId={draft.id}
          hasPublished={Boolean(published)}
          holdersCount={holdersCount}
          jdEnabled={jdEnabled}
          onClose={() => setShowPublish(false)}
          onPublished={(publishedJd) => {
            setShowPublish(false)
            onDirtyChange?.(false)
            onPublished?.(publishedJd)
          }}
        />
      )}
    </div>
  )
}
