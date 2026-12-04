import { useState } from 'react'
import { Link } from 'react-router-dom'
import { recurringApi, routingApi, setupApi, tasksApi } from '@/features/delivery/api.js'
import AssigneeOptions from '@/features/delivery/components/AssigneeOptions.jsx'
import { PLAYBOOK_LABEL, fillTitle } from '@/features/delivery/playbooks.js'
import { projectTasksQuery } from '@/features/delivery/projectTasks.js'
import useAssignablePeople from '@/features/delivery/useAssignablePeople.js'
import useTaskReviewers from '@/features/delivery/useTaskReviewers.js'
import { SUBJECT_TYPES, dueAtFromDate, formatDay } from '@/features/delivery/utils.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { invalidate, useLookup, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'

const DAYS = Array.from({ length: 28 }, (_, i) => i + 1)

// 1st, 2nd, 3rd, 4th … 11th, 12th, 13th … 21st.
function ordinal(n) {
  const endings = ['th', 'st', 'nd', 'rd']
  const rest = n % 100
  return `${n}${endings[(rest - 20) % 10] || endings[rest] || endings[0]}`
}

const WEEKDAYS = [['MO', 'Monday'], ['TU', 'Tuesday'], ['WE', 'Wednesday'], ['TH', 'Thursday'], ['FR', 'Friday'], ['SA', 'Saturday'], ['SU', 'Sunday']]

// The rule text the service form makes, for how often and the day chosen.
export function ruleFor(how, dayOfMonth, weekday) {
  if (how === 'daily') return 'FREQ=DAILY'
  if (how === 'weekly') return `FREQ=WEEKLY;BYDAY=${weekday}`
  return `FREQ=MONTHLY;BYMONTHDAY=${dayOfMonth}`
}

// "FREQ=MONTHLY;BYMONTHDAY=5" read back as words; anything else is shown as it is.
function describe(rule) {
  if (/^FREQ=DAILY$/.test(rule)) return 'Every day'
  const weekly = /FREQ=WEEKLY/.test(rule) && rule.match(/BYDAY=([A-Z]{2})/)
  if (weekly) return `Every ${WEEKDAYS.find(([code]) => code === weekly[1])?.[1] ?? 'week'}`
  const monthly = /FREQ=MONTHLY/.test(rule) && rule.match(/BYMONTHDAY=(\d+)/)
  return monthly ? `Every month on the ${ordinal(Number(monthly[1]))}` : rule
}

// The day of the month a monthly rule runs on, or null for any other rule.
function monthDay(rule) {
  const monthly = /FREQ=MONTHLY/.test(rule) && rule.match(/BYMONTHDAY=(\d+)/)
  return monthly ? Number(monthly[1]) : null
}

const labelList = (text) => text.split(',').map((t) => t.trim()).filter(Boolean)

// The list answers a time without its zone ("2026-11-30T18:30:00", meaning UTC), which the browser
// would read as local time and show a day early. A time with a zone is shown as it is.
function day(iso) {
  if (!iso) return '—'
  return formatDay(/(Z|[+-]\d\d:?\d\d)$/.test(iso) ? iso : `${iso}Z`)
}

const browserZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'
  } catch {
    return 'UTC'
  }
}

// What this client is given, in one place: the services that follow a checklist, once or every
// month. One button adds one. A one-time service is a task with every item to tick, made now; a
// monthly one is made by delivery's worker (live server) on the chosen day, by itself.
export default function ProjectServices({ orgId, project, names }) {
  const { user: me } = useAuth()
  const [adding, setAdding] = useState(false)
  const [notice, setNotice] = useState(null)
  const canAdd = hasAccess(me, ACCESS.manageTasks)
  const { data, error, loading, reload } = useQuery(
    ['recurring-rules', orgId, project.id],
    ({ signal }) => recurringApi.list(orgId, project.id, { signal }),
    { enabled: Boolean(orgId) }
  )
  const { data: templates } = useQuery(['task-templates', orgId], ({ signal }) => setupApi.taskTemplates(orgId, { signal }), {
    enabled: Boolean(orgId),
  })
  const rules = (data?.data ?? []).filter((r) => r.status !== 'ended')
  const titleOf = (code) => (templates ?? []).find((t) => t.code === code)?.title_template ?? code

  // The tasks the monthly rules made for this project (all of them, finished too), to show how the
  // latest one is going. A task made by a rule is titled "<checklist> · <day>".
  const { data: made } = useQuery(
    ['tasks', orgId, { project: project.id, services: true }],
    ({ signal }) => tasksApi.list(orgId, projectTasksQuery(project.id), { signal }),
    { enabled: Boolean(orgId) && rules.length > 0 }
  )
  // Delivery says which checklist a task came from; a task made before it did is matched by title.
  const latestFor = (rule) =>
    (made?.data ?? [])
      .filter((t) => t.source === 'recurring' && (t.template
        ? t.template.code === rule.template_code
        : t.title.startsWith(`${titleOf(rule.template_code)} · `)))
      .sort((a, b) => b.code.localeCompare(a.code))[0] ?? null

  return (
    <section className="panel" style={{ marginBottom: 16 }}>
      <div className="section-head">
        <div>
          <h2 style={{ margin: 0, fontSize: 17 }}>Services for this client</h2>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Work that follows a checklist, such as social media. Add it once, or have it made again every day, week or month, with the same steps each time.
          </p>
        </div>
        <div className="row-actions">
          {hasAccess(me, ACCESS.deliverySetup) && <Link className="small" to="/playbooks">Edit checklists</Link>}
          {canAdd && !adding && <button className="btn" onClick={() => { setNotice(null); setAdding(true) }}>+ Add a service</button>}
        </div>
      </div>

      {notice && (
        <div className="alert success">
          {notice.text} {notice.taskId && <Link to={`/tasks/${notice.taskId}`}>Open it</Link>}
        </div>
      )}
      <ErrorBanner error={error} onRetry={reload} />

      {adding && (
        <AddService
          orgId={orgId}
          project={project}
          names={names}
          templates={templates ?? []}
          onClose={() => setAdding(false)}
          onDone={(result) => {
            setAdding(false)
            setNotice(result)
          }}
        />
      )}

      {loading ? null : rules.length === 0 ? (
        !adding && (
          <p className="muted small" style={{ margin: '8px 0 0' }}>
            Nothing repeats for this client yet. Checklists you add once show in the task list below.
          </p>
        )
      ) : (
        <ul style={{ margin: '8px 0 0', padding: 0, listStyle: 'none' }}>
          {rules.map((r) => (
            <RuleRow
              key={r.id}
              orgId={orgId}
              project={project}
              rule={r}
              title={titleOf(r.template_code)}
              names={names}
              canChange={canAdd}
              latest={latestFor(r)}
            />
          ))}
        </ul>
      )}
    </section>
  )
}

// One monthly service: what it makes and for whom, and (for task managers) pause, resume, stop
// for good, or change it. Every change sends the version it was made against.
function RuleRow({ orgId, project, rule, title, names, canChange, latest }) {
  const [editing, setEditing] = useState(false)
  const [stopping, setStopping] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const paused = rule.status === 'paused'

  async function change(body) {
    setError(null)
    setBusy(true)
    try {
      await recurringApi.update(orgId, rule, body)
      invalidate(['recurring-rules', orgId, project.id])
      setEditing(false)
      setStopping(false)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <li style={{ padding: '8px 0', borderTop: '1px solid var(--line)' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
        <strong>
          {title}
          {paused && <span className="muted"> · paused</span>}
        </strong>
        {canChange && !editing && (
          <div className="row-actions">
            <button className="btn secondary small-btn" disabled={busy} onClick={() => change({ status: paused ? 'active' : 'paused' })}>
              {paused ? 'Resume' : 'Pause'}
            </button>
            <button className="btn secondary small-btn" disabled={busy} onClick={() => setEditing(true)}>Change</button>
            {stopping ? (
              <>
                <button className="btn danger small-btn" disabled={busy} onClick={() => change({ status: 'ended' })}>Stop for good</button>
                <button className="btn secondary small-btn" disabled={busy} onClick={() => setStopping(false)}>Keep it</button>
              </>
            ) : (
              <button className="btn secondary small-btn" disabled={busy} onClick={() => setStopping(true)}>Stop</button>
            )}
          </div>
        )}
      </div>
      <div className="muted small">
        {describe(rule.rrule)} · {names.unitName(rule.owning_unit)}
        {rule.assignee ? ` · given to ${names.personName(rule.assignee)}` : ''}
        {rule.reviewer ? ` · checked by ${names.personName(rule.reviewer)}` : ''}
        {rule.due_in_days != null ? ` · due ${rule.due_in_days} day${rule.due_in_days === 1 ? '' : 's'} later` : ''}
        {!paused && rule.next_run_at ? ` · next: ${day(rule.next_run_at)}` : ''}
        {rule.ends_at ? ` · until ${day(rule.ends_at)}` : ''}
        {rule.labels?.length > 0 ? ` · ${rule.labels.join(', ')}` : ''}
      </div>
      {stopping && (
        <div className="hint">Stopping is final: no more tasks are made, and the ones already made stay. To stop for a while, pause it.</div>
      )}
      {paused && <div className="hint">Paused: nothing is made. Resuming makes the next one on its next day; the ones missed aren’t made.</div>}
      <ErrorBanner error={error} />
      {editing ? (
        <EditRule orgId={orgId} rule={rule} names={names} busy={busy} onSave={change} onCancel={() => setEditing(false)} />
      ) : (
        <LatestProgress task={latest} />
      )}
    </li>
  )
}

const sameDoerAndChecker = (value) => Boolean(value.assignee) && value.assignee === value.reviewer

// Who does and checks each task a rule makes, when it is due and its tags: shared by adding and changing.
function TaskPeopleFields({ orgId, teamId, names, value, onChange, idPrefix }) {
  const { user: me } = useAuth()
  const assignable = useAssignablePeople(orgId, teamId)
  const reviewers = useTaskReviewers(orgId)
  const checkers = names.people ?? reviewers.people
  const set = (key, v) => onChange({ ...value, [key]: v })
  return (
    <>
      <div className="grid-3">
        <div className="field">
          <label htmlFor={`${idPrefix}_assignee`}>Who does it?</label>
          <select id={`${idPrefix}_assignee`} value={value.assignee} onChange={(e) => set('assignee', e.target.value)}>
            <option value="">The team (its usual way of giving out work)</option>
            <AssigneeOptions people={assignable.people} me={me} />
          </select>
        </div>
        <div className="field">
          <label htmlFor={`${idPrefix}_reviewer`}>Who checks it?</label>
          <select id={`${idPrefix}_reviewer`} value={value.reviewer} onChange={(e) => set('reviewer', e.target.value)}>
            <option value="">Anyone allowed to review</option>
            {checkers.map((u) => (
              <option key={u.id} value={u.id}>{u.id === me?.id ? `${u.name} (you)` : u.name}</option>
            ))}
          </select>
          {sameDoerAndChecker(value) && <div className="field-error">Someone else must check it.</div>}
        </div>
        <div className="field">
          <label htmlFor={`${idPrefix}_due`}>Due how many days after it’s made?</label>
          <input
            id={`${idPrefix}_due`} type="number" min="0" max="366" placeholder="No due date"
            value={value.dueInDays} onChange={(e) => set('dueInDays', e.target.value)}
          />
        </div>
      </div>
      <div className="field" style={{ maxWidth: 420 }}>
        <label htmlFor={`${idPrefix}_labels`}>Tags <span className="muted">(optional, comma-separated)</span></label>
        <input id={`${idPrefix}_labels`} value={value.labels} onChange={(e) => set('labels', e.target.value)} placeholder="e.g. smm, monthly" />
      </div>
    </>
  )
}

const peopleFrom = (rule) => ({
  assignee: rule?.assignee?.id ?? '',
  reviewer: rule?.reviewer?.id ?? '',
  dueInDays: rule?.due_in_days ?? '',
  labels: (rule?.labels ?? []).join(', '),
})

// The API's fields for TaskPeopleFields' values, for a change: null clears one.
const peopleBody = (value) => ({
  assignee_user_id: value.assignee || null,
  reviewer_user_id: value.reviewer || null,
  due_in_days: value.dueInDays === '' ? null : Number(value.dueInDays),
  labels: labelList(value.labels),
})

// The same for a new rule: only what was filled in.
const newRuleFields = (value) =>
  Object.fromEntries(Object.entries(peopleBody(value)).filter(([, v]) => v !== null && !(Array.isArray(v) && v.length === 0)))

function EditRule({ orgId, rule, names, busy, onSave, onCancel }) {
  const [teamId, setTeamId] = useState(rule.owning_unit?.id ?? '')
  const [dayOfMonth, setDayOfMonth] = useState(monthDay(rule.rrule))
  const [endsOn, setEndsOn] = useState(rule.ends_at ? rule.ends_at.slice(0, 10) : '')
  const [people, setPeople] = useState(peopleFrom(rule))
  const units = (names.units ?? []).filter((u) => u.status !== 'inactive')

  function save(e) {
    e.preventDefault()
    const body = { ...peopleBody(people), ends_at: endsOn ? new Date(`${endsOn}T23:59:59`).toISOString() : null }
    if (teamId && teamId !== rule.owning_unit?.id) body.owning_unit_id = teamId
    if (dayOfMonth && dayOfMonth !== monthDay(rule.rrule)) body.rrule = `FREQ=MONTHLY;BYMONTHDAY=${dayOfMonth}`
    onSave(body)
  }

  return (
    <form onSubmit={save} style={{ margin: '8px 0' }}>
      <div className="grid-3">
        <div className="field">
          <label htmlFor={`rule_${rule.id}_team`}>Which team does it?</label>
          <select id={`rule_${rule.id}_team`} value={teamId} onChange={(e) => setTeamId(e.target.value)}>
            {!units.some((u) => u.id === teamId) && teamId && <option value={teamId}>{names.unitName({ id: teamId })}</option>}
            {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        </div>
        {dayOfMonth !== null && (
          <div className="field">
            <label htmlFor={`rule_${rule.id}_day`}>Make it on day</label>
            <select id={`rule_${rule.id}_day`} value={dayOfMonth} onChange={(e) => setDayOfMonth(Number(e.target.value))}>
              {DAYS.map((d) => <option key={d} value={d}>{ordinal(d)} of every month</option>)}
            </select>
            {dayOfMonth !== monthDay(rule.rrule) && <div className="hint">The next one is then made on the next {ordinal(dayOfMonth)}.</div>}
          </div>
        )}
        <div className="field">
          <label htmlFor={`rule_${rule.id}_end`}>Stop after <span className="muted">(optional)</span></label>
          <input id={`rule_${rule.id}_end`} type="date" value={endsOn} onChange={(e) => setEndsOn(e.target.value)} />
        </div>
      </div>
      <TaskPeopleFields orgId={orgId} teamId={teamId} names={names} value={people} onChange={setPeople} idPrefix={`rule_${rule.id}`} />
      <div className="row-actions">
        <button className="btn" type="submit" disabled={busy || sameDoerAndChecker(people)} aria-busy={busy}>Save</button>
        <button className="btn secondary" type="button" onClick={onCancel}>Cancel</button>
      </div>
    </form>
  )
}

// How the latest task a monthly service made is going: its ticked items out of all, as a bar.
function LatestProgress({ task }) {
  if (!task) return <div className="muted small" style={{ marginTop: 4 }}>Nothing made yet. The first one appears on its day.</div>
  const total = task.checklist?.length ?? 0
  const done = (task.checklist ?? []).filter((i) => i.done).length
  const finished = task.status === 'done'
  const pct = finished ? 100 : total ? Math.round((done / total) * 100) : 0
  return (
    <div style={{ marginTop: 6 }}>
      <div className="small" style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
        <Link to={`/tasks/${task.id}`}>{task.title}</Link>
        <span className="muted">{finished ? '✓ Done' : total ? `${done}/${total} steps done` : 'Not started'}</span>
      </div>
      <div aria-hidden="true" style={{ height: 6, borderRadius: 3, background: 'var(--line)', marginTop: 4, overflow: 'hidden' }}>
        <div style={{ width: `${pct}%`, height: '100%', background: finished ? '#1baf7a' : 'var(--brand)' }} />
      </div>
    </div>
  )
}

function AddService({ orgId, project, names, templates, onClose, onDone }) {
  const [how, setHow] = useState('monthly') // 'once' | 'daily' | 'weekly' | 'monthly'
  const [templateCode, setTemplateCode] = useState('')
  const [dayOfMonth, setDayOfMonth] = useState(1)
  const [weekday, setWeekday] = useState('MO')
  const repeats = how !== 'once'
  const [unitId, setUnitId] = useState('')
  const [endsOn, setEndsOn] = useState('')
  const [assigneeId, setAssigneeId] = useState('') // "Once, now" only: the person who does it
  const [dueDate, setDueDate] = useState('') // "Once, now" only: it shows as late after this day
  // A repeating service: who does and checks each task it makes, its due days and tags.
  const [ruleFields, setRuleFields] = useState(peopleFrom(null))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const { user: me } = useAuth()

  const template = templates.find((t) => t.code === templateCode)
  // The team the company's routing rules give this kind of work, else the project's own team.
  const { data: routed } = useLookup(
    ['task-routing', orgId, template?.task_type?.code ?? 'none', 'none'],
    ({ signal }) => routingApi.route(orgId, template.task_type.code, null, { signal }),
    { enabled: Boolean(template) }
  )
  const team = unitId || routed?.unit?.id || project.owning_unit?.id || ''
  const { people } = useAssignablePeople(orgId, team)
  const units = (names.units ?? []).filter((u) => u.status !== 'inactive')
  const clientName = (project.client && names.customerName(project.client)) || ''
  const client = clientName && clientName !== '—' ? clientName : project.name

  async function save(e) {
    e.preventDefault()
    if (!template || !team || sameDoerAndChecker(ruleFields)) return
    setError(null)
    setBusy(true)
    try {
      if (how === 'once') {
        const task = await tasksApi.create(orgId, {
          title: `${fillTitle(template.title_template)} · ${client}`,
          task_type_code: template.task_type.code,
          priority: template.default_priority,
          checklist: template.checklist.map((i) => ({ text: i.text, mandatory: i.mandatory !== false })),
          labels: [PLAYBOOK_LABEL],
          owning_unit_id: team,
          // Given to one person, with a day it must be done by: it is then in their My tasks and shows
          // as late if the steps are not ticked by then. Left out, it waits in the team's queue.
          ...(assigneeId ? { assignee_user_id: assigneeId } : {}),
          ...(dueDate ? { due_at: dueAtFromDate(dueDate) } : {}),
          subject: { type: SUBJECT_TYPES.project, id: project.id },
          ...(template.description ? { description: template.description } : {}),
        })
        invalidate(['tasks', orgId])
        invalidate(['project', orgId, project.id])
        onDone({ text: `“${template.title_template}” started for ${client}.`, taskId: task.id })
      } else {
        const start = new Date()
        start.setHours(0, 0, 0, 0)
        const rule = await recurringApi.create(orgId, {
          template_code: template.code,
          subject: { type: SUBJECT_TYPES.project, id: project.id },
          owning_unit_id: team,
          rrule: ruleFor(how, dayOfMonth, weekday),
          timezone: browserZone(),
          starts_at: start.toISOString(),
          ...(endsOn ? { ends_at: new Date(`${endsOn}T23:59:59`).toISOString() } : {}),
          ...newRuleFields(ruleFields),
        })
        invalidate(['recurring-rules', orgId, project.id])
        const often = { daily: 'every day', weekly: 'every week', monthly: 'every month' }[how]
        onDone({ text: `“${template.title_template}” will be made ${often}, with the same steps each time. The first one is on ${day(rule.next_run_at)}.` })
      }
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <form onSubmit={save} style={{ margin: '12px 0' }}>
      <ErrorBanner error={error} />
      <div className="field">
        <label>How often?</label>
        <div className="rv-choice" role="radiogroup" aria-label="How often">
          <button type="button" role="radio" aria-checked={how === 'daily'} className={`rv-opt pass${how === 'daily' ? ' chosen' : ''}`} onClick={() => setHow('daily')}>
            <strong>Every day</strong>
            <small>The same checklist task is made each day.</small>
          </button>
          <button type="button" role="radio" aria-checked={how === 'weekly'} className={`rv-opt pass${how === 'weekly' ? ' chosen' : ''}`} onClick={() => setHow('weekly')}>
            <strong>Every week</strong>
            <small>Made on the weekday you choose.</small>
          </button>
          <button type="button" role="radio" aria-checked={how === 'monthly'} className={`rv-opt pass${how === 'monthly' ? ' chosen' : ''}`} onClick={() => setHow('monthly')}>
            <strong>Every month</strong>
            <small>A new checklist task is made by itself on the day you choose.</small>
          </button>
          <button type="button" role="radio" aria-checked={how === 'once'} className={`rv-opt pass${how === 'once' ? ' chosen' : ''}`} onClick={() => setHow('once')}>
            <strong>Once, now</strong>
            <small>One checklist task is made right away for the team.</small>
          </button>
        </div>
      </div>

      <div className="grid-3" style={{ marginTop: 12 }}>
        <div className="field">
          <label htmlFor="sv_template">Which service? *</label>
          <select id="sv_template" required value={templateCode} onChange={(e) => setTemplateCode(e.target.value)}>
            <option value="">Choose…</option>
            {templates.map((t) => <option key={t.code} value={t.code}>{t.title_template}</option>)}
          </select>
          {templates.length === 0 && <div className="hint">No checklists yet. Make one under Service checklists first.</div>}
        </div>
        <div className="field">
          <label htmlFor="sv_team">Which team does it? *</label>
          {units.length > 0 ? (
            <select id="sv_team" required value={team} onChange={(e) => setUnitId(e.target.value)}>
              <option value="">Choose the team…</option>
              {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          ) : (
            <input id="sv_team" readOnly value={team ? names.unitName({ id: team }) : '—'} />
          )}
        </div>
        {how === 'weekly' && (
          <div className="field">
            <label htmlFor="sv_weekday">Make it every *</label>
            <select id="sv_weekday" value={weekday} onChange={(e) => setWeekday(e.target.value)}>
              {WEEKDAYS.map(([code, label]) => <option key={code} value={code}>{label}</option>)}
            </select>
          </div>
        )}
        {how === 'monthly' && (
          <div className="field">
            <label htmlFor="sv_day">Make it on day *</label>
            <select id="sv_day" value={dayOfMonth} onChange={(e) => setDayOfMonth(Number(e.target.value))}>
              {DAYS.map((d) => <option key={d} value={d}>{ordinal(d)} of every month</option>)}
            </select>
          </div>
        )}
      </div>

      {how === 'once' && (
        <div className="grid-3" style={{ marginTop: 4 }}>
          <div className="field">
            <label htmlFor="sv_who">Who does it? <span className="muted">(optional)</span></label>
            <select id="sv_who" value={assigneeId} onChange={(e) => setAssigneeId(e.target.value)}>
              <option value="">Leave it for the team to pick up</option>
              <AssigneeOptions people={people} me={me} />
            </select>
            <div className="hint">They get it in My tasks with every step to tick.</div>
          </div>
          <div className="field">
            <label htmlFor="sv_due">Must be done by <span className="muted">(optional)</span></label>
            <input id="sv_due" type="date" value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
            <div className="hint">After this day it shows as late for them and for you.</div>
          </div>
        </div>
      )}

      {repeats && (
        <div className="field" style={{ maxWidth: 260 }}>
          <label htmlFor="sv_end">Stop after <span className="muted">(optional)</span></label>
          <input id="sv_end" type="date" value={endsOn} onChange={(e) => setEndsOn(e.target.value)} />
          <div className="hint">Set this if the contract ends. You can also pause or stop it later from this list.</div>
        </div>
      )}
      {repeats && (
        <TaskPeopleFields orgId={orgId} teamId={team} names={names} value={ruleFields} onChange={setRuleFields} idPrefix="sv" />
      )}

      <p className="muted small">
        {repeats
          ? `Each one comes with every step of the saved checklist, so nobody has to remember them. It is made ${how === 'monthly' ? `on the ${ordinal(dayOfMonth)} of every month` : how === 'weekly' ? `every ${WEEKDAYS.find(([c]) => c === weekday)[1]}` : 'every day'} ; the person, checker, due days and tags above apply to each one (left empty, it starts in the team’s queue).`
          : assigneeId ? 'One task with every item to tick, given to that person.' : 'The team gets one task with every item to tick, in its queue.'}
      </p>
      <div className="row-actions">
        <button className="btn" type="submit" disabled={busy || !template || !team || sameDoerAndChecker(ruleFields)} aria-busy={busy}>
          {repeats ? `Repeat ${how === 'daily' ? 'every day' : how === 'weekly' ? 'every week' : 'every month'}` : 'Start it now'}
        </button>
        <button className="btn secondary" type="button" onClick={onClose}>Cancel</button>
      </div>
    </form>
  )
}
