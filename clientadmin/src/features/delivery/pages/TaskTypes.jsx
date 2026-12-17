import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import '@/features/delivery/task-types.css'
import { setupApi, workflowsApi } from '@/features/delivery/api.js'
import { policiesApi } from '@/features/policies/api.js'
import { policiesLinkedToTarget } from '@/features/policies/policies.js'
import AssignmentPolicies from '@/features/delivery/components/AssignmentPolicies.jsx'
import AutomaticTasksSettings from '@/features/delivery/components/AutomaticTasksSettings.jsx'
import DeliverySettings from '@/features/delivery/components/DeliverySettings.jsx'
import RoutingRules from '@/features/delivery/components/RoutingRules.jsx'
import TaskWorkflows from '@/features/delivery/components/TaskWorkflows.jsx'
import {
  DISCIPLINES,
  DISCIPLINE_ORDER,
  ESTIMATION_UNITS,
  FIELD_TYPES,
  FIELD_TYPE_LABELS,
  OUTCOME_KINDS,
  PRIORITIES,
  SCALAR_TASK_FIELD_TYPES,
  disciplineLabel,
  formatTarget,
} from '@/features/delivery/taskFields.js'
import { SEO_AUDIT_STARTER_FIELDS } from '@/features/delivery/departmentSetup.js'
import useDeliveryNames from '@/features/delivery/useDeliveryNames.js'
import useTaskTypes from '@/features/delivery/useTaskTypes.js'
import { TASK_PRIORITY_LABELS } from '@/features/delivery/utils.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { getFieldErrors } from '@/shared/api/errors.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { uniqueCode } from '@/shared/utils/codes.js'

const KEY_PATTERN = /^[a-z][a-z0-9_]*$/
const RESERVED_KEYS = new Set([
  'labels', 'blocked_reason', 'blocked_by_task_id', 'hold_reason', 'held_from_status', 'held_by', 'held_at', 'hold_paused_sla', 'outcome', 'follow_up_of', 'follow_up_task_id',
  'cadence_step', 'responded_at', 'due_from_sla', 'sla_paused_since', 'sla_paused_minutes',
  'custom_fields', 'custom_entries',
])
const toKey = (label) => label.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^[^a-z]+|_+$/g, '').slice(0, 64)
let rowSeq = 0
const rowId = () => `row-${(rowSeq += 1)}`

// The kinds of work tasks can be: the built-in ones for each discipline, and the company's own.
// A type decides the fields its tasks carry, the outcomes they record, their SLA clocks and
// how their effort is estimated.
export default function TaskTypes() {
  const { user: me } = useAuth()
  const { orgId, activeOrg } = useActiveOrg()
  const canManage = hasAccess(me, ACCESS.deliverySetup)
  const { types, active, error, loading } = useTaskTypes(orgId)
  const names = useDeliveryNames(orgId)
  const [editing, setEditing] = useState(null) // { type?: existing, draft }
  const [showArchived, setShowArchived] = useState(false)

  // The company's published task workflows, for the types to follow (shared with the workflow panel's list).
  const { data: workflowDefinitions } = useQuery(
    ['workflow-definitions', orgId, 'task.task'],
    ({ signal }) => workflowsApi.definitions(orgId, { subject_type: 'task.task' }, { signal }),
    { enabled: Boolean(orgId) && canManage && hasAccess(me, ACCESS.workflows) }
  )
  const { data: activePolicies } = useQuery(
    ['policies', orgId, 'active-links'],
    ({ signal }) => policiesApi.listAll(orgId, { status: 'active' }, { signal }),
    { enabled: Boolean(orgId) && hasAccess(me, ACCESS.policies) }
  )
  const ownTaskWorkflows = (workflowDefinitions ?? []).filter((d) => d.status === 'active')
  // Types follow only published ones.
  const taskWorkflows = ownTaskWorkflows.filter((d) => d.current_version_no)
  const visible = types.filter((t) => showArchived || !t.archived)
  const disciplines = [...new Set([...DISCIPLINE_ORDER, ...visible.map((t) => t.discipline)])].filter((d) => visible.some((t) => t.discipline === d))

  const [params, setParams] = useSearchParams()
  const tabs = [
    ['types', 'Task types'],
    ...(canManage ? [['routing', 'Routing']] : []),
    ...(canManage && hasAccess(me, ACCESS.workflows) ? [['workflows', 'Stages (workflows)']] : []),
    ...(canManage ? [['automatic', 'Automatic tasks']] : []),
    ...(canManage ? [['settings', 'Rules']] : []),
  ]
  const wantedTab = params.get('tab')
  const tab = tabs.some(([key]) => key === wantedTab) ? wantedTab : 'types'
  const setTab = (key) => setParams(key === 'types' ? {} : { tab: key }, { replace: true })
  const startNew = (draft) => {
    setTab('types')
    setEditing({ draft })
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Task types</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            A task type is a kind of work, like “Instagram post” or “Bug fix”, in {activeOrg ? `“${activeOrg.name}”` : 'this company'}.
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher />
          {canManage && <button className="btn" onClick={() => startNew(blankDraft())}>+ New task type</button>}
        </div>
      </div>

      {canManage && (
        <ol className="tt-steps" aria-label="How to set up work">
          {[
            ['types', 'Make a task type', 'The kind of work, and what to fill in for it.'],
            ['routing', 'Say who gets it', 'Which team receives this kind of work.'],
            ['workflows', 'Give it stages (optional)', 'Brief → Review → Done, if you want steps.'],
          ].filter(([key]) => tabs.some(([k]) => k === key)).map(([key, title, text], i) => (
            <li key={key}>
              <button type="button" className={tab === key ? 'active' : ''} onClick={() => setTab(key)}>
                <span className="tt-step-no">{i + 1}</span>
                <span><strong>{title}</strong><small>{text}</small></span>
              </button>
            </li>
          ))}
        </ol>
      )}

      {tabs.length > 1 && (
        <div className="version-tabs" role="tablist">
          {tabs.map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key} className={`version-tab${tab === key ? ' active' : ''}`} onClick={() => setTab(key)}>
              {label}
            </button>
          ))}
        </div>
      )}

      {tab === 'routing' && (
        <>
          <p className="muted small tt-lead">Pick which team gets each kind of work, and how a team hands work out to its people.</p>
          <RoutingRules orgId={orgId} names={names} taskTypes={active} />
          <AssignmentPolicies orgId={orgId} names={names} />
        </>
      )}
      {tab === 'workflows' && (
        <>
          <p className="muted small tt-lead">Stages are the steps a task moves through, for example Brief → Design → Review → Done.</p>
          <TaskWorkflows orgId={orgId} types={types} installed={ownTaskWorkflows} canDesign={hasAccess(me, ACCESS.designWorkflows)} />
        </>
      )}
      {tab === 'automatic' && (
        <AutomaticTasksSettings orgId={orgId} names={names} canManage={canManage} />
      )}
      {tab === 'settings' && (
        <>
          <p className="muted small tt-lead">Company-wide switches for how tasks behave. Each one is off until you turn it on.</p>
          <DeliverySettings orgId={orgId} />
        </>
      )}

      {tab === 'types' && (
        <>
          {editing && (
            <TaskTypeEditor
              key={editing.type?.id || 'new'}
              orgId={orgId}
              existing={editing.type}
              initial={editing.draft}
              takenCodes={(types ?? []).map((t) => t.code)}
              onClose={() => setEditing(null)}
            />
          )}

          {canManage && !editing && (
            <div className="tt-quick">
              <strong>Start from a ready example</strong>
              <div className="chips">
                {PRESETS.map((p) => (
                  <button key={p.name} type="button" className="chip" onClick={() => startNew(presetDraft(p))}>+ {p.name}</button>
                ))}
              </div>
            </div>
          )}

          <ErrorBanner error={error} />
          <label className="inline-check" style={{ marginBottom: 12 }}>
            <input type="checkbox" checked={showArchived} onChange={(e) => setShowArchived(e.target.checked)} />
            Show archived
          </label>
          {loading ? (
            <PanelSkeleton />
          ) : (
            disciplines.map((discipline) => (
              <section key={discipline} className="panel">
                <h2 style={{ marginTop: 0, fontSize: 17 }}><span className={`discipline-dot ${discipline}`} /> {disciplineLabel(discipline)}</h2>
                <div className="type-cards">
                  {visible.filter((t) => t.discipline === discipline).map((t) => (
                    <TypeCard
                      key={t.id}
                      orgId={orgId}
                      type={t}
                      taskWorkflows={taskWorkflows}
                      linkedPolicies={policiesLinkedToTarget(activePolicies ?? [], 'task_type', t.id)}
                      canManage={canManage}
                      onEdit={() => setEditing({ type: t, draft: toDraft(t) })}
                      onCopy={() => startNew({ ...toDraft(t), code: `${t.code}_custom`, name: `${t.name} (ours)` })}
                    />
                  ))}
                </div>
              </section>
            ))
          )}
        </>
      )}
    </div>
  )
}

function TypeCard({ orgId, type, taskWorkflows, linkedPolicies = [], canManage, onEdit, onCopy }) {
  const sla = type.resolution_sla_minutes || type.response_sla_minutes
  return (
    <article className="type-card">
      <div className="row-actions" style={{ justifyContent: 'space-between', alignItems: 'baseline' }}>
        <strong>{type.name}</strong>
        <span className="row-actions">
          {type.is_builtin && <StatusBadge status="inactive" label="Built in" />}
          {type.archived && <StatusBadge status="archived" label="Archived" />}
        </span>
      </div>
      <div className="mono muted">{type.code}</div>
      <div className="small" style={{ margin: '8px 0' }}>
        {ESTIMATION_UNITS[type.estimation_unit]}
        {type.requires_review && ' · reviewed'}
        {type.review_rounds_included && ` · ${type.review_rounds_included} rounds included`}
      </div>
      {type.fields.length > 0 && (
        <div className="chips">
          {type.fields.map((f) => (
            <span key={f.key} className="chip subtle" title={FIELD_TYPE_LABELS[f.type]}>
              {f.label}
              {f.type === 'entries' ? ` (${(f.fields || []).length} cols)` : ''}
              {f.required ? ' *' : f.required_on_submit ? ' (on submit)' : ''}
            </span>
          ))}
        </div>
      )}
      {type.outcomes.length > 0 && (
        <div className="small muted">Outcomes: {type.outcomes.map((o) => o.label + (o.follow_up_in_days != null ? ` → ${o.follow_up_in_days}d` : '')).join(', ')}</div>
      )}
      {sla && (
        <div className="small muted">
          SLA (urgent): {type.response_sla_minutes?.p1 ? `pick up ${formatTarget(type.response_sla_minutes.p1)}` : ''}
          {type.response_sla_minutes?.p1 && type.resolution_sla_minutes?.p1 ? ', ' : ''}
          {type.resolution_sla_minutes?.p1 ? `resolve ${formatTarget(type.resolution_sla_minutes.p1)}` : ''}
        </div>
      )}
      {linkedPolicies.length > 0 && (
        <div className="small" style={{ marginTop: 6 }}>
          <span className="muted">SOPs: </span>
          {linkedPolicies.map((p, idx) => (
            <span key={p.id}>
              {idx > 0 ? ', ' : ''}
              <Link to={`/policies/${p.id}`}>{p.title}</Link>
            </span>
          ))}
        </div>
      )}
      {canManage ? (
        <WorkflowPicker orgId={orgId} type={type} taskWorkflows={taskWorkflows} />
      ) : (
        type.workflow && <div className="small muted">Follows the “{type.workflow.name}” workflow</div>
      )}
      {canManage && (
        <div className="row-actions" style={{ marginTop: 10 }}>
          {!type.is_builtin && <button className="btn secondary small-btn" onClick={onEdit}>Edit</button>}
          <button className="btn secondary small-btn" onClick={onCopy}>{type.is_builtin ? 'Start from this' : 'Copy'}</button>
        </div>
      )}
    </article>
  )
}

// Which workflow the company's new tasks of the type follow: its stages then move them (and may
// hand them to other teams), in place of start, submit and review. Tasks already made keep theirs.
function WorkflowPicker({ orgId, type, taskWorkflows }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const current = type.workflow?.code ?? ''
  const offered = taskWorkflows.some((w) => w.code === current) || !current ? taskWorkflows : [...taskWorkflows, type.workflow]

  async function choose(code) {
    setBusy(true)
    setError(null)
    try {
      await setupApi.setTypeWorkflow(orgId, type.id, code || null)
      invalidate(['task-types', orgId])
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  if (type.outcomes.length > 0 && !current) {
    return <div className="small muted" style={{ marginTop: 6 }}>Records outcomes, so it can’t follow a workflow yet.</div>
  }
  return (
    <div className="field" style={{ margin: '8px 0 0' }}>
      <label htmlFor={`workflow-${type.id}`} className="small">Follows workflow</label>
      <select id={`workflow-${type.id}`} value={current} disabled={busy} aria-busy={busy} onChange={(e) => choose(e.target.value)}>
        <option value="">— None: tasks move by their own actions —</option>
        {offered.map((w) => <option key={w.code} value={w.code}>{w.name}</option>)}
      </select>
      {taskWorkflows.length === 0 && !current && <div className="hint">No published task workflows yet.</div>}
      {type.is_builtin && taskWorkflows.length > 0 && (
        <div className="hint">A built-in type: every new task of it in this company follows the workflow, requests included.</div>
      )}
      <ErrorBanner error={error} />
    </div>
  )
}

// Ready examples to start from: a name, and the boxes people fill in.
const PRESETS = [
  { name: 'SEO audit', discipline: 'digital_marketing', estimate: 240, rounds: 2, presetFields: SEO_AUDIT_STARTER_FIELDS },
  { name: 'Social media post', discipline: 'creative', estimate: 120, rounds: 2, fields: [
    ['Platform', 'choice', 'Instagram, Facebook, LinkedIn, X', 'required'], ['Post date', 'date', '', 'required'],
    ['Caption', 'long_text', '', ''], ['Link to the design', 'url', '', 'submit'] ] },
  { name: 'Blog or SEO article', discipline: 'creative', estimate: 240, rounds: 2, fields: [
    ['Main keyword', 'text', '', 'required'], ['Word count', 'integer', '', ''], ['Link to the draft', 'url', '', 'submit'] ] },
  { name: 'Ad campaign', discipline: 'general', estimate: 180, rounds: 1, fields: [
    ['Platform', 'choice', 'Google Ads, Meta Ads, LinkedIn Ads', 'required'], ['Daily budget', 'number', '', ''],
    ['Start date', 'date', '', 'required'], ['Link to the campaign', 'url', '', 'submit'] ] },
  { name: 'Monthly report', discipline: 'general', estimate: 90, rounds: 1, fields: [
    ['Month', 'text', '', 'required'], ['Link to the report', 'url', '', 'submit'] ] },
]

function blankTaskField() {
  return {
    id: rowId(),
    key: '',
    keyEdited: false,
    label: '',
    type: 'text',
    required: false,
    required_on_submit: false,
    show_on_card: false,
    options: '',
    help: '',
    showWhenInput: '',
    showWhenValues: [],
    allow_custom_fields: false,
    fields: [],
  }
}

function toTaskFieldDraft(f) {
  return {
    ...blankTaskField(),
    ...f,
    id: rowId(),
    keyEdited: true,
    options: (f.options || []).join(', '),
    help: f.help || '',
    showWhenInput: f.show_when?.input || '',
    showWhenValues: f.show_when?.values || [],
    allow_custom_fields: Boolean(f.allow_custom_fields),
    fields: f.type === 'entries' ? (f.fields || []).map(toTaskFieldDraft) : [],
  }
}

function taskFieldBody(f, isSubField = false) {
  const show_when = f.showWhenInput && f.showWhenValues?.length ? { input: f.showWhenInput, values: f.showWhenValues } : null
  const base = {
    key: f.key,
    label: f.label.trim(),
    type: f.type,
    required: Boolean(f.required),
    required_on_submit: Boolean(f.required_on_submit),
    options: ['choice', 'multi_choice'].includes(f.type) ? splitOptions(f.options) : [],
    help: f.help?.trim() || null,
    show_when,
  }
  if (isSubField) return base
  return {
    ...base,
    show_on_card: Boolean(f.show_on_card),
    fields: f.type === 'entries' ? (f.fields || []).map((sf) => taskFieldBody(sf, true)) : [],
    allow_custom_fields: f.type === 'entries' ? Boolean(f.allow_custom_fields) : false,
  }
}

function presetDraft(p) {
  return {
    ...blankDraft(), name: p.name, code: toKey(p.name), discipline: p.discipline, requires_review: true,
    default_estimate_minutes: p.estimate, review_rounds_included: p.rounds,
    fields: p.presetFields
      ? p.presetFields.map(toTaskFieldDraft)
      : p.fields.map(([label, type, options, need]) => ({
          ...blankTaskField(),
          key: toKey(label), label, type, options,
          required: need === 'required', required_on_submit: need === 'submit', show_on_card: need === 'required',
        })),
  }
}

function blankDraft() {
  return {
    code: '', codeEdited: false, name: '', discipline: 'general', estimation_unit: 'minutes', requires_review: false,
    default_estimate_minutes: '', review_rounds_included: '', archived: false, fields: [], outcomes: [],
    response: Object.fromEntries(PRIORITIES.map((p) => [p, ''])), resolution: Object.fromEntries(PRIORITIES.map((p) => [p, ''])),
  }
}

function toDraft(t) {
  return {
    code: t.code, codeEdited: true, name: t.name, discipline: t.discipline, estimation_unit: t.estimation_unit,
    requires_review: t.requires_review, default_estimate_minutes: t.default_estimate_minutes ?? '',
    review_rounds_included: t.review_rounds_included ?? '', archived: t.archived,
    fields: t.fields.map(toTaskFieldDraft),
    outcomes: t.outcomes.map((o) => ({ ...o, id: rowId(), codeEdited: true, follow_up_in_days: o.follow_up_in_days ?? '' })),
    response: Object.fromEntries(PRIORITIES.map((p) => [p, t.response_sla_minutes?.[p] ?? ''])),
    resolution: Object.fromEntries(PRIORITIES.map((p) => [p, t.resolution_sla_minutes?.[p] ?? ''])),
  }
}

const splitOptions = (text) => [...new Set(text.split(',').map((o) => o.trim()).filter(Boolean))]
const slaMap = (values) => {
  const entries = PRIORITIES.filter((p) => String(values[p]).trim() !== '').map((p) => [p, Number(values[p])])
  return entries.length ? Object.fromEntries(entries) : null
}

function checkFieldRows(rows, problems) {
  const keys = rows.map((f) => f.key)
  for (const f of rows) {
    if (!f.label.trim()) problems[f.id] = 'Enter a label.'
    else if (!KEY_PATTERN.test(f.key)) problems[f.id] = 'The key must start with a letter and use only a–z, 0–9 and _.'
    else if (RESERVED_KEYS.has(f.key)) problems[f.id] = `“${f.key}” is used by the system; choose another key.`
    else if (keys.filter((k) => k === f.key).length > 1) problems[f.id] = 'Two fields use this key.'
    else if (['choice', 'multi_choice'].includes(f.type) && splitOptions(f.options).length < 2) problems[f.id] = 'A choice list needs at least two options.'
    else if (f.type === 'entries' && !(f.fields || []).length) problems[f.id] = 'Add at least one column for this entries box.'
    else if (f.showWhenInput && !(f.showWhenValues || []).length) problems[f.id] = 'Pick at least one value under “Show only when”, or show always.'
    else if (f.showWhenInput && f.showWhenInput === f.key) problems[f.id] = 'A field cannot depend on itself.'
    if (f.type === 'entries' && (f.fields || []).length) checkFieldRows(f.fields, problems)
  }
}

// Problems in the draft before sending: { field: issue } plus per-row issues by row id.
function draftProblems(draft, isNew) {
  const problems = {}
  if (isNew && !KEY_PATTERN.test(draft.code)) problems.code = 'Start with a letter; use a–z, 0–9 and _.'
  if (!draft.name.trim()) problems.name = 'Enter a name.'
  if (!KEY_PATTERN.test(draft.discipline)) problems.discipline = 'Use a–z, 0–9 and _.'
  checkFieldRows(draft.fields, problems)
  const codes = draft.outcomes.map((o) => o.code)
  for (const o of draft.outcomes) {
    if (!o.label.trim()) problems[o.id] = 'Enter a label.'
    else if (!KEY_PATTERN.test(o.code)) problems[o.id] = 'The code must start with a letter and use only a–z, 0–9 and _.'
    else if (codes.filter((c) => c === o.code).length > 1) problems[o.id] = 'Two outcomes use this code.'
  }
  for (const kind of ['response', 'resolution']) {
    if (PRIORITIES.some((p) => String(draft[kind][p]).trim() !== '' && !(Number(draft[kind][p]) >= 1))) problems[kind] = 'Targets are whole minutes, at least 1.'
  }
  return problems
}

function toBody(draft, isNew) {
  const body = {
    name: draft.name.trim(),
    discipline: draft.discipline,
    estimation_unit: draft.estimation_unit,
    requires_review: draft.requires_review,
    default_estimate_minutes: draft.default_estimate_minutes === '' ? null : Number(draft.default_estimate_minutes),
    review_rounds_included: draft.review_rounds_included === '' ? null : Number(draft.review_rounds_included),
    fields: draft.fields.map((f) => taskFieldBody(f, false)),
    outcomes: draft.outcomes.map((o) => ({
      code: o.code, label: o.label.trim(), kind: o.kind, follow_up_in_days: o.follow_up_in_days === '' ? null : Number(o.follow_up_in_days),
    })),
    response_sla_minutes: slaMap(draft.response),
    resolution_sla_minutes: slaMap(draft.resolution),
  }
  if (isNew) {
    body.code = draft.code
    if (body.default_estimate_minutes === null) delete body.default_estimate_minutes
    if (body.review_rounds_included === null) delete body.review_rounds_included
  } else {
    body.archived = draft.archived
    if (body.default_estimate_minutes === null) delete body.default_estimate_minutes
  }
  return body
}

function TaskTypeEditor({ orgId, existing, initial, takenCodes = [], onClose }) {
  const isNew = !existing
  // "Site visit" -> "site_visit", or "site_visit_2" when a type already has it.
  const codeFor = (name) => uniqueCode(toKey(name), takenCodes, { sep: '_' })
  // A ready example's code can match a type made from it before: number it too.
  const [draft, setDraft] = useState(() => (isNew && !initial.codeEdited && initial.code ? { ...initial, code: uniqueCode(initial.code, takenCodes, { sep: '_' }) } : initial))
  const [problems, setProblems] = useState({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const set = (key, value) => setDraft((d) => ({ ...d, [key]: value }))
  const fieldErrors = getFieldErrors(error)

  const setName = (name) => setDraft((d) => ({ ...d, name, ...(isNew && !d.codeEdited ? { code: codeFor(name) } : {}) }))
  const updateRow = (list, id, changes) => setDraft((d) => ({ ...d, [list]: d[list].map((r) => (r.id === id ? { ...r, ...changes } : r)) }))
  const removeRow = (list, id) => setDraft((d) => ({ ...d, [list]: d[list].filter((r) => r.id !== id) }))
  const moveRow = (list, id, delta) =>
    setDraft((d) => {
      const rows = [...d[list]]
      const index = rows.findIndex((r) => r.id === id)
      const target = index + delta
      if (target < 0 || target >= rows.length) return d
      ;[rows[index], rows[target]] = [rows[target], rows[index]]
      return { ...d, [list]: rows }
    })

  async function save(e) {
    e.preventDefault()
    const found = draftProblems(draft, isNew)
    setProblems(found)
    if (Object.keys(found).length) return
    setError(null)
    setBusy(true)
    try {
      const body = toBody(draft, isNew)
      if (isNew) await setupApi.createTaskType(orgId, body)
      else await setupApi.updateTaskType(orgId, existing.id, body)
      invalidate(['task-types', orgId])
      onClose()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  const knownDiscipline = draft.discipline in DISCIPLINES
  const [more, setMore] = useState(false)
  const moreHasProblem = Boolean(problems.code || fieldErrors.code || problems.response || problems.resolution || draft.outcomes.some((o) => problems[o.id]))
  return (
    <form className="panel tt-editor" onSubmit={save}>
      <h2 style={{ marginTop: 0, fontSize: 18 }}>{isNew ? 'New task type' : `Edit “${existing.name}”`}</h2>
      <ErrorBanner error={Object.keys(fieldErrors).length ? null : error} />

      <section className="tt-block">
        <h3><span className="tt-step-no">1</span> Name the work</h3>
        <div className="grid-3">
          <div className="field">
            <label htmlFor="tt_name">What is this work called? *</label>
            <input id="tt_name" required autoFocus value={draft.name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Instagram post" />
            {problems.name && <div className="field-error">{problems.name}</div>}
          </div>
          <div className="field">
            <label htmlFor="tt_discipline">Kind of work</label>
            <select id="tt_discipline" value={knownDiscipline ? draft.discipline : '__own'} onChange={(e) => set('discipline', e.target.value === '__own' ? '' : e.target.value)}>
              {Object.entries(DISCIPLINES).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
              <option value="__own">Another one…</option>
            </select>
            {!knownDiscipline && (
              <input aria-label="Your kind of work" style={{ marginTop: 6 }} placeholder="e.g. legal, hr, finance" value={draft.discipline} onChange={(e) => set('discipline', toKey(e.target.value) || e.target.value)} />
            )}
            <div className="hint">Groups similar types together on this page.</div>
            {problems.discipline && <div className="field-error">{problems.discipline}</div>}
          </div>
        </div>
        <label className="inline-check">
          <input type="checkbox" checked={draft.requires_review} onChange={(e) => set('requires_review', e.target.checked)} />
          Someone checks it before it counts as done
        </label>
        {draft.requires_review && (
          <div className="field tt-narrow">
            <label htmlFor="tt_rounds">How many corrections are included?</label>
            <input id="tt_rounds" type="number" min={1} max={20} value={draft.review_rounds_included} onChange={(e) => set('review_rounds_included', e.target.value)} />
            <div className="hint">After this many, the reviewer sees a flag that the work is going round again.</div>
          </div>
        )}
      </section>

      <section className="tt-block">
        <h3><span className="tt-step-no">2</span> What should the person fill in?</h3>
        <p className="muted small" style={{ marginTop: 0 }}>
          Each one becomes a box on the task (or pick “Multiple entries” for tables like audit findings). Conditional rules can show boxes only for matching values or priority.
        </p>
        <TaskFieldRows
          rows={draft.fields}
          onChange={(fields) => set('fields', fields)}
          problems={problems}
        />
      </section>

      <details className="tt-block tt-more" open={more || moreHasProblem} onToggle={(e) => setMore(e.currentTarget.open)}>
        <summary><span className="tt-step-no">3</span> More options <small>(you can skip these)</small></summary>

        <div className="grid-3">
          <div className="field">
            <label htmlFor="tt_unit">Work is measured in</label>
            <select id="tt_unit" value={draft.estimation_unit} onChange={(e) => set('estimation_unit', e.target.value)}>
              {Object.entries(ESTIMATION_UNITS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
            </select>
          </div>
          <div className="field">
            <label htmlFor="tt_estimate">Usual time needed (minutes)</label>
            <input id="tt_estimate" type="number" min={1} value={draft.default_estimate_minutes} onChange={(e) => set('default_estimate_minutes', e.target.value)} placeholder="e.g. 120" />
          </div>
          <div className="field">
            <label htmlFor="tt_code">Short code</label>
            <input id="tt_code" className="mono-input" disabled={!isNew} value={draft.code} onChange={(e) => setDraft((d) => ({ ...d, code: e.target.value, codeEdited: true }))} />
            {(problems.code || fieldErrors.code) && <div className="field-error">{problems.code || fieldErrors.code}</div>}
            <div className="hint">{isNew ? 'Made from the name. It can’t be changed later.' : 'Fixed once made.'}</div>
          </div>
        </div>
        {!isNew && (
          <label className="inline-check">
            <input type="checkbox" checked={draft.archived} onChange={(e) => set('archived', e.target.checked)} />
            Stop using this type (its old tasks stay; no new ones)
          </label>
        )}

        <div className="subpanel">
          <div className="subpanel-title">How it turned out (optional)</div>
          <p className="muted small" style={{ marginTop: 0 }}>
            A result picked when the task is handed in, such as “Interested” or “Not interested” for a call. A result can also schedule a follow-up task some days later.
          </p>
          {draft.outcomes.map((o) => (
            <div key={o.id} className="editor-row">
              <div className="editor-row-main">
                <input aria-label="Result" placeholder="e.g. Left voicemail" value={o.label} onChange={(e) => updateRow('outcomes', o.id, { label: e.target.value, ...(o.codeEdited ? {} : { code: toKey(e.target.value) }) })} />
                <select aria-label="Was it good?" value={o.kind} onChange={(e) => updateRow('outcomes', o.id, { kind: e.target.value })}>
                  {Object.entries(OUTCOME_KINDS).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                </select>
                <input aria-label="Follow up after days" type="number" min={0} max={365} placeholder="Follow up in … days" value={o.follow_up_in_days} onChange={(e) => updateRow('outcomes', o.id, { follow_up_in_days: e.target.value })} />
                {((o.label.trim() && !o.code) || problems[o.id]) && (
                  <input aria-label="Code" className="mono-input" placeholder="code" value={o.code} onChange={(e) => updateRow('outcomes', o.id, { code: e.target.value, codeEdited: true })} />
                )}
              </div>
              <div className="editor-row-flags">
                <button type="button" className="btn danger-outline small-btn" onClick={() => removeRow('outcomes', o.id)}>Remove</button>
              </div>
              {problems[o.id] && <div className="field-error">{problems[o.id]}</div>}
            </div>
          ))}
          <button type="button" className="btn secondary small-btn" onClick={() => set('outcomes', [...draft.outcomes, { id: rowId(), code: '', codeEdited: false, label: '', kind: 'neutral', follow_up_in_days: '' }])}>
            + Add a result
          </button>
        </div>

        <div className="subpanel">
          <div className="subpanel-title">Time limits (optional)</div>
          <p className="muted small" style={{ marginTop: 0 }}>
            In minutes, by how urgent the task is. “Start within” counts until someone begins; “Finish within” until it is done (and sets the due date if none was given). Leave empty for no limit.
          </p>
          <div className="tt-table-wrap">
            <table className="sla-table">
              <thead>
                <tr><th /> {PRIORITIES.map((p) => <th key={p}>{TASK_PRIORITY_LABELS[p]}</th>)}</tr>
              </thead>
              <tbody>
                {[['response', 'Start within'], ['resolution', 'Finish within']].map(([kind, label]) => (
                  <tr key={kind}>
                    <th scope="row">{label}</th>
                    {PRIORITIES.map((p) => (
                      <td key={p}>
                        <input
                          aria-label={`${label}, ${TASK_PRIORITY_LABELS[p]}`}
                          type="number"
                          min={1}
                          value={draft[kind][p]}
                          onChange={(e) => set(kind, { ...draft[kind], [p]: e.target.value })}
                        />
                        {draft[kind][p] && <div className="hint">{formatTarget(Number(draft[kind][p]))}</div>}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {(problems.response || problems.resolution) && <div className="field-error">{problems.response || problems.resolution}</div>}
        </div>
      </details>

      <div className="row-actions tt-save">
        <button className="btn" type="submit" disabled={busy} aria-busy={busy}>{isNew ? 'Save task type' : 'Save changes'}</button>
        <button className="btn secondary" type="button" onClick={onClose}>Cancel</button>
      </div>
    </form>
  )
}

function watchableTaskInputs(rows, excludeKey, outerRows = null) {
  const inputs = []
  const optionsByInput = {}
  const addFrom = (list) => {
    for (const r of list || []) {
      if (!r.key || r.key === excludeKey) continue
      if (r.type === 'boolean') {
        inputs.push({ key: r.key, label: r.label.trim() || r.key })
        optionsByInput[r.key] = [
          { value: 'true', label: 'Yes' },
          { value: 'false', label: 'No' },
        ]
      } else if (r.type === 'choice') {
        const opts = splitOptions(r.options)
        if (opts.length) {
          inputs.push({ key: r.key, label: r.label.trim() || r.key })
          optionsByInput[r.key] = opts.map((o) => ({ value: o, label: o }))
        }
      }
    }
  }
  addFrom(rows)
  if (outerRows) addFrom(outerRows)
  inputs.push({ key: 'priority', label: 'Priority' })
  optionsByInput.priority = PRIORITIES.map((p) => ({ value: p, label: TASK_PRIORITY_LABELS[p] }))
  return { inputs, optionsByInput }
}

function TaskFieldConditionEditor({ row, rows, outerRows, onUpdate }) {
  const { inputs, optionsByInput } = watchableTaskInputs(rows, row.key, outerRows)
  const known = inputs.some((i) => i.key === row.showWhenInput)
  const options = optionsByInput[row.showWhenInput] || []
  const listed = new Set(options.map((o) => o.value))
  const choices = [
    ...options,
    ...(row.showWhenValues || [])
      .filter((v) => !listed.has(v))
      .map((v) => ({ value: v, label: `${v} (no longer listed)` })),
  ]
  const toggleVal = (val, on) =>
    onUpdate({
      showWhenValues: on
        ? [...(row.showWhenValues || []), val]
        : (row.showWhenValues || []).filter((v) => v !== val),
    })

  return (
    <div>
      <select
        aria-label="When box shows"
        value={row.showWhenInput || ''}
        onChange={(e) => onUpdate({ showWhenInput: e.target.value, showWhenValues: [] })}
      >
        <option value="">Show always</option>
        {inputs.map((i) => (
          <option key={i.key} value={i.key}>
            Show only when {i.label} is…
          </option>
        ))}
        {row.showWhenInput && !known && (
          <option value={row.showWhenInput}>Show only when {row.showWhenInput} is…</option>
        )}
      </select>
      {row.showWhenInput && (
        <div className="field-rule-values" style={{ display: 'flex', flexWrap: 'wrap', gap: '6px 14px', marginTop: 6 }}>
          {choices.map((c) => (
            <label key={c.value} className="inline-check">
              <input
                type="checkbox"
                checked={(row.showWhenValues || []).includes(c.value)}
                onChange={(e) => toggleVal(c.value, e.target.checked)}
              />
              {c.label}
            </label>
          ))}
        </div>
      )}
    </div>
  )
}

function TaskFieldRows({ rows, onChange, problems, isSubField = false, outerRows = null }) {
  const typeList = isSubField ? SCALAR_TASK_FIELD_TYPES : FIELD_TYPES
  const update = (id, changes) => onChange(rows.map((r) => (r.id === id ? { ...r, ...changes } : r)))
  const remove = (id) => onChange(rows.filter((r) => r.id !== id))
  const move = (id, delta) => {
    const next = [...rows]
    const index = next.findIndex((r) => r.id === id)
    const target = index + delta
    if (target < 0 || target >= next.length) return
    ;[next[index], next[target]] = [next[target], next[index]]
    onChange(next)
  }

  return (
    <>
      {rows.map((f, index) => (
        <div key={f.id} className="tt-field editor-row">
          <div className="tt-field-main">
            <input
              aria-label="Box name"
              placeholder={isSubField ? 'Column name, e.g. Problem type' : 'Box name, e.g. Platform'}
              value={f.label}
              onChange={(e) =>
                update(f.id, { label: e.target.value, ...(f.keyEdited ? {} : { key: toKey(e.target.value) }) })
              }
            />
            <select
              aria-label="Kind of answer"
              value={f.type}
              onChange={(e) => update(f.id, { type: e.target.value })}
            >
              {typeList.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
            {['choice', 'multi_choice'].includes(f.type) && (
              <input
                aria-label="Choices"
                placeholder="Choices, separated by commas"
                value={f.options}
                onChange={(e) => update(f.id, { options: e.target.value })}
              />
            )}
            {((f.label.trim() && !f.key) || problems[f.id]) && (
              <input
                aria-label="Key"
                className="mono-input"
                placeholder="key (letters and _)"
                value={f.key}
                onChange={(e) => update(f.id, { key: e.target.value, keyEdited: true })}
              />
            )}
          </div>
          <div className="tt-field-main" style={{ marginBottom: 10 }}>
            <input
              aria-label="Help text"
              placeholder="Help text under box (optional)"
              maxLength={255}
              value={f.help || ''}
              onChange={(e) => update(f.id, { help: e.target.value })}
            />
            <TaskFieldConditionEditor
              row={f}
              rows={rows}
              outerRows={outerRows}
              onUpdate={(patch) => update(f.id, patch)}
            />
          </div>
          <div className="editor-row-flags">
            <label className="inline-check">
              <input
                type="checkbox"
                checked={Boolean(f.required)}
                onChange={(e) => update(f.id, { required: e.target.checked })}
              />
              {isSubField ? 'Needed per item' : 'Needed to create the task'}
            </label>
            <label className="inline-check">
              <input
                type="checkbox"
                checked={Boolean(f.required_on_submit)}
                onChange={(e) => update(f.id, { required_on_submit: e.target.checked })}
              />
              Needed to hand it in
            </label>
            {!isSubField && (
              <label className="inline-check">
                <input
                  type="checkbox"
                  checked={Boolean(f.show_on_card)}
                  onChange={(e) => update(f.id, { show_on_card: e.target.checked })}
                />
                Show on the card
              </label>
            )}
            <button
              type="button"
              className="btn secondary small-btn"
              disabled={index === 0}
              onClick={() => move(f.id, -1)}
              aria-label="Move up"
            >
              ↑
            </button>
            <button
              type="button"
              className="btn secondary small-btn"
              disabled={index === rows.length - 1}
              onClick={() => move(f.id, 1)}
              aria-label="Move down"
            >
              ↓
            </button>
            <button type="button" className="btn danger-outline small-btn" onClick={() => remove(f.id)}>
              Remove
            </button>
          </div>
          {!isSubField && f.type === 'entries' && (
            <div className="subpanel" style={{ marginTop: 12, marginBottom: 4 }}>
              <div className="subpanel-head">
                <div className="subpanel-title">Columns inside each item row</div>
                <label className="inline-check small" style={{ marginBottom: 8 }}>
                  <input
                    type="checkbox"
                    checked={Boolean(f.allow_custom_fields)}
                    onChange={(e) => update(f.id, { allow_custom_fields: e.target.checked })}
                  />
                  Allow assignee custom fields per row
                </label>
              </div>
              <TaskFieldRows
                rows={f.fields || []}
                onChange={(subFields) => update(f.id, { fields: subFields })}
                problems={problems}
                isSubField
                outerRows={rows}
              />
            </div>
          )}
          {problems[f.id] && <div className="field-error">{problems[f.id]}</div>}
        </div>
      ))}
      <button
        type="button"
        className="btn secondary small-btn"
        onClick={() => onChange([...rows, blankTaskField()])}
      >
        {isSubField ? '+ Add a column' : '+ Add a box'}
      </button>
    </>
  )
}
