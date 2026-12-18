import { useId, useMemo } from 'react'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { skills as fetchSkills } from '@/features/management/api.js'
import { SKILL_LEVELS } from '@/features/management/skills.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import Field from '@/features/people/components/Field.jsx'
import '@/features/people/jobDescriptions.css'
import {
  emptyRequirement,
  emptyResponsibility,
  FREQUENCIES,
  moveItem,
  REQUIREMENT_KINDS,
  weightTotal,
  weightWarning,
} from '@/features/people/jobDescriptions.js'
import { useLookup } from '@/shared/api/useQuery.js'
import SearchableSelect from '@/shared/components/SearchableSelect.jsx'

const MAX_RESPONSIBILITIES = 100
const MAX_REQUIREMENTS = 50

// The fields of a job description (purpose, responsibilities, requirements, reports to, working conditions) over
// the form of `toDraftForm`. Used by the draft editor and the template editor. `designations` null hides
// "Reports to" (a template belongs to no designation); `ownProfileId` is left out of its choices.
export default function JobDescriptionFields({ form, setForm, fieldErrors = {}, busy = false, designations = null, ownProfileId = null, purposeHint = '2 to 4 lines. Required to publish.' }) {
  const datalistId = useId()
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const canReadSkills = hasAccess(user, ACCESS.skills)
  const skillsQ = useLookup(['management-skills', orgId], ({ signal }) => fetchSkills(orgId, {}, { signal }), {
    enabled: Boolean(orgId && canReadSkills),
  })
  const catalogSkills = useMemo(
    () => [...(skillsQ.data ?? [])].sort((a, b) => a.name.localeCompare(b.name)),
    [skillsQ.data],
  )
  const skillByCode = useMemo(() => Object.fromEntries(catalogSkills.map((s) => [s.code, s])), [catalogSkills])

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
    () => (designations || []).filter((d) => d.status === 'active' && d.id !== ownProfileId),
    [designations, ownProfileId],
  )
  const selectedRetiredTarget = useMemo(() => {
    if (!form.reports_to_job_profile_id) return null
    if (activeTargets.some((d) => d.id === form.reports_to_job_profile_id)) return null
    return (designations || []).find((d) => d.id === form.reports_to_job_profile_id) || null
  }, [form.reports_to_job_profile_id, activeTargets, designations])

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
      requirements: prev.requirements.map((row, idx) => {
        if (idx !== index) return row
        if (name === 'kind' && value !== 'skill') {
          return { ...row, kind: value, skill_code: '', min_level: '' }
        }
        if (name === 'skill_code') {
          const pickedName = value ? skillByCode[value]?.name || '' : ''
          return {
            ...row,
            skill_code: value,
            min_level: value ? row.min_level : '',
            text: !String(row.text || '').trim() && pickedName ? pickedName : row.text,
          }
        }
        return { ...row, [name]: value }
      }),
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

  const fieldErrorsSafe = fieldErrors || {}
  const totalWeight = weightTotal(form.responsibilities)
  const warn = weightWarning(totalWeight)

  return (
    <>
    <div className="panel">
      <Field
        label="Why this job exists"
        hint={purposeHint}
        error={fieldErrorsSafe.purpose}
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

      {fieldErrorsSafe.responsibilities && (
        <div className="field-error" style={{ marginBottom: 10 }}>
          {fieldErrorsSafe.responsibilities}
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
              {row.kind === 'skill' && canReadSkills && (
                <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: 12, marginTop: 8 }}>
                  <Field id={`jd-req-skill-${i}`} label="Catalogue skill (optional)">
                    <SearchableSelect
                      id={`jd-req-skill-${i}`}
                      value={row.skill_code || ''}
                      onChange={(e) => setReqField(i, 'skill_code', e.target.value)}
                      placeholder="Link a skill for gap tracking…"
                      options={[
                        { value: '', label: '— None (free text only) —' },
                        ...catalogSkills.map((s) => ({ value: s.code, label: `${s.name} (${s.code})` })),
                      ]}
                    />
                  </Field>
                  <Field id={`jd-req-min-${i}`} label="Minimum level">
                    <select
                      id={`jd-req-min-${i}`}
                      value={row.min_level || ''}
                      disabled={!row.skill_code}
                      onChange={(e) => setReqField(i, 'min_level', e.target.value)}
                    >
                      <option value="">Any level</option>
                      {SKILL_LEVELS.map(([lvl, label]) => (
                        <option key={lvl} value={String(lvl)}>{lvl} · {label}</option>
                      ))}
                    </select>
                  </Field>
                </div>
              )}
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
      {designations && (
      <div className="grid-2">
        <Field label="Reports to" error={fieldErrorsSafe.reports_to_job_profile_id}>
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
      )}

      <Field label="Working conditions" error={fieldErrorsSafe.working_conditions}>
        <textarea
          rows={3}
          maxLength={4000}
          value={form.working_conditions}
          onChange={(e) => setForm({ ...form, working_conditions: e.target.value })}
          placeholder="Location, travel, shifts, field work"
        />
      </Field>
    </div>
    </>
  )
}
