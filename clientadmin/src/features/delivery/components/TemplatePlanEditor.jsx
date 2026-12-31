import { useState } from 'react'
import { setupApi } from '@/features/delivery/api.js'
import {
  ASSIGNEE_RULES,
  moveItem,
  newMilestone,
  newStage,
  newTask,
  planProblems,
  planRows,
  planStructure,
  taskOptions,
  taskScheduleNote,
  withKeys,
  withoutTask,
} from '@/features/delivery/templatePlan.js'
import useTaskTypes from '@/features/delivery/useTaskTypes.js'
import { STARTER_TEMPLATES, starterStructureFor } from '@/features/delivery/starterTemplates.js'
import { TASK_PRIORITY_LABELS } from '@/features/delivery/utils.js'
import { useHoldLive } from '@/shared/api/liveHold.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import TemplateTaskRepeat from '@/features/delivery/components/TemplateTaskRepeat.jsx'

// A project template's plan: milestones, each split into stages in order (e.g. Wireframe → UI
// design → Development), each stage holding its tasks, with everything a task needs set ahead
// of time. The team head confirms people and dates when installing it on a project. Saved and
// published as the template's next version; projects already set up keep theirs.
export default function TemplatePlanEditor({ orgId, template, ongoing = false, start, example, names, onEdit, onPublished }) {
  // A template with nothing saved yet may start from a ready example (unsaved until published).
  const [milestones, setMilestones] = useState(() => withKeys(planRows(start?.structure ?? example)))
  const [selected, setSelected] = useState(null) // { milestoneId, taskId }
  const [dirty, setDirty] = useState(() => Boolean(!start && example))
  // A new version published elsewhere remounts this editor.
  useHoldLive(dirty)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const { active: taskTypes } = useTaskTypes(orgId)
  // Service checklists already written, to bring into a task instead of typing them again.
  const { data: savedChecklists } = useQuery(['task-templates', orgId], ({ signal }) => setupApi.taskTemplates(orgId, { signal }), {
    enabled: Boolean(orgId),
  })
  const people = names.people || []
  const found = planProblems(milestones)
  const oldShape = Boolean(start) && start.structure && !start.structure.schema_version && Object.keys(start.structure).length > 0
  // An unchanged draft is published as it is; anything else becomes the next version first.
  const reuseDraft = !dirty && start?.status === 'draft'
  const canPublish = found.length === 0 && (dirty || reuseDraft)

  function change(update) {
    setDirty(true)
    onEdit()
    setMilestones((all) => withKeys(update(all)))
  }
  const mapMilestone = (id, fn) => change((all) => all.map((m) => (m.id === id ? fn(m) : m)))
  const setMilestone = (id, changes) => mapMilestone(id, (m) => ({ ...m, ...changes }))
  const mapStage = (milestoneId, stageId, fn) =>
    mapMilestone(milestoneId, (m) => ({ ...m, stages: m.stages.map((s) => (s.id === stageId ? fn(s) : s)) }))
  const setTask = (milestoneId, taskId, changes) =>
    mapMilestone(milestoneId, (m) => ({
      ...m,
      stages: m.stages.map((s) => ({ ...s, tasks: s.tasks.map((t) => (t.id === taskId ? { ...t, ...changes } : t)) })),
    }))

  function addTask(milestoneId, stageId) {
    const task = newTask()
    mapStage(milestoneId, stageId, (s) => ({ ...s, tasks: [...s.tasks, task] }))
    setSelected({ milestoneId, taskId: task.id })
  }

  function moveTaskToStage(milestoneId, taskId, stageId) {
    mapMilestone(milestoneId, (m) => {
      const task = m.stages.flatMap((s) => s.tasks).find((t) => t.id === taskId)
      return {
        ...m,
        stages: m.stages.map((s) => {
          const rest = s.tasks.filter((t) => t.id !== taskId)
          return s.id === stageId ? { ...s, tasks: [...rest, task] } : { ...s, tasks: rest }
        }),
      }
    })
  }

  async function save(andPublish) {
    setBusy(true)
    setError(null)
    try {
      let versionNo = start?.version_no
      if (!reuseDraft) {
        const draft = await setupApi.createTemplateVersion(orgId, template.code, { structure: planStructure(milestones) })
        versionNo = draft.version_no
      }
      if (andPublish) await setupApi.publishTemplateVersion(orgId, template.code, versionNo)
      invalidate(['project-templates', orgId])
      invalidate(['project-template-versions', orgId, template.code])
      onPublished(versionNo, andPublish)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  const selectedMilestone = milestones.find((m) => m.id === selected?.milestoneId)
  const selectedTask = selectedMilestone?.stages.flatMap((s) => s.tasks).find((t) => t.id === selected?.taskId)

  return (
    <>
      {oldShape && (
        <div className="alert warn">
          The version in use has phases and work packages, the older kind of template. Projects made from it keep copying
          them. Plan its milestones, stages and tasks below and publish to replace it.
        </div>
      )}
      {milestones.map((m, index) => (
        <div className="panel" key={m.id}>
          <div className="row-actions" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
            <h2 style={{ margin: 0, fontSize: 17 }}>
              {m.ongoing ? `Workstream ${index + 1}` : `Milestone ${index + 1}`}{m.name ? `: ${m.name}` : ''}
            </h2>
            <div className="row-actions">
              <button type="button" className="btn secondary small-btn" disabled={index === 0} onClick={() => change((all) => moveItem(all, m.id, -1))} aria-label="Move milestone up">↑</button>
              <button type="button" className="btn secondary small-btn" disabled={index === milestones.length - 1} onClick={() => change((all) => moveItem(all, m.id, 1))} aria-label="Move milestone down">↓</button>
              <button type="button" className="btn danger-outline small-btn" onClick={() => change((all) => all.filter((x) => x.id !== m.id))}>Remove</button>
            </div>
          </div>
          {ongoing && (
            <div className="row-actions" style={{ marginBottom: 8, gap: 16 }}>
              <label className="inline-check">
                <input
                  type="checkbox"
                  checked={Boolean(m.ongoing)}
                  onChange={(e) => {
                    const nextOngoing = e.target.checked
                    mapMilestone(m.id, (prev) => ({
                      ...prev,
                      ongoing: nextOngoing,
                      start: nextOngoing ? '' : (prev.start || '0'),
                      days: nextOngoing ? '' : (prev.days || '7'),
                      weight: nextOngoing ? '' : prev.weight,
                      is_billing: nextOngoing ? false : prev.is_billing,
                      requires_client_acceptance: nextOngoing ? false : prev.requires_client_acceptance,
                      stages: nextOngoing
                        ? prev.stages.map((st) => ({
                            ...st,
                            tasks: st.tasks.map((tk) => (
                              tk.repeat?.until === 'milestone_end'
                                ? { ...tk, repeat: { ...tk.repeat, until: 'project_end' } }
                                : tk
                            )),
                          }))
                        : prev.stages,
                    }))
                  }}
                />
                Ongoing monthly stream (no target date)
              </label>
            </div>
          )}
          <div className="plan-fields">
            <div className="field">
              <label htmlFor={`${m.id}-name`}>Name *</label>
              <input id={`${m.id}-name`} maxLength={255} placeholder={m.ongoing ? 'e.g. Monthly Social Media' : 'e.g. Discovery'} value={m.name} onChange={(e) => setMilestone(m.id, { name: e.target.value })} />
            </div>
            {!m.ongoing && (
              <>
                <div className="field">
                  <label htmlFor={`${m.id}-start`}>Starts (days after project start)</label>
                  <input id={`${m.id}-start`} inputMode="numeric" value={m.start} onChange={(e) => setMilestone(m.id, { start: e.target.value })} />
                </div>
                <div className="field">
                  <label htmlFor={`${m.id}-days`}>Lasts (days)</label>
                  <input id={`${m.id}-days`} inputMode="numeric" value={m.days} onChange={(e) => setMilestone(m.id, { days: e.target.value })} />
                </div>
                <div className="field">
                  <label htmlFor={`${m.id}-weight`}>Weight (%)</label>
                  <input id={`${m.id}-weight`} inputMode="decimal" placeholder="0" value={m.weight} onChange={(e) => setMilestone(m.id, { weight: e.target.value })} />
                </div>
              </>
            )}
          </div>
          {m.ongoing ? (
            <p className="muted small" style={{ marginTop: 0, marginBottom: 12 }}>
              Runs month by month until the recurring contract ends — no expected date.
            </p>
          ) : (
            <div className="row-actions" style={{ marginBottom: 12 }}>
              <label className="inline-check">
                <input type="checkbox" checked={m.is_billing} onChange={(e) => setMilestone(m.id, { is_billing: e.target.checked })} /> Billing milestone
              </label>
              <label className="inline-check">
                <input type="checkbox" checked={m.requires_client_acceptance} onChange={(e) => setMilestone(m.id, { requires_client_acceptance: e.target.checked })} /> Customer accepts it
              </label>
            </div>
          )}

          <div className="plan-stages">
            {m.stages.map((s, stageIndex) => {
              const formHere = selectedMilestone?.id === m.id && selectedTask && s.tasks.some((t) => t.id === selectedTask.id)
              return (
                <section className="plan-stage" key={s.id} aria-label={`Stage ${stageIndex + 1}${s.name ? `: ${s.name}` : ''}`}>
                  <div className="plan-stage-head">
                    <span className="plan-stage-no">Stage {stageIndex + 1}</span>
                    <input
                      aria-label={`Stage ${stageIndex + 1} name`}
                      className="plan-stage-name"
                      maxLength={120}
                      placeholder="Stage name, e.g. Wireframe"
                      value={s.name}
                      onChange={(e) => mapStage(m.id, s.id, (x) => ({ ...x, name: e.target.value }))}
                    />
                    <span className="muted small">{s.tasks.length} {s.tasks.length === 1 ? 'task' : 'tasks'}</span>
                    <div className="row-actions" style={{ gap: 4 }}>
                      <button type="button" className="board-column-menu" disabled={stageIndex === 0} onClick={() => mapMilestone(m.id, (x) => ({ ...x, stages: moveItem(x.stages, s.id, -1) }))} aria-label="Move stage up">↑</button>
                      <button type="button" className="board-column-menu" disabled={stageIndex === m.stages.length - 1} onClick={() => mapMilestone(m.id, (x) => ({ ...x, stages: moveItem(x.stages, s.id, 1) }))} aria-label="Move stage down">↓</button>
                      <button
                        type="button"
                        className="board-column-menu"
                        aria-label="Remove stage"
                        title={s.tasks.length ? 'Move or remove its tasks first' : 'Remove stage'}
                        disabled={s.tasks.length > 0 || m.stages.length === 1}
                        onClick={() => mapMilestone(m.id, (x) => ({ ...x, stages: x.stages.filter((y) => y.id !== s.id) }))}
                      >
                        ×
                      </button>
                    </div>
                  </div>
                  <input
                    aria-label={`What happens in stage ${stageIndex + 1}`}
                    className="plan-stage-desc"
                    maxLength={500}
                    placeholder="What happens in this stage (optional)"
                    value={s.description}
                    onChange={(e) => mapStage(m.id, s.id, (x) => ({ ...x, description: e.target.value }))}
                  />
                  <div className="plan-stage-tasks">
                    {s.tasks.map((t) => (
                      <button
                        type="button"
                        key={t.id}
                        className={`task-card plan-card${selected?.taskId === t.id ? ' selected' : ''}`}
                        onClick={() => setSelected({ milestoneId: m.id, taskId: t.id })}
                      >
                        <span className="task-card-title">{t.title || 'Untitled task'}</span>
                        <span className="task-card-sub">
                          {taskScheduleNote(t)}{t.hours ? ` · ${t.hours}h` : ''} · {assigneeLabel(t, names)}
                          {t.dependsOn.length > 0 && ` · waits for ${t.dependsOn.length}`}
                        </span>
                      </button>
                    ))}
                    {s.tasks.length === 0 && <div className="muted small">No tasks in this stage yet.</div>}
                  </div>
                  {formHere && (
                    <TaskForm savedChecklists={savedChecklists ?? []}
                      orgId={orgId}
                      milestone={m}
                      task={selectedTask}
                      allMilestones={milestones}
                      taskTypes={taskTypes}
                      people={people}
                      set={(changes) => setTask(m.id, selectedTask.id, changes)}
                      moveTo={(stageId) => moveTaskToStage(m.id, selectedTask.id, stageId)}
                      remove={() => {
                        change((all) => withoutTask(all, selectedTask.id))
                        setSelected(null)
                      }}
                      close={() => setSelected(null)}
                    />
                  )}
                  <button type="button" className="btn secondary small-btn" onClick={() => addTask(m.id, s.id)}>
                    + Add task to {s.name.trim() || `stage ${stageIndex + 1}`}
                  </button>
                </section>
              )
            })}
            <div>
              <button type="button" className="btn secondary small-btn" onClick={() => mapMilestone(m.id, (x) => ({ ...x, stages: [...x.stages, newStage()] }))}>
                + Add stage to {m.name.trim() || `milestone ${index + 1}`}
              </button>
            </div>
          </div>
        </div>
      ))}

      <div className="panel">
        <div className="row-actions">
          {ongoing ? (
            <>
              <button type="button" className="btn secondary" onClick={() => change((all) => [...all, newMilestone({ ongoing: true })])}>
                + Add ongoing workstream
              </button>
              <button type="button" className="btn secondary" onClick={() => change((all) => [...all, newMilestone()])}>
                + Add one-time milestone
              </button>
            </>
          ) : (
            <button type="button" className="btn secondary" onClick={() => change((all) => [...all, newMilestone()])}>+ Add a milestone</button>
          )}
          {milestones.length === 0 && STARTER_TEMPLATES.map((x) => (
            <button key={x.id} type="button" className="chip" onClick={() => change(() => planRows(starterStructureFor(x, ongoing)))}>
              Use the {x.name} example
            </button>
          ))}
        </div>
        <p className="muted small" style={{ marginBottom: 0 }}>
          {ongoing
            ? 'Each ongoing workstream runs month by month without a fixed milestone due date; you can also include a dated one-time milestone (like Onboarding).'
            : 'Each milestone is split into stages (e.g. Wireframe, UI design, Development) and each stage holds its tasks. Days count from the project’s start (a milestone) or the milestone’s start (a task).'}
        </p>
      </div>

      {(dirty || reuseDraft) && found.length > 0 && (
        <div className="alert warn">{found.map((p) => <div key={p}>{p}</div>)}</div>
      )}
      <ErrorBanner error={error} />
      <div className="row-actions" style={{ marginBottom: 16 }}>
        <button type="button" className="btn" disabled={!canPublish || busy} aria-busy={busy} onClick={() => save(true)}>
          {reuseDraft ? `Publish version ${start.version_no}` : 'Publish as the next version'}
        </button>
        <button type="button" className="btn secondary" disabled={!dirty || busy || found.length > 0} onClick={() => save(false)}>
          Save as draft
        </button>
        {!dirty && !reuseDraft && <span className="muted small">Change something to publish a new version.</span>}
      </div>
    </>
  )
}

function assigneeLabel(task, names) {
  if (task.rule === 'person') return task.person ? names.personName(task.person) : 'a person'
  return task.rule === 'team_head' ? 'team head' : 'unassigned'
}

function TaskForm({ orgId, milestone, task, allMilestones, taskTypes, people, savedChecklists, set, moveTo, remove, close }) {
  const saved = savedChecklists.filter((c) => c.checklist?.length)
  const bringIn = (id) => {
    const lines = task.checklist.split('\n').map((line) => line.trim()).filter(Boolean)
    const added = (saved.find((c) => c.id === id)?.checklist ?? []).map((item) => item.text).filter((text) => !lines.includes(text))
    set({ checklist: [...lines, ...added].join('\n') })
  }
  const stageOf = milestone.stages.find((s) => s.tasks.some((t) => t.id === task.id))
  const repeatingKeys = new Set(allMilestones.flatMap((m) => m.stages.flatMap((s) => s.tasks)).filter((t) => t.repeat && t.key).map((t) => t.key))
  const waitedFor = Boolean(task.key) && allMilestones.some((m) => m.stages.some((s) => s.tasks.some((t) => t.dependsOn.includes(task.key))))
  const options = taskOptions(allMilestones, task.id).filter((o) => !task.dependsOn.includes(o.key) && !repeatingKeys.has(o.key))
  const labelOf = (key) => taskOptions(allMilestones, task.id).find((o) => o.key === key)?.label || key
  const typeKnown = taskTypes.some((t) => t.code === task.type)
  return (
    <div className="plan-task-form">
      <div className="row-actions" style={{ justifyContent: 'space-between', marginBottom: 8 }}>
        <strong>Task</strong>
        <div className="row-actions">
          <button type="button" className="btn danger-outline small-btn" onClick={remove}>Remove task</button>
          <button type="button" className="btn secondary small-btn" onClick={close}>Done</button>
        </div>
      </div>
      <div className="grid-2">
        <div className="field">
          <label htmlFor={`${task.id}-title`}>Title *</label>
          <input id={`${task.id}-title`} maxLength={255} value={task.title} onChange={(e) => set({ title: e.target.value })} />
        </div>
        <div className="field">
          <label htmlFor={`${task.id}-stage`}>Stage</label>
          <select id={`${task.id}-stage`} value={stageOf?.id || ''} onChange={(e) => moveTo(e.target.value)}>
            {milestone.stages.map((s) => <option key={s.id} value={s.id}>{s.name || 'Unnamed stage'}</option>)}
          </select>
        </div>
      </div>
      <div className="plan-fields">
        <div className="field">
          <label htmlFor={`${task.id}-type`}>Type</label>
          <select id={`${task.id}-type`} value={task.type} onChange={(e) => set({ type: e.target.value })}>
            {!typeKnown && <option value={task.type}>{task.type}</option>}
            {taskTypes.map((t) => <option key={t.code} value={t.code}>{t.name}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor={`${task.id}-priority`}>Priority</label>
          <select id={`${task.id}-priority`} value={task.priority} onChange={(e) => set({ priority: e.target.value })}>
            {Object.entries(TASK_PRIORITY_LABELS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
        {!task.repeat && (
          <>
            <div className="field">
              <label htmlFor={`${task.id}-start`}>Starts (day of milestone)</label>
              <input id={`${task.id}-start`} inputMode="numeric" value={task.start} onChange={(e) => set({ start: e.target.value })} />
            </div>
            <div className="field">
              <label htmlFor={`${task.id}-days`}>Takes (days)</label>
              <input id={`${task.id}-days`} inputMode="numeric" value={task.days} onChange={(e) => set({ days: e.target.value })} />
            </div>
          </>
        )}
        <div className="field">
          <label htmlFor={`${task.id}-hours`}>Estimate (hours)</label>
          <input id={`${task.id}-hours`} inputMode="decimal" value={task.hours} onChange={(e) => set({ hours: e.target.value })} />
        </div>
      </div>
      <div className="grid-2">
        <div className="field">
          <label htmlFor={`${task.id}-rule`}>Who does it</label>
          <select id={`${task.id}-rule`} value={task.rule} onChange={(e) => set({ rule: e.target.value })}>
            {Object.entries(ASSIGNEE_RULES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          {task.rule === 'person' && (
            <select aria-label="Person" style={{ marginTop: 6 }} value={task.person} onChange={(e) => set({ person: e.target.value })}>
              <option value="">— Choose someone —</option>
              {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          )}
          <div className="hint">The team head confirms or changes it when setting a project up.</div>
        </div>
        <div className="field">
          <label htmlFor={`${task.id}-reviewer`}>Reviewer</label>
          <select id={`${task.id}-reviewer`} value={task.reviewer} onChange={(e) => set({ reviewer: e.target.value })}>
            <option value="">— None —</option>
            {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
      </div>
      <TemplateTaskRepeat
        key={task.id}
        orgId={orgId}
        idPrefix={`${task.id}-repeat`}
        value={task.repeat}
        milestoneOngoing={Boolean(milestone.ongoing)}
        onChange={(repeat) => set({ repeat })}
        disabledReason={task.dependsOn.length > 0 ? 'A task that waits for others can’t repeat.' : waitedFor ? 'Another task waits for this one, so it can’t repeat.' : ''}
      />
      {!task.repeat && (
      <div className="field">
        <label htmlFor={`${task.id}-after`}>Waits for</label>
        {task.dependsOn.length > 0 && (
          <div className="chips">
            {task.dependsOn.map((key) => (
              <button type="button" key={key} className="chip subtle" onClick={() => set({ dependsOn: task.dependsOn.filter((k) => k !== key) })} aria-label={`Stop waiting for ${labelOf(key)}`}>
                {labelOf(key)} ×
              </button>
            ))}
          </div>
        )}
        <select id={`${task.id}-after`} value="" onChange={(e) => e.target.value && set({ dependsOn: [...task.dependsOn, e.target.value] })}>
          <option value="">— Add a task it waits for —</option>
          {options.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
        </select>
      </div>
      )}
      <div className="grid-2">
        <div className="field">
          <label htmlFor={`${task.id}-description`}>Description</label>
          <textarea id={`${task.id}-description`} rows={3} value={task.description} onChange={(e) => set({ description: e.target.value })} />
        </div>
        <div className="field">
          <label htmlFor={`${task.id}-checklist`}>Checklist (one item a line)</label>
          <textarea id={`${task.id}-checklist`} rows={3} value={task.checklist} onChange={(e) => set({ checklist: e.target.value })} />
          {saved.length > 0 && (
            <select aria-label="Bring in a saved checklist" value="" onChange={(e) => e.target.value && bringIn(e.target.value)} style={{ marginTop: 6 }}>
              <option value="">— Bring in a saved checklist —</option>
              {saved.map((c) => <option key={c.id} value={c.id}>{c.title_template} ({c.checklist.length} steps)</option>)}
            </select>
          )}
        </div>
      </div>
    </div>
  )
}
