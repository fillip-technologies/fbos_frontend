import { useState } from 'react'
import { Link } from 'react-router-dom'
import '@/features/delivery/task-flow.css'
import { tasksApi } from '@/features/delivery/api.js'
import { goesForReview, useReviewRules } from '@/features/delivery/useTaskReviewers.js'
import { reviewOf } from '@/features/delivery/reviewTasks.js'
import { buildAssigneeFields, defaultAssigneeConfig, isAssigneeConfigValid } from '@/features/delivery/assigneeRules.js'
import AssigneeRolePicker from '@/features/delivery/components/AssigneeRolePicker.jsx'
import SlaBadge from '@/features/delivery/components/SlaBadge.jsx'
import { ReasonForm, ReviewForm, SubmitForm } from '@/features/delivery/components/TaskForms.jsx'
import useAssignablePeople from '@/features/delivery/useAssignablePeople.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useHoldLive } from '@/shared/api/liveHold.js'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'

const FINISHED = ['done', 'cancelled']

// The steps open to the signed-in user from the task's status. The backend decides in the
// end; this only offers what it would allow (the assignee starts and submits, anyone may take
// an unassigned task from the queue, the reviewer or a reviewer by permission reviews, task
// managers assign and cancel). `taskType` and `fields` come from the task's type. A task whose
// type follows a workflow (`governing_workflow`) moves by that workflow's steps instead of
// start, submit and review.
export default function TaskActions({ orgId, task, setTask, names, taskType, fields }) {
  const { user: me } = useAuth()
  const [form, setForm] = useState(null) // 'assign' | 'block' | 'hold' | 'cancel' | 'review' | 'submit'
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const isAssignee = task.assignee?.id === me?.id
  const canManage = hasAccess(me, ACCESS.manageTasks)
  const worksOn = isAssignee || canManage
  // The named checker reviews; so may someone holding the review permission, but never the person
  // who did the work (they do not check their own task).
  // With review rules on, not even a named reviewer who is also the assignee (delivery refuses it).
  const reviewRules = useReviewRules(orgId)
  const mayReview = (task.reviewer?.id === me?.id && !(reviewRules && isAssignee)) || (hasAccess(me, ACCESS.reviewTasks) && !isAssignee)
  const forReview = goesForReview(task, taskType, reviewRules)
  const open = !FINISHED.includes(task.status)
  const hasSla = Boolean(task.sla)
  const governed = task.governing_workflow
  // A review task is done by reviewing the task it checks: no start, hand-in or blocking of its own.
  const review = reviewOf(task)

  const openForm = (name) => {
    setError(null)
    setForm(name)
  }

  async function run(call, { refetch = false } = {}) {
    setError(null)
    setBusy(true)
    try {
      const result = await call()
      setTask(refetch ? await tasksApi.get(orgId, task.id) : result)
      setForm(null)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  const buttons = [
    review && open && (
      <Link key="open-review" className="btn" to={`/tasks/${review.id}`}>
        Open {review.code || 'the task'} to review
      </Link>
    ),
    !task.assignee && ['draft', 'open'].includes(task.status) && (
      <button key="claim" className="btn" disabled={busy} onClick={() => run(() => tasksApi.claim(orgId, task))}>Take it</button>
    ),
    // Work sent back goes straight back in with Resubmit; "Start work" there only confused people.
    !review && !governed && isAssignee && task.status === 'assigned' && (
      <button key="start" className="btn" disabled={busy} onClick={() => run(() => tasksApi.start(orgId, task))}>Start work</button>
    ),
    !review && !governed && isAssignee && ['in_progress', 'rework'].includes(task.status) && (
      <button key="submit" className="btn" onClick={() => openForm('submit')}>
        {task.status === 'rework'
          ? 'Resubmit for review'
          : forReview === true ? 'Submit for review' : forReview === null ? 'Hand in' : taskType?.outcomes?.length ? 'Log outcome' : 'Complete'}
      </button>
    ),
    !governed && mayReview && ['submitted', 'in_review'].includes(task.status) && (
      <button key="review" className="btn" onClick={() => openForm('review')}>Review: pass or send back</button>
    ),
    task.status === 'on_hold' && (worksOn || task.attributes?.held_by === me?.id) && (
      <button key="resume" className="btn" disabled={busy} onClick={() => run(() => tasksApi.resume(orgId, task))}>Resume</button>
    ),
    worksOn && task.status === 'blocked' && (
      <button key="unblock" className="btn" disabled={busy} onClick={() => run(() => tasksApi.unblock(orgId, task))}>Unblock</button>
    ),
    canManage && open && (
      <button key={task.assignee ? 'assign' : 'assign-first'} className={task.assignee ? 'btn secondary small-btn' : 'btn'} onClick={() => openForm('assign')}>{task.assignee ? 'Give to someone else' : 'Assign to someone'}</button>
    ),
    !review && worksOn && open && !['blocked', 'submitted', 'in_review'].includes(task.status) && (
      <button key="block" className="btn secondary small-btn" onClick={() => openForm('block')}>Stuck? Mark blocked</button>
    ),
    !review && open && task.status !== 'on_hold' && (
      <button key="hold" className="btn secondary small-btn" onClick={() => openForm('hold')}>Put on hold</button>
    ),
    canManage && open && (
      <button key="cancel" className="btn danger-outline small-btn" onClick={() => openForm('cancel')}>Cancel this task</button>
    ),
  ].filter(Boolean)
  // The next step comes first; giving it to someone else, marking it stuck and cancelling sit below.
  const SIDE = ['assign', 'block', 'hold', 'cancel']
  const mainButtons = buttons.filter((b) => !SIDE.includes(b.key))
  const sideButtons = buttons.filter((b) => SIDE.includes(b.key))

  if (buttons.length === 0 && !error && !governed) return null
  const close = () => setForm(null)
  return (
    <div className="panel">
      {!form && <ErrorBanner error={error} />}
      {governed && (
        <WorkflowSteps
          orgId={orgId}
          task={task}
          names={names}
          busy={busy}
          // The steps are read per task version, so they reload once the step is taken.
          onStep={(code, note) => run(() => tasksApi.takeStep(orgId, task, code, note))}
        />
      )}
      {!review && !governed && isAssignee && task.status === 'rework' && !form && (
        <div className="alert info" style={{ marginTop: 0 }}>
          When you have fixed what was asked, press <strong>Resubmit for review</strong>: it goes back to{' '}
          {task.reviewer?.name || 'the reviewer'} to check again. Adding files or comments alone does not send it.
        </div>
      )}
      {mainButtons.length > 0 && <div className="ta-primary">{mainButtons}</div>}
      {sideButtons.length > 0 && (
        <div className="ta-other">
          {mainButtons.length > 0 && <span className="ta-other-label">Other:</span>}
          {sideButtons}
        </div>
      )}
      {form === 'assign' && (
        <AssignForm orgId={orgId} task={task} names={names} busy={busy} error={error} onCancel={close} onSubmit={(body) => run(() => tasksApi.assign(orgId, task, body))} />
      )}
      {form === 'block' && (
        <ReasonForm
          label="What is it waiting for? *"
          action="Mark blocked"
          withSlaPause={hasSla}
          busy={busy}
          error={error}
          onCancel={close}
          onSubmit={(body) => run(() => tasksApi.block(orgId, task, body))}
        />
      )}
      {form === 'hold' && (
        <ReasonForm
          label="Why is it on hold? *"
          action="Put on hold"
          busy={busy}
          error={error}
          onCancel={close}
          onSubmit={(body) => run(() => tasksApi.hold(orgId, task, { reason: body.reason }))}
        />
      )}
      {form === 'cancel' && (
        <ReasonForm
          label="Why cancel it? *"
          action="Cancel task"
          busy={busy}
          error={error}
          onCancel={close}
          onSubmit={(body) => run(() => tasksApi.cancel(orgId, task, body))}
        />
      )}
      {form === 'submit' && (
        <SubmitForm
          orgId={orgId}
          task={task}
          taskType={taskType}
          fields={fields}
          busy={busy}
          error={error}
          onCancel={close}
          onSubmit={(body) => run(() => tasksApi.submit(orgId, task, body))}
        />
      )}
      {form === 'review' && (
        <ReviewForm
          orgId={orgId}
          task={task}
          taskType={taskType}
          names={names}
          busy={busy}
          error={error}
          onCancel={close}
          // The review answers with the review, not the task: fetch the task again.
          onSubmit={(body) => run(() => tasksApi.review(orgId, task.id, body), { refetch: true })}
        />
      )}
    </div>
  )
}

// Where the task is in its workflow, and the steps on from there: the ones you may take as
// buttons, the others with why not (the backend checks again when one is taken).
// Steps that send the work back. Only for how a button looks and what it asks for (a note);
// who may take a step is decided by the delivery service.
// Legacy regex fallback only when an older server answer omits `sends_back`.
const SENDS_BACK = /back|change|reject|fail|not |still|rework|revise|wants|missing|needs/i
const isSendBackStep = (s) => (typeof s.sends_back === 'boolean' ? s.sends_back : SENDS_BACK.test(s.name))

function WorkflowSteps({ orgId, task, names, busy, onStep }) {
  const { user: me } = useAuth()
  const governed = task.governing_workflow
  const [note, setNote] = useState('')
  const inReview = governed.stage.status_category === 'in_review'
  const { data: steps, error } = useQuery(
    ['task', orgId, task.id, 'steps', task.version],
    ({ signal }) => tasksApi.steps(orgId, task.id, { signal }),
    { enabled: Boolean(orgId) }
  )
  const allowed = (steps ?? []).filter((s) => s.allowed)
  const blocked = (steps ?? []).filter((s) => !s.allowed)
  const isAssignee = task.assignee?.id === me?.id
  const forward = allowed.filter((s) => !isSendBackStep(s))
  const back = allowed.filter(isSendBackStep)
  const noteReady = note.trim().length > 0

  // A review stage: say plainly whose turn it is and what the two answers mean.
  if (inReview) {
    const myTurn = allowed.length > 0
    return (
      <div style={{ marginBottom: 12 }}>
        <ErrorBanner error={error} />
        <div className={`alert ${myTurn ? 'info' : ''}`} style={{ margin: 0 }}>
          <strong>
            {myTurn
              ? 'This is waiting for your check'
              : isAssignee
                ? 'You handed this in. It is waiting for a check'
                : 'Waiting for someone to check it'}
          </strong>
          <div className="small" style={{ marginTop: 4 }}>
            Step: {governed.stage.name}
            {governed.waiting_approval && ' · waiting for a step’s approval'}
            {governed.stage.sla && <> · <SlaBadge task={{ sla: governed.stage.sla }} /></>}
          </div>
          {governed.stage.checker && <div className="small" style={{ marginTop: 4 }}>Checked by {checkerText(governed.stage.checker, names)}.</div>}
          {myTurn ? (
            <div className="small" style={{ marginTop: 4 }}>
              Look at the work. If it is right, press <strong>{forward[0]?.name ?? 'the green button'}</strong>. If something must be fixed,
              write what to fix and press <strong>{back[0]?.name ?? 'the red button'}</strong>; it goes back to {task.assignee?.name ?? 'the person who did it'}.
            </div>
          ) : (
            <div className="small muted" style={{ marginTop: 4 }}>
              {isAssignee ? 'Nothing for you to do now. You will be told if something must be fixed.' : 'Only the person who checks this can answer.'}
              {/* Delivery says why not, e.g. that you did work on it (review rules), or who the stage's checker is. */}
              {!isAssignee && blocked[0]?.blocked_reasons?.[0] && <div>{blocked[0].blocked_reasons[0]}</div>}
            </div>
          )}
        </div>
        {myTurn && (
          <>
            {back.length > 0 && (
              <div className="field" style={{ margin: '10px 0 0' }}>
                <label htmlFor="step_note">What needs fixing <span className="muted">(needed to send it back)</span></label>
                <input id="step_note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="For example: add the canonical tag findings" />
              </div>
            )}
            <div className="row-actions" style={{ flexWrap: 'wrap', marginTop: 10 }}>
              {forward.map((s) => (
                <button key={s.code} className="btn" style={{ background: 'var(--green-fg)', borderColor: 'var(--green-fg)' }} disabled={busy} aria-busy={busy} onClick={() => onStep(s.code, '')}>
                  ✓ {s.name}{s.requires_approval ? ' (needs approval)' : ''}
                </button>
              ))}
              {back.map((s) => (
                <button key={s.code} className="btn danger" disabled={busy || !noteReady} aria-busy={busy} title={noteReady ? undefined : 'Write what needs fixing first'} onClick={() => onStep(s.code, note.trim())}>
                  ↩ {s.name}
                </button>
              ))}
            </div>
            {back.length > 0 && !noteReady && <div className="hint">To send it back, first write what needs fixing.</div>}
          </>
        )}
      </div>
    )
  }

  return (
    <div style={{ marginBottom: 12 }}>
      <div className="small">
        Workflow step: <strong>{governed.stage.name}</strong>
        {governed.waiting_approval && <span className="muted"> · waiting for a step’s approval</span>}
        {governed.stage.sla && <> · <SlaBadge task={{ sla: governed.stage.sla }} /></>}
      </div>
      {governed.stage.checker && <div className="muted small">Checked by {checkerText(governed.stage.checker, names)}.</div>}
      <ErrorBanner error={error} />
      {back.length > 0 && (
        <div className="field" style={{ margin: '10px 0 0' }}>
          <label htmlFor="step_note">Why send it back? <span className="muted">(needed for backward steps)</span></label>
          <input id="step_note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Explain what needs fixing or changing" />
        </div>
      )}
      {allowed.length > 0 && (
        <div className="row-actions" style={{ flexWrap: 'wrap', marginTop: 8 }}>
          {forward.map((s) => (
            <button key={s.code} className="btn" disabled={busy} aria-busy={busy} onClick={() => onStep(s.code, '')}>
              {s.name}{s.requires_approval ? ' (needs approval)' : ''}
            </button>
          ))}
          {back.map((s) => (
            <button key={s.code} className="btn danger" disabled={busy || !noteReady} aria-busy={busy} title={noteReady ? undefined : 'Write a note first'} onClick={() => onStep(s.code, note.trim())}>
              ↩ {s.name}
            </button>
          ))}
        </div>
      )}
      {blocked.length > 0 && (
        <ul className="muted small" style={{ margin: '8px 0 0', paddingLeft: 18 }}>
          {blocked.map((s) => (
            <li key={s.code}>{s.name}: {s.blocked_reasons.join('; ')}</li>
          ))}
        </ul>
      )}
    </div>
  )
}

// Who checks a review stage, in words: its named checker, and/or the reviewers of a team.
function checkerText(checker, names) {
  const person = checker.user ? names.personName(checker.user) : null
  const team = checker.unit ? `the reviewers of ${names.unitName(checker.unit)}` : null
  return [person, team].filter(Boolean).join(' or ') || 'the stage’s checker'
}

function AssignForm({ orgId, task, names, busy, error, onCancel, onSubmit }) {
  useHoldLive()
  const { user: me } = useAuth()
  const [assigneeCfg, setAssigneeCfg] = useState(() =>
    defaultAssigneeConfig({
      personId: task.assignee?.id || '',
      rule: task.assignee_rule || null,
      owningUnitId: task.owning_unit?.id || '',
    })
  )
  const [reviewer, setReviewer] = useState(task.reviewer?.id || '')
  const [note, setNote] = useState('')
  // Reviewers may be anyone; the assignee is someone the task's team may give its work to (or a role/place).
  const people = names.people || [me].filter(Boolean)
  const assignable = useAssignablePeople(orgId, task.owning_unit?.id)
  const hasAssigneeChoice =
    assigneeCfg.mode === 'role'
      ? isAssigneeConfigValid(assigneeCfg, task.owning_unit?.id)
      : Boolean(assigneeCfg.personId)
  return (
    <form
      style={{ marginTop: 14 }}
      onSubmit={(e) => {
        e.preventDefault()
        if (!hasAssigneeChoice) return
        const targetFields = buildAssigneeFields(assigneeCfg, { fallbackUnitId: task.owning_unit?.id || '' })
        onSubmit({
          ...targetFields,
          ...(reviewer ? { reviewer_user_id: reviewer } : {}),
          ...(note.trim() ? { note: note.trim() } : {}),
        })
      }}
    >
      <ErrorBanner error={error} />
      <div className="grid-3">
        <AssigneeRolePicker
          orgId={orgId}
          owningUnitId={task.owning_unit?.id || ''}
          names={names}
          assignablePeople={assignable.people}
          assignableMeta={{ teamOnly: assignable.teamOnly, error: assignable.error }}
          me={me}
          value={assigneeCfg}
          onChange={setAssigneeCfg}
          emptyPersonLabel="— Choose —"
          label="Assign to *"
          idPrefix={`assign_${task.id}`}
        />
        <div className="field">
          <label htmlFor="review_by">Reviewer</label>
          <select id="review_by" value={reviewer} onChange={(e) => setReviewer(e.target.value)}>
            <option value="">— Keep as is —</option>
            {people.map((u) => (
              <option key={u.id} value={u.id}>{u.name}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="assign_note">Why</label>
          <input id="assign_note" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Optional" />
        </div>
      </div>
      <div className="row-actions">
        <button className="btn" type="submit" disabled={busy || !hasAssigneeChoice} aria-busy={busy}>Assign</button>
        <button className="btn secondary" type="button" onClick={onCancel}>Close</button>
      </div>
    </form>
  )
}
