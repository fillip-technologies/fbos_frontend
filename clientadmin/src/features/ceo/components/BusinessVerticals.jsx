import { Link } from 'react-router-dom'
import { Panel, Stat } from '@/features/ceo/components/Parts.jsx'
import { count, num } from '@/features/ceo/utils.js'

const VERTICALS = [
  { to: '/business/private', clients: '/customers?sector=private', title: 'Private Clients', keep: (s) => s.sector === 'private' },
  { to: '/business/international', clients: '/customers?market=international', title: 'International Clients', keep: (s) => s.market === 'international' },
  { to: '/business/government', clients: '/customers?sector=government', title: 'Government Tenders', keep: (s) => s.sector === 'government' },
]

// Business Vertical: revenue and clients of each client segment, each linking to its own dashboard.
export default function BusinessVerticals({ screen, fmt, rangeLabel }) {
  const section = screen.revenue
  return (
    <div className="cc-row cols-3">
      {VERTICALS.map((v) => {
        const amount = (section.by_segment ?? []).filter(v.keep).reduce((sum, s) => sum + num(s.amount), 0)
        const clients = (section.clients_by_segment ?? []).filter(v.keep).reduce((sum, s) => sum + num(s.count), 0)
        return (
          <Panel key={v.to} title={v.title} state={section} rangeLabel={rangeLabel} to={v.to}>
            <div className="cc-stats">
              <Stat label="Revenue" value={fmt(amount)} />
              <Stat label="Clients" value={count(clients)} />
            </div>
            <Link to={v.to} className="muted small">See the full dashboard</Link>{' · '}
            <Link to={v.clients} className="muted small">See the customers</Link>
          </Panel>
        )
      })}
    </div>
  )
}
