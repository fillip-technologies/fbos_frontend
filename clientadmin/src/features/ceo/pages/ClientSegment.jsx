import { useState } from 'react'
import { Link } from 'react-router-dom'
import '@/features/ceo/ceo.css'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { ceoApi } from '@/features/ceo/api.js'
import { Donut, DonutLegend, Panel, Stat } from '@/features/ceo/components/Parts.jsx'
import { count, label, moneyIN, num, periodFor, RANGES, shares } from '@/features/ceo/utils.js'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'

// The three client-segment dashboards. They use only what the CEO screen already knows: revenue
// and client counts by sector (private / government) and market (india / international).
// Everything else a segment dashboard would show is listed as "waiting for the backend", not guessed.
export const SEGMENTS = {
  private: {
    title: 'Private Clients – Overview',
    intro: 'Private-sector clients, in India and abroad.',
    keep: (s) => s.sector === 'private',
    clientsLink: '/customers?sector=private',
    splitBy: 'market',
    waiting: ['Active projects', 'Leads and pipeline', 'Top clients', 'Revenue by service', 'Receivables and profit'],
  },
  international: {
    title: 'International Clients – Overview',
    intro: 'Clients outside India, private and government.',
    keep: (s) => s.market === 'international',
    clientsLink: '/customers?market=international',
    splitBy: 'sector',
    waiting: ['Revenue by country', 'Active projects', 'Leads and pipeline', 'Top clients', 'Revenue by service', 'Receivables and profit'],
  },
  government: {
    title: 'Government Tenders – Overview',
    intro: 'Government clients. Open the Tenders page for the tenders themselves.',
    keep: (s) => s.sector === 'government',
    clientsLink: '/customers?sector=government',
    splitBy: 'market',
    waiting: ['Tender totals on this screen (open, won, lost, EMD)', 'Active projects', 'Receivables and profit'],
  },
}

export default function ClientSegment({ segment }) {
  const config = SEGMENTS[segment]
  const { user } = useAuth()
  const [range, setRange] = useState('last_12_months')
  const period = periodFor(range)
  const query = useQuery(
    ['ceo-summary', user?.client_id ?? user?.organization?.id, range, period.from],
    ({ signal }) => ceoApi.screen(period, { signal }),
    { keepPrevious: true }
  )
  const screen = query.data
  const rangeLabel = RANGES.find((r) => r.key === range)?.label

  return (
    <div className={`ceo cc seg seg-${segment}`}>
      <div className="cc-head">
        <div>
          <span className="seg-tag">Overview dashboard</span>
          <h1>{config.title}</h1>
          <p>{config.intro}</p>
        </div>
        <div className="cc-filters">
          <select className="cc-select" value={range} onChange={(e) => setRange(e.target.value)} aria-label="Period">
            {RANGES.map((r) => <option key={r.key} value={r.key}>{r.label}</option>)}
          </select>
          <button type="button" className="btn secondary small-btn" onClick={query.reload} aria-busy={query.fetching}>Refresh</button>
        </div>
      </div>
      {query.error && !screen && <ErrorBanner error={query.error} onRetry={query.reload} />}
      {query.loading && !screen && <PanelSkeleton panels={3} />}
      {screen && <Body screen={screen} config={config} rangeLabel={rangeLabel} />}
    </div>
  )
}

function Body({ screen, config, rangeLabel }) {
  const section = screen.revenue
  const revenue = (section.by_segment ?? []).filter(config.keep)
  const clients = (section.clients_by_segment ?? []).filter(config.keep)
  const totalRevenue = revenue.reduce((sum, s) => sum + num(s.amount), 0)
  const totalClients = clients.reduce((sum, s) => sum + num(s.count), 0)
  const fmt = (v) => moneyIN(v, screen.currency)
  const split = (rows, valueOf) => {
    const byKey = new Map()
    rows.forEach((s) => byKey.set(s[config.splitBy], (byKey.get(s[config.splitBy]) ?? 0) + valueOf(s)))
    return shares([...byKey].map(([key, value]) => ({ key, label: label(key), value })).filter((r) => r.value > 0))
  }
  const revenueRows = split(revenue, (s) => num(s.amount))
  const clientRows = split(clients, (s) => num(s.count))

  const available = !section || section.available
  return (
    <>
      {available ? (
        <div className="seg-hero">
          <div className="seg-tile seg-tile-a">
            <span className="seg-tile-icon" aria-hidden="true">₹</span>
            <div className="seg-tile-text">
              <span className="seg-tile-label">Invoiced in the period{rangeLabel ? ` · ${rangeLabel}` : ''}</span>
              <strong className="seg-tile-value">{fmt(totalRevenue)}</strong>
            </div>
          </div>
          <Link to={config.clientsLink} className="seg-tile seg-tile-b">
            <span className="seg-tile-icon" aria-hidden="true">
              <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2" /><circle cx="9" cy="7" r="4" /><path d="M23 21v-2a4 4 0 0 0-3-3.87" /><path d="M16 3.13a4 4 0 0 1 0 7.75" />
              </svg>
            </span>
            <div className="seg-tile-text">
              <span className="seg-tile-label">All clients in this segment</span>
              <strong className="seg-tile-value">{count(totalClients)}</strong>
              <span className="seg-tile-sub">See these customers →</span>
            </div>
          </Link>
        </div>
      ) : (
        <div className="cc-kpis">
          <Panel title="Revenue" state={section} rangeLabel={rangeLabel}>
            <Stat label="Invoiced in the period" value={fmt(totalRevenue)} />
          </Panel>
          <Panel title="Clients" state={section} to={config.clientsLink}>
            <Stat label="All clients in this segment" value={count(totalClients)} />
            <Link to={config.clientsLink} className="muted small">See these customers</Link>
          </Panel>
        </div>
      )}
      <div className="cc-row cols-2">
        <Panel title={`Revenue by ${config.splitBy}`} state={section} rangeLabel={rangeLabel}>
          {revenueRows.length === 0 ? (
            <p className="chart-empty">No revenue in this period.</p>
          ) : (
            <div className="cc-donut-row">
              <Donut parts={revenueRows} center={{ value: fmt(totalRevenue), label: 'Revenue' }} />
              <DonutLegend rows={revenueRows} fmt={fmt} />
            </div>
          )}
        </Panel>
        <Panel title={`Clients by ${config.splitBy}`} state={section}>
          {clientRows.length === 0 ? (
            <p className="chart-empty">No clients yet.</p>
          ) : (
            <div className="cc-donut-row">
              <Donut parts={clientRows} center={{ value: count(totalClients), label: 'Clients' }} />
              <DonutLegend rows={clientRows} />
            </div>
          )}
        </Panel>
      </div>
      <section className="cc-card segment-waiting">
        <header className="cc-card-head"><h3>Not on this screen yet</h3></header>
        <div className="cc-card-body">
          <p className="muted small">These need new backend work first. No numbers are shown until they are real.</p>
          <ul className="segment-waiting-list">
            {config.waiting.map((w) => <li key={w}>{w}</li>)}
          </ul>
        </div>
      </section>
    </>
  )
}
