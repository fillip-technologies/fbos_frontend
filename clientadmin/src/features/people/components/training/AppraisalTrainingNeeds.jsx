import { useState } from 'react'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import SearchableSelect from '@/shared/components/SearchableSelect.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDate } from '@/shared/utils/format.js'
import { createTrainingNeed, getAllTrainingCourses, getAllTrainingNeeds, updateTrainingNeed } from '../../api.js'
import {
  buildNeedPayload,
  canDropNeed,
  canEditAppraisalNeed,
  NEED_PRIORITIES,
  NEED_STATUS_LABEL,
  PRIORITY_LABEL,
} from '../../training.js'

const EMPTY_FORM = { course_id: '', topic: '', priority: 'medium', due_by: '', note: '' }

export default function AppraisalTrainingNeeds({ orgId, appraisal }) {
  const canEdit = canEditAppraisalNeed(appraisal)
  const workerId = appraisal?.employee?.worker_id

  const needsQ = useQuery(
    ['appraisal-training-needs', orgId, appraisal?.id],
    ({ signal }) => getAllTrainingNeeds(orgId, { appraisal_id: appraisal.id }, { signal }),
    { enabled: Boolean(orgId && appraisal?.id) },
  )

  const coursesQ = useQuery(
    ['training-courses', orgId, 'active-picker'],
    ({ signal }) => getAllTrainingCourses(orgId, { status: 'active' }, { signal }),
    { enabled: Boolean(orgId && canEdit) },
  )

  const [form, setForm] = useState(EMPTY_FORM)
  const [adding, setAdding] = useState(false)
  const [problem, setProblem] = useState('')
  const [error, setError] = useState(null)
  const [busy, setBusy] = useState(false)

  const needs = needsQ.data?.data ?? []
  const courses = coursesQ.data?.data ?? []

  const refresh = () => {
    invalidate(['appraisal-training-needs', orgId, appraisal?.id])
    invalidate(['training-needs', orgId])
  }

  const submit = async (e) => {
    e.preventDefault()
    if (!workerId) return
    const { body, problem: found } = buildNeedPayload({
      ...form,
      worker_id: workerId,
      appraisal_id: appraisal.id,
      source: 'appraisal',
    })
    setProblem(found || '')
    if (found) return
    setBusy(true)
    setError(null)
    try {
      await createTrainingNeed(body)
      setForm(EMPTY_FORM)
      setAdding(false)
      refresh()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  const dropNeed = async (need) => {
    const reason = window.prompt('Why is this training need being dropped?')
    if (!reason || !reason.trim()) return
    setBusy(true)
    setError(null)
    try {
      await updateTrainingNeed(need.id, {
        status: 'dropped',
        closed_note: reason.trim(),
        version: need.version,
      })
      refresh()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  const changePriority = async (need, priority) => {
    setBusy(true)
    setError(null)
    try {
      await updateTrainingNeed(need.id, { priority, version: need.version })
      refresh()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="panel" style={{ marginTop: 16 }}>
      <div className="ap-part-head" style={{ justifyContent: 'space-between', alignItems: 'center', display: 'flex' }}>
        <h2>Training needs</h2>
        {canEdit && !adding && (
          <button type="button" className="btn secondary small-btn" onClick={() => setAdding(true)}>
            Add training need
          </button>
        )}
      </div>
      <ErrorBanner error={error || needsQ.error} />

      {adding && canEdit && (
        <form onSubmit={submit} style={{ marginBottom: 16, paddingBottom: 12, borderBottom: '1px solid var(--border)' }}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
            <div className="field">
              <label htmlFor="ap-need-course">Course (optional)</label>
              <SearchableSelect
                id="ap-need-course"
                value={form.course_id}
                onChange={(e) => setForm((f) => ({ ...f, course_id: e.target.value }))}
                placeholder="Pick a course or enter a topic"
                options={[
                  { value: '', label: '— Custom topic —' },
                  ...courses.map((c) => ({ value: c.id, label: `${c.code} · ${c.title}` })),
                ]}
              />
            </div>
            <div className="field">
              <label htmlFor="ap-need-topic">Topic</label>
              <input
                id="ap-need-topic"
                value={form.topic}
                maxLength={255}
                placeholder="e.g. Incident communication"
                onChange={(e) => setForm((f) => ({ ...f, topic: e.target.value }))}
              />
            </div>
            <div className="field">
              <label htmlFor="ap-need-priority">Priority</label>
              <select
                id="ap-need-priority"
                value={form.priority}
                onChange={(e) => setForm((f) => ({ ...f, priority: e.target.value }))}
              >
                {NEED_PRIORITIES.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
              </select>
            </div>
            <div className="field">
              <label htmlFor="ap-need-due">Target date (optional)</label>
              <input
                id="ap-need-due"
                type="date"
                value={form.due_by}
                onChange={(e) => setForm((f) => ({ ...f, due_by: e.target.value }))}
              />
            </div>
          </div>
          <div className="field">
            <label htmlFor="ap-need-note">Note (optional)</label>
            <input
              id="ap-need-note"
              value={form.note}
              maxLength={2000}
              onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))}
            />
          </div>
          {problem && <div className="field-error" role="alert" style={{ marginBottom: 8 }}>{problem}</div>}
          <div className="row-actions">
            <button type="submit" className="btn small-btn" disabled={busy}>Save need</button>
            <button type="button" className="btn secondary small-btn" onClick={() => { setAdding(false); setProblem('') }}>
              Cancel
            </button>
          </div>
        </form>
      )}

      {needsQ.loading ? (
        <p className="muted small" style={{ margin: 0 }}>Loading training needs…</p>
      ) : needs.length === 0 ? (
        <p className="muted small" style={{ margin: 0 }}>No training needs recorded for this appraisal.</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Course or topic</th>
                <th>Priority</th>
                <th>Due by</th>
                <th>Status</th>
                <th>Note</th>
                {canEdit && <th />}
              </tr>
            </thead>
            <tbody>
              {needs.map((need) => (
                <tr key={need.id}>
                  <td>
                    <strong>{need.course_title || need.topic}</strong>
                    {need.course_code && <div className="muted small">{need.course_code}</div>}
                  </td>
                  <td>
                    {canEdit && canDropNeed(need) ? (
                      <select
                        aria-label="Priority"
                        value={need.priority}
                        disabled={busy}
                        onChange={(e) => changePriority(need, e.target.value)}
                      >
                        {NEED_PRIORITIES.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
                      </select>
                    ) : (
                      <StatusBadge status={need.priority} label={PRIORITY_LABEL[need.priority] || need.priority} />
                    )}
                  </td>
                  <td>{need.due_by ? formatDate(need.due_by) : '—'}</td>
                  <td><StatusBadge status={need.status} label={NEED_STATUS_LABEL[need.status] || need.status} /></td>
                  <td className="small muted">{need.note || '—'}</td>
                  {canEdit && (
                    <td style={{ textAlign: 'right' }}>
                      {canDropNeed(need) && (
                        <button type="button" className="btn secondary small-btn" disabled={busy} onClick={() => dropNeed(need)}>
                          Drop
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
