import { useEffect, useState } from 'react'
import { createPortal } from 'react-dom'
import { Link } from 'react-router-dom'
import { tasksApi } from '@/features/delivery/api.js'
import TaskActions from '@/features/delivery/components/TaskActions.jsx'
import TaskChecklist from '@/features/delivery/components/TaskChecklist.jsx'
import TaskComments from '@/features/delivery/components/TaskComments.jsx'
import useTaskTypes, { useEffectiveTaskFields } from '@/features/delivery/useTaskTypes.js'
import { OPEN_COLUMNS, columnOf, isLate } from '@/features/delivery/teamDashboard.js'
import { TASK_PRIORITY_LABELS, formatDay } from '@/features/delivery/utils.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'

// A side panel over the team dashboard: the tasks a card or a person stands for, grouped in folding
// sections, and one task worked right here (its steps, its next action, comments) without leaving the
// dashboard. What can be done is decided by the same task pieces as the task page, so access is the same.
// `groups` ([{ key, label, rows }]) replaces the grouping by stage, for finished work; `detail(task)` then
// says what each row is counted for, and `note` explains the list.
export default function TeamDrawer({
  orgId, title, tasks = [], query = null, names, onClose, truncated = false, initialTaskId = null, reportUserId = null, groups = null, detail = null, note = null,
}) {
  const [taskId, setTaskId] = useState(initialTaskId) // a single task opens straight away
  const loaded = useQuery(
    ['tasks', orgId, 'drawer', query],
    ({ signal }) => tasksApi.list(orgId, { limit: 100, ...query }, { signal }),
    { enabled: Boolean(orgId && query && !taskId) },
  )
  const effectiveTasks = query ? (loaded.data?.data ?? []) : tasks
  const isTruncated = query ? Boolean(loaded.data?.page?.has_more) : truncated
  const sections = groups ?? OPEN_COLUMNS.map(([key, label]) => ({ key, label, rows: effectiveTasks.filter((t) => columnOf(t) === key) }))
  const total = groups ? groups.reduce((n, g) => n + g.rows.length, 0) : effectiveTasks.length
  useEffect(() => {
    const onKey = (e) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  // Drawn on the page itself, so it covers the whole window from wherever it is opened: from the MIS's
  // sticky rail it would otherwise sit under the top bar.
  return createPortal(
    <div className="td-drawer-wrap" role="dialog" aria-modal="true" aria-label={title}>
      <button type="button" className="td-drawer-shade" aria-label="Close" onClick={onClose} />
      <aside className="td-drawer">
        <div className="td-drawer-head">
          {taskId ? (
            <button type="button" className="btn secondary small-btn" onClick={() => setTaskId(null)}>← {title}</button>
          ) : (
            <h2>{title} <span className="muted">· {total}</span></h2>
          )}
          <button type="button" className="btn secondary small-btn" onClick={onClose} aria-label="Close">✕</button>
        </div>
        <div className="td-drawer-body">
          {!taskId && reportUserId && <p><Link className="btn small-btn" to={`/performance/${reportUserId}`}>Full performance report →</Link></p>}
          {!taskId && note && <p className="muted small">{note}</p>}
          {taskId ? (
            <DrawerTask orgId={orgId} id={taskId} names={names} />
          ) : query && loaded.loading ? (
            <PanelSkeleton />
          ) : query && loaded.error ? (
            <ErrorBanner error={loaded.error} onRetry={loaded.reload} />
          ) : total === 0 ? (
            <p className="center-note">Nothing here.</p>
          ) : (
            sections.map(({ key, label, rows }) => {
              if (!rows.length) return null
              return (
                <details key={key} className="td-acc" open>
                  <summary>{label} <span className="td-count">{rows.length}</span></summary>
                  <ul className="td-list">
                    {rows.map((t) => (
                      <li key={t.id}>
                        <button type="button" onClick={() => setTaskId(t.id)}>
                          <span className="td-list-title">{t.title}</span>
                          {detail ? (
                            <span className="muted small">{t.code} · {detail(t)}</span>
                          ) : (
                            <span className="muted small">
                              {t.code}
                              {t.assignee ? ` · ${names.personName(t.assignee)}` : ' · nobody yet'}
                              {t.checklist?.length ? ` · ${t.checklist.filter((i) => i.done).length}/${t.checklist.length} steps` : ''}
                              {t.due_at ? <span className={isLate(t) ? 'td-late' : ''}> · {isLate(t) ? 'late ' : 'due '}{formatDay(t.due_at)}</span> : ''}
                            </span>
                          )}
                          <span className={`td-prio ${t.priority}`}>{TASK_PRIORITY_LABELS[t.priority]}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </details>
              )
            })
          )}
          {!taskId && isTruncated && <p className="muted small">The team has more open tasks than shown here. See them all on the Tasks page.</p>}
        </div>
      </aside>
    </div>,
    document.body,
  )
}

function DrawerTask({ orgId, id, names }) {
  const { data: task, error, loading, reload, setData } = useQuery(['task', orgId, id], ({ signal }) => tasksApi.get(orgId, id, { signal }), {
    enabled: Boolean(orgId),
  })
  const { typeOf } = useTaskTypes(orgId)
  const taskType = task ? typeOf(task.task_type) : null
  const fields = useEffectiveTaskFields(orgId, task, taskType)
  const setTask = (saved) => {
    setData(saved)
    invalidate(['tasks', orgId])
    invalidate(['task', orgId, id, 'history'])
  }
  if (loading) return <PanelSkeleton />
  if (!task) return <ErrorBanner error={error} onRetry={reload} />
  const props = { orgId, task, setTask, names, taskType, fields }
  return (
    <>
      <h3 style={{ margin: '0 0 4px' }}>{task.title}</h3>
      <div className="row-actions" style={{ marginBottom: 10, flexWrap: 'wrap' }}>
        <StatusBadge status={task.status} />
        <span className="muted small">
          {task.code} · {task.assignee ? names.personName(task.assignee) : 'Nobody yet'}
          {task.due_at ? ` · due ${formatDay(task.due_at)}` : ''}
        </span>
        <Link className="small" to={`/tasks/${task.id}`}>Open full task</Link>
      </div>
      <TaskActions {...props} />
      <TaskChecklist {...props} />
      <TaskComments {...props} />
    </>
  )
}
