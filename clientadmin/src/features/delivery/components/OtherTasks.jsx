import { useState } from 'react'
import { Link } from 'react-router-dom'
import { TASK_STATUS_LABELS } from '@/features/delivery/utils.js'
import { dueNote, groupByAssignee, groupByDue, isLate, shortDate } from '@/features/delivery/projectOutline.js'
import { isFinishedTaskStatus } from '@/features/delivery/projectTasks.js'

const GROUPINGS = [['person', 'By person'], ['date', 'By date']]
const initialsOf = (name) => String(name || '').split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join('').toUpperCase()

// The project's tasks that are in no milestone, grouped by the person doing them or by when they are
// due. The choice is kept for the next visit.
// `planTasks`: how many tasks the milestones hold, so an empty project is told apart from a fully planned one.
export default function OtherTasks({ tasks, names, hideDone, loading, truncated, planTasks = 0 }) {
  const [grouping, setGrouping] = useState(() => (localStorage.getItem('fbos.projectOtherTasks.groupBy') === 'date' ? 'date' : 'person'))
  const choose = (key) => {
    setGrouping(key)
    localStorage.setItem('fbos.projectOtherTasks.groupBy', key)
  }
  const all = tasks ?? []
  const shown = hideDone ? all.filter((t) => !isFinishedTaskStatus(t.status)) : all
  const open = all.filter((t) => !isFinishedTaskStatus(t.status)).length

  const groups = grouping === 'date'
    ? groupByDue(shown).map((g) => ({ ...g, tone: g.key, head: <span className="po-group-name">{g.label}</span> }))
    : groupByAssignee(shown, { inProject: true, withDone: true }).map((g) => {
      const label = g.person ? names.personName(g.person) : 'Nobody yet'
      return {
        ...g,
        head: (
          <>
            <span className={`po-avatar${g.person ? '' : ' empty'}`} aria-hidden="true">{g.person ? initialsOf(label) : '?'}</span>
            <span className="po-group-name">{label}</span>
            {!g.person && <span className="muted small">in the team’s queue</span>}
          </>
        ),
        meta: g.late > 0 ? <span className="late">{g.late} late</span> : null,
      }
    })

  return (
    <section className="po-other" aria-labelledby="po-other-title">
      <div className="po-other-head">
        <div>
          <h2 id="po-other-title" className="po-heading">Other tasks in this project</h2>
          <p className="muted small po-heading-note">
            {all.length === 0
              ? 'Tasks linked to this project but not to a milestone show here.'
              : `${all.length} ${all.length === 1 ? 'task' : 'tasks'} not in any milestone · ${open} open`}
          </p>
        </div>
        {all.length > 0 && (
          <div className="segmented" role="group" aria-label="Group the other tasks">
            {GROUPINGS.map(([key, label]) => (
              <button key={key} type="button" className={grouping === key ? 'active' : ''} aria-pressed={grouping === key} onClick={() => choose(key)}>
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      {loading ? (
        <div className="po-group po-group-empty muted small">Loading tasks…</div>
      ) : all.length === 0 ? (
        <div className="po-group po-group-empty muted small">{planTasks > 0 ? 'Every task of this project is in a milestone.' : 'This project has no tasks yet. Add one with “+ New task”.'}</div>
      ) : groups.length === 0 ? (
        <div className="po-group po-group-empty muted small">All {all.length} are done. Clear “Hide done tasks” to see them.</div>
      ) : (
        <div className="po-groups">
          {groups.map((g) => (
            <details key={`${grouping}-${g.key}`} className={`po-group${g.tone ? ` due-${g.tone}` : ''}`} open={g.key !== 'done' && g.tasks.length <= 12}>
              <summary className="po-group-head">
                <span className="po-caret" aria-hidden="true" />
                {g.head}
                <span className="po-group-meta small">
                  {g.meta}
                  <span className="po-group-count">{g.tasks.length}</span>
                </span>
              </summary>
              <ul className="po-rows">
                {g.tasks.map((t) => (
                  <TaskRow key={t.id} task={t} who={grouping === 'date' ? (t.assignee ? names.personName(t.assignee) : 'Nobody yet') : null} />
                ))}
              </ul>
            </details>
          ))}
        </div>
      )}
      {truncated && <p className="muted small">Only the first 500 tasks are shown here.</p>}
    </section>
  )
}

function TaskRow({ task: t, who }) {
  const done = isFinishedTaskStatus(t.status)
  const late = isLate(t)
  return (
    <li className={`po-row${done ? ' done' : ''}`}>
      <span className={`po-status s-${t.status}`}>{TASK_STATUS_LABELS[t.status] || t.status}</span>
      <span className="po-row-main">
        <Link to={`/tasks/${t.id}`} className="po-row-title">{t.title}</Link>
        <span className="muted small po-row-sub">{[t.code, t.task_type?.name].filter(Boolean).join(' · ')}</span>
      </span>
      {who !== null && <span className={`small po-row-who${who === 'Nobody yet' ? ' nobody' : ''}`}>{who}</span>}
      <span className={`small po-row-due${late ? ' late' : ''}`} title={t.due_at ? shortDate(t.due_at) : undefined}>
        {done ? (t.completed_at ? `Done ${shortDate(t.completed_at)}` : 'Done') : t.due_at ? (late ? dueNote(t.due_at) : `Due ${shortDate(t.due_at)}`) : 'No due date'}
      </span>
    </li>
  )
}
