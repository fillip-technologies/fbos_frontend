import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { getFieldErrors } from '@/shared/api/errors.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { DetailSkeleton } from '@/shared/components/Skeleton.jsx'
import {
  createJobDescriptionTemplate,
  deleteJobDescriptionTemplate,
  getJobDescriptionTemplate,
  updateJobDescriptionTemplate,
} from '../api.js'
import Field from '../components/Field.jsx'
import JobDescriptionFields from '../components/jobDescription/JobDescriptionFields.jsx'
import '../jobDescriptions.css'
import { draftProblems, templateChanged, toTemplateBody, toTemplateForm } from '../jobDescriptions.js'

const LIST_PATH = '/people/job-description-templates'
const LEAVE_PROMPT = 'You have unsaved changes to this template. Leave without saving?'

// Write or change one of the company's job description templates (`/new` makes one).
export default function JobDescriptionTemplateEdit() {
  const { id } = useParams()
  const isNew = id === 'new'
  const navigate = useNavigate()
  const { orgId } = useActiveOrg()
  const query = useQuery(
    ['job-description-template', orgId, id],
    ({ signal }) => getJobDescriptionTemplate(id, { signal }),
    { enabled: Boolean(orgId && !isNew), live: false },
  )
  const template = isNew ? null : query.data

  const [form, setForm] = useState(() => toTemplateForm(null))
  const [base, setBase] = useState(() => toTemplateForm(null))
  const [saving, setSaving] = useState(false)
  const [deleting, setDeleting] = useState(false)
  const [error, setError] = useState(null)
  const [problems, setProblems] = useState([])
  const [savedNotice, setSavedNotice] = useState(false)
  const fieldErrors = getFieldErrors(error)

  // Start the form from the template once it arrives (and again when another one is opened or it is saved).
  useEffect(() => {
    const next = toTemplateForm(template)
    setForm(next)
    setBase(next)
    setError(null)
    setProblems([])
  }, [isNew, template?.id, template?.updated_at])

  const dirty = useMemo(() => templateChanged(form, base), [form, base])

  useEffect(() => {
    if (!dirty) return undefined
    const onBeforeUnload = (e) => {
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [dirty])

  const set = (name) => (e) => {
    setSavedNotice(false)
    setForm((prev) => ({ ...prev, [name]: e.target.value }))
  }
  const setFields = (next) => {
    setSavedNotice(false)
    setForm(next)
  }

  const leave = (e) => {
    if (dirty && !window.confirm(LEAVE_PROMPT)) e.preventDefault()
  }

  const save = async (e) => {
    e.preventDefault()
    const found = draftProblems(form)
    if (!form.title.trim()) found.unshift('Give the template a title.')
    setProblems(found)
    if (found.length > 0) return
    setSaving(true)
    setError(null)
    try {
      const body = toTemplateBody(form)
      const saved = isNew ? await createJobDescriptionTemplate(body) : await updateJobDescriptionTemplate(id, body)
      invalidate(['job-description-templates', orgId])
      const synced = toTemplateForm(saved)
      setBase(synced)
      setForm(synced)
      setSavedNotice(true)
      if (isNew) {
        navigate(`${LIST_PATH}/${saved.id}`, { replace: true })
      } else {
        query.setData(saved)
      }
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  const remove = async () => {
    if (!window.confirm(`Delete the template "${base.title}"? Drafts already started from it keep their copy.`)) return
    setDeleting(true)
    setError(null)
    try {
      await deleteJobDescriptionTemplate(id)
      invalidate(['job-description-templates', orgId])
      setBase(form) // nothing left to lose
      navigate(LIST_PATH)
    } catch (err) {
      setError(err)
      setDeleting(false)
    }
  }

  const back = <Link to={LIST_PATH} className="jd-back" onClick={leave}>← Templates</Link>

  if (!isNew && query.error?.status === 404) {
    return (
      <div>
        {back}
        <div className="panel"><p className="muted" style={{ margin: 0 }}>This template does not exist. Someone may have deleted it.</p></div>
      </div>
    )
  }
  if (!isNew && !template) {
    return (
      <div>
        {back}
        {query.error ? <ErrorBanner error={query.error} onRetry={query.reload} /> : <DetailSkeleton lines={8} />}
      </div>
    )
  }

  const busy = saving || deleting

  return (
    <form onSubmit={save}>
      {back}
      <div className="page-head">
        <div>
          <h1>{isNew ? 'New template' : base.title || 'Template'}</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            A starting point for job descriptions. Drafts started from it get a copy; changing it later does not change them.
          </p>
        </div>
      </div>

      {savedNotice && !dirty && (
        <div className="alert success" style={{ marginBottom: 12 }}><span>Template saved.</span></div>
      )}

      <div className="panel">
        <Field label="Template title" required error={fieldErrors.title}>
          <input maxLength={255} value={form.title} onChange={set('title')} placeholder="e.g. Field Engineer" autoFocus={isNew} />
        </Field>
        <div className="grid-2">
          <Field label="Job family" hint="Used to suggest it for designations of the same family." error={fieldErrors.job_family}>
            <input maxLength={100} value={form.job_family} onChange={set('job_family')} placeholder="e.g. Service" />
          </Field>
          <Field label="Level" error={fieldErrors.job_level}>
            <input maxLength={50} value={form.job_level} onChange={set('job_level')} placeholder="e.g. L2" />
          </Field>
        </div>
      </div>

      <JobDescriptionFields
        form={form}
        setForm={setFields}
        fieldErrors={fieldErrors}
        busy={busy}
        purposeHint="2 to 4 lines: why the job exists."
      />

      {problems.length > 0 && (
        <div className="alert error" role="alert">
          <div>{problems.map((p) => <div key={p}>{p}</div>)}</div>
        </div>
      )}
      <ErrorBanner error={error} />

      <div className="jd-sticky-bar">
        <div className="jd-sticky-group">
          {!isNew && (
            <button type="button" className="btn danger-outline" onClick={remove} disabled={busy} aria-busy={deleting}>
              Delete template
            </button>
          )}
        </div>
        <div className="jd-sticky-group">
          <Link to={LIST_PATH} className="btn secondary" onClick={leave}>Cancel</Link>
          <button type="submit" className="btn" disabled={busy || (!isNew && !dirty)} aria-busy={saving}>
            {saving ? 'Saving...' : isNew ? 'Create template' : 'Save template'}
          </button>
        </div>
      </div>
    </form>
  )
}
