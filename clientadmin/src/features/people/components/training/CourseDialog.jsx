import { useState } from 'react'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { skills as fetchSkills } from '@/features/management/api.js'
import { useLookup } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { createTrainingCourse, updateTrainingCourse } from '../../api.js'
import { buildCoursePayload, COURSE_CATEGORIES, COURSE_DELIVERIES } from '../../training.js'

export default function CourseDialog({ orgId, course, onClose, onSaved }) {
  const { user } = useAuth()
  const canReadSkills = hasAccess(user, ACCESS.skills)
  const skillsQ = useLookup(['management-skills', orgId], ({ signal }) => fetchSkills(orgId, {}, { signal }), {
    enabled: Boolean(orgId && canReadSkills),
  })
  const catalogSkills = skillsQ.data ?? []

  const [form, setForm] = useState({
    code: course?.code || '',
    title: course?.title || '',
    description: course?.description || '',
    category: course?.category || 'technical',
    delivery: course?.delivery || 'classroom',
    provider: course?.provider || '',
    duration_hours: course?.duration_hours ?? '',
    validity_months: course?.validity_months ?? '',
    skill_codes: course?.skill_codes || [],
    link_url: course?.link_url || '',
  })
  const [manualSkills, setManualSkills] = useState((course?.skill_codes || []).join(', '))
  const [problem, setProblem] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  const toggleSkill = (code) => {
    setForm((f) => ({
      ...f,
      skill_codes: f.skill_codes.includes(code)
        ? f.skill_codes.filter((c) => c !== code)
        : [...f.skill_codes, code],
    }))
  }

  const submit = async (e) => {
    e.preventDefault()
    const skillsInput =
      canReadSkills && !skillsQ.error
        ? form.skill_codes
        : manualSkills
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean)

    const { body, problem: found } = buildCoursePayload({ ...form, skill_codes: skillsInput })
    setProblem(found || '')
    if (found) return
    setBusy(true)
    setError(null)
    try {
      const saved = course
        ? await updateTrainingCourse(course.id, { ...body, version: course.version })
        : await createTrainingCourse(body)
      onSaved(saved)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <Dialog title={course ? `Edit course · ${course.code}` : 'New training course'} onClose={onClose} wide>
      <form onSubmit={submit}>
        <ErrorBanner error={error} />
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 2fr', gap: 12 }}>
          <div className="field">
            <label htmlFor="course-code">Code</label>
            <input
              id="course-code"
              value={form.code}
              maxLength={40}
              disabled={Boolean(course)}
              placeholder="e.g. SEC-101"
              onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))}
            />
          </div>
          <div className="field">
            <label htmlFor="course-title">Title</label>
            <input
              id="course-title"
              value={form.title}
              maxLength={255}
              placeholder="e.g. Secure coding basics"
              onChange={(e) => setForm((f) => ({ ...f, title: e.target.value }))}
            />
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, minmax(0, 1fr))', gap: 12 }}>
          <div className="field">
            <label htmlFor="course-cat">Category</label>
            <select id="course-cat" value={form.category} onChange={(e) => setForm((f) => ({ ...f, category: e.target.value }))}>
              {COURSE_CATEGORIES.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="course-del">Delivery</label>
            <select id="course-del" value={form.delivery} onChange={(e) => setForm((f) => ({ ...f, delivery: e.target.value }))}>
              {COURSE_DELIVERIES.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="course-hours">Duration (hours)</label>
            <input
              id="course-hours"
              type="number"
              min="0.25"
              step="0.25"
              value={form.duration_hours}
              onChange={(e) => setForm((f) => ({ ...f, duration_hours: e.target.value }))}
            />
          </div>
          <div className="field">
            <label htmlFor="course-validity">Validity (months)</label>
            <input
              id="course-validity"
              type="number"
              min="1"
              step="1"
              placeholder="No expiry"
              value={form.validity_months}
              onChange={(e) => setForm((f) => ({ ...f, validity_months: e.target.value }))}
            />
          </div>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
          <div className="field">
            <label htmlFor="course-provider">Provider (optional)</label>
            <input id="course-provider" value={form.provider} maxLength={200} onChange={(e) => setForm((f) => ({ ...f, provider: e.target.value }))} />
          </div>
          <div className="field">
            <label htmlFor="course-link">Course link (optional)</label>
            <input id="course-link" type="url" value={form.link_url} maxLength={500} placeholder="https://…" onChange={(e) => setForm((f) => ({ ...f, link_url: e.target.value }))} />
          </div>
        </div>

        <div className="field">
          <label htmlFor="course-desc">Description (optional)</label>
          <textarea id="course-desc" rows={2} maxLength={4000} value={form.description} onChange={(e) => setForm((f) => ({ ...f, description: e.target.value }))} />
        </div>

        <div className="field">
          <label>Skills gained</label>
          {canReadSkills && !skillsQ.error ? (
            skillsQ.loading ? (
              <p className="muted small" style={{ margin: 0 }}>Loading skills catalogue…</p>
            ) : catalogSkills.length === 0 ? (
              <p className="muted small" style={{ margin: 0 }}>No skills defined in the skills catalogue yet.</p>
            ) : (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, maxHeight: 140, overflowY: 'auto', padding: 8, border: '1px solid var(--border)', borderRadius: 'var(--radius)' }}>
                {catalogSkills.map((sk) => {
                  const checked = form.skill_codes.includes(sk.code)
                  return (
                    <label key={sk.code} style={{ display: 'inline-flex', alignItems: 'center', gap: 6, margin: 0, cursor: 'pointer', fontSize: 13 }}>
                      <input type="checkbox" checked={checked} onChange={() => toggleSkill(sk.code)} />
                      <span>{sk.name} <span className="muted">({sk.code})</span></span>
                    </label>
                  )
                })}
              </div>
            )
          ) : (
            <input
              aria-label="Skill codes (comma-separated)"
              value={manualSkills}
              placeholder="e.g. python, aws_security"
              onChange={(e) => setManualSkills(e.target.value)}
            />
          )}
        </div>

        {problem && <div className="field-error" role="alert" style={{ marginBottom: 8 }}>{problem}</div>}
        <div className="row-actions" style={{ justifyContent: 'flex-end', marginTop: 12 }}>
          <button type="button" className="btn secondary" onClick={onClose} disabled={busy}>Cancel</button>
          <button type="submit" className="btn" disabled={busy} aria-busy={busy}>
            {course ? 'Save changes' : 'Create course'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
