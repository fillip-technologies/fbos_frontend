import { Link } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { bankingApi } from '@/features/banking/api.js'
import { useQuery } from '@/shared/api/useQuery.js'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDate } from '@/shared/utils/format.js'

// Shows "Seen on statement: <account>, <date>" on payment, expense, income, and investment views.
export default function StatementMatchNote({ orgId, recordType, recordId, compact = false }) {
  const { user } = useAuth()
  const canRead = hasAccess(user, ACCESS.banking)
  const query = useQuery(
    ['banking-matches', orgId, recordType, recordId],
    ({ signal }) => bankingApi.recordMatches(orgId, recordType, recordId, { signal }),
    { enabled: Boolean(orgId && recordId && canRead), staleTime: 30000 },
  )

  if (!canRead) return null
  const matches = query.data?.data ?? []
  if (matches.length === 0) return compact ? null : <span className="muted">Not seen on a statement yet</span>

  return (
    <span style={{ display: 'inline-flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
      {matches.map((m, idx) => (
        <span key={m.bank_transaction_id}>
          {idx > 0 && ' · '}
          <Link to={`/banking?tab=transactions&account_id=${encodeURIComponent(m.money_account_id)}`}>
            Seen on statement: {m.money_account_name || 'Account'}, {formatDate(m.txn_date)}
          </Link>{' '}
          {m.reconciled && <StatusBadge status="paid" label="Reconciled" />}
        </span>
      ))}
    </span>
  )
}
