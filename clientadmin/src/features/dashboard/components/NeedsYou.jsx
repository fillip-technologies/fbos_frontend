import { useCallback, useState } from 'react'
import { Link } from 'react-router-dom'
import '@/features/delivery/team-dashboard.css'
import useApprovals from '@/features/approvals/useApprovals.js'
import { tasksApi } from '@/features/delivery/api.js'
import TeamDrawer from '@/features/delivery/components/TeamDrawer.jsx'
import useDeliveryNames from '@/features/delivery/useDeliveryNames.js'
import { isLate } from '@/features/delivery/teamDashboard.js'
import { OPEN_TASK_STATUSES } from '@/features/delivery/utils.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { attentionApi, overviewApi } from '@/features/dashboard/api.js'
import { useQuery } from '@/shared/api/useQuery.js'
import { todayIso } from '@/shared/utils/dates.js'

// The overview's default period; its invoice summary is shared with this card (same key).
const OVERVIEW_MONTHS = 6

function money(m) {
  const n = Number(m?.amount)
  if (!Number.isFinite(n) || n <= 0) return null
  try {
    return n.toLocaleString(undefined, { style: 'currency', currency: m.currency, maximumFractionDigits: 0 })
  } catch {
    return `${n.toFixed(0)} ${m.currency}`
  }
}

const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

// "12+" or 12 as a number; money figures ("₹1,200") have no queue length and get no bar.
const queueLength = (figure) => (typeof figure === 'number' ? figure : /^\d+\+?$/.test(String(figure)) ? parseInt(figure, 10) : null)

function Item({ item, longest }) {
  const length = queueLength(item.figure)
  // A card that stands for particular tasks opens them here; any other goes to its own page.
  const Open = item.onOpen ? 'button' : Link
  const props = item.onOpen ? { type: 'button', onClick: item.onOpen } : { to: item.to }
  return (
    <li className={`needs-item${item.tone ? ` is-${item.tone}` : ''}`}>
      <Open {...props}>
        <span className="needs-figure">{item.figure}</span>
        <span className="needs-text">
          <strong>{item.title}</strong>
          <small>{item.hint}</small>
          {length !== null && longest > 0 && (
            <span className="needs-bar" aria-hidden="true">
              <span style={{ width: `${Math.max(6, (length / longest) * 100)}%` }} />
            </span>
          )}
        </span>
        <span className="needs-go" aria-hidden="true">→</span>
      </Open>
    </li>
  )
}

/**
 * "Needs you": the things waiting on the signed-in person, most urgent first, each a link to where
 * it is dealt with. Each source is asked for only when the person may see it; a source that
 * fails is left out rather than shown as zero.
 */
export default function NeedsYou() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const may = (rule) => Boolean(orgId) && hasAccess(user, rule)

  const tasks = useQuery(['attention', orgId, 'tasks'], (o) => attentionApi.myTasks(orgId, o), { enabled: may(ACCESS.tasks) })
  // Work they gave out that is still going on.
  const given = useQuery(['attention', orgId, 'tasks-given'], (o) => attentionApi.tasksInProgress(orgId, o), { enabled: may(ACCESS.tasks) })
  const billing = useQuery(['attention', orgId, 'ready-to-bill'], (o) => attentionApi.readyToBill(orgId, o), {
    enabled: may(ACCESS.billingSchedules),
  })
  const invoices = useQuery(['overview', orgId, 'invoices', OVERVIEW_MONTHS], (o) => overviewApi.invoices(orgId, OVERVIEW_MONTHS, o), {
    enabled: may(ACCESS.invoices),
  })
  const today = todayIso()
  const unclaimed = useQuery(['attention', orgId, 'unclaimed-leads'], (o) => attentionApi.unclaimedLeads(orgId, o), {
    enabled: may(ACCESS.manageLeads),
  })
  const followUps = useQuery(['attention', orgId, 'lead-follow-ups', today], (o) => attentionApi.leadFollowUps(orgId, user?.id, today, o), {
    enabled: may(ACCESS.manageLeads) && Boolean(user?.id),
  })
  const setups = useQuery(['attention', orgId, 'projects-to-set-up'], (o) => attentionApi.projectsToSetUp(orgId, o), {
    enabled: may(ACCESS.setUpProjects),
  })
  const approvals = useApprovals()
  const names = useDeliveryNames(orgId)
  const [panel, setPanel] = useState(null) // { title, kind }
  const closePanel = useCallback(() => setPanel(null), [])
  const mine = useQuery(['tasks', orgId, { mine: 'open' }], ({ signal }) => tasksApi.allFor(orgId, { assignee: 'me', status: OPEN_TASK_STATUSES }, { signal }), {
    enabled: may(ACCESS.tasks) && Boolean(tasks.data?.overdue || tasks.data?.due_today),
  })
  const count = (page) => (page?.data?.length ?? 0)
  const countLabel = (page) => `${count(page)}${page?.page?.has_more ? '+' : ''}`

  const items = []
  const t = tasks.data
  if (t?.overdue > 0) {
    items.push({ key: 'overdue', tone: 'late', figure: t.overdue, title: `${plural(t.overdue, 'task')} past due`, hint: 'Yours, and late. Start with these.', onOpen: () => setPanel({ title: 'Your late tasks', kind: 'late' }) })
  }
  if (t?.due_today > 0) {
    items.push({ key: 'today', figure: t.due_today, title: `${plural(t.due_today, 'task')} due today`, hint: 'Assigned to you', onOpen: () => setPanel({ title: 'Due today', kind: 'today' }) })
  }
  // The list is filtered by delivery (created_by=me); filtering again here keeps it right against a
  // delivery that does not know that filter yet.
  const givenOut = (given.data?.data ?? []).filter((task) => task.created_by?.id === user?.id && task.assignee?.id !== user?.id)
  const givenCount = t?.given_by_me_in_progress ?? givenOut.length
  if (givenCount > 0) {
    const stuck = givenOut.filter((task) => task.status === 'blocked').length
    items.push({
      key: 'given', tone: stuck > 0 ? 'late' : undefined, figure: givenCount, title: `${plural(givenCount, 'task')} you gave, still in progress`,
      hint: stuck > 0 ? `${stuck} stuck. They may need your help.` : 'Waiting on the people or teams you gave them to',
      onOpen: () => setPanel({ title: 'Tasks you gave', kind: 'given' }),
    })
  }
  if (approvals.total > 0) {
    items.unshift({
      key: 'approvals', figure: `${approvals.total}${approvals.more ? '+' : ''}`, title: `${approvals.total === 1 ? 'Approval' : 'Approvals'} waiting for you`,
      hint: 'Only what you can decide', to: '/approvals',
    })
  }
  // One lead: straight to it.
  const onlyLead = (page, list) => (page?.data?.length === 1 && !page.page?.has_more ? `/leads/${page.data[0].id}` : list)
  if (count(followUps.data) > 0) {
    const n = count(followUps.data)
    items.push({ key: 'follow-ups', tone: 'late', figure: countLabel(followUps.data), title: `${plural(n, 'lead follow-up')} due`, hint: 'Calls you planned for today or earlier', to: onlyLead(followUps.data, '/leads?tab=follow_ups') })
  }
  if (count(unclaimed.data) > 0) {
    const n = count(unclaimed.data)
    items.push({ key: 'unclaimed', figure: countLabel(unclaimed.data), title: `${plural(n, 'lead')} waiting to be claimed`, hint: 'New enquiries nobody is handling yet', to: onlyLead(unclaimed.data, '/leads?tab=unclaimed') })
  }
  const due = Array.isArray(billing.data) ? billing.data.length : 0
  if (due > 0) {
    items.push({ key: 'bill', figure: due, title: `${plural(due, 'payment term')} ready to bill`, hint: 'Contract payments that have fallen due', to: '/billing-schedules' })
  }
  const overdue = money(invoices.data?.overdue)
  if (overdue) {
    items.push({ key: 'collect', tone: 'late', figure: overdue, title: 'Overdue from customers', hint: 'Follow up with the customers who owe it', to: '/collections' })
  }
  if (count(setups.data) > 0) {
    const n = count(setups.data)
    const only = n === 1 && !setups.data.page?.has_more ? setups.data.data[0] : null
    items.push({
      key: 'set-up', figure: countLabel(setups.data), title: `${plural(n, 'project')} waiting to be set up`,
      hint: only ? `${only.name}: choose its template, people and dates` : 'Handed to a team: choose their template, people and dates',
      to: only ? `/projects/${only.id}/setup` : '/projects?needs_setup=true',
    })
  }

  const longest = Math.max(0, ...items.map((i) => queueLength(i.figure) ?? 0))
  const sources = [tasks, given, billing, invoices, unclaimed, followUps, setups]
  const asked = [may(ACCESS.tasks), may(ACCESS.tasks), may(ACCESS.billingSchedules), may(ACCESS.invoices), may(ACCESS.manageLeads), may(ACCESS.manageLeads), may(ACCESS.setUpProjects)]
  const anyAsked = asked.some(Boolean) || Object.values(approvals.on).some(Boolean)
  const stillLoading = approvals.loading || sources.some((q, i) => asked[i] && q.loading)
  if (!anyAsked) return null

  const today0 = new Date().toDateString()
  const panelTasks = !panel ? []
    : panel.kind === 'given' ? givenOut
      : (mine.data ?? []).filter((task) => (panel.kind === 'late' ? isLate(task) : task.due_at && new Date(task.due_at).toDateString() === today0))
  const panelLoading = panel && panel.kind !== 'given' && mine.loading

  return (
    <section className="home-section needs-you" aria-busy={stillLoading}>
      <div className="home-section-head">
        <h2>Needs you</h2>
        <span>{stillLoading ? 'Checking…' : items.length ? 'Most urgent first' : 'Nothing waiting'}</span>
      </div>
      {items.length > 0 ? (
        <ul className="needs-list">
          {items.map((item) => (
            <Item key={item.key} item={item} longest={longest} />
          ))}
        </ul>
      ) : (
        !stillLoading && (
          <div className="panel needs-clear">
            <strong>You’re all caught up.</strong> Nothing is late or waiting for your decision.
          </div>
        )
      )}
      {panel && !panelLoading && (
        <TeamDrawer
          orgId={orgId}
          names={names}
          title={panel.title}
          tasks={panelTasks}
          initialTaskId={panelTasks.length === 1 ? panelTasks[0].id : null}
          onClose={closePanel}
        />
      )}
    </section>
  )
}
