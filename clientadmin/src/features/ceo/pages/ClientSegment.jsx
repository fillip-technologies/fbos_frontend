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
        <div className="seg-title">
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
          <div className="seg-hero-lead">
            <span className="seg-hero-label">Invoiced{rangeLabel ? ` over the ${rangeLabel.toLowerCase()}` : ''}</span>
            <strong className="seg-hero-value">{fmt(totalRevenue)}</strong>
          </div>
          <div className="seg-hero-side">
            <span className="seg-hero-label">Clients in this segment</span>
            <strong className="seg-hero-count">{count(totalClients)}</strong>
            <Link to={config.clientsLink} className="btn secondary">View these customers</Link>
          </div>
        </div>
      ) : (
        <div className="cc-kpis">
          <Panel title="Revenue" state={section} rangeLabel={rangeLabel}>
            <Stat label="Invoiced in the period" value={fmt(totalRevenue)} />
          </Panel>
          <Panel title="Clients" state={section} to={config.clientsLink}>
            <Stat label="All clients in this segment" value={count(totalClients)} />
            <Link to={config.clientsLink} className="muted small">View these customers</Link>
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
      <section className="seg-roadmap">
        <div className="seg-roadmap-head">
          <h3>On the way</h3>
          <p className="muted small">These need new backend work first, so no numbers show until they are real.</p>
        </div>
        <div className="seg-roadmap-grid">
          {config.waiting.map((w) => (
            <span key={w} className="seg-chip"><i aria-hidden="true" />{w}</span>
          ))}
        </div>
      </section>
    </>
  )
}
