import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { tasksApi } from '@/features/delivery/api.js'
import useTaskTypes from '@/features/delivery/useTaskTypes.js'
import ProjectServices from '@/features/delivery/components/ProjectServices.jsx'
import TaskTable from '@/features/delivery/components/TaskTable.jsx'
import { projectTasksQuery } from '@/features/delivery/projectTasks.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'

// The project's tasks across all stages, with an optional open-only filter.
export default function ProjectTasks({ orgId, project, names }) {
  const { user: me } = useAuth()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const { active: taskTypes } = useTaskTypes(orgId)
  const operations = taskTypes.filter((t) => t.workflow)
  const openOnly = params.get('open') === '1'
  const includeWorkstreams = !project.parent
  const [paging, setPaging] = useState({ forOpenOnly: openOnly, cursor: undefined, stack: [] })
  const cursor = paging.forOpenOnly === openOnly ? paging.cursor : undefined
  const stack = paging.forOpenOnly === openOnly ? paging.stack : []
  const query = projectTasksQuery(project.id, { limit: 100, cursor, openOnly, includeWorkstreams })
  const { data, error, loading, refreshing, reload } = useQuery(
    ['tasks', orgId, { project: project.id, openOnly, includeWorkstreams, cursor }],
    ({ signal }) => tasksApi.list(orgId, query, { signal }),
    { enabled: Boolean(orgId) && hasAccess(me, ACCESS.tasks), keepPrevious: true }
  )
  const next = data?.page?.has_more ? data.page.next_cursor : null

  function setOpenOnly(checked) {
    setPaging({ forOpenOnly: checked, cursor: undefined, stack: [] })
    const nextParams = new URLSearchParams(params)
    nextParams.set('tab', 'tasks')
    if (checked) nextParams.set('open', '1')
    else nextParams.delete('open')
    setParams(nextParams, { replace: true })
  }

  if (!hasAccess(me, ACCESS.tasks)) return <p className="muted">You don't have access to tasks.</p>
  return (
    <>
      <ProjectServices orgId={orgId} project={project} names={names} />
      <div className="toolbar">
        <label className="inline-check">
          <input type="checkbox" checked={openOnly} onChange={(e) => setOpenOnly(e.target.checked)} />
          Open tasks only
        </label>
        {hasAccess(me, ACCESS.manageTasks) && operations.length > 0 && (
          // The kinds of work that run on a workflow: the form opens on that type, and the team,
          // stages and checklist it was set up with apply.
          <select
            aria-label="Start an operation"
            value=""
            onChange={(e) => e.target.value && navigate(`/tasks/new?project=${project.id}&type=${e.target.value}`)}
          >
            <option value="">Start an operation…</option>
            {operations.map((t) => <option key={t.code} value={t.code}>{t.name}</option>)}
          </select>
        )}
        {hasAccess(me, ACCESS.manageTasks) && (
          <Link className="btn" to={`/tasks/new?project=${project.id}`}>+ New task</Link>
        )}
      </div>
      <ErrorBanner error={error} onRetry={reload} />
      <TaskTable
        orgId={orgId}
        tasks={data?.data ?? []}
        loading={loading}
        refreshing={refreshing}
        names={names}
        empty={openOnly
          ? <>No open tasks. <button type="button" className="link-btn" onClick={() => setOpenOnly(false)}>Show all tasks</button></>
          : 'No tasks yet.'}
      />
      {(stack.length > 0 || next) && (
        <div className="row-actions" style={{ marginTop: 16 }}>
          <button
            type="button"
            className="btn secondary"
            disabled={loading || refreshing || stack.length === 0}
            onClick={() => setPaging({ forOpenOnly: openOnly, cursor: stack[stack.length - 1], stack: stack.slice(0, -1) })}
          >
            ← Previous
          </button>
          <button
            type="button"
            className="btn secondary"
            disabled={loading || refreshing || !next}
            onClick={() => setPaging({ forOpenOnly: openOnly, cursor: next, stack: [...stack, cursor] })}
          >
            Next →
          </button>
        </div>
      )}
    </>
  )
}
