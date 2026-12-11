import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import { useEffect, useState } from 'react'
import { getJobDescription, getMyInterviews, submitInterviewFeedback } from '../api.js'
import { formatDateTime, statusLabel, toList } from '../utils.js'
import '../jobDescriptions.css'
import { requirementKindLabel } from '../jobDescriptions.js'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import RecordTasks from '@/features/sales/components/RecordTasks.jsx'
import { getFieldErrors } from '@/shared/api/errors.js'
import FormDialog from '../components/FormDialog.jsx'
import Field from '../components/Field.jsx'

const RECOMMENDATIONS = ['strong_yes', 'yes', 'neutral', 'no', 'strong_no']

function InterviewRequirements({ orgId, jdId }) {
  const [open, setOpen] = useState(false)
  const query = useQuery(
    ['job-description', orgId, jdId],
    ({ signal }) => getJobDescription(jdId, { signal }),
    { enabled: Boolean(open && orgId && jdId) },
  )

  const unavailable = query.error && [403, 404].includes(query.error.status)
  const reqs = query.data?.requirements || []

  return (
    <details
      style={{ marginTop: 4 }}
      onToggle={(e) => setOpen(e.currentTarget.open)}
    >
      <summary className="small muted" style={{ cursor: 'pointer' }}>
        Requirements
      </summary>
      {open && (
        <div style={{ marginTop: 6 }}>
          {query.loading ? (
            <PanelSkeleton panels={1} lines={2} />
          ) : unavailable ? (
            <div className="muted small">Not available.</div>
          ) : query.error ? (
            <ErrorBanner error={query.error} onRetry={query.reload} />
          ) : reqs.length === 0 ? (
            <div className="muted small">None listed.</div>
          ) : (
            <ul className="jd-list">
              {reqs.map((q, idx) => {
                const years = q.years != null ? `${q.years} ${Number(q.years) === 1 ? 'year' : 'years'}` : null
                const meta = [
                  requirementKindLabel(q.kind),
                  years,
                  q.required === false ? 'Nice to have' : 'Required',
                ].filter(Boolean).join(' · ')
                return (
                  <li key={`${q.kind}-${idx}`} className="jd-req">
                    <p className="jd-req-text">{q.text}</p>
                    <div className="muted small">{meta}</div>
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      )}
    </details>
  )
}

// The interviews assigned to the signed-in employee, and the feedback form for each.
export default function MyInterviews() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const [interviews, setInterviews] = useState([])
  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState(null)
  const [giving, setGiving] = useState(null)
  const [form, setForm] = useState({ overall_recommendation: 'yes', feedback_notes: '' })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const fieldErrors = getFieldErrors(error)

  const load = async () => {
    try {
      setLoadError(null)
      setInterviews(toList(await getMyInterviews()))
    } catch (err) {
      setLoadError(err)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  const submit = async (e) => {
    e.preventDefault()
    try {
      setSaving(true)
      setError(null)
      await submitInterviewFeedback(giving.id, {
        overall_recommendation: form.overall_recommendation,
        feedback_notes: form.feedback_notes.trim() || null,
      })
      setGiving(null)
      load()
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  const upcoming = interviews.filter((i) => i.status === 'scheduled')
  const past = interviews.filter((i) => i.status !== 'scheduled')

  const table = (rows, withAction) => (
    <div className="panel" style={{ padding: 0, overflowX: 'auto', marginBottom: 16 }}>
      <table className="table-plain">
        <thead>
          <tr><th>When</th><th>Candidate</th><th>Job</th><th>Round</th><th>Where</th><th>Status</th>{withAction && <th className="right">Action</th>}</tr>
        </thead>
        <tbody>
          {rows.length === 0 && loading ? (
            <TableSkeleton cols={withAction ? 7 : 6} rows={3} />
          ) : rows.length === 0 ? (
            <tr><td colSpan={withAction ? 7 : 6} className="center-note">Nothing here.</td></tr>
          ) : rows.map((i) => (
            <tr key={i.id}>
              <td>{formatDateTime(i.scheduled_at)}<div className="muted small">{i.duration_minutes} min</div></td>
              <td><strong>{i.candidate_name}</strong></td>
              <td>
                <div>{i.job_title}</div>
                {i.job_description_id && (
                  <InterviewRequirements orgId={orgId} jdId={i.job_description_id} />
                )}
              </td>
              <td style={{ textTransform: 'capitalize' }}>{i.round_name}</td>
              <td>{i.location || <span className="muted">—</span>}</td>
              <td><StatusBadge status={i.status} label={statusLabel(i.status)} /></td>
              {withAction && (
                <td className="right">
                  <button
                    type="button"
                    className="btn small-btn"
                    onClick={() => { setForm({ overall_recommendation: 'yes', feedback_notes: '' }); setError(null); setGiving(i) }}
                  >
                    Give feedback
                  </button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>My interviews</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Candidates you have been asked to interview. Your feedback stays hidden from other interviewers.
          </p>
        </div>
      </div>
      <ErrorBanner error={loadError} onRetry={load} />
      <h2 style={{ fontSize: 16 }}>To do</h2>
      {table(upcoming, true)}
      <h2 style={{ fontSize: 16 }}>Done or cancelled</h2>
      {table(past, false)}
      {hasAccess(user, ACCESS.tasks) && orgId && (
        <RecordTasks
          orgId={orgId}
          subjectType="people.interview"
          openOnly
          mineOnly
          title="Open interview tasks"
          emptyText="No open interview follow-up tasks right now."
        />
      )}

      {giving && (
        <FormDialog
          title={`Feedback: ${giving.candidate_name}`}
          intro={`${giving.job_title} · ${giving.round_name} round`}
          onClose={() => setGiving(null)}
          onSubmit={submit}
          submitLabel="Submit feedback"
          savingLabel="Submitting..."
          saving={saving}
          error={error}
        >
          <Field label="Verdict" required error={fieldErrors.overall_recommendation}>
            <select value={form.overall_recommendation} onChange={(e) => setForm({ ...form, overall_recommendation: e.target.value })}>
              {RECOMMENDATIONS.map((r) => <option key={r} value={r}>{statusLabel(r)}</option>)}
            </select>
          </Field>
          <Field label="Notes" hint="Strengths, concerns, anything the hiring team should know." error={fieldErrors.feedback_notes}>
            <textarea rows={5} value={form.feedback_notes} onChange={(e) => setForm({ ...form, feedback_notes: e.target.value })} />
          </Field>
        </FormDialog>
      )}
    </div>
  )
}
