import { useState } from 'react'
import { tasksApi } from '@/features/delivery/api.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'

// The assignee or a task manager ticks items while the task is open; required items must be
// ticked before it can be submitted.
export default function TaskChecklist({ orgId, task, setTask }) {
  const { user: me } = useAuth()
  const [busyId, setBusyId] = useState(null)
  const [busyAll, setBusyAll] = useState(false)
  const [error, setError] = useState(null)
  if (task.checklist.length === 0) {
    return <div className="panel muted small">This task has no checklist. Follow its description, or ask whoever gave it to you.</div>
  }

  const canTick =
    (task.assignee?.id === me?.id || hasAccess(me, ACCESS.manageTasks)) && !['done', 'cancelled'].includes(task.status)
  const doneCount = task.checklist.filter((i) => i.done).length
  const allDone = doneCount === task.checklist.length

  // Ticks (or clears) every item, one after another: delivery saves one item per call. It stops at
  // the first refusal, and the items saved before it stay shown.
  async function tickAll(done) {
    setError(null)
    setBusyAll(true)
    let checklist = task.checklist
    try {
      for (const item of task.checklist) {
        if (item.done === done) continue
        setBusyId(item.id)
        const saved = await tasksApi.tickChecklistItem(orgId, task.id, item.id, done)
        checklist = checklist.map((i) => (i.id === saved.id ? saved : i))
        setTask({ ...task, checklist })
      }
    } catch (err) {
      setError(err)
    } finally {
      setBusyId(null)
      setBusyAll(false)
    }
  }

  async function tick(item, done) {
    setError(null)
    setBusyId(item.id)
    try {
      const saved = await tasksApi.tickChecklistItem(orgId, task.id, item.id, done)
      setTask({ ...task, checklist: task.checklist.map((i) => (i.id === saved.id ? saved : i)) })
    } catch (err) {
      setError(err)
    } finally {
      setBusyId(null)
    }
  }

  // The task's own items, then those of the workflow stage it is in now (made when it got there:
  // its required ones must be ticked before it moves on from the stage).
  const own = task.checklist.filter((i) => !i.stage_code)
  const forStage = task.checklist.filter((i) => i.stage_code)
  const stage = task.governing_workflow?.stage
  const stageLabel = (code) => (stage?.code === code ? stage.name : code)
  const groups = [
    { key: 'own', title: null, items: own },
    ...[...new Set(forStage.map((i) => i.stage_code))].map((code) => ({
      key: code, title: `For the stage “${stageLabel(code)}”`, items: forStage.filter((i) => i.stage_code === code),
    })),
  ].filter((g) => g.items.length)

  const row = (item) => (
        <div key={item.id} style={{ padding: '4px 0' }}>
          <label className="inline-check">
            <input
              type="checkbox"
              checked={item.done}
              disabled={!canTick || busyAll || busyId === item.id}
              onChange={(e) => tick(item, e.target.checked)}
            />
            <span style={item.done ? { textDecoration: 'line-through', color: 'var(--muted)' } : undefined}>{item.text}</span>
            {item.mandatory && !item.done && <span className="muted small">required</span>}
          </label>
        </div>
  )

  return (
    <div className="panel">
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, marginBottom: 10 }}>
        <h2 style={{ margin: 0, fontSize: 17 }}>
          Checklist <span className="muted small">{doneCount} of {task.checklist.length}</span>
        </h2>
        {canTick && task.checklist.length > 1 && (
          <button
            type="button"
            className="btn secondary small-btn"
            onClick={() => tickAll(!allDone)}
            disabled={busyAll || busyId !== null}
            aria-busy={busyAll}
          >
            {allDone ? 'Unselect all' : 'Select all'}
          </button>
        )}
      </div>
      <ErrorBanner error={error} />
      {groups.map((g) => (
        <div key={g.key}>
          {g.title && <div className="detail-label" style={{ marginTop: 8 }}>{g.title}</div>}
          {g.items.map(row)}
        </div>
      ))}
    </div>
  )
}
