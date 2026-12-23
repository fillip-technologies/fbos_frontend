import { useSearchParams } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { ledgerApi } from '@/features/finance/api.js'
import Approvals from '@/features/finance/components/books/Approvals.jsx'
import BooksLock, { BooksStart, DeferredIncomeRun } from '@/features/finance/components/books/BooksLock.jsx'
import Exports from '@/features/finance/components/books/Exports.jsx'
import ChartOfAccounts from '@/features/finance/components/books/ChartOfAccounts.jsx'
import JournalList from '@/features/finance/components/books/JournalList.jsx'
import Months from '@/features/finance/components/books/Months.jsx'
import OpeningBalances from '@/features/finance/components/books/OpeningBalances.jsx'
import TrialBalance from '@/features/finance/components/books/TrialBalance.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { useQuery } from '@/shared/api/useQuery.js'

const TABS = [
  { key: 'accounts', label: 'Chart of accounts' },
  { key: 'journal', label: 'Journal entries' },
  { key: 'approvals', label: 'Waiting for approval' },
  { key: 'trial', label: 'Trial balance' },
  { key: 'opening', label: 'Opening balances' },
  { key: 'months', label: 'Months and lock' },
  { key: 'export', label: 'Export' },
]

// The company's books: every account, every entry, and whether they add up.
export default function Books() {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const initialSourceType = params.get('source_type') || ''
  const initialSourceId = params.get('source_id') || ''
  const requestedTab = params.get('tab')
  const openNewJournal = params.get('new') === '1'
  const tab = TABS.some((t) => t.key === requestedTab)
    ? requestedTab
    : (openNewJournal || initialSourceType || initialSourceId ? 'journal' : 'accounts')
  const can = {
    manage: hasAccess(user, ACCESS.manageBooks),
    journal: hasAccess(user, ACCESS.writeJournals),
    close: hasAccess(user, ACCESS.closePeriods),
  }
  const { orgId } = useActiveOrg()
  const waiting = { status: 'pending', page: 1, limit: 1 }
  const pending = useQuery(['finance-journal', orgId, waiting], ({ signal }) => ledgerApi.entries(orgId, waiting, { signal }), { enabled: Boolean(orgId) })
  const waitingCount = pending.data?.page?.total ?? 0

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Books</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Every rupee the company spends, receives or holds, kept as balanced entries. Expenses, investments and income add theirs by themselves.
          </p>
        </div>
        <div className="row-actions"><OrgSwitcher /></div>
      </div>

      <div className="segmented" role="tablist" style={{ marginBottom: 12 }}>
        {TABS.map((t) => (
          <button key={t.key} type="button" role="tab" aria-selected={tab === t.key} className={tab === t.key ? 'active' : ''}
            onClick={() => setParams(t.key === 'accounts' ? {} : { tab: t.key }, { replace: true })}>
            {t.label}
            {t.key === 'approvals' && waitingCount > 0 && <span className="badge pending" style={{ marginLeft: 6 }}>{waitingCount}</span>}
          </button>
        ))}
      </div>

      {tab === 'accounts' && <ChartOfAccounts canManage={can.manage} />}
      {tab === 'journal' && (
        <JournalList
          key={`${initialSourceType}:${initialSourceId}`}
          canWrite={can.journal}
          initialSourceType={initialSourceType}
          initialSourceId={initialSourceId}
          openNew={openNewJournal}
          onNewClosed={() => {
            if (!openNewJournal) return
            const next = new URLSearchParams(params)
            next.delete('new')
            setParams(next, { replace: true })
          }}
        />
      )}
      {tab === 'approvals' && <Approvals />}
      {tab === 'trial' && <TrialBalance />}
      {tab === 'opening' && <OpeningBalances canManage={can.manage} />}
      {tab === 'months' && (
        <>
          <BooksLock />
          <BooksStart />
          <Months canClose={can.close} />
          <DeferredIncomeRun />
        </>
      )}
      {tab === 'export' && <Exports />}
    </div>
  )
}
