import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { lessonsApi } from '@/features/delivery/api.js'
import { useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDate } from '@/shared/utils/format.js'

export const LESSON_CATEGORY_LABELS = {
  planning: 'Planning',
  scope: 'Scope',
  people: 'People',
  customer: 'Customer',
  technical: 'Technical',
  vendor: 'Vendor',
  quality: 'Quality',
  other: 'Other',
}

export const LESSON_KIND_LABELS = {
  went_well: 'Went well',
  to_improve: 'To improve',
}

export function parseTags(raw) {
  return String(raw || '')
    .split(',')
    .map((t) => t.trim().toLowerCase())
    .filter(Boolean)
}

export default function ProjectLessons({ orgId, project }) {
  const { user: me } = useAuth()
  const canWrite = hasAccess(me, ACCESS.manageProjects)
  const [dialog, setDialog] = useState(null) // null | { mode: 'add' } | { mode: 'edit', lesson }
  const [actionError, setActionError] = useState(null)

  const query = useQuery(
    ['project', orgId, project.id, 'lessons'],
    ({ signal }) => lessonsApi.forProject(orgId, project.id, { signal }),
    { enabled: Boolean(orgId && project.id) },
  )
  const rows = query.data ?? []

  const canEditLesson = (lesson) =>
    canWrite && (lesson.author?.id === me?.id || project.manager?.id === me?.id)

  async function handleDelete(lesson) {
    if (!window.confirm(`Delete lesson “${lesson.title}”?`)) return
    setActionError(null)
    try {
      await lessonsApi.remove(orgId, lesson.id)
      query.reload()
    } catch (err) {
      setActionError(err)
    }
  }

  return (
    <div>
      <div className="section-head">
        <div>
          <h2 style={{ fontSize: 17, margin: 0 }}>Lessons learned</h2>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            What worked and what to change next time. Browse across projects in the{' '}
            <Link to="/lessons">lessons library</Link>.
          </p>
        </div>
        {canWrite && (
          <button type="button" className="btn" onClick={() => setDialog({ mode: 'add' })}>
            + Lesson
          </button>
        )}
      </div>

      <ErrorBanner error={actionError || query.error} onRetry={query.reload} />

      <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>Lesson</th>
              <th>What happened</th>
              <th>What to do next time</th>
              <th>Recorded</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {query.loading ? (
              <TableSkeleton cols={5} rows={3} />
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={5} className="center-note">No lessons captured on this project yet.</td>
              </tr>
            ) : (
              rows.map((l) => (
                <tr key={l.id}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{l.title}</div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
                      <StatusBadge
                        status={l.kind === 'went_well' ? 'green' : 'amber'}
                        label={LESSON_KIND_LABELS[l.kind] || l.kind}
                      />
                      <span className="badge">{LESSON_CATEGORY_LABELS[l.category] || l.category}</span>
                      {(l.tags ?? []).map((t) => (
                        <span key={t} className="chip subtle">#{t}</span>
                      ))}
                    </div>
                  </td>
                  <td style={{ whiteSpace: 'pre-wrap' }}>{l.what_happened}</td>
                  <td style={{ whiteSpace: 'pre-wrap' }}>{l.what_to_do_next_time}</td>
                  <td className="small muted">
                    <div>{l.author?.name || 'Author'}</div>
                    <div>{formatDate(String(l.recorded_at).slice(0, 10))}</div>
                  </td>
                  <td>
                    {canEditLesson(l) && (
                      <div className="row-actions" style={{ gap: 6 }}>
                        <button
                          type="button"
                          className="btn secondary small-btn"
                          onClick={() => setDialog({ mode: 'edit', lesson: l })}
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          className="btn secondary small-btn"
                          onClick={() => handleDelete(l)}
                        >
                          Delete
                        </button>
                      </div>
                    )}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {dialog && (
        <LessonDialog
          orgId={orgId}
          workUnitId={project.id}
          lesson={dialog.lesson}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null)
            query.reload()
          }}
        />
      )}
    </div>
  )
}

function LessonDialog({ orgId, workUnitId, lesson = null, onClose, onSaved }) {
  const editing = Boolean(lesson)
  const [title, setTitle] = useState(lesson?.title || '')
  const [category, setCategory] = useState(lesson?.category || 'other')
  const [kind, setKind] = useState(lesson?.kind || 'went_well')
  const [whatHappened, setWhatHappened] = useState(lesson?.what_happened || '')
  const [whatNext, setWhatNext] = useState(lesson?.what_to_do_next_time || '')
  const [tagsText, setTagsText] = useState((lesson?.tags ?? []).join(', '))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const body = {
        title: title.trim(),
        category,
        kind,
        what_happened: whatHappened.trim(),
        what_to_do_next_time: whatNext.trim(),
        tags: parseTags(tagsText),
      }
      if (editing) await lessonsApi.update(orgId, lesson.id, body)
      else await lessonsApi.create(orgId, workUnitId, body)
      onSaved()
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <Dialog title={editing ? 'Edit lesson' : 'Record lesson learned'} onClose={onClose} wide>
      <form onSubmit={submit}>
        <ErrorBanner error={error} />
        <div className="field">
          <label htmlFor="ls-title">Title *</label>
          <input id="ls-title" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Weekly client demos prevented late rework" />
        </div>
        <div className="grid-2">
          <div className="field">
            <label htmlFor="ls-kind">Type</label>
            <select id="ls-kind" value={kind} onChange={(e) => setKind(e.target.value)}>
              {Object.entries(LESSON_KIND_LABELS).map(([k, label]) => (
                <option key={k} value={k}>{label}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="ls-cat">Category</label>
            <select id="ls-cat" value={category} onChange={(e) => setCategory(e.target.value)}>
              {Object.entries(LESSON_CATEGORY_LABELS).map(([k, label]) => (
                <option key={k} value={k}>{label}</option>
              ))}
            </select>
          </div>
        </div>
        <div className="field">
          <label htmlFor="ls-what">What happened *</label>
          <textarea id="ls-what" required rows={3} value={whatHappened} onChange={(e) => setWhatHappened(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="ls-next">What to do next time *</label>
          <textarea id="ls-next" required rows={3} value={whatNext} onChange={(e) => setWhatNext(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="ls-tags">Tags (comma-separated)</label>
          <input id="ls-tags" value={tagsText} onChange={(e) => setTagsText(e.target.value)} placeholder="api, scope, kickoff" />
        </div>
        <div className="row-actions">
          <button type="button" className="btn secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn" disabled={saving} aria-busy={saving}>
            {saving ? 'Saving…' : editing ? 'Save changes' : 'Save lesson'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
