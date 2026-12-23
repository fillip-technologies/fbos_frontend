import { Link } from 'react-router-dom'
import { Panel, Stat } from '@/features/ceo/components/Parts.jsx'
import { count, num } from '@/features/ceo/utils.js'

// Each `id` is the card's id in the MIS layout (layout.js).
export const VERTICALS = [
  { id: 'private', to: '/business/private', clients: '/customers?sector=private', title: 'Private Clients', keep: (s) => s.sector === 'private' },
  { id: 'international', to: '/business/international', clients: '/customers?market=international', title: 'International Clients', keep: (s) => s.market === 'international' },
  { id: 'government', to: '/business/government', clients: '/customers?sector=government', title: 'Government Tenders', keep: (s) => s.sector === 'government' },
]

// Business Vertical: revenue and clients of one client segment, linking to its own dashboard. The MIS
// lays each out as a card of its own, so a person may move or hide it.
export function VerticalCard({ vertical: v, screen, fmt, rangeLabel }) {
  const section = screen.revenue
  const amount = (section.by_segment ?? []).filter(v.keep).reduce((sum, s) => sum + num(s.amount), 0)
  const clients = (section.clients_by_segment ?? []).filter(v.keep).reduce((sum, s) => sum + num(s.count), 0)
  return (
    <Panel title={v.title} state={section} rangeLabel={rangeLabel} to={v.to}>
      <div className="cc-stats">
        <Stat label="Revenue" value={fmt(amount)} />
        <Stat label="Clients" value={count(clients)} />
      </div>
      <div className="cc-links">
        <Link to={v.to}>See the full dashboard</Link>
        <Link to={v.clients}>See the customers</Link>
      </div>
    </Panel>
  )
}
