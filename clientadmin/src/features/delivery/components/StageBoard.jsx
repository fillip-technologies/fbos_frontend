import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { tasksApi } from '@/features/delivery/api.js'
import { departmentUnitParams } from '@/features/delivery/utils.js'
import Dialog from '@/features/delivery/components/Dialog.jsx'
import { ReasonForm } from '@/features/delivery/components/TaskForms.jsx'
import TaskRow from '@/features/delivery/components/TaskRow.jsx'
import { invalidate, prefetch, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'

// The tasks of one workflow as its stages, in order (delivery's group_by=stage): two stages with
// the same status are two columns. A card the person may move (can_move) goes to a stage one of
// its column's steps leads to, by dragging or its Move menu; that is the task's workflow step
// (POST /tasks/{id}/transitions), and delivery checks the rest (checklist, documents, checker).
// Sending work back from a review stage asks for a note first, as the task page does.
export default function StageBoard({ orgId, names, filters, unitId, workflow, myTeam = false }) {
  const navigate = useNavigate()
  const [more, setMore] = useState({}) // column key -> { tasks, cursor } loaded past the first page
  const [opened, setOpened] = useState({})
  const [dragging, setDragging] = useState(null) // { task, from: column }
  const [overColumn, setOverColumn] = useState(null)
  const [noteFor, setNoteFor] = useState(null) // { task, step }
  const [busy, setBusy] = useState(false)
  const [moveError, setMoveError] = useState(null)

  const params = {
    ...filters, ...(myTeam ? { my_team: true } : departmentUnitParams(filters, unitId)), group_by: 'stage', workflow, per_column: 50,
  }
  const { data, error, loading, refreshing, reload } = useQuery(
    ['tasks', orgId, 'board', params],
    ({ signal }) => tasksApi.board(orgId, params, { signal }),
    { enabled: Boolean(orgId && workflow), keepPrevious: true }
  )
  useEffect(() => setMore({}), [data])
  const columns = data?.columns ?? []
  const seqOf = Object.fromEntries(columns.map((c) => [c.key, c.seq ?? 0]))

  // The step that takes a card from its column to `to`, if any.
  const stepTo = (from, to) => columns.find((c) => c.key === from)?.steps?.find((s) => s.to_stage === to) ?? null
  const movable = (task) => task.governing_workflow?.can_move !== false && task.governing_workflow
  const finished = (column) => column.status_category === 'done' || column.status_category === 'cancelled'

  async function take(task, step, reason) {
    setMoveError(null)
    setBusy(true)
    try {
      await tasksApi.takeStep(orgId, task, step.code, reason)
      invalidate(['task', orgId, task.id])
      invalidate(['tasks', orgId])
      setNoteFor(null)
    } catch (err) {
      setMoveError(err)
    } finally {
      setBusy(false)
    }
  }

  function move(task, from, step) {
    const column = columns.find((c) => c.key === from)
    // Back from a review stage (or structurally backwards): the assignee gets a note on what to change.
    const backwards = typeof step.sends_back === 'boolean'
      ? step.sends_back
      : column?.status_category === 'in_review' && (seqOf[step.to_stage] ?? 0) < (column.seq ?? 0)
    if (backwards) setNoteFor({ task, step })
    else take(task, step)
  }

  async function loadMore(column) {
    const cursor = more[column.key]?.cursor ?? column.next_cursor
    if (!cursor) return
    try {
      const page = await tasksApi.board(orgId, { ...params, column: column.key, cursor })
      const [next] = page.columns ?? []
      setMore((m) => ({
        ...m,
        [column.key]: { tasks: [...(m[column.key]?.tasks ?? []), ...(next?.tasks ?? [])], cursor: next?.next_cursor ?? null },
      }))
    } catch (err) {
      setMoveError(err)
    }
  }

  if (!workflow) return <div className="panel center-note">Choose a workflow: its stages are the columns.</div>
  if (loading) return <PanelSkeleton />
  return (
    <>
      {!noteFor && <ErrorBanner error={moveError || error} onRetry={moveError ? undefined : reload} />}
      <p className="muted small" style={{ margin: '-4px 0 10px' }}>
        Drag a task to the stage its next step leads to, or use its Move menu. Finished stages show the last 14 days.
      </p>
      <div className={`gl${refreshing ? ' is-refreshing' : ''}`}>
        {columns.map((column) => {
          const shown = [...column.tasks, ...(more[column.key]?.tasks ?? [])]
          const step = dragging ? stepTo(dragging.from, column.key) : null
          const droppable = Boolean(step)
          const isOpen = opened[column.key] ?? (column.count > 0 && !finished(column))
          const hasMore = more[column.key] ? Boolean(more[column.key].cursor) : column.has_more
          return (
            <section
              key={column.key}
              className={`gl-section${droppable ? ' can-drop' : ''}${overColumn === column.key && droppable ? ' drop-over' : ''}`}
              aria-label={column.label}
              onDragOver={(e) => {
                if (!droppable) return
                e.preventDefault()
                setOverColumn(column.key)
              }}
              onDragLeave={() => setOverColumn((c) => (c === column.key ? null : c))}
              onDrop={(e) => {
                e.preventDefault()
                const moving = dragging
                setDragging(null)
                setOverColumn(null)
                if (moving && step) move(moving.task, moving.from, step)
              }}
            >
              <button type="button" className="gl-head" aria-expanded={isOpen} onClick={() => setOpened((o) => ({ ...o, [column.key]: !isOpen }))}>
                <span className="gl-caret" aria-hidden="true">{isOpen ? '▾' : '▸'}</span>
                <span>{column.label}</span>
                <span className="count">{column.count}</span>
                <span className="muted small" style={{ marginLeft: 8, fontWeight: 400 }}>{columnFacts(column, names)}</span>
              </button>
              {isOpen && (
                <div className="gl-rows">
                  {shown.length === 0 && <div className="muted small gl-empty">Nothing here</div>}
                  {shown.map((task) => {
                    const steps = movable(task) && !finished(column) ? column.steps ?? [] : []
                    return (
                      <TaskRow
                        key={task.id}
                        task={task}
                        names={names}
                        onOpen={() => navigate(`/tasks/${task.id}`)}
                        dragProps={
                          steps.length
                            ? {
                                draggable: true,
                                onDragStart: (e) => {
                                  e.dataTransfer.effectAllowed = 'move'
                                  e.dataTransfer.setData('text/plain', task.id)
                                  setDragging({ task, from: column.key })
                                },
                                onDragEnd: () => {
                                  setDragging(null)
                                  setOverColumn(null)
                                },
                                onMouseEnter: () => prefetch(['task', orgId, task.id], ({ signal }) => tasksApi.get(orgId, task.id, { signal })),
                              }
                            : undefined
                        }
                        footer={
                          steps.length > 0 && (
                            <select
                              className="move-menu"
                              aria-label={`Move ${task.code}`}
                              value=""
                              disabled={busy}
                              onClick={(e) => e.stopPropagation()}
                              onKeyDown={(e) => e.stopPropagation()}
                              onChange={(e) => {
                                const chosen = steps[Number(e.target.value)]
                                if (chosen) move(task, column.key, chosen)
                              }}
                            >
                              <option value="">Move…</option>
                              {steps.map((s, i) => <option key={s.code} value={i}>{s.name}</option>)}
                            </select>
                          )
                        }
                      />
                    )
                  })}
                  {hasMore && (
                    <button type="button" className="btn secondary small-btn" style={{ margin: 8 }} onClick={() => loadMore(column)}>
                      Show more ({column.count - shown.length} left)
                    </button>
                  )}
                </div>
              )}
            </section>
          )
        })}
      </div>

      {noteFor && (
        <Dialog title={`${noteFor.task.code} · ${noteFor.step.name}`} onClose={() => { setNoteFor(null); setMoveError(null) }}>
          <ReasonForm
            label="What needs changing? (the assignee gets this)"
            action={noteFor.step.name}
            busy={busy}
            error={moveError}
            onCancel={() => { setNoteFor(null); setMoveError(null) }}
            onSubmit={({ reason }) => take(noteFor.task, noteFor.step, reason)}
          />
        </Dialog>
      )}
    </>
  )
}

// A stage column's team, checker and time limit, in a few words.
function columnFacts(column, names) {
  const facts = []
  if (column.team) facts.push(names.unitName(column.team))
  if (column.checker) {
    const who = [column.checker.user && names.personName(column.checker.user), column.checker.unit && `${names.unitName(column.checker.unit)} reviewers`]
    facts.push(`checked by ${who.filter(Boolean).join(' or ')}`)
  }
  return facts.join(' · ')
}
