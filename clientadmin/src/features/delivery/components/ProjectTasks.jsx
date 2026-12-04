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

// The project's tasks: what's still to do, or everything.
export default function ProjectTasks({ orgId, project, names }) {
  const { user: me } = useAuth()
  const navigate = useNavigate()
  const [params, setParams] = useSearchParams()
  const { active: taskTypes } = useTaskTypes(orgId)
  const operations = taskTypes.filter((t) => t.workflow)
  const showFinished = params.get('finished') === '1'
  const [paging, setPaging] = useState({ forFinished: showFinished, cursor: undefined, stack: [] })
  const cursor = paging.forFinished === showFinished ? paging.cursor : undefined
  const stack = paging.forFinished === showFinished ? paging.stack : []
  const query = projectTasksQuery(project.id, { limit: 100, cursor, showFinished })
  const { data, error, loading, refreshing, reload } = useQuery(
    ['tasks', orgId, { project: project.id, showFinished, cursor }],
    ({ signal }) => tasksApi.list(orgId, query, { signal }),
    { enabled: Boolean(orgId) && hasAccess(me, ACCESS.tasks), keepPrevious: true }
  )
  const next = data?.page?.has_more ? data.page.next_cursor : null

  function setFinished(checked) {
    setPaging({ forFinished: checked, cursor: undefined, stack: [] })
    const nextParams = new URLSearchParams(params)
    nextParams.set('tab', 'tasks')
    if (checked) nextParams.set('finished', '1')
    else nextParams.delete('finished')
    setParams(nextParams, { replace: true })
  }

  if (!hasAccess(me, ACCESS.tasks)) return <p className="muted">You don't have access to tasks.</p>
  return (
    <>
      <ProjectServices orgId={orgId} project={project} names={names} />
      <div className="toolbar">
        <label className="inline-check">
          <input type="checkbox" checked={showFinished} onChange={(e) => setFinished(e.target.checked)} />
          Show finished tasks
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
        empty={showFinished
          ? 'No tasks yet.'
          : <>Nothing left to do here. <button type="button" className="link-btn" onClick={() => setFinished(true)}>Show finished tasks</button></>}
      />
      {(stack.length > 0 || next) && (
        <div className="row-actions" style={{ marginTop: 16 }}>
          <button
            type="button"
            className="btn secondary"
            disabled={loading || refreshing || stack.length === 0}
            onClick={() => setPaging({ forFinished: showFinished, cursor: stack[stack.length - 1], stack: stack.slice(0, -1) })}
          >
            ← Previous
          </button>
          <button
            type="button"
            className="btn secondary"
            disabled={loading || refreshing || !next}
            onClick={() => setPaging({ forFinished: showFinished, cursor: next, stack: [...stack, cursor] })}
          >
            Next →
          </button>
        </div>
      )}
    </>
  )
}
