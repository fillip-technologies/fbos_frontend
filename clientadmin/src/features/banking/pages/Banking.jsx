import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import AccountsTab from '@/features/banking/components/AccountsTab.jsx'
import ReconcileTab from '@/features/banking/components/ReconcileTab.jsx'
import RulesTab from '@/features/banking/components/RulesTab.jsx'
import TransactionsTab from '@/features/banking/components/TransactionsTab.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'

const TABS = [
  { key: 'accounts', label: 'Accounts' },
  { key: 'transactions', label: 'Transactions' },
  { key: 'reconcile', label: 'Reconcile' },
  { key: 'rules', label: 'Rules' },
]

// The company's bank, cash, card and payment gateway accounts: import statements, explain each line and reconcile.
export default function Banking() {
  const { user } = useAuth()
  const [params, setParams] = useSearchParams()
  const tab = TABS.some((t) => t.key === params.get('tab')) ? params.get('tab') : 'accounts'
  const accountIdParam = params.get('account_id') || ''
  const [rulePrefill, setRulePrefill] = useState(null)

  const canWrite = hasAccess(user, ACCESS.writeBanking)
  const canReconcile = hasAccess(user, ACCESS.reconcileBanking)

  function goTab(nextTab, extra = {}) {
    const next = nextTab === 'accounts' ? {} : { tab: nextTab, ...extra }
    setParams(next, { replace: true })
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Banking</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            The company’s bank, cash, card and Razorpay accounts: import statements, explain each line and reconcile to the bank.
          </p>
        </div>
        <div className="row-actions"><OrgSwitcher /></div>
      </div>

      <div className="segmented" role="tablist" style={{ marginBottom: 12 }}>
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            role="tab"
            aria-selected={tab === t.key}
            className={tab === t.key ? 'active' : ''}
            onClick={() => goTab(t.key)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'accounts' && (
        <AccountsTab
          canWrite={canWrite}
          onViewTransactions={(id) => goTab('transactions', { account_id: id })}
          onReconcile={(id) => goTab('reconcile', { account_id: id })}
        />
      )}
      {tab === 'transactions' && (
        <TransactionsTab
          key={accountIdParam || 'all'}
          initialAccountId={accountIdParam}
          canWrite={canWrite}
          onMakeRule={(prefill) => {
            setRulePrefill(prefill)
            goTab('rules')
          }}
        />
      )}
      {tab === 'reconcile' && (
        <ReconcileTab
          key={accountIdParam || 'default'}
          initialAccountId={accountIdParam}
          canReconcile={canReconcile}
        />
      )}
      {tab === 'rules' && (
        <RulesTab
          canWrite={canWrite}
          prefill={rulePrefill}
          onPrefillConsumed={() => setRulePrefill(null)}
        />
      )}
    </div>
  )
}
