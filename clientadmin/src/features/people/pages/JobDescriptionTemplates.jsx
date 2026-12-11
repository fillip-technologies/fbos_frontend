import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import {
  createJobDescriptionTemplate,
  deleteJobDescriptionTemplate,
  getJobDescriptionTemplates,
} from '../api.js'
import JobDescriptionView from '../components/jobDescription/JobDescriptionView.jsx'
import '../jobDescriptions.css'
import { weightTotal } from '../jobDescriptions.js'
import useUserNames from '../useUserNames.js'
import { formatDate, toList } from '../utils.js'

const familyLine = (t) => [t.job_family, t.job_level].filter(Boolean).join(' · ')
const countLine = (t) => {
  const n = (t.responsibilities || []).length
  return `${n} ${n === 1 ? 'responsibility' : 'responsibilities'}`
}

// Reusable job descriptions: the company's own (kept here) and the built-in starters (copied to edit).
// A draft on any designation can start from either ("Start from a template").
export default function JobDescriptionTemplates() {
  const navigate = useNavigate()
  const { orgId } = useActiveOrg()
  const { nameOf } = useUserNames(orgId)
  const query = useQuery(
    ['job-description-templates', orgId],
    ({ signal }) => getJobDescriptionTemplates({ signal }),
    { enabled: Boolean(orgId) },
  )
  const [search, setSearch] = useState('')
  const [viewing, setViewing] = useState(null)
  const [busyKey, setBusyKey] = useState(null)
  const [error, setError] = useState(null)

  const all = useMemo(() => toList(query.data), [query.data])
  const needle = search.trim().toLowerCase()
  const matches = (t) => !needle || `${t.title} ${t.job_family || ''} ${t.job_level || ''}`.toLowerCase().includes(needle)
  const own = all.filter((t) => t.source === 'company' && matches(t))
  const starters = all.filter((t) => t.source !== 'company' && matches(t))

  const copyStarter = async (t) => {
    setBusyKey(t.code)
    setError(null)
    try {
      const made = await createJobDescriptionTemplate({ from_code: t.code })
      invalidate(['job-description-templates', orgId])
      navigate(`/people/job-description-templates/${made.id}`)
    } catch (err) {
      setError(err)
    } finally {
      setBusyKey(null)
    }
  }

  const remove = async (t) => {
    if (!window.confirm(`Delete the template "${t.title}"? Drafts already started from it keep their copy.`)) return
    setBusyKey(t.id)
    setError(null)
    try {
      await deleteJobDescriptionTemplate(t.id)
      invalidate(['job-description-templates', orgId])
    } catch (err) {
      setError(err)
    } finally {
      setBusyKey(null)
    }
  }

  return (
    <div>
      <Link to="/people/designations" className="jd-back">← Designations</Link>
      <div className="page-head">
        <div>
          <h1>Job description templates</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Reusable job descriptions to start a designation&apos;s draft from. Changing a template does not change
            job descriptions already started from it.
          </p>
        </div>
        <div className="row-actions">
          <Link className="btn" to="/people/job-description-templates/new">+ New template</Link>
        </div>
      </div>

      <ErrorBanner error={query.error || error} onRetry={query.reload} />

      <div className="toolbar" style={{ marginBottom: 12 }}>
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search by title, job family or level"
          aria-label="Search templates"
          style={{ maxWidth: 360 }}
        />
      </div>

      <div className="people-section">
        <h2>Your company&apos;s templates</h2>
        <div className={`panel${query.refreshing ? ' is-refreshing' : ''}`} style={{ padding: 0, overflowX: 'auto' }}>
          <table className="table-plain">
            <thead>
              <tr>
                <th>Template</th>
                <th>Job family · level</th>
                <th>Responsibilities</th>
                <th>Last changed</th>
                <th className="right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {query.loading ? (
                <TableSkeleton cols={5} rows={3} />
              ) : own.length === 0 ? (
                <tr>
                  <td colSpan={5} className="center-note">
                    {needle
                      ? 'No template of yours matches.'
                      : 'No templates of your own yet. Start a new one, copy a starter below, or use "Save as template" on a published job description.'}
                  </td>
                </tr>
              ) : (
                own.map((t) => (
                  <tr key={t.id}>
                    <td>
                      <Link to={`/people/job-description-templates/${t.id}`} className="jd-cell-link">{t.title}</Link>
                    </td>
                    <td>{familyLine(t) || <span className="muted">—</span>}</td>
                    <td>{countLine(t)}</td>
                    <td className="small">
                      {t.updated_at ? formatDate(t.updated_at) : '—'}
                      {t.created_by && <div className="muted">by {nameOf(t.created_by, 'someone')}</div>}
                    </td>
                    <td className="right">
                      <div className="table-actions">
                        <Link className="btn secondary small-btn" to={`/people/job-description-templates/${t.id}`}>Edit</Link>
                        <button
                          type="button"
                          className="btn danger-outline small-btn"
                          onClick={() => remove(t)}
                          disabled={Boolean(busyKey)}
                          aria-busy={busyKey === t.id}
                        >
                          Delete
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <div className="people-section">
        <h2>Starter templates</h2>
        <p className="muted small" style={{ margin: '-4px 0 10px' }}>
          Built in and the same for every company. Copy one to make it your own and change it.
        </p>
        <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
          <table className="table-plain">
            <thead>
              <tr>
                <th>Template</th>
                <th>Job family · level</th>
                <th>Responsibilities</th>
                <th className="right">Actions</th>
              </tr>
            </thead>
            <tbody>
              {query.loading ? (
                <TableSkeleton cols={4} rows={4} />
              ) : starters.length === 0 ? (
                <tr><td colSpan={4} className="center-note">No starter matches.</td></tr>
              ) : (
                starters.map((t) => (
                  <tr key={t.code}>
                    <td><strong>{t.title}</strong></td>
                    <td>{familyLine(t) || <span className="muted">—</span>}</td>
                    <td>{countLine(t)}</td>
                    <td className="right">
                      <div className="table-actions">
                        <button type="button" className="btn secondary small-btn" onClick={() => setViewing(t)}>View</button>
                        <button
                          type="button"
                          className="btn secondary small-btn"
                          onClick={() => copyStarter(t)}
                          disabled={Boolean(busyKey)}
                          aria-busy={busyKey === t.code}
                        >
                          Copy and edit
                        </button>
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {viewing && (
        <Dialog title={viewing.title} onClose={() => setViewing(null)} wide>
          <p className="muted small" style={{ marginTop: 0 }}>{familyLine(viewing)}</p>
          <JobDescriptionView jd={{ ...viewing, status: 'template', weight_total: weightTotal(viewing.responsibilities) }} />
        </Dialog>
      )}
    </div>
  )
}
