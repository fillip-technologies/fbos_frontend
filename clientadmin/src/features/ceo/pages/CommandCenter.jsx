import { useMemo, useState } from 'react'
import '@/features/ceo/ceo.css'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import useApprovals from '@/features/approvals/useApprovals.js'
import { ceoApi } from '@/features/ceo/api.js'
import {
  Amc, AssociatesTable, ClientDonut, CompaniesTable, ExpenseShares, FieldTeam, FinanceIncome, Freelancers, Geography,
  Hardware, KeyAlerts, NextSteps, Procurement, SegmentDonut, TrendLine,
} from '@/features/ceo/components/Cards.jsx'
import DepartmentsTab from '@/features/ceo/components/DepartmentsTab.jsx'
import BalancedScorecardCard from '@/features/ceo/components/BalancedScorecardCard.jsx'
import FilterPanel from '@/features/ceo/components/FilterPanel.jsx'
import FilterResults from '@/features/ceo/components/FilterResults.jsx'
import LatestNotices from '@/features/ceo/components/LatestNotices.jsx'
import KeyRatios from '@/features/ceo/components/KeyRatios.jsx'
import { VERTICALS, VerticalCard } from '@/features/ceo/components/BusinessVerticals.jsx'
import CardGrid from '@/features/ceo/components/CardGrid.jsx'
import { Delta } from '@/features/ceo/components/Parts.jsx'
import Watchlist from '@/features/ceo/components/Watchlist.jsx'
import { PlanEndingAlert, YourPlanCard } from '@/features/ceo/components/YourPlan.jsx'
import NeedsYou from '@/features/dashboard/components/NeedsYou.jsx'
import WorkReportCard from '@/features/delivery/components/WorkReportCard.jsx'
import SelfService from '@/features/people/components/SelfService.jsx'
import { CEO_TABS } from '@/features/ceo/departments.js'
import { CUSTOM_RANGE, EMPTY_FILTERS, filterDepartments, followCompany, narrowsRows } from '@/features/ceo/filters.js'
import { isDefaultLayout } from '@/features/ceo/layout.js'
import useMisLayout from '@/features/ceo/useMisLayout.js'
import { count, moneyIN, num, periodFor, RANGES, REASON_TEXT } from '@/features/ceo/utils.js'
import DeliveryLog from '@/features/notifications/components/DeliveryLog.jsx'
import { notificationChannelsApi, notificationSettingsApi } from '@/features/notifications/settingsApi.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { useTaxEntries } from '@/features/tax/useTaxConfig.js'
import { useQuery } from '@/shared/api/useQuery.js'
import { useCountUp } from '@/shared/components/Charts.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'

const dayShort = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })
const asOfFormat = new Intl.DateTimeFormat('en-GB', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })
const dayOf = (iso) => new Date(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)))

const LOG_TAB = { key: 'log', label: 'Delivery log' }

// The MIS (route /ceo, once the CEO Command Center): every company on one screen. The gateway adds the
// companies up and leaves out what the person may not see; a card it could not fill says why instead of
// showing zero. The Filters panel on the right sets the period for every figure and narrows the rows that
// can be narrowed (filters.js).
export default function CommandCenter() {
  const { user } = useAuth()
  const { orgId, orgs, activeOrg, selectOrg } = useActiveOrg()
  const [params, setParams] = useSearchParams()
  // The delivery log is the notification settings' own, for whoever may manage notifications.
  const mayLog = hasAccess(user, ACCESS.manageNotifications)
  // A client admin has no Dashboard (the user's decision, 2026-12-23): what it gave them is here too —
  // what needs them and their check-in on the rail, the weekly report on Fridays, their plan as a card.
  const isClientAdmin = hasAccess(user, ACCESS.subscription)
  const tabs = mayLog ? [...CEO_TABS, LOG_TAB] : CEO_TABS
  const tab = tabs.some((t) => t.key === params.get('tab')) ? params.get('tab') : 'overview'
  const [applied, setApplied] = useState(() => ({ ...EMPTY_FILTERS, ...periodFor(EMPTY_FILTERS.range) }))
  const period = { from: applied.from, to: applied.to }
  const scopeKey = user?.client_id ?? user?.organization?.id
  const overviewQuery = useQuery(
    ['ceo-summary', scopeKey, period.from, period.to],
    ({ signal }) => ceoApi.screen(period, { signal }),
    { enabled: tab === 'overview', keepPrevious: true }
  )
  // Also read on the Overview: the Filters panel lists its departments, and Matching your filters shows them.
  const departmentsQuery = useQuery(
    ['ceo-departments', scopeKey, period.from, period.to],
    ({ signal }) => ceoApi.departments(period, { signal }),
    { enabled: tab !== 'log', keepPrevious: true }
  )
  // Same keys as the notification settings page, so its lists are shared.
  const settingsQuery = useQuery(['notification-settings', orgId], (o) => notificationSettingsApi.list(orgId, o), { enabled: tab === 'log' && Boolean(orgId) })
  const channelsQuery = useQuery(['notification-channels', orgId], (o) => notificationChannelsApi.list(orgId, o), { enabled: tab === 'log' && Boolean(orgId) })
  const events = useMemo(() => (settingsQuery.data?.modules ?? []).flatMap((m) => m.events), [settingsQuery.data])

  const departmentRows = departmentsQuery.data?.departments
  const filters = useMemo(() => followCompany(applied, orgId, departmentRows), [applied, orgId, departmentRows])
  const organizations = departmentsQuery.data?.organizations?.length ? departmentsQuery.data.organizations : orgs
  const names = useNames(orgId)
  const approvals = useApprovals()
  const [layout, setLayout] = useMisLayout(user?.id)
  const [editing, setEditing] = useState(false)
  const activeQuery = tab === 'departments' ? departmentsQuery : tab === 'overview' ? overviewQuery : null
  const activeData = activeQuery?.data
  const screen = overviewQuery.data
  const departments = departmentsQuery.data
  const busy = Boolean(activeQuery && (activeQuery.refreshing || activeQuery.fetching))
  // When the figures on screen were loaded: shown on the page and on the printout.
  const asOf = useMemo(() => (activeData ? new Date() : null), [activeData])
  const rangeLabel = filters.range === CUSTOM_RANGE
    ? `${dayShort.format(dayOf(filters.from))} - ${dayShort.format(dayOf(filters.to))}`
    : RANGES.find((r) => r.key === filters.range)?.label ?? 'This month'
  const compare = filters.range === 'this_month' ? 'vs. last month' : 'vs. previous period'

  function selectTab(nextTab) {
    const next = new URLSearchParams(params)
    next.set('tab', nextTab)
    setParams(next, { replace: true })
    setEditing(false)
  }
  function applyFilters(next) {
    setApplied(next)
    // The one-company parts (watchlist, delivery log, projects) follow the company picked.
    if (next.company && next.company !== orgId) selectOrg(next.company)
  }

  return (
    <div className={`ceo cc${busy ? ' is-refetching' : ''}`}>
      <div className="cc-head">
        <div>
          <h1>MIS <span className="cc-full">Management Information System</span></h1>
          <p>Complete overview of all businesses, segments, companies, associates and enterprise performance</p>
        </div>
        <div className="cc-filters">
          {activeData?.period && (
            <span className="cc-date" title="Period shown">
              {dayShort.format(dayOf(activeData.period.from_date))} - {dayShort.format(dayOf(activeData.period.to_date))}
            </span>
          )}
          {asOf && <span className="cc-asof" title="When these figures were loaded">As of {asOfFormat.format(asOf)}</span>}
          {activeQuery && <button type="button" className="btn secondary small-btn" onClick={activeQuery.reload} aria-busy={busy}>Refresh</button>}
          {tab === 'overview' && screen && (
            <button type="button" className={`btn small-btn${editing ? '' : ' secondary'}`} aria-pressed={editing} onClick={() => setEditing((on) => !on)}>
              {editing ? 'Done' : 'Customize'}
            </button>
          )}
          <button type="button" className="btn secondary small-btn" onClick={() => window.print()} disabled={Boolean(activeQuery) && !activeData}>Print / PDF</button>
        </div>
      </div>

      {isClientAdmin && <PlanEndingAlert />}

      <div className="cc-page-tabs" role="tablist" aria-label="MIS view">
        <div className="cc-tabs">
          {tabs.map((t) => (
            <button
              key={t.key}
              type="button"
              role="tab"
              aria-selected={tab === t.key}
              className={tab === t.key ? 'active' : undefined}
              onClick={() => selectTab(t.key)}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div className="mis-layout">
        <div className="mis-main">
          {activeQuery?.error && !activeData && <ErrorBanner error={activeQuery.error} onRetry={activeQuery.reload} />}
          {/* What waits for the admin comes first, above the figures; the Filters keep the top of the rail. */}
          {isClientAdmin && tab === 'overview' && <div className="mis-needs"><NeedsYou /></div>}
          {isClientAdmin && tab === 'overview' && <WorkReportCard />}
          {activeQuery?.loading && !activeData && <PanelSkeleton panels={4} />}
          {tab === 'overview' && screen && (
            <Screen
              screen={screen} names={names} compare={compare} rangeLabel={rangeLabel} approvals={approvals} showPlan={isClientAdmin}
              layout={layout} editing={editing} onLayout={setLayout}
              matches={narrowsRows(filters) && (
                <FilterResults filters={filters} departments={departmentsQuery} orgId={orgId} companyName={activeOrg?.name} />
              )}
            />
          )}
          {tab === 'departments' && departments && (
            <DepartmentsTab data={{ ...departments, departments: filterDepartments(departments.departments, filters) }} filtered={narrowsRows(filters)} />
          )}
          {tab === 'log' && (
            <section className="mis-log" aria-label="Delivery log">
              <p className="cc-note-line">
                The notices {activeOrg?.name ?? 'this company'} sent: who got what, on which channel, and how it went.{' '}
                <Link to="/settings/notifications?tab=log">Notification settings</Link>
              </p>
              <DeliveryLog
                key={`${orgId}:${filters.eventType}:${filters.channelType}:${filters.deliveryStatus}`}
                orgId={orgId} events={events} channels={channelsQuery.data ?? []}
                filters={{ eventType: filters.eventType, channelType: filters.channelType, status: filters.deliveryStatus }}
              />
            </section>
          )}
        </div>
        <div className="mis-rail">
          {tab === 'overview' && <ApprovalsCard approvals={approvals} />}
          <FilterPanel
            key={JSON.stringify(filters)}
            tab={tab} applied={filters} onApply={applyFilters}
            departments={departmentRows ?? null} departmentsFailed={Boolean(departmentsQuery.error && !departmentRows)}
            organizations={organizations} events={events} channels={channelsQuery.data ?? []} oneCompanyName={activeOrg?.name}
          />
          {isClientAdmin && tab === 'overview' && <div className="mis-self"><SelfService quietWithoutRecord /></div>}
          {mayLog && tab !== 'log' && <LatestNotices orgId={orgId} companyName={activeOrg?.name} onOpenLog={() => selectTab('log')} />}
        </div>
      </div>
    </div>
  )
}

// Names for the places of supply Revenue keeps, from the active company's tax lookups.
function useNames(orgId) {
  const { entries: places } = useTaxEntries(orgId, 'jurisdiction')
  return {
    place: (code) => places.find((p) => p.code === code)?.data?.name ?? code,
  }
}

// The cards of the reference screen, each one laid out by CardGrid in the person's order (Customize).
// Numbers follow the reference only while the layout is the standard one; moved about they would mislead.
// `matches` (the rows the Filters panel picked) sits above the cards when filters are set.
function Screen({ screen, names, compare, rangeLabel, approvals, showPlan, matches, layout, editing, onLayout }) {
  const fmt = (v) => moneyIN(v, screen.currency)
  const n = (number) => (isDefaultLayout(layout) ? number : undefined)
  const cards = new Map([
    ['headlines', <Headlines key="headlines" kpis={screen.kpis} fmt={fmt} compare={compare} />],
    ['ratios', <KeyRatios key="ratios" screen={screen} compare={compare} />],
    ...VERTICALS.map((v) => [v.id, <VerticalCard key={v.id} vertical={v} screen={screen} fmt={fmt} rangeLabel={rangeLabel} />]),
    ['segments', <SegmentDonut key="segments" n={n(1)} screen={screen} fmt={fmt} rangeLabel={rangeLabel} />],
    ['trend', <TrendLine key="trend" n={n(2)} screen={screen} fmt={fmt} />],
    ['companies', <CompaniesTable key="companies" n={n(3)} screen={screen} fmt={fmt} rangeLabel={rangeLabel} />],
    ['associates', <AssociatesTable key="associates" n={n(4)} screen={screen} fmt={fmt} rangeLabel={rangeLabel} />],
    ['geography', <Geography key="geography" n={n(5)} screen={screen} names={names} fmt={fmt} />],
    ['clients', <ClientDonut key="clients" n={n(6)} screen={screen} rangeLabel={rangeLabel} />],
    ['procurement', <Procurement key="procurement" n={n(7)} screen={screen} rangeLabel={rangeLabel} />],
    ['hardware', <Hardware key="hardware" n={n(8)} screen={screen} fmt={fmt} rangeLabel={rangeLabel} />],
    ['amc', <Amc key="amc" n={n(9)} screen={screen} fmt={fmt} rangeLabel={rangeLabel} />],
    ['field', <FieldTeam key="field" n={n(10)} screen={screen} rangeLabel={rangeLabel} />],
    ['finance', <FinanceIncome key="finance" n={n(11)} screen={screen} fmt={fmt} rangeLabel={rangeLabel} />],
    ['expenses', <ExpenseShares key="expenses" n={n(12)} screen={screen} fmt={fmt} rangeLabel={rangeLabel} />],
    ['freelancers', <Freelancers key="freelancers" n={n(13)} screen={screen} rangeLabel={rangeLabel} />],
    ['alerts', <KeyAlerts key="alerts" n={n(14)} screen={screen} fmt={fmt} approvals={approvals} />],
    ['decisions', <NextSteps key="decisions" n={n(15)} screen={screen} fmt={fmt} approvals={approvals} />],
    ['scorecard', <BalancedScorecardCard key="scorecard" />],
    ['watchlist', <Watchlist key="watchlist" />],
    ...(showPlan ? [['plan', <YourPlanCard key="plan" />]] : []),
  ])
  return (
    <>
      {screen.mixed_currencies && (
        <div className="alert warn">Some records use another currency; their amounts are added as they are, in {screen.currency}.</div>
      )}
      {matches}
      <CardGrid cards={cards} layout={layout} editing={editing} onChange={onLayout} />
    </>
  )
}

// ---------- Headline numbers ----------
const TILE_ICONS = {
  revenue: ['M4 20V10m6 10V4m6 16v-7m4 7H2', '#16a34a'],
  profit: ['M12 21a9 9 0 100-18 9 9 0 000 18zM12 16a4 4 0 100-8 4 4 0 000 8zM12 12h.01', '#2563eb'],
  pipeline: ['M12 2l3 6 6 .9-4.5 4.3L17.6 20 12 17l-5.6 3 1.1-6.8L3 8.9 9 8z', '#7c3aed'],
  receivables: ['M3 7h18v12H3zM3 11h18M7 15h3', '#ea580c'],
  projects: ['M9 3h6v3H9zM6 5h12v16H6zM9 11h6M9 15h6', '#0891b2'],
  clients: ['M16 11a3 3 0 100-6 3 3 0 000 6zM8 12a3 3 0 100-6 3 3 0 000 6zM2 20c0-3 3-5 6-5s6 2 6 5M14 15c3 0 8 1 8 5', '#db2777'],
  employees: ['M12 12a4 4 0 100-8 4 4 0 000 8zM4 21c0-4 4-7 8-7s8 3 8 7', '#6366f1'],
  expenses: ['M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6', '#f59e0b'],
}

function Headlines({ kpis, fmt, compare }) {
  const tiles = [
    { key: 'revenue', title: 'Total Revenue', metric: kpis.total_revenue, format: fmt, to: '/invoices' },
    { key: 'profit', title: 'Total Profit', metric: kpis.total_profit, format: fmt },
    { key: 'pipeline', title: 'Sales Pipeline', metric: kpis.sales_pipeline, format: fmt, to: '/opportunities' },
    { key: 'receivables', title: 'Receivables', metric: kpis.receivables, format: fmt, to: '/collections', higherIsBetter: false },
    { key: 'projects', title: 'Active Work Units', metric: kpis.active_work_units, format: count, to: '/projects' },
    { key: 'clients', title: 'Total Clients', metric: kpis.total_clients, format: count, to: '/customers' },
    { key: 'employees', title: 'Total Employees', metric: kpis.total_employees, format: count, to: '/users' },
    { key: 'expenses', title: 'Total Expenses', metric: kpis.total_expenses, format: fmt, to: '/budgets', higherIsBetter: false },
  ]
  return (
    <div className="cc-kpis">
      {tiles.map(({ key, ...tile }) => <Kpi key={key} icon={key} compare={compare} {...tile} />)}
    </div>
  )
}

// What waits for the person's decision. It was a ninth headline tile; on the rail the eight fill two
// even rows of four.
function ApprovalsCard({ approvals }) {
  const ready = Boolean(approvals?.inbox)
  const total = approvals?.loading && !ready ? '…' : `${approvals?.total ?? 0}${approvals?.more ? '+' : ''}`
  return (
    <Link to="/approvals" className="mis-approvals">
      <span className="mis-approvals-text">
        <span className="mis-approvals-title">Approvals inbox</span>
        <span className="mis-caption">Waiting for your decision</span>
      </span>
      <strong>{total}</strong>
    </Link>
  )
}

function Kpi({ icon, title, metric, format, to, higherIsBetter = true, compare }) {
  const shown = useCountUp(num(metric.value?.amount))
  const unavailable = !metric.available || !metric.value
  const [path, color] = TILE_ICONS[icon]
  const note = unavailable ? REASON_TEXT[metric.reason] ?? REASON_TEXT.unavailable : metric.organizations_missing > 0 ? `${metric.organizations_missing} not included` : null
  const hasPrevious = !unavailable && metric.value.previous !== null && metric.value.previous !== undefined
  const body = (
    <>
      <span className="kpi-icon" style={{ '--tile': color }} aria-hidden="true">
        <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d={path} /></svg>
      </span>
      <div className="kpi-text">
        <div className="kpi-label">{title}</div>
        <div className={`kpi-value${unavailable ? ' muted' : ''}`}>{unavailable ? '—' : format(shown)}</div>
        {hasPrevious && (
          <div className="kpi-sub">
            <Delta value={metric.value.amount} previous={metric.value.previous} higherIsBetter={higherIsBetter} />
            <span className="cc-vs"> {compare}</span>
          </div>
        )}
        {note && <div className="kpi-sub">{note}</div>}
      </div>
    </>
  )
  return to && !unavailable ? <Link to={to} className="kpi">{body}</Link> : <div className="kpi">{body}</div>
}
