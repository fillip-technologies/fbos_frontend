import { useCallback, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { recurringApi, tasksApi, workflowsApi } from '@/features/delivery/api.js'
import { describeAssigneeRule } from '@/features/delivery/assigneeRules.js'
import RepeatPicker from '@/features/delivery/components/RepeatPicker.jsx'
import { buildRepeatPayload, defaultRepeatConfig } from '@/features/delivery/repeatRules.js'
import SlaBadge from '@/features/delivery/components/SlaBadge.jsx'
import TaskFlow from '@/features/delivery/components/TaskFlow.jsx'
import TaskActions from '@/features/delivery/components/TaskActions.jsx'
import ReviewTasksPanel from '@/features/delivery/components/ReviewTasksPanel.jsx'
import { reviewOf, reviewOutcomeText } from '@/features/delivery/reviewTasks.js'
import TaskAttributes from '@/features/delivery/components/TaskAttributes.jsx'
import TaskChecklist from '@/features/delivery/components/TaskChecklist.jsx'
import HandOver from '@/features/delivery/components/HandOver.jsx'
import { PLAYBOOK_LABEL } from '@/features/delivery/playbooks.js'
import { projectTasksPath } from '@/features/delivery/projectTasks.js'
import TaskComments from '@/features/delivery/components/TaskComments.jsx'
import TaskDependencies from '@/features/delivery/components/TaskDependencies.jsx'
import TaskHistory, { ReviewFeedback } from '@/features/delivery/components/TaskHistory.jsx'
import TaskTime from '@/features/delivery/components/TaskTime.jsx'
import WorkflowPanel from '@/features/delivery/components/WorkflowPanel.jsx'
import TaskSopLinks from '@/features/policies/components/TaskSopLinks.jsx'
import DocumentPanel from '@/features/documents/components/DocumentPanel.jsx'
import { DOCUMENT_SUBJECTS } from '@/features/documents/api.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { disciplineLabel } from '@/features/delivery/taskFields.js'
import useDeliveryNames from '@/features/delivery/useDeliveryNames.js'
import useTaskTypes, { useEffectiveTaskFields } from '@/features/delivery/useTaskTypes.js'
import {
  SUBJECT_TYPES,
  TASK_PRIORITY_LABELS,
  TASK_STATUS_LABELS,
  formatDay,
  formatMinutes,
  isOverdue,
  subjectLabel,
  subjectPath,
} from '@/features/delivery/utils.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import DeleteRecordDialog from '@/shared/components/DeleteRecordDialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import MoreMenu from '@/shared/components/MoreMenu.jsx'
import { DetailSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'

function Detail({ label, children }) {
  return (
    <div>
      <div className="detail-label">{label}</div>
      <div className="detail-value">{children || <span className="muted">—</span>}</div>
    </div>
  )
}

export default function TaskDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { orgId } = useActiveOrg()
  const { user: me } = useAuth()
  const names = useDeliveryNames(orgId)
  const { data: task, error, loading, reload, setData } = useQuery(
    ['task', orgId, id],
    ({ signal }) => tasksApi.get(orgId, id, { signal }),
    { enabled: Boolean(orgId) }
  )
  const [makeRepeatOpen, setMakeRepeatOpen] = useState(false)
  const [repeatCfg, setRepeatCfg] = useState(() => defaultRepeatConfig())
  const [repeatBusy, setRepeatBusy] = useState(false)
  const [repeatErr, setRepeatErr] = useState(null)
  const [deleteOpen, setDeleteOpen] = useState(false)
  const loadDeleteImpact = useCallback(({ signal }) => tasksApi.deletionImpact(orgId, id, { signal }), [orgId, id])
  const { typeOf } = useTaskTypes(orgId)
  const taskType = task ? typeOf(task.task_type) : null
  const fields = useEffectiveTaskFields(orgId, task, taskType)
  const workflowCode = task?.governing_workflow?.definition_code || taskType?.workflow?.code || null
  const { data: workflowDefs } = useQuery(
    ['workflow-definitions', orgId, 'task.task'],
    ({ signal }) => workflowsApi.definitions(orgId, { subject_type: 'task.task' }, { signal }),
    { enabled: Boolean(orgId && workflowCode && hasAccess(me, ACCESS.workflows) && hasAccess(me, ACCESS.policies)) },
  )
  const workflowDefinitionId = workflowCode
    ? (workflowDefs ?? []).find((d) => d.code === workflowCode)?.id || null
    : null

  // A changed task: shown at once; lists, its project's counts and its history refetch.
  const setTask = (saved) => {
    setData(saved)
    invalidate(['tasks', orgId])
    invalidate(['task', orgId, id, 'history'])
    invalidate(['task', orgId, id, 'assignments'])
    invalidate(['workflow-instances', orgId])
    invalidate(['workflow-instance', orgId])
    if (saved.work_unit_id) invalidate(['project', orgId, saved.work_unit_id])
  }

  if (loading) return <DetailSkeleton />
  if (!task)
    return (
      <div>
        <ErrorBanner error={error} onRetry={reload} />
        <button className="btn secondary" onClick={() => navigate('/tasks')}>← Back</button>
      </div>
    )

  const props = { orgId, task, setTask, reload, names, taskType, fields }
  const isAcceptJobTask = task.attributes?.automatic_event === 'people.job_description.accept'
  const aboutPath = isAcceptJobTask ? '/people/my-job' : subjectPath(task.subject)
  const review = reviewOf(task)
  const projectPath = projectTasksPath(task.work_unit_id)
  const points = task.task_type.estimation_unit === 'points' ? task.attributes?.story_points : null
  const canMakeRepeat =
    !task.recurring_rule_id &&
    task.status !== 'cancelled' &&
    (hasAccess(me, ACCESS.manageTasks) || (!task.owning_unit && task.created_by?.id === me?.id))

  async function submitMakeRepeat(e) {
    e.preventDefault()
    setRepeatBusy(true)
    setRepeatErr(null)
    try {
      const sched = buildRepeatPayload(repeatCfg)
      const rule = await recurringApi.create(orgId, {
        blueprint: {
          title: task.title,
          task_type_code: task.task_type.code,
          priority: task.priority,
          checklist: (task.checklist || []).map((c) => ({ text: c.text, mandatory: c.mandatory !== false })),
          labels: task.labels || [],
          ...(task.description ? { description: task.description } : {}),
          ...(task.attributes && Object.keys(task.attributes).length ? { attributes: task.attributes } : {}),
          ...(task.estimate_minutes ? { estimate_minutes: task.estimate_minutes } : {}),
        },
        ...(task.subject ? { subject: task.subject } : {}),
        ...(task.owning_unit?.id ? { owning_unit_id: task.owning_unit.id } : {}),
        ...(task.assignee_rule ? { assignee_rule: task.assignee_rule } : task.assignee?.id ? { assignee_user_id: task.assignee.id } : {}),
        ...(task.reviewer?.id ? { reviewer_user_id: task.reviewer.id } : {}),
        rrule: sched.rrule,
        rdates: sched.rdates,
        timezone: sched.timezone,
        starts_at: sched.starts_at,
        ...(sched.ends_at ? { ends_at: sched.ends_at } : {}),
        on_non_working_day: sched.on_non_working_day,
        mode: sched.mode,
        skip_short_months: sched.skip_short_months,
        ...(sched.due_in_days != null ? { due_in_days: sched.due_in_days } : {}),
      })
      invalidate(['recurring-rules', orgId])
      navigate(`/tasks?view=repeating&rule=${rule.id}`)
    } catch (err) {
      setRepeatErr(err)
    } finally {
      setRepeatBusy(false)
    }
  }
  return (
    <div>
      <div className="page-head">
        <div>
          <h1>
            {task.title} <StatusBadge status={task.status} label={TASK_STATUS_LABELS[task.status]} />{' '}
            <StatusBadge status={task.priority} label={TASK_PRIORITY_LABELS[task.priority]} />
          </h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            <span className={`discipline-dot ${task.task_type.discipline}`} /> <span className="mono">{task.code}</span> · {task.task_type.name}
            {' '}({disciplineLabel(task.task_type.discipline)})
            {task.template && <> · from the <strong>{task.template.title}</strong> checklist</>}
            {projectPath && (
              <>
                {' · '}
                <Link to={projectPath}>Open project</Link>
              </>
            )}
            {(isAcceptJobTask || (task.subject && task.subject.type !== SUBJECT_TYPES.project)) && (
              <>
                {' · '}
                {aboutPath
                  ? <Link to={aboutPath}>{isAcceptJobTask ? 'My job' : `Open ${subjectLabel(task.subject).toLowerCase()}`}</Link>
                  : subjectLabel(task.subject)}
              </>
            )}
            {(task.recurring_summary || task.recurring_rule_id) && (
              <>
                {' · '}
                <span>
                  Repeats: <strong>{task.recurring_summary || 'Scheduled'}</strong>
                  {task.recurring_rule_id && (
                    <>
                      {' · '}
                      <Link to={`/tasks?view=repeating&rule=${task.recurring_rule_id}`}>see series</Link>
                    </>
                  )}
                </span>
              </>
            )}
          </p>
          {(task.sla || task.response_sla) && (
            <div className="row-actions" style={{ marginTop: 8, flexWrap: 'wrap' }}>
              {task.response_sla && <SlaBadge task={{ response_sla: task.response_sla }} />}
              {task.sla && <SlaBadge task={{ sla: task.sla }} />}
            </div>
          )}
        </div>
        <div className="row-actions">
          {canMakeRepeat && (
            <button type="button" className="btn secondary" onClick={() => setMakeRepeatOpen((v) => !v)}>
              {makeRepeatOpen ? 'Close repeat' : 'Make this repeat'}
            </button>
          )}
          {hasAccess(me, ACCESS.deleteRecords) && (
            <MoreMenu>
              <button type="button" className="more-menu-item danger" onClick={() => setDeleteOpen(true)}>
                Delete task…
              </button>
            </MoreMenu>
          )}
          <button className="btn secondary" onClick={() => navigate(-1)}>← Back</button>
        </div>
      </div>

      {makeRepeatOpen && (
        <form className="panel" onSubmit={submitMakeRepeat} style={{ marginBottom: 14 }}>
          <h3 style={{ marginTop: 0 }}>Repeat this task</h3>
          <ErrorBanner error={repeatErr} />
          <RepeatPicker
            orgId={orgId}
            owningUnitId={task.owning_unit?.id || null}
            value={repeatCfg}
            onChange={setRepeatCfg}
            includeDueInDays
            idPrefix="td_rep"
          />
          <div className="row-actions" style={{ marginTop: 10 }}>
            <button type="submit" className="btn" disabled={repeatBusy} aria-busy={repeatBusy}>Save repeating schedule</button>
            <button type="button" className="btn secondary" disabled={repeatBusy} onClick={() => setMakeRepeatOpen(false)}>Cancel</button>
          </div>
        </form>
      )}

      {review && (
        <div className="alert info" style={{ marginBottom: 14 }}>
          {['done', 'cancelled'].includes(task.status)
            ? <>Review of <Link to={`/tasks/${review.id}`}>{review.code || 'the task'}</Link>: {reviewOutcomeText(task) || TASK_STATUS_LABELS[task.status]}.</>
            : <>Your review of <Link to={`/tasks/${review.id}`}>{review.code || 'the task'}</Link>. Pass it or send it back there: this task closes by itself when you do.</>}
        </div>
      )}
      <TaskFlow orgId={orgId} task={task} taskType={taskType} names={names} />
      <ReviewFeedback orgId={orgId} task={task} names={names} />
      <TaskActions {...props} />
      <ReviewTasksPanel orgId={orgId} task={task} names={names} />

      {/* The steps to tick come first, right under what to do next: whoever is given the task sees
          what is expected without being told where to look. */}
      <TaskSopLinks orgId={orgId} taskTypeId={task.task_type.id} workflowDefinitionId={workflowDefinitionId} />
      <TaskChecklist {...props} />

      <div className="panel">
        <div className="details-grid">
          <Detail label="Given to">
            {task.assignee ? names.personName(task.assignee) : 'Nobody yet'}
            {task.assignee_rule && (
              <span className="badge" style={{ marginLeft: 8 }}>
                {describeAssigneeRule(task.assignee_rule, { unitName: (id) => names.unitName({ id }) })}
              </span>
            )}
          </Detail>
          <Detail label="Checked by">{task.reviewer && names.personName(task.reviewer)}</Detail>
          <Detail label="Team">{names.unitName(task.owning_unit)}</Detail>
          {task.origin_unit && task.origin_unit.id !== task.owning_unit?.id && (
            <Detail label="Came from">{names.unitName(task.origin_unit)}</Detail>
          )}
          {task.requested_by && <Detail label="Asked by">{names.personName(task.requested_by)}</Detail>}
          {task.parent_task_id && <Detail label="Part of"><Link to={`/tasks/${task.parent_task_id}`}>Open the task it belongs to</Link></Detail>}
          <Detail label="Due">
            {task.due_at
              ? <span style={isOverdue(task) ? { color: 'var(--danger)', fontWeight: 600 } : undefined}>{formatDay(task.due_at)}{isOverdue(task) ? ' · late' : ''}</span>
              : <span className="muted">No due day set</span>}
          </Detail>
          <Detail label="Time">
            {`${formatMinutes(task.logged_minutes)} logged${task.estimate_minutes ? ` of ${formatMinutes(task.estimate_minutes)}` : ''}`}
          </Detail>
          {points && <Detail label="Story points">{String(points)}</Detail>}
          <Detail label="Created by">{task.created_by && names.personName(task.created_by)}</Detail>
          <Detail label="Tags">{task.labels.length > 0 && task.labels.join(', ')}</Detail>
          {task.review_round > 0 && (
            <Detail label="Sent back">
              {`${task.review_round} time${task.review_round === 1 ? '' : 's'}`}
              {taskType?.review_rounds_included && task.review_round >= taskType.review_rounds_included && (
                <span style={{ color: 'var(--danger)' }}> · past the {taskType.review_rounds_included} included rounds</span>
              )}
            </Detail>
          )}
        </div>
        {task.description && <p style={{ marginBottom: 0, whiteSpace: 'pre-wrap' }}>{task.description}</p>}
        {task.status === 'on_hold' && (
          <div className="alert warn" style={{ margin: '12px 0 0' }}>
            On hold{task.attributes.hold_reason ? `: ${task.attributes.hold_reason}` : ''}
            {task.attributes.held_at ? ` (since ${new Date(task.attributes.held_at).toLocaleString()})` : ''}
          </div>
        )}
        {task.status === 'blocked' && task.attributes.blocked_reason && (
          <div className="alert warn" style={{ margin: '12px 0 0' }}>Blocked: {task.attributes.blocked_reason}</div>
        )}
      </div>

      {/* The task's own boxes, time and talk. */}
      <TaskAttributes {...props} />
      <TaskTime {...props} />
      {/* Files on the task; a workflow stage may need one of a category attached before it moves on. */}
      {hasAccess(me, ACCESS.documents) && (
        <DocumentPanel
          orgId={orgId}
          subjectType={DOCUMENT_SUBJECTS.task}
          subjectId={task.id}
          canAttach={hasAccess(me, ACCESS.uploadDocuments) && !['done', 'cancelled'].includes(task.status)}
          title="Files"
          emptyText="No files attached to this task yet."
          onUploaded={() => invalidate(['task', orgId, task.id, 'steps'])}
        />
      )}
      <TaskComments {...props} />
      <TaskHistory {...props} />

      {/* Rarer setup actions, folded away so they do not crowd the work. */}
      <details className="td-more">
        <summary>More: hand over to another team, workflow controls, what it waits for</summary>
        {hasAccess(me, ACCESS.requestWork) && !['done', 'cancelled'].includes(task.status) && (
          <p className="small" style={{ margin: '8px 0' }}>
            <Link to={`/requests/new?parent=${task.id}`}>Ask another team for part of this</Link>
            <span className="muted"> · their task is linked to this one.</span>
          </p>
        )}
        {/* A service checklist is its own list of steps: no workflow to start on top of it. */}
        {!task.labels.includes(PLAYBOOK_LABEL) && <WorkflowPanel orgId={orgId} subject={{ type: SUBJECT_TYPES.task, id: task.id }} />}
        <HandOver
          orgId={orgId}
          subject={{ type: SUBJECT_TYPES.task, id: task.id }}
          fromUnit={task.owning_unit}
          names={names}
          finished={['done', 'cancelled'].includes(task.status)}
        />
        <TaskDependencies {...props} />
      </details>

      {deleteOpen && (
        <DeleteRecordDialog
          title="Delete task"
          fallbackName={task.title}
          loadImpact={loadDeleteImpact}
          onDelete={() => tasksApi.remove(orgId, task.id)}
          onDeleted={() => {
            setDeleteOpen(false)
            invalidate(['tasks', orgId])
            if (task.work_unit_id) invalidate(['project', orgId, task.work_unit_id])
            navigate('/tasks', { replace: true })
          }}
          onClose={() => setDeleteOpen(false)}
        />
      )}
    </div>
  )
}
