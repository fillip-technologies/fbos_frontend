import { useState } from 'react'
import { Link } from 'react-router-dom'
import { lessonsApi, projectsApi } from '@/features/delivery/api.js'
import {
  LESSON_CATEGORY_LABELS,
  LESSON_KIND_LABELS,
} from '@/features/delivery/components/ProjectLessons.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { useCursorPaging } from '@/shared/api/usePaging.js'
import { useLookup, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import Pager from '@/shared/components/Pager.jsx'
import SearchBox from '@/shared/components/SearchBox.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDate } from '@/shared/utils/format.js'

export default function LessonsLibrary() {
  const { orgId } = useActiveOrg()
  const [q, setQ] = useState('')
  const [category, setCategory] = useState('')
  const [kind, setKind] = useState('')
  const [tag, setTag] = useState('')
  const [workUnitId, setWorkUnitId] = useState('')
  const paging = useCursorPaging(25)

  const projectsQ = useLookup(
    ['projects', orgId, 'options'],
    ({ signal }) => projectsApi.options(orgId, { signal }).catch(() => []),
    { enabled: Boolean(orgId) },
  )
  const projects = [...(projectsQ.data ?? [])].sort((a, b) => (a.name || '').localeCompare(b.name || ''))

  const queryParams = {
    q: q.trim() || undefined,
    category: category || undefined,
    kind: kind || undefined,
    tag: tag.trim() || undefined,
    work_unit_id: workUnitId || undefined,
    limit: paging.limit,
    cursor: paging.cursor,
  }
  const query = useQuery(
    ['lessons-library', orgId, queryParams],
    ({ signal }) => lessonsApi.library(orgId, queryParams, { signal }),
    { enabled: Boolean(orgId), keepPrevious: true },
  )
  const rows = query.data?.data ?? []

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Lessons learned</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            What teams learned across projects you can view, searchable by topic, category, and tag.
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher onChange={() => paging.reset()} />
        </div>
      </div>

      <div className="toolbar" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center' }}>
        <SearchBox
          value={q}
          placeholder="Search lessons…"
          onChange={(val) => { paging.reset(); setQ(val) }}
        />
        <select aria-label="Type" value={kind} onChange={(e) => { paging.reset(); setKind(e.target.value) }}>
          <option value="">All types</option>
          {Object.entries(LESSON_KIND_LABELS).map(([k, label]) => (
            <option key={k} value={k}>{label}</option>
          ))}
        </select>
        <select aria-label="Category" value={category} onChange={(e) => { paging.reset(); setCategory(e.target.value) }}>
          <option value="">All categories</option>
          {Object.entries(LESSON_CATEGORY_LABELS).map(([k, label]) => (
            <option key={k} value={k}>{label}</option>
          ))}
        </select>
        <select aria-label="Project" value={workUnitId} onChange={(e) => { paging.reset(); setWorkUnitId(e.target.value) }}>
          <option value="">All projects</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>{p.code} · {p.name}</option>
          ))}
        </select>
        <input
          type="search"
          aria-label="Tag"
          placeholder="Filter by tag…"
          value={tag}
          onChange={(e) => { paging.reset(); setTag(e.target.value) }}
          style={{ width: 150 }}
        />
        {(q || category || kind || tag || workUnitId) && (
          <button
            type="button"
            className="btn secondary small-btn"
            onClick={() => {
              paging.reset()
              setQ('')
              setCategory('')
              setKind('')
              setTag('')
              setWorkUnitId('')
            }}
          >
            Clear
          </button>
        )}
      </div>

      <ErrorBanner error={query.error} onRetry={query.reload} />

      <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>Project</th>
              <th>Lesson</th>
              <th>What happened</th>
              <th>What to do next time</th>
              <th>Recorded</th>
            </tr>
          </thead>
          <tbody>
            {query.loading ? (
              <TableSkeleton cols={5} rows={4} />
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={5} className="center-note">No lessons match these filters.</td>
              </tr>
            ) : (
              rows.map((l) => (
                <tr key={l.id}>
                  <td>
                    <Link to={`/projects/${l.work_unit_id}?tab=lessons`} style={{ fontWeight: 600 }}>
                      {l.work_unit_name}
                    </Link>
                    <div className="muted small mono">{l.work_unit_code}</div>
                  </td>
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
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Pager {...paging.pagerProps(query.data?.page)} />
    </div>
  )
}
