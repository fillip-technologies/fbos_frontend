import { useState } from 'react'
import { Link } from 'react-router-dom'
import '@/features/ceo/ceo.css'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { ceoApi } from '@/features/ceo/api.js'
import { Panel, Stat } from '@/features/ceo/components/Parts.jsx'
import { count, label, moneyIN, num, periodFor, RANGES, shares } from '@/features/ceo/utils.js'
import { useQuery } from '@/shared/api/useQuery.js'
import { BarList, ChartCard, ColumnChart, DonutChart, Ring, SegmentedBar } from '@/shared/components/Charts.jsx'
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
    colors: ['#2563eb', '#f97316', '#06b6d4', '#8b5cf6'],
    accent: '#2563eb',
    accentAlt: '#f97316',
    waiting: ['Active projects', 'Leads and pipeline', 'Top clients', 'Revenue by service', 'Receivables and profit'],
  },
  international: {
    title: 'International Clients – Overview',
    intro: 'Clients outside India, private and government.',
    keep: (s) => s.market === 'international',
    clientsLink: '/customers?market=international',
    splitBy: 'sector',
    colors: ['#0ea5e9', '#10b981', '#8b5cf6', '#f59e0b'],
    accent: '#0891b2',
    accentAlt: '#10b981',
    waiting: ['Revenue by country', 'Active projects', 'Leads and pipeline', 'Top clients', 'Revenue by service', 'Receivables and profit'],
  },
  government: {
    title: 'Government Tenders – Overview',
    intro: 'Government clients. Open the Tenders page for the tenders themselves.',
    keep: (s) => s.sector === 'government',
    clientsLink: '/customers?sector=government',
    splitBy: 'market',
    colors: ['#7c3aed', '#ec4899', '#06b6d4', '#f59e0b'],
    accent: '#7c3aed',
    accentAlt: '#ec4899',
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
    <div className={`ceo cc seg-page seg-${segment}`}>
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
  const allRevenueRows = section.by_segment ?? []
  const allClientRows = section.clients_by_segment ?? []
  const revenue = allRevenueRows.filter(config.keep)
  const clients = allClientRows.filter(config.keep)
  const totalRevenue = revenue.reduce((sum, s) => sum + num(s.amount), 0)
  const totalClients = clients.reduce((sum, s) => sum + num(s.count), 0)
  const companyRevenue = allRevenueRows.reduce((sum, s) => sum + num(s.amount), 0)
  const companyClients = allClientRows.reduce((sum, s) => sum + num(s.count), 0)
  const revShare = companyRevenue > 0 ? Math.round((totalRevenue / companyRevenue) * 100) : 0
  const clientShare = companyClients > 0 ? Math.round((totalClients / companyClients) * 100) : 0
  const avgPerClient = totalClients > 0 ? totalRevenue / totalClients : 0

  const fmt = (v) => moneyIN(v, screen.currency)
  const axisFmt = (v) => moneyIN(v, screen.currency).replace('₹ ', '')
  const split = (rows, valueOf) => {
    const byKey = new Map()
    rows.forEach((s) => byKey.set(s[config.splitBy], (byKey.get(s[config.splitBy]) ?? 0) + valueOf(s)))
    return shares([...byKey].map(([key, value], i) => ({
      key,
      label: label(key),
      value,
      color: config.colors[i % config.colors.length],
    })).filter((r) => r.value > 0))
  }
  const revenueRows = split(revenue, (s) => num(s.amount))
  const clientRows = split(clients, (s) => num(s.count))

  // Align keys across revenue & client splits for comparative charts and average deal value.
  const allKeys = [...new Set([...revenueRows.map((r) => r.key), ...clientRows.map((r) => r.key)])]
  const revByKey = Object.fromEntries(revenueRows.map((r) => [r.key, r]))
  const cliByKey = Object.fromEntries(clientRows.map((r) => [r.key, r]))
  const avgRows = allKeys
    .map((key, i) => {
      const r = revByKey[key]?.value ?? 0
      const c = cliByKey[key]?.value ?? 0
      return c > 0 ? { key, label: label(key), value: r / c, sub: `${count(c)} clients`, color: config.colors[i % config.colors.length] } : null
    })
    .filter(Boolean)

  const available = !section || section.available
  return (
    <>
      {available ? (
        <div className="seg-hero">
          <div className="seg-hero-lead">
            <span className="seg-hero-label">Invoiced{rangeLabel ? ` over the ${rangeLabel.toLowerCase()}` : ''}</span>
            <strong className="seg-hero-value">{fmt(totalRevenue)}</strong>
            <div className="seg-hero-meta">
              <span><strong>{count(totalClients)}</strong> clients</span>
              <span>·</span>
              <span><strong>{totalClients > 0 ? fmt(avgPerClient) : '—'}</strong> avg / client</span>
            </div>
            {companyRevenue > 0 && (
              <div className="seg-hero-bar">
                <div className="seg-hero-bar-label">
                  <span>Share of total revenue</span>
                  <strong>{revShare}%</strong>
                </div>
                <SegmentedBar
                  label="Company revenue share"
                  format={fmt}
                  parts={[
                    { label: 'This segment', value: totalRevenue, color: config.accent },
                    { label: 'Other segments', value: Math.max(0, companyRevenue - totalRevenue), color: 'var(--sunken)', ink: 'var(--muted)' },
                  ]}
                />
              </div>
            )}
          </div>

          <div className="seg-hero-visuals">
            <div className="seg-gauge">
              <div className="seg-ring-wrap">
                <Ring value={revShare} max={100} size={74} color={config.accent} label={`Revenue share ${revShare}%`} />
                <strong>{revShare}%</strong>
              </div>
              <div className="seg-gauge-text">
                <span>Revenue share</span>
                <small>{fmt(totalRevenue)} of {fmt(companyRevenue)}</small>
              </div>
            </div>
            <div className="seg-gauge">
              <div className="seg-ring-wrap">
                <Ring value={clientShare} max={100} size={74} color={config.accentAlt} label={`Client share ${clientShare}%`} />
                <strong>{clientShare}%</strong>
              </div>
              <div className="seg-gauge-text">
                <span>Client share</span>
                <small>{count(totalClients)} of {count(companyClients)}</small>
              </div>
            </div>
            <Link to={config.clientsLink} className="btn seg-cta">View these customers</Link>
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

      {available && (
        <div className="seg-charts">
          <div className="cc-row cols-2">
            <ChartCard
              title={`Revenue by ${config.splitBy}`}
              subtitle={rangeLabel ? `Invoiced · ${rangeLabel.toLowerCase()}` : undefined}
              table={{
                columns: [label(config.splitBy), 'Revenue', 'Share'],
                rows: revenueRows.map((r) => [r.label, fmt(r.value), `${r.pct}%`]),
              }}
            >
              {revenueRows.length === 0 ? (
                <p className="chart-empty">No revenue in this period.</p>
              ) : (
                <div className="seg-chart-stack">
                  <DonutChart parts={revenueRows} totalLabel="Revenue" totalValue={fmt(totalRevenue)} format={fmt} size={156} thickness={18} />
                  <BarList rows={revenueRows} format={fmt} />
                </div>
              )}
            </ChartCard>

            <ChartCard
              title={`Clients by ${config.splitBy}`}
              subtitle="Distribution across active client mix"
              action={<Link className="link-btn" to={config.clientsLink}>Customers</Link>}
              table={{
                columns: [label(config.splitBy), 'Clients', 'Share'],
                rows: clientRows.map((r) => [r.label, count(r.value), `${r.pct}%`]),
              }}
            >
              {clientRows.length === 0 ? (
                <p className="chart-empty">No clients yet.</p>
              ) : (
                <div className="seg-chart-stack">
                  <DonutChart parts={clientRows} totalLabel="Clients" totalValue={count(totalClients)} format={count} size={156} thickness={18} />
                  <BarList rows={clientRows} format={count} />
                </div>
              )}
            </ChartCard>
          </div>

          <div className="cc-row cols-2">
            <ChartCard
              title={`Revenue vs client share by ${config.splitBy}`}
              subtitle="Percentage contribution comparison across each group"
              legend={[
                { label: 'Revenue share (%)', color: config.accent },
                { label: 'Client share (%)', color: config.accentAlt },
              ]}
              table={{
                columns: ['Group', 'Revenue share', 'Client share'],
                rows: allKeys.map((k) => [label(k), `${revByKey[k]?.pct ?? 0}%`, `${cliByKey[k]?.pct ?? 0}%`]),
              }}
            >
              {allKeys.length === 0 ? (
                <p className="chart-empty">No breakdown recorded in this period.</p>
              ) : (
                <ColumnChart
                  height={220}
                  format={(v) => `${v}%`}
                  axisFormat={(v) => `${v}%`}
                  categories={allKeys.map((k) => ({ key: k, label: label(k) }))}
                  series={[
                    { key: 'rev', label: 'Revenue share', color: config.accent, values: allKeys.map((k) => revByKey[k]?.pct ?? 0) },
                    { key: 'cli', label: 'Client share', color: config.accentAlt, values: allKeys.map((k) => cliByKey[k]?.pct ?? 0) },
                  ]}
                />
              )}
            </ChartCard>

            <ChartCard
              title={`Revenue & average value per client`}
              subtitle="Mean invoiced revenue per customer in each group"
              table={{
                columns: ['Group', 'Avg / client', 'Clients'],
                rows: avgRows.map((r) => [r.label, fmt(r.value), r.sub]),
              }}
            >
              {avgRows.length === 0 ? (
                <p className="chart-empty">No clients recorded in this period.</p>
              ) : (
                <div className="seg-chart-stack">
                  <ColumnChart
                    height={165}
                    format={fmt}
                    axisFormat={axisFmt}
                    categories={avgRows.map((r) => ({ key: r.key, label: r.label }))}
                    series={[{ key: 'avg', label: 'Avg / client', color: config.accent, values: avgRows.map((r) => r.value) }]}
                  />
                  <BarList rows={avgRows} format={fmt} />
                </div>
              )}
            </ChartCard>
          </div>
        </div>
      )}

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
