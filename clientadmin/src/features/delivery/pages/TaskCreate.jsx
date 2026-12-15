import '@/features/delivery/task-types.css'
import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { lookupsApi, projectsApi, recurringApi, routingApi, setupApi, tasksApi } from '@/features/delivery/api.js'
import AssigneeRolePicker from '@/features/delivery/components/AssigneeRolePicker.jsx'
import { ASSIGN_MODES, buildAssigneeFields, defaultAssigneeConfig, describeAssigneeRule, isAssigneeConfigValid } from '@/features/delivery/assigneeRules.js'
import RepeatPicker from '@/features/delivery/components/RepeatPicker.jsx'
import { buildRepeatPayload, defaultRepeatConfig, repeatPlan, repeatPlanEnd } from '@/features/delivery/repeatRules.js'
import CustomFieldInputs from '@/shared/components/CustomFieldInputs.jsx'
import { CustomFieldsEditor } from '@/shared/components/DynamicFieldsEditors.jsx'
import { CustomizeFormLink } from '@/features/custom-fields/components/CustomFieldsSection.jsx'
import { DISCIPLINE_ORDER, attributeErrors, disciplineLabel, formatTarget } from '@/features/delivery/taskFields.js'
import {
  checkCustomFields,
  checkFields,
  customFieldsToAttributes,
  isEmpty,
  toAttributes,
} from '@/shared/utils/customFields.js'
import useTaskReviewers, { useReviewRulesSetting } from '@/features/delivery/useTaskReviewers.js'
import useAssignablePeople from '@/features/delivery/useAssignablePeople.js'
import useAssignmentPolicies from '@/features/delivery/useAssignmentPolicies.js'
import useDeliveryNames from '@/features/delivery/useDeliveryNames.js'
import useMyTaskTypes from '@/features/delivery/useMyTaskTypes.js'
import useTaskTypes, { useTaskFields } from '@/features/delivery/useTaskTypes.js'
import { SUBJECT_TYPES, TASK_PRIORITY_LABELS, dueAtFromDate, parseDuration } from '@/features/delivery/utils.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { getFieldErrors } from '@/shared/api/errors.js'
import SearchableSelect from '@/shared/components/SearchableSelect.jsx'
import { invalidate, useLookup, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { formatDate } from '@/shared/utils/format.js'

// A lead's contact details fill a sales touch's matching fields.
const FROM_LEAD = { phone: 'contact_phone', email_address: 'contact_email', contact_name: 'contact_name' }

export default function TaskCreate() {
  const navigate = useNavigate()
  const [params] = useSearchParams()
  const { user: me } = useAuth()
  const { orgId, activeOrg } = useActiveOrg()
  // Task managers give work to teams and people; anyone else adds personal tasks (just them; the server files them under their home team).
  const canManage = hasAccess(me, ACCESS.manageTasks)
  const names = useDeliveryNames(orgId)
  const enabled = Boolean(orgId)
  const { active: taskTypes, byCode } = useTaskTypes(orgId)
  const { data: projects = [] } = useLookup(['projects', orgId, 'options'], ({ signal }) => projectsApi.options(orgId, { signal }), { enabled })

  // Most work (HR, accounts, sales, support) is about no project: a task is linked to one only when
  // opened from it (?project=) or when the person picks one, so nobody must find a project to save.
  const initialSubject = params.get('lead') ? 'lead' : params.get('project') ? 'project' : 'none'
  const rawDue = params.get('due') || ''
  const initialDue = /^\d{4}-\d{2}-\d{2}$/.test(rawDue) ? rawDue : ''
  const [form, setForm] = useState({
    title: '',
    description: '',
    task_type_code: params.get('type') || 'task',
    subject_kind: initialSubject, // 'project' | 'lead' | 'none'
    project_id: params.get('project') || '',
    lead_id: params.get('lead') || '',
    personal: !canManage || params.get('personal') === '1',
    owning_unit_id: '',
    reviewer_user_id: '',
    priority: 'p3',
    due_date: initialDue,
    estimate: '',
    checklist: '',
    labels: '',
  })
  // A kind of work can have one saved checklist (Tasks checklist). A new task of that kind starts with
  // its steps, so the person given it sees what must be done without anyone retyping it. If two saved
  // checklists share a kind of work there is no telling which one is meant, so nothing is filled in.
  // Any saved checklist can also be picked by hand ("Fill from a saved checklist"), which wins.
  const { data: savedChecklists } = useLookup(['task-templates', orgId], ({ signal }) => setupApi.taskTemplates(orgId, { signal }), { enabled: enabled && canManage })
  const withSteps = (savedChecklists ?? []).filter((t) => (t.checklist?.length ?? 0) > 0)
  const matching = withSteps.filter((t) => t.task_type?.code === form.task_type_code)
  const [pickedChecklistCode, setPickedChecklistCode] = useState('')
  const pickedChecklist = withSteps.find((t) => t.code === pickedChecklistCode) ?? null
  const typeChecklist = pickedChecklist ?? (matching.length === 1 ? matching[0] : null)
  const [checklistEdited, setChecklistEdited] = useState(false)
  const fromChecklist = typeChecklist && !checklistEdited
  const [repeats, setRepeats] = useState(false)
  const [repeatCfg, setRepeatCfg] = useState(() => defaultRepeatConfig())
  const [planDates, setPlanDates] = useState([]) // the repeat preview's next dates, for the plan
  const [assigneeCfg, setAssigneeCfg] = useState(() => defaultAssigneeConfig())
  const [values, setValues] = useState({})
  const [customFields, setCustomFields] = useState([])
  const [problems, setProblems] = useState({})
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState(null)
  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }))

  // Leads only when the user may read them; otherwise the choice isn't offered.
  const leadsQuery = useQuery(
    ['leads', orgId, 'task-picker'],
    ({ signal }) => lookupsApi.leads(orgId, { limit: 100 }, { signal }).then((page) => page.data).catch(() => null),
    { enabled }
  )
  const leads = leadsQuery.data

  const taskType = byCode.get(form.task_type_code)
  const openProjects = projects.filter((p) => !['closed', 'cancelled'].includes(p.status))
  const chosenProject = form.subject_kind === 'project' ? projects.find((p) => p.id === form.project_id) : null
  const chosenLead = form.subject_kind === 'lead' ? (leads ?? []).find((l) => l.id === form.lead_id) : null
  // Which custom fields apply, by the rule delivery answers for saved tasks (custom_field_scope):
  // a task in a project takes the project's vertical (none when it has none) and no team;
  // any other task takes its team, and through it the team's verticals.
  const isProjectTask = form.subject_kind === 'project' && Boolean(form.project_id)
  const taskVerticalId = isProjectTask ? (chosenProject?.vertical?.id || null) : null
  // The team delivery's routing rules give this kind of work (for the project's vertical).
  const { data: routed } = useLookup(
    ['task-routing', orgId, form.task_type_code, taskVerticalId || 'none'],
    ({ signal }) => routingApi.route(orgId, form.task_type_code, taskVerticalId, { signal }),
    { enabled: enabled && Boolean(form.task_type_code) && (!isProjectTask || Boolean(chosenProject)) }
  )
  const routedUnitId = routed?.unit?.id || ''
  // The signed-in person's own department or branch, when it is one the form can offer.
  const homeUnitId = (names.units || []).some((u) => u.id === me?.home_unit?.id && u.status !== 'inactive') ? me.home_unit.id : ''
  // A chosen team, else the one the rules give this work, else the project's delivering team,
  // else the person's own department; none sent for a personal task (the server gives it their home team).
  const owningUnitId = form.personal ? '' : (form.owning_unit_id || routedUnitId || chosenProject?.owning_unit?.id || homeUnitId || '')
  const taskUnitId = isProjectTask ? null : (owningUnitId || null)
  const fields = useTaskFields(orgId, taskType, taskUnitId, taskVerticalId, { ...form, ...values }, { keepHidden: true })
  const createFields = fields.filter((f) => !f.required_on_submit)
  // Reviewers may be anyone; the assignee is someone the task's team may give its work to.
  const people = names.people || [me].filter(Boolean)
  const assignable = useAssignablePeople(orgId, owningUnitId)
  // A personal task's reviewer: anyone else in the company.
  const reviewers = useTaskReviewers(orgId, form.personal)
  // Whether a named reviewer on a team task is used (the company's review rules): null when unknown here.
  const { on: reviewRules, available: reviewRulesAvailable } = useReviewRulesSetting(orgId)
  const givenOut = useAssignmentPolicies(orgId).givenOut(owningUnitId)
  const estimateMinutes = parseDuration(form.estimate)
  const estimateInvalid = form.estimate.trim() !== '' && estimateMinutes === null
  const usesTime = (taskType?.estimation_unit ?? 'minutes') === 'minutes'
  const serverProblems = attributeErrors(error)
  const fieldErrors = { ...getFieldErrors(error), ...serverProblems, ...problems }

  // Without a chosen team the rules may give the new kind of work another team, with other people:
  // the person picked for the old one is let go.
  function chooseType(code) {
    set('task_type_code', code)
    if (!form.owning_unit_id) setAssigneeCfg((cfg) => ({ ...cfg, personId: '' }))
  }

  function chooseLead(leadId) {
    set('lead_id', leadId)
    const lead = (leads ?? []).find((l) => l.id === leadId)
    if (!lead) return
    setValues((v) => {
      const filled = { ...v }
      for (const [key, leadKey] of Object.entries(FROM_LEAD)) {
        if (fields.some((f) => f.key === key) && isEmpty(filled[key]) && lead[leadKey]) filled[key] = lead[leadKey]
      }
      return filled
    })
    if (!form.title.trim() && taskType) set('title', `${taskType.name}: ${lead.contact_name || lead.company_name || lead.code}`)
  }

  function subjectOf() {
    if (form.subject_kind === 'project' && form.project_id) return { type: SUBJECT_TYPES.project, id: form.project_id }
    if (form.subject_kind === 'lead' && form.lead_id) return { type: SUBJECT_TYPES.lead, id: form.lead_id }
    return null
  }

  async function handleSubmit(e) {
    e.preventDefault()
    if (estimateInvalid) return
    const found = {
      ...checkFields(createFields, values, 'create', form),
      ...checkCustomFields(customFields, 'custom_fields'),
    }
    setProblems(found)
    if (Object.keys(found).length) return
    setError(null)
    setSubmitting(true)
    try {
      const body = {
        title: form.title.trim(),
        task_type_code: form.task_type_code,
        priority: form.priority,
        checklist: fromChecklist
          ? typeChecklist.checklist.map((i) => ({ text: i.text, mandatory: i.mandatory !== false }))
          : form.checklist.split('\n').map((line) => line.trim()).filter(Boolean).map((text) => ({ text })),
        labels: form.labels.split(',').map((l) => l.trim()).filter(Boolean),
      }
      const subject = subjectOf()
      if (subject) body.subject = subject
      const nextCustom = customFieldsToAttributes(customFields)
      const attributes = {
        ...toAttributes(createFields, values, form),
        ...(nextCustom.length ? { custom_fields: nextCustom } : {}),
      }
      if (Object.keys(attributes).length) body.attributes = attributes
      if (form.description.trim()) body.description = form.description.trim()
      // A personal task is sent with no team: delivery makes it the creator's own, under their home team, reviewed by whoever is named.
      if (!form.personal) {
        body.owning_unit_id = owningUnitId
        Object.assign(body, buildAssigneeFields(assigneeCfg, { fallbackUnitId: owningUnitId }))
      }
      if (form.reviewer_user_id) body.reviewer_user_id = form.reviewer_user_id
      if (usesTime && estimateMinutes) body.estimate_minutes = estimateMinutes

      if (repeats) {
        const sched = buildRepeatPayload(repeatCfg)
        const ruleBody = {
          blueprint: {
            title: body.title,
            task_type_code: body.task_type_code,
            priority: body.priority,
            checklist: body.checklist,
            labels: body.labels,
            ...(body.description ? { description: body.description } : {}),
            ...(body.attributes ? { attributes: body.attributes } : {}),
            ...(body.estimate_minutes ? { estimate_minutes: body.estimate_minutes } : {}),
          },
          ...(subject ? { subject } : {}),
          ...(!form.personal && owningUnitId ? { owning_unit_id: owningUnitId } : {}),
          ...(!form.personal ? buildAssigneeFields(assigneeCfg, { fallbackUnitId: owningUnitId }) : {}),
          ...(form.reviewer_user_id ? { reviewer_user_id: form.reviewer_user_id } : {}),
          rrule: sched.rrule,
          rdates: sched.rdates,
          timezone: sched.timezone,
          starts_at: sched.starts_at,
          ...(sched.ends_at ? { ends_at: sched.ends_at } : {}),
          on_non_working_day: sched.on_non_working_day,
          mode: sched.mode,
          skip_short_months: sched.skip_short_months,
          ...(sched.due_in_days != null ? { due_in_days: sched.due_in_days } : {}),
        }
        const createdRule = await recurringApi.create(orgId, ruleBody)
        invalidate(['recurring-rules', orgId])
        navigate(`/tasks?view=repeating&rule=${createdRule.id}`, { replace: true })
        return
      }

      if (form.due_date) body.due_at = dueAtFromDate(form.due_date)
      const created = await tasksApi.create(orgId, body)
      invalidate(['tasks', orgId])
      if (created.work_unit_id) invalidate(['project', orgId, created.work_unit_id])
      navigate(`/tasks/${created.id}`, { replace: true })
    } catch (err) {
      setError(err)
    } finally {
      setSubmitting(false)
    }
  }

  // Only the kinds of work for the person's own teams (an admin sees all); a type already chosen stays.
  const { types: myTypes, hiddenCount, reason: typesReason, teamName } = useMyTaskTypes(orgId, taskTypes, names.units)
  const offeredTypes = myTypes.some((t) => t.code === form.task_type_code) || !taskType ? myTypes : [...myTypes, taskType]
  const disciplines = [...new Set([...DISCIPLINE_ORDER, ...offeredTypes.map((t) => t.discipline)])].filter((d) => offeredTypes.some((t) => t.discipline === d))
  const resolution = taskType?.resolution_sla_minutes?.[form.priority]

  // The plan of a repeating task: who does and checks each one, and its steps, as it will be saved.
  const planSteps = fromChecklist
    ? typeChecklist.checklist.map((i) => i.text)
    : form.checklist.split('\n').map((line) => line.trim()).filter(Boolean)
  const planDoer = form.personal
    ? 'You'
    : assigneeCfg.mode === 'role' && isAssigneeConfigValid(assigneeCfg, owningUnitId)
      ? `By role: ${describeAssigneeRule(buildAssigneeFields(assigneeCfg, { fallbackUnitId: owningUnitId }).assignee_rule, { unitName: (id) => names.unitName({ id }) })}`
      : assigneeCfg.personId
        ? names.personName(assigneeCfg.personId)
        : owningUnitId ? `${names.unitName(owningUnitId)}’s queue` : 'The team’s queue'
  const planChecker = form.reviewer_user_id
    ? names.personName(form.reviewer_user_id)
    : form.personal ? 'No one' : 'Anyone allowed to review'
  const response = taskType?.response_sla_minutes?.[form.priority]
  const assigneeId = assigneeCfg.mode === ASSIGN_MODES.person ? assigneeCfg.personId : ''
  // What the chosen kind of work brings with it, in a line.
  const typeNotes = taskType
    ? [
        taskType.requires_review && 'someone checks it before it counts as done',
        taskType.outcomes?.length > 0 && 'whoever does it records how it went',
        taskType.workflow?.name && `it follows the “${taskType.workflow.name}” steps`,
      ].filter(Boolean)
    : []

  // Every part of the form is always shown, for yourself too: nothing waits behind a link or a fold,
  // so nobody misses who checks the work, its steps or its repeat.
  return (
    <div>
      <div className="page-head">
        <div>
          <h1>New task</h1>
          {activeOrg && <p className="muted small" style={{ margin: '4px 0 0' }}>In “{activeOrg.name}”</p>}
        </div>
        <button className="btn secondary" onClick={() => navigate(-1)}>Cancel</button>
      </div>
      {error && Object.keys(getFieldErrors(error)).length === 0 && Object.keys(serverProblems).length === 0 && <ErrorBanner error={error} />}

      <form className="panel tt-editor" onSubmit={handleSubmit}>
        {/* ---------------- 1. What: the title first, then what kind of work and what it is for ---------------- */}
        <section className="tt-block">
          <h3><span className="tt-step-no">1</span> What is the work?</h3>
          <div className="field">
            <label htmlFor="title">Give it a title *</label>
            <input id="title" required maxLength={255} value={form.title} onChange={(e) => set('title', e.target.value)} placeholder="e.g. Instagram post for Ejaz Hospital, 5 Dec" />
            {fieldErrors.title && <div className="field-error">{fieldErrors.title}</div>}
          </div>

          <div className="grid-2">
            <div className="field">
              <label htmlFor="task_type">Kind of work *</label>
              <select id="task_type" required value={taskType ? form.task_type_code : ''} onChange={(e) => chooseType(e.target.value)}>
                {!taskType && <option value="">Choose the kind of work…</option>}
                {disciplines.map((discipline) => (
                  <optgroup key={discipline} label={disciplineLabel(discipline)}>
                    {offeredTypes.filter((t) => t.discipline === discipline).map((t) => (
                      <option key={t.code} value={t.code}>{t.name}</option>
                    ))}
                  </optgroup>
                ))}
              </select>
              <div className="hint">
                {typeNotes.length
                  ? `${taskType.name}: ${typeNotes.join('; ')}.`
                  : 'Most work is a plain “Task”. Pick another kind only when the work has its own details, like a call or a bug fix.'}
              </div>
            </div>
            <div className="field">
              <label htmlFor="subject_kind">Is it for a project or a lead?</label>
              <select id="subject_kind" value={form.subject_kind} onChange={(e) => set('subject_kind', e.target.value)}>
                <option value="none">No, it stands on its own</option>
                <option value="project">Yes, a project</option>
                {leads && <option value="lead">Yes, a lead</option>}
              </select>
            </div>
          </div>
          {typesReason === 'no-team' && (
            <p className="muted small" style={{ margin: '0 0 10px' }}>
              You are not placed in a team yet, so every kind of work is shown. An admin sets your team under Users → your page → Home unit.
            </p>
          )}
          {typesReason === 'no-rule' && (
            <p className="muted small" style={{ margin: '0 0 10px' }}>
              Your team{teamName ? ' (' + teamName + ')' : ''} has no “Who gets the work” rule yet, so every kind of work is shown. An admin adds one under Settings → Task types.
            </p>
          )}
          {hiddenCount > 0 && (
            <p className="muted small" style={{ margin: '0 0 10px' }}>
              Only your own team’s kinds of work are shown. Need something from another team?{' '}
              {hasAccess(me, ACCESS.requestWork) ? <Link to="/requests/new">Ask that team</Link> : 'Ask your team head or an admin.'}
            </p>
          )}

          {form.subject_kind === 'project' && (
            <div className="field">
              <label htmlFor="project_id">Which project? *</label>
              <SearchableSelect id="project_id" required searchPlaceholder="Search project code or name…" value={form.project_id} onChange={(e) => set('project_id', e.target.value)}>
                <option value="">Choose the project…</option>
                {openProjects.map((p) => (
                  <option key={p.id} value={p.id}>{p.code} · {p.name}</option>
                ))}
              </SearchableSelect>
              {openProjects.length === 0 && <div className="hint">No running projects. Choose “No, it stands on its own” above.</div>}
            </div>
          )}
          {form.subject_kind === 'lead' && (
            <div className="field">
              <label htmlFor="lead_id">Which lead? *</label>
              <SearchableSelect id="lead_id" required searchPlaceholder="Search lead code or name…" value={form.lead_id} onChange={(e) => chooseLead(e.target.value)}>
                <option value="">Choose the lead…</option>
                {(leads ?? []).map((l) => (
                  <option key={l.id} value={l.id}>{l.code} · {l.contact_name || l.company_name || 'Lead'}{l.company_name && l.contact_name ? ` (${l.company_name})` : ''}</option>
                ))}
              </SearchableSelect>
              {chosenLead && <div className="hint">{[chosenLead.contact_email, chosenLead.contact_phone].filter(Boolean).join(' · ')}</div>}
            </div>
          )}

          {fields.length > 0 && (
            <div className="subpanel">
              <div className="subpanel-head">
                <div className="subpanel-title">{taskType?.name || 'Task'} details</div>
                <CustomizeFormLink formCode="task.task" />
              </div>
              <CustomFieldInputs fields={createFields} values={values} onChange={setValues} errors={fieldErrors} context={form} />
              {fields.some((f) => f.required_on_submit) && (
                <p className="muted small" style={{ margin: '8px 0 0' }}>
                  Filled in when it's submitted: {fields.filter((f) => f.required_on_submit).map((f) => f.label).join(', ')}.
                </p>
              )}
            </div>
          )}

          <div className="field">
            <label htmlFor="description">More about it <span className="muted">(optional)</span></label>
            <textarea id="description" rows={2} value={form.description} onChange={(e) => set('description', e.target.value)} />
          </div>
        </section>

        {/* ---------------- 2. Who does it, and who checks it: side by side, so the checker is never missed ---------------- */}
        <section className="tt-block">
          <h3><span className="tt-step-no">2</span> Who does it, and who checks it?</h3>
          {canManage && (
            <div className="segmented tc-who" role="group" aria-label="Who is it for">
              <button
                type="button"
                className={!form.personal ? 'active' : ''}
                aria-pressed={!form.personal}
                onClick={() => {
                  setForm((f) => ({ ...f, personal: false }))
                  setAssigneeCfg(defaultAssigneeConfig())
                }}
              >
                A team
              </button>
              <button
                type="button"
                className={form.personal ? 'active' : ''}
                aria-pressed={form.personal}
                onClick={() => {
                  setForm((f) => ({ ...f, personal: true, owning_unit_id: '', ...(!f.project_id && !f.lead_id ? { subject_kind: 'none' } : {}) }))
                  setAssigneeCfg(defaultAssigneeConfig())
                }}
              >
                Just me
              </button>
            </div>
          )}

          {form.personal ? (
            <p className="muted small" style={{ margin: '8px 0 12px' }}>You do it: a personal to-do, filed under your team.</p>
          ) : (
            <>
              <div className="grid-2">
                <div className="field">
                  <label htmlFor="owning_unit_id">Which team? *</label>
                  <SearchableSelect
                    id="owning_unit_id"
                    required
                    searchPlaceholder="Search teams…"
                    value={owningUnitId}
                    onChange={(e) => {
                      const nextUnit = e.target.value
                      set('owning_unit_id', nextUnit)
                      setAssigneeCfg((cfg) => ({ ...cfg, personId: '', unitId: cfg.unitId || nextUnit }))
                    }}
                  >
                    <option value="">Choose the team…</option>
                    {(names.units || []).filter((u) => u.status !== 'inactive').map((u) => (
                      <option key={u.id} value={u.id}>{u.name}</option>
                    ))}
                  </SearchableSelect>
                  {!form.owning_unit_id && routedUnitId && <div className="hint">Filled in from “Who gets the work” for this kind of work.</div>}
                  {!form.owning_unit_id && !routedUnitId && chosenProject?.owning_unit?.id && <div className="hint">The project’s team. Pick another team if the work is theirs.</div>}
                  {!form.owning_unit_id && !routedUnitId && !chosenProject?.owning_unit?.id && homeUnitId && <div className="hint">Your own department. Pick another team if the work is theirs.</div>}
                </div>
                <AssigneeRolePicker
                  orgId={orgId}
                  owningUnitId={owningUnitId}
                  names={names}
                  assignablePeople={assignable.people}
                  assignableMeta={{ teamOnly: assignable.teamOnly, error: assignable.error }}
                  me={me}
                  value={assigneeCfg}
                  onChange={setAssigneeCfg}
                  emptyPersonLabel={givenOut ? 'Let the team give it out' : 'Leave it for the team to pick up'}
                  label="Who does it?"
                  idPrefix="tc_assignee"
                />
              </div>
              {owningUnitId && (
                <p className="tc-summary" style={{ marginBottom: 12 }}>
                  Goes to <strong>{names.unitName(owningUnitId)}</strong>
                  {assigneeCfg.mode === 'role' && isAssigneeConfigValid(assigneeCfg, owningUnitId)
                    ? <>, assigned by role (<strong>{describeAssigneeRule(buildAssigneeFields(assigneeCfg, { fallbackUnitId: owningUnitId }).assignee_rule, { unitName: (id) => names.unitName({ id }) })}</strong>).</>
                    : assigneeCfg.personId
                      ? <>, and is given to <strong>{names.personName(assigneeCfg.personId)}</strong>.</>
                      : givenOut
                        ? <>. Not given to anyone yet: {givenOut}.</>
                        : <>. Nobody is named, so it stays unassigned in the team until someone takes it.</>}
                </p>
              )}
            </>
          )}

          <div className="grid-2">
            <div className="field">
              <label htmlFor="reviewer_user_id">Who checks it?</label>
              {form.personal ? (
                <>
                  <SearchableSelect id="reviewer_user_id" searchPlaceholder="Search reviewers…" value={form.reviewer_user_id} onChange={(e) => set('reviewer_user_id', e.target.value)}>
                    <option value="">{taskType?.requires_review ? 'Choose when handing it in' : 'No one'}</option>
                    {reviewers.people.map((u) => (
                      <option key={u.id} value={u.id}>{u.name}</option>
                    ))}
                  </SearchableSelect>
                  <div className="hint">
                    {taskType?.requires_review ? 'This kind of task goes for review: name who checks it now, or when you hand it in.' : 'Optional: someone checks it before it counts as done.'}
                  </div>
                  {reviewers.error && <div className="hint">The company’s people couldn’t be loaded. Try again shortly.</div>}
                </>
              ) : (
                <SearchableSelect id="reviewer_user_id" searchPlaceholder="Search reviewers…" value={form.reviewer_user_id} onChange={(e) => set('reviewer_user_id', e.target.value)}>
                  {/* A kind of work that isn't checked is done when handed in, unless someone is named here. */}
                  <option value="">{taskType && !taskType.requires_review ? 'No one: done when handed in' : 'Anyone allowed to review'}</option>
                  {people.map((u) => (
                    <option key={u.id} value={u.id}>{u.id === me?.id ? `${u.name} (you)` : u.name}</option>
                  ))}
                </SearchableSelect>
              )}
              {!form.personal && form.reviewer_user_id && taskType && !taskType.requires_review && reviewRules === false && (
                <div className="alert warn" style={{ marginTop: 6 }}>
                  “{taskType.name}” is not set to be checked, so this task will be marked done as soon as it is handed in, without waiting
                  for this person.{' '}
                  {reviewRulesAvailable
                    ? 'Turn on “Review rules” in the delivery settings to have a named checker always check it, or turn on “Someone checks it before it counts as done” for this kind of work under Task types.'
                    : 'To have it checked, turn on “Someone checks it before it counts as done” for this kind of work under Task types.'}
                </div>
              )}
              {!form.personal && form.reviewer_user_id && taskType && !taskType.requires_review && reviewRules === null && (
                <div className="hint">
                  “{taskType.name}” is not set to be checked: this person checks it only if your company has review rules on; otherwise it
                  is marked done when handed in.
                </div>
              )}
              {!form.personal && form.reviewer_user_id && form.reviewer_user_id === assigneeId && reviewRules !== false && (
                <div className="field-error">Someone else must check it: the person doing it can’t check their own work.</div>
              )}
            </div>
          </div>
        </section>

        {/* ---------------- 3. When ---------------- */}
        <section className="tt-block">
          <h3><span className="tt-step-no">3</span> When is it due?</h3>
          <div className="grid-3">
            <div className="field">
              <label htmlFor="due_date">Due date</label>
              <input id="due_date" type="date" disabled={repeats} value={form.due_date} onChange={(e) => set('due_date', e.target.value)} />
              {resolution && !form.due_date && !repeats && <div className="hint">Left empty: due when the {formatTarget(resolution)} time limit runs out.</div>}
              {repeats && <div className="hint">Each repeat gets its own due date (below).</div>}
            </div>
            <div className="field">
              <label htmlFor="priority">How urgent</label>
              <select id="priority" value={form.priority} onChange={(e) => set('priority', e.target.value)}>
                {Object.entries(TASK_PRIORITY_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>{label}</option>
                ))}
              </select>
            </div>
          </div>
          {(resolution || response) && (
            <p className="muted small" style={{ marginTop: 0 }}>
              Time limit for {TASK_PRIORITY_LABELS[form.priority]} {taskType.name.toLowerCase()}:
              {response ? ` start within ${formatTarget(response)}` : ''}{response && resolution ? ',' : ''}
              {resolution ? ` finish within ${formatTarget(resolution)}` : ''}.
            </p>
          )}

          <div style={{ marginTop: 10 }}>
            <label className="small" style={{ display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontWeight: 600 }}>
              <input type="checkbox" checked={repeats} onChange={(e) => setRepeats(e.target.checked)} />
              Make this task repeat
            </label>
            {repeats && (
              <>
                <p className="hint" style={{ marginTop: 4 }}>
                  Optional title placeholders: <code>{'{date}'}</code>, <code>{'{month}'}</code>, <code>{'{month_name}'}</code>, <code>{'{year}'}</code>.
                </p>
                <RepeatPicker
                  orgId={orgId}
                  owningUnitId={!form.personal ? owningUnitId || null : null}
                  value={repeatCfg}
                  onChange={setRepeatCfg}
                  includeDueInDays
                  idPrefix="tc_rep"
                  onPreview={setPlanDates}
                />
                <RepeatPlan
                  rows={repeatPlan(planDates, { title: form.title.trim() || 'Untitled task', dueInDays: repeatCfg.dueInDays, steps: planSteps.length })}
                  end={repeatPlanEnd(repeatCfg, planDates.length)}
                  doer={planDoer}
                  checker={planChecker}
                  steps={planSteps}
                />
              </>
            )}
          </div>
        </section>

        {/* ---------------- 4. Steps ---------------- */}
        <section className="tt-block">
          <h3><span className="tt-step-no">4</span> What must be done?</h3>
          <div className="field">
            <label htmlFor="checklist">Steps to tick</label>
            {withSteps.length > 0 && (
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
                <select
                  id="checklist_from"
                  aria-label="Fill from a saved checklist"
                  value=""
                  onChange={(e) => {
                    if (!e.target.value) return
                    setPickedChecklistCode(e.target.value)
                    setChecklistEdited(false)
                  }}
                >
                  <option value="">Fill from a saved checklist…</option>
                  {withSteps.map((t) => (
                    <option key={t.code} value={t.code}>{t.title_template} ({t.checklist.length} steps)</option>
                  ))}
                </select>
                {hasAccess(me, ACCESS.deliverySetup) && <Link className="small" to="/playbooks">Edit checklists</Link>}
              </div>
            )}
            {fromChecklist ? (
              <div className="alert info" style={{ margin: 0 }}>
                <strong>{typeChecklist.checklist.length} steps from the saved checklist “{typeChecklist.title_template}”</strong> will be on this task, for the person it is given to to tick.
                <ol className="small" style={{ margin: '6px 0 0', paddingLeft: 20 }}>
                  {typeChecklist.checklist.map((i, n) => <li key={n}>{i.text}{i.mandatory === false && <span className="muted"> (optional)</span>}</li>)}
                </ol>
                <button type="button" className="link-btn" style={{ marginTop: 6 }} onClick={() => { setChecklistEdited(true); set('checklist', typeChecklist.checklist.map((i) => i.text).join('\n')) }}>
                  Change these steps for this task
                </button>
              </div>
            ) : (
              <textarea
                id="checklist"
                rows={3}
                placeholder="One step per line. Each must be ticked before the task is handed in."
                value={form.checklist}
                onChange={(e) => set('checklist', e.target.value)}
              />
            )}
            {!fromChecklist && <div className="hint">The person it is given to sees these steps and ticks them off. Leave empty if there are none.</div>}
          </div>
          {!form.personal && form.subject_kind === 'project' && form.project_id && (
            <p className="muted small" style={{ margin: '8px 0 0' }}>
              The same work every day, week or month? Tick “Make this task repeat” above: it comes back by itself with the same steps.
            </p>
          )}
        </section>

        {/* ---------------- 5. Time, tags, extra fields ---------------- */}
        <section className="tt-block">
          <h3><span className="tt-step-no">5</span> Time, tags and extra fields <span className="muted small">(optional)</span></h3>
          <div className="grid-3">
            {usesTime && (
              <div className="field">
                <label htmlFor="estimate">How long will it take?</label>
                <input id="estimate" placeholder="e.g. 2h 30m" value={form.estimate} onChange={(e) => set('estimate', e.target.value)} />
                {estimateInvalid && <div className="field-error">Write it like 90, 1h 30m or 1.5h.</div>}
              </div>
            )}
            <div className="field">
              <label htmlFor="labels">Tags</label>
              <input id="labels" placeholder="Separated by commas" value={form.labels} onChange={(e) => set('labels', e.target.value)} />
            </div>
          </div>
          <CustomFieldsEditor
            items={customFields}
            onChange={setCustomFields}
            errors={fieldErrors}
            errorPrefix="custom_fields"
            title="Extra fields for this task only"
            addLabel="+ Add a field"
          />
        </section>

        <div className="row-actions tt-save">
          <button className="btn" type="submit" disabled={submitting || !taskType} aria-busy={submitting}>
            {repeats ? 'Save repeating task' : 'Create task'}
          </button>
          <button className="btn secondary" type="button" onClick={() => navigate(-1)}>Cancel</button>
          {!taskType && taskTypes.length > 0 && <span className="muted small">Choose the kind of work first.</span>}
        </div>
      </form>
    </div>
  )
}

// "The plan": every task the repeat will make, one row each, as delivery will make them.
function RepeatPlan({ rows, end, doer, checker, steps }) {
  if (rows.length === 0) return null
  return (
    <div className="panel" style={{ marginTop: 10, padding: 12 }}>
      <strong>The plan: tasks this will make</strong>
      <div style={{ marginTop: 8, overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>Made on</th>
              <th>Title</th>
              <th>Due</th>
              <th>Who does it</th>
              <th>Checks it</th>
              <th>Steps</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={`${r.day}-${r.n}`}>
                <td>{r.n}</td>
                <td>
                  {formatDate(r.day)}
                  {r.movedFrom && <div className="muted small">moved from {formatDate(r.movedFrom)}</div>}
                </td>
                <td>{r.title}</td>
                <td>{r.dueOn ? formatDate(r.dueOn) : '—'}</td>
                <td>{doer}</td>
                <td>{checker}</td>
                <td>{r.steps || '—'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted small" style={{ margin: '8px 0 0' }}>{end}</p>
      {steps.length > 0 && (
        <details style={{ marginTop: 6 }}>
          <summary className="small">The {steps.length} steps on each task</summary>
          <ol className="small" style={{ margin: '6px 0 0', paddingLeft: 20 }}>
            {steps.map((text, i) => <li key={i}>{text}</li>)}
          </ol>
        </details>
      )}
    </div>
  )
}
