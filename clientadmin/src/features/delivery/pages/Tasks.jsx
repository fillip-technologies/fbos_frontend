import '@/features/delivery/tasks.css'
import { useEffect, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { tasksApi } from '@/features/delivery/api.js'
import Handovers from '@/features/delivery/components/Handovers.jsx'
import RepeatingWorkList from '@/features/delivery/components/RepeatingWorkList.jsx'
import TeamOverview from '@/features/delivery/components/TeamOverview.jsx'
import TaskBoard from '@/features/delivery/components/TaskBoard.jsx'
import TaskFilterBar, { NO_TASK_FILTERS } from '@/features/delivery/components/TaskFilterBar.jsx'
import TaskTable from '@/features/delivery/components/TaskTable.jsx'
import Timesheet from '@/features/delivery/components/Timesheet.jsx'
import WorkQueue from '@/features/delivery/components/WorkQueue.jsx'
import NewTaskMenu from '@/features/delivery/components/NewTaskMenu.jsx'
import MyWorkUnified from '@/features/delivery/components/MyWorkUnified.jsx'
import MyTasksCalendar from '@/features/delivery/components/MyTasksCalendar.jsx'
import useDepartment from '@/features/dashboard/useDepartment.js'
import useDeliveryNames from '@/features/delivery/useDeliveryNames.js'
import useTaskTypes from '@/features/delivery/useTaskTypes.js'
import { departmentUnitParams, OPEN_TASK_STATUSES, TASK_STATUS_LABELS } from '@/features/delivery/utils.js'
import {
  MY_TASK_LINKS, STAGE_CHOICES, STILL_TO_DO, filtersFromLink, hasTaskLinkFilter, stageStatuses, subUnitParams,
} from '@/features/delivery/taskLinks.js'
import { todayIso } from '@/shared/utils/dates.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { useQuery } from '@/shared/api/useQuery.js'
import { useNumberedPaging } from '@/shared/api/usePaging.js'
import Pager from '@/shared/components/Pager.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'

// One task engine, three places to start: what is mine, what the team is doing, and the time spent.
// The team's work can be looked at as a list, a board, a pile to pick up, or work passed over.
const TABS = [
  ['mine', 'My work'],
  ['my_team', 'My team'],
  ['team', 'All tasks'],
  ['repeating', 'Repeating work'],
  ['time', 'Time'],
]
const TEAM_VIEWS = [
  ['list', 'List'],
  ['board', 'Board'],
  ['queue', 'Pick up unassigned'],
  ['handovers', 'Passed to my team', ACCESS.handovers],
]
// Links from before the tabs were folded together (?view=board, ?view=handovers…) still land in the right place.
const LEGACY_VIEWS = { board: ['team', 'board'], all: ['team', 'list'], queue: ['team', 'queue'], handovers: ['team', 'handovers'], timesheet: ['time', null] }

export default function Tasks() {
  const { user: me } = useAuth()
  const { orgId, activeOrg } = useActiveOrg()
  const names = useDeliveryNames(orgId)
  const { active: taskTypes } = useTaskTypes(orgId)
  const [params, setParams] = useSearchParams()
  const raw = params.get('view')
  const [legacyTab, legacyShow] = LEGACY_VIEWS[raw] ?? []
  // Everyone — admins included — lands on their own work first; the other tabs are one click away.
  const homeTab = 'mine'
  const tab = TABS.some(([key]) => key === raw) ? raw : legacyTab ?? homeTab
  const teamViews = TEAM_VIEWS.filter(([, , rule]) => !rule || hasAccess(me, rule))
  const wanted = params.get('show') ?? legacyShow
  const show = teamViews.some(([key]) => key === wanted) ? wanted : 'list'

  // Someone in a department starts on that department's work (numbers, list and board); whoever runs
  // the company (admin, CEO view, task setup) starts on everything. One switch decides both.
  const dept = useDepartment(orgId)
  const runsCompany = hasAccess(me, ACCESS.deliverySetup) || hasAccess(me, ACCESS.ceoDashboard)
  const [scope, setScope] = useState(runsCompany ? 'company' : 'team')
  const [myTeamView, setMyTeamView] = useState('list')
  // A tile's link (?status=todo, ?due=today, ?overdue=1) opens the list already filtered: My work as a
  // list, scrolled to it, or All tasks. A new link starts the list again from its filters.
  const fromLink = hasTaskLinkFilter(params)
  const linkKey = fromLink ? params.toString() : ''
  const linkFilters = filtersFromLink(params, todayIso(), Object.keys(TASK_STATUS_LABELS))
  const [myView, setMyView] = useState(fromLink ? 'list' : 'calendar')
  useEffect(() => {
    if (linkKey) setMyView('list')
  }, [linkKey])
  useEffect(() => {
    if (!linkKey || tab !== 'mine' || myView !== 'list') return
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    document.getElementById('all-my-tasks')?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' })
  }, [linkKey, tab, myView])
  const unitId = dept && scope === 'team' ? dept.unit.id : ''

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Tasks</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            What is yours to do (My work), everyone's work (All tasks), and the time spent, in {activeOrg ? `“${activeOrg.name}”` : 'this company'}.
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher />
          {hasAccess(me, ACCESS.deliverySetup) && <Link className="btn secondary" to="/task-types">Work setup</Link>}
          <NewTaskMenu />
        </div>
      </div>

      <div className="two-level-nav">
        <div className="version-tabs" role="tablist" aria-label="Task sections">
          {TABS.map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              className={`version-tab${tab === key ? ' active' : ''}`}
              onClick={() => setParams(key === homeTab ? {} : { view: key }, { replace: true })}
            >
              {label}
            </button>
          ))}
        </div>
        {tab === 'team' && teamViews.length > 1 && (
          <div className="tab-bar sub-tabs" role="tablist" aria-label="All tasks views">
            {teamViews.map(([key, label]) => (
              <button
                key={key}
                type="button"
                role="tab"
                aria-selected={show === key}
                className={show === key ? 'active' : undefined}
                onClick={() => setParams({ ...(homeTab === 'team' ? {} : { view: 'team' }), ...(key === 'list' ? {} : { show: key }) }, { replace: true })}
              >
                {label}
              </button>
            ))}
          </div>
        )}
      </div>

      {tab === 'mine' && (
        <>
          <div className="segmented" role="group" aria-label="Show my work as" style={{ marginBottom: 14 }}>
            <button type="button" className={myView === 'list' ? 'active' : ''} aria-pressed={myView === 'list'} onClick={() => setMyView('list')}>List</button>
            <button type="button" className={myView === 'calendar' ? 'active' : ''} aria-pressed={myView === 'calendar'} onClick={() => setMyView('calendar')}>Calendar</button>
          </div>
          {myView === 'calendar' ? (
            <MyTasksCalendar key={`cal-${orgId}`} orgId={orgId} />
          ) : (
            <>
              <MyStrip key={`strip-${orgId}`} orgId={orgId} />
              <MyWorkLinks />
              <MyWorkUnified key={`unified-${orgId}`} orgId={orgId} />
              <TeamQueue key={`team-queue-${orgId}`} orgId={orgId} names={names} />
              <section id="all-my-tasks" style={{ marginTop: 28, scrollMarginTop: 80 }}>
                <div className="page-head" style={{ marginBottom: 6 }}>
                  <h2 style={{ margin: 0, fontSize: 17 }}>All my tasks</h2>
                </div>
                <p className="muted small" style={{ marginTop: 0 }}>
                  Search and filter everything assigned to you, finished ones included.
                </p>
                <TaskList
                  key={`mine-${orgId}-${linkKey}`}
                  orgId={orgId}
                  names={names}
                  taskTypes={taskTypes}
                  mine
                  initial={{ ...linkFilters, status: linkFilters.status === STILL_TO_DO ? '' : linkFilters.status }}
                />
              </section>
            </>
          )}
        </>
      )}
      {tab === 'my_team' && (
        <>
          <div className="panel" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <div>
              <h3 style={{ margin: 0 }}>My team</h3>
              <p className="muted small" style={{ margin: '4px 0 0' }}>
                Tasks assigned to or created by anyone reporting to you directly or indirectly.
              </p>
            </div>
            <div className="segmented" role="group" aria-label="Look at my team's work as">
              <button type="button" className={myTeamView === 'list' ? 'active' : ''} aria-pressed={myTeamView === 'list'} onClick={() => setMyTeamView('list')}>
                List
              </button>
              <button type="button" className={myTeamView === 'board' ? 'active' : ''} aria-pressed={myTeamView === 'board'} onClick={() => setMyTeamView('board')}>
                Board
              </button>
            </div>
          </div>
          {myTeamView === 'list'
            ? <TaskList key={`my-team-${orgId}`} orgId={orgId} names={names} taskTypes={taskTypes} myTeam />
            : <TaskBoard key={`my-team-board-${orgId}`} orgId={orgId} names={names} taskTypes={taskTypes} myTeam />}
        </>
      )}
      {tab === 'team' && (
        <>
          {dept && (show === 'list' || show === 'board') && (
            <div className="version-tabs" role="group" aria-label="Whose work">
              <button type="button" className={scope === 'team' ? 'version-tab active' : 'version-tab'} aria-pressed={scope === 'team'} onClick={() => setScope('team')}>
                {dept.unit.name}
              </button>
              <button type="button" className={scope === 'company' ? 'version-tab active' : 'version-tab'} aria-pressed={scope === 'company'} onClick={() => setScope('company')}>
                Whole company
              </button>
            </div>
          )}
          {(show === 'list' || show === 'board') && <TeamOverview key={`ov-${orgId}-${unitId}`} orgId={orgId} names={names} unitId={unitId} />}
          {show === 'list' && (
            <TaskList key={`all-${orgId}-${unitId}-${linkKey}`} orgId={orgId} names={names} taskTypes={taskTypes} unitId={unitId} initial={linkFilters} />
          )}
          {show === 'board' && (
            <TaskBoard
              key={`board-${orgId}-${linkKey}`}
              orgId={orgId}
              names={names}
              taskTypes={taskTypes}
              unitId={unitId}
              initial={linkFilters}
              initialGroup={params.get('group')}
            />
          )}
          {show === 'queue' && <WorkQueue key={`queue-${orgId}`} orgId={orgId} names={names} taskTypes={taskTypes} />}
          {show === 'handovers' && <Handovers key={orgId} orgId={orgId} names={names} />}
        </>
      )}
      {tab === 'repeating' && <RepeatingWorkList key={`rep-${orgId}`} orgId={orgId} names={names} />}
      {tab === 'time' && <Timesheet orgId={orgId} names={names} />}
    </div>
  )
}

// My tasks, at a glance: how many are open, due today and late, drawn as bars against what is open.
// Each opens the list below with just those tasks.
function MyStrip({ orgId }) {
  const [params] = useSearchParams()
  const { data } = useQuery(['tasks', orgId, 'my-summary'], ({ signal }) => tasksApi.mySummary(orgId, { signal }), { enabled: Boolean(orgId) })
  if (!data) return null
  const open = Number(data.assigned_open) || 0
  const parts = [
    { key: 'open', label: 'Open', value: open, share: open ? 1 : 0, tone: '' },
    { key: 'today', label: 'Due today', value: Number(data.due_today) || 0, share: open ? (Number(data.due_today) || 0) / open : 0, tone: 'warn' },
    { key: 'overdue', label: 'Overdue', value: Number(data.overdue) || 0, share: open ? (Number(data.overdue) || 0) / open : 0, tone: 'bad' },
  ]
  const here = `/tasks?${params.toString()}`
  return (
    <div className="task-strip" aria-label="Your tasks at a glance">
      {parts.map((p) => (
        <Link
          key={p.key}
          to={MY_TASK_LINKS[p.key]}
          className={`task-strip-item ${p.tone}`}
          aria-current={here === MY_TASK_LINKS[p.key] ? 'true' : undefined}
          title="Show only these tasks in the list below"
        >
          <span className="task-strip-label">{p.label}</span>
          <strong>{p.value}</strong>
          <span className="task-strip-bar" aria-hidden="true"><span style={{ width: `${Math.min(100, p.share * 100)}%` }} /></span>
        </Link>
      ))}
    </div>
  )
}

// Everything that is mine and lives somewhere else, one click away: work passed to my team and the
// work I asked other teams for.
function MyWorkLinks() {
  const { user: me } = useAuth()
  const links = [
    hasAccess(me, ACCESS.handovers) && { to: '/tasks?view=team&show=handovers', title: 'Passed to my team', text: 'Work another team handed over to yours' },
    hasAccess(me, ACCESS.requestWork) && { to: '/requests', title: 'My requests', text: 'Work you asked other teams for' },
  ].filter(Boolean)
  if (!links.length) return null
  return (
    <div className="mywork-links" aria-label="More of your work">
      {links.map((l) => (
        <Link key={l.to} to={l.to} className="mywork-link">
          <strong>{l.title}</strong>
          <span className="muted small">{l.text}</span>
        </Link>
      ))}
    </div>
  )
}

// My tasks, second half: tasks nobody has taken yet in the teams I belong to (my home unit and my
// extra teams, with the units above them), nearest due first, to open and take.
const TEAM_QUEUE_SIZE = 10

function TeamQueue({ orgId, names }) {
  const query = { unassigned: true, my_teams: true, status: OPEN_TASK_STATUSES }
  const { data, error, loading, refreshing, reload } = useQuery(
    ['tasks', orgId, { query, size: TEAM_QUEUE_SIZE }],
    ({ signal }) => tasksApi.list(orgId, { limit: TEAM_QUEUE_SIZE, ...query }, { signal }),
    { enabled: Boolean(orgId) }
  )
  const tasks = data?.data ?? []
  return (
    <section style={{ marginTop: 28 }}>
      <div className="page-head" style={{ marginBottom: 8 }}>
        <h2 style={{ margin: 0, fontSize: 17 }}>Unassigned in your teams</h2>
        <Link className="btn secondary" to="/tasks?view=team&show=queue">Pick up tasks →</Link>
      </div>
      <p className="muted small" style={{ marginTop: 0 }}>
        Nobody has taken these yet. Open one and choose “Take it” to make it yours.
      </p>
      <ErrorBanner error={error} onRetry={reload} />
      <TaskTable
        orgId={orgId}
        tasks={tasks}
        loading={loading}
        refreshing={refreshing}
        names={names}
        empty="Nothing unassigned in your teams."
      />
      {data?.page?.has_more && (
        <p className="muted small">Showing the first {TEAM_QUEUE_SIZE}. “Pick up unassigned” under Team has the rest.</p>
      )}
    </section>
  )
}

// `initial`: the filters a tile's link asked for (taskLinks.js); the list starts from them.
function TaskList({ orgId, names, taskTypes, mine = false, myTeam = false, unitId = '', initial = null }) {
  const [filters, setFilters] = useState(() => ({
    ...NO_TASK_FILTERS, status: '', overdue: false, personal: false, due_from: '', due_to: '', sub_units: false, ...initial,
  }))
  const [showFinished, setShowFinished] = useState(false)
  const paging = useNumberedPaging()
  const { page: pageNo, limit: pageLimit } = paging

  // My tasks: what's still to do unless asked otherwise. My team / All tasks: as filtered, where
  // "Still to do" means every status that isn't finished; a stage (`stage:in_review`), every status in it.
  const status = filters.status === STILL_TO_DO
    ? OPEN_TASK_STATUSES
    : stageStatuses(filters.status) ?? (filters.status || (mine && !showFinished ? OPEN_TASK_STATUSES : ''))
  const { sub_units: _subUnits, ...asked } = filters
  const query = {
    ...asked,
    status,
    overdue: filters.overdue || '',
    personal: filters.personal || '',
    ...(mine ? { assignee: 'me' } : myTeam ? { my_team: true } : { ...departmentUnitParams(filters, unitId), ...subUnitParams(filters) }),
  }
  const { data, error, loading, refreshing, reload } = useQuery(
    ['tasks', orgId, { pageNo, pageLimit, query }],
    ({ signal }) => tasksApi.list(orgId, { limit: pageLimit, page: pageNo, ...query }, { signal }),
    { enabled: Boolean(orgId), keepPrevious: true }
  )
  const tasks = data?.data ?? []

  // A team picked by hand is that team only (a dashboard's link also took in the teams under it).
  const setFilter = (key, value) => {
    paging.reset()
    setFilters((f) => ({ ...f, [key]: value, ...(key === 'owning_unit_id' ? { sub_units: false } : {}) }))
  }

  return (
    <>
      <TaskFilterBar filters={filters} setFilter={setFilter} names={names} taskTypes={taskTypes} hide={mine ? ['assignee', 'owning_unit_id'] : []}>
        <select aria-label="Status" value={filters.status} onChange={(e) => setFilter('status', e.target.value)}>
          <option value="">{mine && !showFinished ? 'Still to do' : 'All statuses'}</option>
          {!mine && <option value={STILL_TO_DO}>Still to do</option>}
          {Object.entries(TASK_STATUS_LABELS).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
          <optgroup label="Stage">
            {STAGE_CHOICES.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </optgroup>
        </select>
        {filters.sub_units && <span className="muted small">and the teams under it</span>}
        {mine && (
          <label className="inline-check">
            <input type="checkbox" checked={showFinished} onChange={(e) => { paging.reset(); setShowFinished(e.target.checked) }} />
            Show finished
          </label>
        )}
        <label className="inline-check">
          <input type="checkbox" checked={filters.overdue} onChange={(e) => setFilter('overdue', e.target.checked)} />
          Overdue only
        </label>
        <label className="inline-check" title="Due on or after this day">
          Due from
          <input type="date" value={filters.due_from} max={filters.due_to || undefined} onChange={(e) => setFilter('due_from', e.target.value)} />
        </label>
        <label className="inline-check" title="Due on or before this day">
          to
          <input type="date" value={filters.due_to} min={filters.due_from || undefined} onChange={(e) => setFilter('due_to', e.target.value)} />
        </label>
        <label className="inline-check" title="Tasks with no team, kept by whoever added them">
          <input type="checkbox" checked={filters.personal} onChange={(e) => setFilter('personal', e.target.checked)} />
          Personal only
        </label>
      </TaskFilterBar>

      <ErrorBanner error={error} onRetry={reload} />
      <TaskTable
        orgId={orgId}
        tasks={tasks}
        loading={loading}
        refreshing={refreshing}
        names={names}
        empty={mine ? 'Nothing assigned to you. Nice.' : 'No tasks found.'}
      />
      <Pager {...paging.pagerProps(data)} disabled={loading || refreshing} />
    </>
  )
}
