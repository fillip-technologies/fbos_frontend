import { Link } from 'react-router-dom'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { ACCESS, hasAccess } from '@/features/auth/access.js'

const REPORT_GROUPS = [
  {
    label: 'Overview',
    cards: [
      {
        title: 'Profit and loss',
        description: 'Income, expenses and net profit over any period, with comparisons and account drill-down.',
        to: '/money/reports/profit-and-loss',
        access: ACCESS.books,
      },
      {
        title: 'Balance sheet',
        description: 'Assets, liabilities and equity as of a date, including current-year profit and retained earnings.',
        to: '/money/reports/balance-sheet',
        access: ACCESS.books,
      },
      {
        title: 'Cash flow',
        description: 'Where cash came from and went: running the business, investing and financing.',
        to: '/money/reports/cash-flow',
        access: ACCESS.books,
      },
      {
        title: 'Trial balance',
        description: 'Every account balance as debits and credits to verify the books balance.',
        to: '/books?tab=trial',
        access: ACCESS.books,
      },
    ],
  },
  {
    label: 'Sales',
    cards: [
      {
        title: 'Aged receivables',
        description: 'Invoices sent to customers, overdue balances and collections follow-up.',
        to: '/invoices',
        access: ACCESS.invoices,
      },
      {
        title: 'Customer statements',
        description: 'Open any customer to view and download their statement of account and ageing.',
        to: '/customers',
        access: ACCESS.invoices,
      },
    ],
  },
  {
    label: 'Recurring',
    cards: [
      {
        title: 'MRR & renewals',
        description: 'Monthly recurring revenue movement, upcoming renewals and margin by subscription.',
        to: '/subscriptions/reports',
        access: ACCESS.subscriptions,
      },
    ],
  },
  {
    label: 'Purchases',
    cards: [
      {
        title: 'Aged payables',
        description: 'Vendor bills, due dates, overdue amounts and payment scheduling.',
        to: '/pay-bills',
        access: ACCESS.bills,
      },
    ],
  },
  {
    label: 'Tax',
    cards: [
      {
        title: 'Tax filing',
        description: 'GSTR-1, GSTR-3B and the quarterly TDS sheet.',
        to: '/tax-filing',
        access: ACCESS.taxFiling,
      },
      {
        title: 'Tax reports',
        description: 'GST charged against cash received and TDS customers withheld.',
        to: '/tax-reports',
        access: ACCESS.taxReports,
      },
    ],
  },
]

export default function MoneyReports() {
  const { user } = useAuth()
  const groups = REPORT_GROUPS
    .map((group) => ({ ...group, cards: group.cards.filter((card) => hasAccess(user, card.access)) }))
    .filter((group) => group.cards.length > 0)

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Money reports</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Financial statements, ageing, recurring revenue and tax reports in one place.
          </p>
        </div>
        <div className="row-actions">
          <Link className="btn secondary" to="/money">Money overview</Link>
        </div>
      </div>

      {groups.length === 0 ? (
        <div className="panel muted">No reports are available for your account.</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          {groups.map((group) => (
            <section key={group.label}>
              <h2 style={{ fontSize: 14, textTransform: 'uppercase', letterSpacing: '.04em', margin: '0 0 10px' }} className="muted">
                {group.label}
              </h2>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))', gap: 14 }}>
                {group.cards.map((card) => (
                  <Link key={card.to} to={card.to} className="panel" style={{ textDecoration: 'none', color: 'inherit' }}>
                    <div style={{ fontWeight: 600, marginBottom: 6 }}>{card.title}</div>
                    <div className="muted small">{card.description}</div>
                  </Link>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  )
}
