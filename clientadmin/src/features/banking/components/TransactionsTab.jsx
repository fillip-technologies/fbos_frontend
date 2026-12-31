import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { bankingApi } from '@/features/banking/api.js'
import {
  RECORD_TYPE_LABELS,
  TXN_STATUS_BADGE,
  TXN_STATUS_LABELS,
  fromPaise,
  gstSplitForFee,
  remainingSplitAmount,
  rulePrefillFromTxn,
  splitsMatchLine,
  toPaise,
} from '@/features/banking/banking.js'
import { customersApi } from '@/features/customers/api.js'
import { expenseCategoriesApi, ledgerApi } from '@/features/finance/api.js'
import { LedgerEntriesLink, invalidateBooks } from '@/features/finance/components/LedgerBits.jsx'
import { INCOME_TYPES, money } from '@/features/finance/utils.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { vendorsApi } from '@/features/payables/api.js'
import { STATUTORY_KINDS, TDS_SECTIONS } from '@/features/payables/payables.js'
import { useNumberedPaging } from '@/shared/api/usePaging.js'
import { invalidate, useLookup, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import Pager from '@/shared/components/Pager.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDate } from '@/shared/utils/format.js'

const EMPTY_FILTERS = {
  status: '',
  direction: '',
  from: '',
  to: '',
  q: '',
  min_amount: '',
  max_amount: '',
}

const MONEY_SUB_TYPES = new Set(['bank', 'cash', 'card', 'gateway'])
const DISALLOWED_CAT_KEYS = new Set(['receivables', 'payables'])

function refreshBanking(orgId) {
  invalidate(['banking-transactions', orgId])
  invalidate(['banking-accounts', orgId])
  invalidate(['banking-reconciliations', orgId])
  invalidate(['banking-reconciliation', orgId])
  invalidateBooks(orgId)
}

export default function TransactionsTab({ initialAccountId = '', canWrite, onMakeRule }) {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const paging = useNumberedPaging()

  const [accountId, setAccountId] = useState(initialAccountId)
  const [filters, setFilters] = useState(EMPTY_FILTERS)
  const [expandedId, setExpandedId] = useState(null)
  const [selectedIds, setSelectedIds] = useState(() => new Set())
  const [bulkBusy, setBulkBusy] = useState(false)
  const [actionError, setActionError] = useState(null)

  const canCreatePayment = canWrite && hasAccess(user, ACCESS.recordPayments)
  const canCreateExpense = canWrite && hasAccess(user, ACCESS.manageExpenses)
  const canCreateIncome = canWrite && hasAccess(user, ACCESS.manageInvestments)
  const canCreateVendorPayment = canWrite && hasAccess(user, ACCESS.payBills)
  const canCreateStatutoryPayment = canWrite && hasAccess(user, ACCESS.manageStatutoryPayments)

  const accountsQuery = useLookup(
    ['banking-accounts', orgId],
    ({ signal }) => bankingApi.accounts(orgId, { signal }),
    { enabled: Boolean(orgId) },
  )
  const ledgerAccountsQuery = useLookup(
    ['finance-ledger-accounts', orgId],
    ({ signal }) => ledgerApi.accounts(orgId, { activeOnly: true }, { signal }),
    { enabled: Boolean(orgId) },
  )

  const queryParams = useMemo(() => {
    const out = { page: paging.page, limit: paging.limit }
    if (accountId) out.account_id = accountId
    Object.entries(filters).forEach(([k, v]) => {
      if (v !== '' && v != null) out[k] = v
    })
    return out
  }, [accountId, filters, paging.page, paging.limit])

  const txnsQuery = useQuery(
    ['banking-transactions', orgId, queryParams],
    ({ signal }) => bankingApi.transactions(orgId, queryParams, { signal }),
    { enabled: Boolean(orgId), keepPrevious: true },
  )

  const accounts = accountsQuery.data?.data ?? []
  const ledgerAccounts = ledgerAccountsQuery.data?.data ?? []
  const categorizableAccounts = useMemo(
    () =>
      ledgerAccounts.filter(
        (a) =>
          a.is_active &&
          !DISALLOWED_CAT_KEYS.has(a.system_key) &&
          !(MONEY_SUB_TYPES.has(a.sub_type) && (a.account_type === 'asset' || a.account_type === 'liability')),
      ),
    [ledgerAccounts],
  )
  const bankChargesAcct = useMemo(
    () => ledgerAccounts.find((a) => a.system_key === 'expense_bank_charges'),
    [ledgerAccounts],
  )
  const gstInputAcct = useMemo(
    () => ledgerAccounts.find((a) => a.system_key === 'gst_input_unclassified'),
    [ledgerAccounts],
  )

  const rows = txnsQuery.data?.data ?? []
  const selectableWithRule = rows.filter((t) => selectedIds.has(t.id) && t.status === 'unreviewed' && !t.reconciled && t.rule?.ledger_account_id)
  const sameRuleGroup = selectableWithRule.length > 0 && new Set(selectableWithRule.map((t) => t.rule.ledger_account_id)).size === 1

  function setFilter(key, val) {
    setFilters((prev) => ({ ...prev, [key]: val }))
    paging.reset()
  }

  function toggleSelect(id) {
    setSelectedIds((prev) => {
      const next = new Set(prev)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  async function bulkCategorize() {
    if (!sameRuleGroup) return
    setBulkBusy(true)
    setActionError(null)
    try {
      for (const txn of selectableWithRule) {
        await bankingApi.categorize(
          orgId,
          txn.id,
          { splits: [{ ledger_account_id: txn.rule.ledger_account_id, amount: txn.amount }] },
          txn.version,
        )
      }
      setSelectedIds(new Set())
      refreshBanking(orgId)
    } catch (err) {
      setActionError(err)
      refreshBanking(orgId)
    } finally {
      setBulkBusy(false)
    }
  }

  return (
    <div>
      <div className="toolbar" style={{ flexWrap: 'wrap', gap: 8 }}>
        <select value={accountId} onChange={(e) => { setAccountId(e.target.value); paging.reset() }}>
          <option value="">All accounts</option>
          {accounts.map((a) => (
            <option key={a.id} value={a.id}>{a.name}</option>
          ))}
        </select>
        <select value={filters.status} onChange={(e) => setFilter('status', e.target.value)}>
          <option value="">All statuses</option>
          {Object.entries(TXN_STATUS_LABELS).map(([k, label]) => (
            <option key={k} value={k}>{label}</option>
          ))}
        </select>
        <select value={filters.direction} onChange={(e) => setFilter('direction', e.target.value)}>
          <option value="">In & out</option>
          <option value="in">Money in</option>
          <option value="out">Money out</option>
        </select>
        <input type="date" value={filters.from} onChange={(e) => setFilter('from', e.target.value)} title="From date" />
        <input type="date" value={filters.to} onChange={(e) => setFilter('to', e.target.value)} title="To date" />
        <input
          placeholder="Search description / ref"
          value={filters.q}
          onChange={(e) => setFilter('q', e.target.value)}
          style={{ minWidth: 180 }}
        />
        <input
          type="number"
          step="0.01"
          min="0"
          placeholder="Min ₹"
          value={filters.min_amount}
          onChange={(e) => setFilter('min_amount', e.target.value)}
          style={{ width: 95 }}
        />
        <input
          type="number"
          step="0.01"
          min="0"
          placeholder="Max ₹"
          value={filters.max_amount}
          onChange={(e) => setFilter('max_amount', e.target.value)}
          style={{ width: 95 }}
        />
      </div>

      {canWrite && selectableWithRule.length > 0 && (
        <div className="alert info row-between" style={{ marginBottom: 12 }}>
          <span>
            {selectableWithRule.length} selected line{selectableWithRule.length === 1 ? '' : 's'} with a suggested rule.
            {!sameRuleGroup && ' Select lines sharing the same suggested category to categorize in bulk.'}
          </span>
          <div className="row-actions">
            <button type="button" className="btn small-btn" disabled={!sameRuleGroup || bulkBusy} onClick={bulkCategorize}>
              {bulkBusy ? 'Applying…' : `Categorize ${selectableWithRule.length} line${selectableWithRule.length === 1 ? '' : 's'}`}
            </button>
            <button type="button" className="btn secondary small-btn" onClick={() => setSelectedIds(new Set())}>Clear</button>
          </div>
        </div>
      )}

      <ErrorBanner error={actionError || txnsQuery.error} onRetry={txnsQuery.error ? txnsQuery.reload : undefined} />

      <div className={`panel${txnsQuery.refreshing ? ' is-refreshing' : ''}`} style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              {canWrite && <th style={{ width: 32 }} />}
              <th>Date</th>
              <th>Account</th>
              <th>Description</th>
              <th style={{ textAlign: 'right' }}>Amount</th>
              <th>Status</th>
              <th style={{ textAlign: 'right' }}>Action</th>
            </tr>
          </thead>
          <tbody>
            {txnsQuery.loading && !txnsQuery.data ? (
              <TableSkeleton cols={canWrite ? 7 : 6} />
            ) : rows.length === 0 ? (
              <tr><td colSpan={canWrite ? 7 : 6} className="center-note">No statement lines match these filters.</td></tr>
            ) : (
              rows.map((txn) => {
                const isExpanded = expandedId === txn.id
                const isRuleSelectable = canWrite && txn.status === 'unreviewed' && !txn.reconciled && Boolean(txn.rule?.ledger_account_id)
                return (
                  <TxnRowGroup
                    key={txn.id}
                    txn={txn}
                    isExpanded={isExpanded}
                    onToggleExpand={() => setExpandedId(isExpanded ? null : txn.id)}
                    canWrite={canWrite}
                    selected={selectedIds.has(txn.id)}
                    isRuleSelectable={isRuleSelectable}
                    onToggleSelect={() => toggleSelect(txn.id)}
                    orgId={orgId}
                    accounts={accounts}
                    categorizableAccounts={categorizableAccounts}
                    bankChargesAcct={bankChargesAcct}
                    gstInputAcct={gstInputAcct}
                    canCreatePayment={canCreatePayment}
                    canCreateExpense={canCreateExpense}
                    canCreateIncome={canCreateIncome}
                    canCreateVendorPayment={canCreateVendorPayment}
                    canCreateStatutoryPayment={canCreateStatutoryPayment}
                    onMakeRule={onMakeRule}
                    onChanged={() => refreshBanking(orgId)}
                  />
                )
              })
            )}
          </tbody>
        </table>
      </div>

      <Pager {...paging.pagerProps(txnsQuery.data)} disabled={txnsQuery.refreshing} />
    </div>
  )
}

function TxnRowGroup({
  txn,
  isExpanded,
  onToggleExpand,
  canWrite,
  selected,
  isRuleSelectable,
  onToggleSelect,
  orgId,
  accounts,
  categorizableAccounts,
  bankChargesAcct,
  gstInputAcct,
  canCreatePayment,
  canCreateExpense,
  canCreateIncome,
  canCreateVendorPayment,
  canCreateStatutoryPayment,
  onMakeRule,
  onChanged,
}) {
  return (
    <>
      <tr onClick={onToggleExpand} style={{ cursor: 'pointer' }}>
        {canWrite && (
          <td onClick={(e) => e.stopPropagation()}>
            {isRuleSelectable && (
              <input type="checkbox" checked={selected} onChange={onToggleSelect} aria-label={`Select ${txn.description}`} />
            )}
          </td>
        )}
        <td style={{ whiteSpace: 'nowrap' }}>{formatDate(txn.txn_date)}</td>
        <td className="small">{txn.money_account_name || '—'}</td>
        <td>
          <div>{txn.description}</div>
          <div className="muted small">
            {txn.reference && <span className="mono">{txn.reference}</span>}
            {txn.rule && txn.status === 'unreviewed' && (
              <span>{txn.reference ? ' · ' : ''}Suggested rule: {txn.rule.name}</span>
            )}
            {txn.exclude_reason && <span>{txn.reference ? ' · ' : ''}Excluded: {txn.exclude_reason}</span>}
            {txn.matches?.some((m) => m.waiting_for_approval) && (
              <span> · <StatusBadge status="pending" label="Matched, waiting for approval" /></span>
            )}
          </div>
        </td>
        <td className="mono" style={{ textAlign: 'right', whiteSpace: 'nowrap', color: txn.direction === 'in' ? 'var(--ok, #166534)' : undefined }}>
          {txn.direction === 'in' ? '+' : '−'}{money(txn.amount)}
        </td>
        <td>
          <StatusBadge status={TXN_STATUS_BADGE[txn.status] || 'inactive'} label={TXN_STATUS_LABELS[txn.status] || txn.status} />{' '}
          {txn.reconciled && <StatusBadge status="paid" label="Locked" />}
        </td>
        <td style={{ textAlign: 'right' }}>
          <button type="button" className="link-btn small" onClick={(e) => { e.stopPropagation(); onToggleExpand() }}>
            {isExpanded ? 'Close' : txn.status === 'unreviewed' && canWrite ? 'Review' : 'Details'}
          </button>
        </td>
      </tr>
      {isExpanded && (
        <tr>
          <td colSpan={canWrite ? 7 : 6} style={{ background: 'var(--sunken)', padding: 14 }}>
            <TxnReviewPanel
              txn={txn}
              orgId={orgId}
              canWrite={canWrite}
              accounts={accounts}
              categorizableAccounts={categorizableAccounts}
              bankChargesAcct={bankChargesAcct}
              gstInputAcct={gstInputAcct}
              canCreatePayment={canCreatePayment}
              canCreateExpense={canCreateExpense}
              canCreateIncome={canCreateIncome}
              canCreateVendorPayment={canCreateVendorPayment}
              canCreateStatutoryPayment={canCreateStatutoryPayment}
              onMakeRule={onMakeRule}
              onChanged={onChanged}
            />
          </td>
        </tr>
      )}
    </>
  )
}

function TxnReviewPanel({
  txn,
  orgId,
  canWrite,
  accounts,
  categorizableAccounts,
  bankChargesAcct,
  gstInputAcct,
  canCreatePayment,
  canCreateExpense,
  canCreateIncome,
  canCreateVendorPayment,
  canCreateStatutoryPayment,
  onMakeRule,
  onChanged,
}) {
  const locked = Boolean(txn.reconciled)
  const isMatched = txn.status === 'matched' || txn.status === 'transfer'
  const editable = canWrite && !locked

  const defaultMode = isMatched ? 'summary' : txn.status === 'categorized' ? 'categorize' : 'match'
  const [mode, setMode] = useState(defaultMode)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  // Categorize state
  const [splits, setSplits] = useState(() => {
    if (txn.splits?.length) {
      return txn.splits.map((s) => ({ ledger_account_id: s.ledger_account_id, amount: String(s.amount), memo: s.memo || '' }))
    }
    return [{ ledger_account_id: txn.rule?.ledger_account_id || '', amount: String(txn.amount), memo: '' }]
  })

  // Match state
  const [searchQ, setSearchQ] = useState('')
  const [selectedMatches, setSelectedMatches] = useState({})
  const suggestionsQuery = useQuery(
    ['banking-suggestions', orgId, txn.id, searchQ],
    ({ signal }) => bankingApi.suggestions(orgId, txn.id, searchQ, { signal }),
    { enabled: Boolean(orgId && mode === 'match' && editable && !isMatched) },
  )

  // Transfer state
  const [otherAccountId, setOtherAccountId] = useState('')

  // Exclude state
  const [excludeReason, setExcludeReason] = useState(txn.exclude_reason || '')

  // Create record states
  const [payClientId, setPayClientId] = useState('')
  const [payMethod, setPayMethod] = useState('bank_transfer')
  const [expCategoryId, setExpCategoryId] = useState('')
  const [expDesc, setExpDesc] = useState(txn.description || '')
  const [expVendor, setExpVendor] = useState('')
  const [expTax, setExpTax] = useState('0.00')
  const [incType, setIncType] = useState('interest')
  const [incTds, setIncTds] = useState('0.00')
  const [incDesc, setIncDesc] = useState(txn.description || '')
  const [vpVendorId, setVpVendorId] = useState('')
  const [vpMode, setVpMode] = useState('bank_transfer')
  const [vpRef, setVpRef] = useState(txn.reference || '')
  const [statKind, setStatKind] = useState('tds')
  const [statTdsSection, setStatTdsSection] = useState('PROFESSIONAL_FEES')
  const [statPeriod, setStatPeriod] = useState((txn.txn_date || '').slice(0, 7))
  const [statChallan, setStatChallan] = useState(txn.reference || '')
  const [statBsr, setStatBsr] = useState('')
  const [statInterest, setStatInterest] = useState('0.00')
  const [statLateFee, setStatLateFee] = useState('0.00')

  const customersQuery = useLookup(
    ['customers-all', orgId],
    ({ signal }) => customersApi.listAll(orgId, { signal }),
    { enabled: Boolean(orgId && mode === 'payment' && canCreatePayment) },
  )
  const categoriesQuery = useLookup(
    ['finance-expense-categories', orgId],
    ({ signal }) => expenseCategoriesApi.list(orgId, {}, { signal }),
    { enabled: Boolean(orgId && mode === 'expense' && canCreateExpense) },
  )
  const vendorsQuery = useLookup(
    ['vendors', orgId, 'options'],
    ({ signal }) => vendorsApi.list(orgId, { status: 'active', limit: 100 }, { signal }),
    { enabled: Boolean(orgId && mode === 'vendor_payment' && canCreateVendorPayment) },
  )

  async function run(action) {
    setBusy(true)
    setError(null)
    try {
      await action()
      onChanged()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  function addGstOnFee() {
    if (!bankChargesAcct || !gstInputAcct) return
    const { fee, gst } = gstSplitForFee(txn.amount, 18)
    setSplits([
      { ledger_account_id: bankChargesAcct.id, amount: fee, memo: 'Bank / gateway fee' },
      { ledger_account_id: gstInputAcct.id, amount: gst, memo: 'GST on fee' },
    ])
  }

  const remaining = remainingSplitAmount(splits, txn.amount)
  const splitsValid = splitsMatchLine(splits, txn.amount) && splits.every((s) => s.ledger_account_id)
  const otherAccounts = accounts.filter((a) => a.id !== txn.money_account_id && a.is_active)

  const matchPayload = Object.values(selectedMatches).filter((m) => m.checked && toPaise(m.amount) > 0)
  const matchSumValid =
    matchPayload.length > 0 &&
    matchPayload.reduce((acc, m) => acc + toPaise(m.amount), 0) === toPaise(txn.amount)

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <ErrorBanner error={error} />

      <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
        <div className="small">
          <strong>Books entry:</strong> <LedgerEntriesLink entries={txn.ledger_entries} />
          {txn.value_date && <span className="muted"> · Value date {formatDate(txn.value_date)}</span>}
        </div>
        {txn.status === 'categorized' && onMakeRule && (
          <button type="button" className="btn secondary small-btn" onClick={() => onMakeRule(rulePrefillFromTxn(txn))}>
            Make a rule from this
          </button>
        )}
      </div>

      {locked && (
        <div className="alert info small">
          This line is in a finished reconciliation. Undo that reconciliation to change it.
        </div>
      )}

      {/* Existing matches or splits summary */}
      {isMatched && (
        <div className="panel" style={{ padding: 12 }}>
          <div className="row-between" style={{ marginBottom: 6 }}>
            <strong className="small">Matched records</strong>
            {editable && (
              <button
                type="button"
                className="btn danger-outline small-btn"
                disabled={busy}
                onClick={() => {
                  if (!window.confirm('Unmatch this line? Note: if matching moved a record from another account, that move is not undone. If this line created a transfer with no other matched line, that transfer will be deleted.')) return
                  run(() => bankingApi.unmatch(orgId, txn.id, txn.version))
                }}
              >
                Unmatch
              </button>
            )}
          </div>
          {(txn.matches || []).map((m) => (
            <div key={m.id} className="small row-between" style={{ padding: '4px 0' }}>
              <span>
                {RECORD_TYPE_LABELS[m.record_type] || m.record_type}{' '}
                {m.record_type === 'payment' && <Link to={`/payments/${m.record_id}`}>Open</Link>}
                {m.record_type === 'expense' && <Link to={`/expenses/${m.record_id}`}>Open</Link>}
                {m.record_type === 'investment' && <Link to={`/investments/${m.record_id}`}>Open</Link>}
                {m.record_type === 'vendor_payment' && <Link to="/pay-bills">Open</Link>}
                {m.record_type === 'statutory_payment' && <Link to="/statutory-payments">Open</Link>}
                {m.record_type === 'journal_entry' && <Link to={`/books/entries/${m.record_id}`}>Open</Link>}
                {m.waiting_for_approval && <> <StatusBadge status="pending" label="Waiting for approval" /></>}
              </span>
              <span className="mono">{money(m.amount)}</span>
            </div>
          ))}
        </div>
      )}

      {editable && !isMatched && (
        <>
          <div className="version-tabs">
            <button type="button" className={mode === 'match' ? 'version-tab active' : 'version-tab'} onClick={() => setMode('match')}>Match</button>
            <button type="button" className={mode === 'categorize' ? 'version-tab active' : 'version-tab'} onClick={() => setMode('categorize')}>Categorize</button>
            <button type="button" className={mode === 'transfer' ? 'version-tab active' : 'version-tab'} onClick={() => setMode('transfer')}>Transfer</button>
            {txn.direction === 'in' && canCreatePayment && (
              <button type="button" className={mode === 'payment' ? 'version-tab active' : 'version-tab'} onClick={() => setMode('payment')}>New payment</button>
            )}
            {txn.direction === 'out' && canCreateExpense && (
              <button type="button" className={mode === 'expense' ? 'version-tab active' : 'version-tab'} onClick={() => setMode('expense')}>New expense</button>
            )}
            {txn.direction === 'out' && canCreateVendorPayment && (
              <button type="button" className={mode === 'vendor_payment' ? 'version-tab active' : 'version-tab'} onClick={() => setMode('vendor_payment')}>New bill payment</button>
            )}
            {txn.direction === 'out' && canCreateStatutoryPayment && (
              <button type="button" className={mode === 'statutory_payment' ? 'version-tab active' : 'version-tab'} onClick={() => setMode('statutory_payment')}>New statutory payment</button>
            )}
            {txn.direction === 'in' && canCreateIncome && (
              <button type="button" className={mode === 'income' ? 'version-tab active' : 'version-tab'} onClick={() => setMode('income')}>New other income</button>
            )}
            <button type="button" className={mode === 'exclude' ? 'version-tab active' : 'version-tab'} onClick={() => setMode('exclude')}>Exclude</button>
          </div>

          {mode === 'match' && (
            <div className="panel" style={{ padding: 12 }}>
              <div className="row-actions" style={{ marginBottom: 8 }}>
                <input
                  placeholder="Search payments, expenses, transfers…"
                  value={searchQ}
                  onChange={(e) => setSearchQ(e.target.value)}
                  style={{ minWidth: 260 }}
                />
              </div>
              <ErrorBanner error={suggestionsQuery.error} />
              {(suggestionsQuery.data?.data ?? []).length === 0 ? (
                <p className="muted small" style={{ margin: 0 }}>
                  {suggestionsQuery.loading ? 'Searching…' : 'No matching records found within ±7 days.'}
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 10 }}>
                  {(suggestionsQuery.data?.data ?? []).map((cand) => {
                    const key = `${cand.record_type}:${cand.record_id}`
                    const state = selectedMatches[key] || { checked: false, amount: String(Math.min(toPaise(cand.remaining_amount), toPaise(txn.amount)) / 100) }
                    return (
                      <div key={key} className="row-between" style={{ gap: 8, padding: '6px 8px', border: '1px solid var(--line)', borderRadius: 'var(--r)' }}>
                        <label className="row-actions" style={{ cursor: 'pointer', flex: 1 }}>
                          <input
                            type="checkbox"
                            checked={state.checked}
                            onChange={(e) =>
                              setSelectedMatches((prev) => ({
                                ...prev,
                                [key]: {
                                  checked: e.target.checked,
                                  record_type: cand.record_type,
                                  record_id: cand.record_id,
                                  amount: state.checked ? state.amount : String(fromPaise(Math.min(toPaise(cand.remaining_amount), toPaise(txn.amount)))),
                                },
                              }))
                            }
                          />
                          <div className="small">
                            <div>
                              <strong>{cand.label}</strong>{' '}
                              <span className="muted">({RECORD_TYPE_LABELS[cand.record_type] || cand.record_type} · {formatDate(cand.record_date)})</span>
                            </div>
                            <div className="muted">
                              {cand.reason}
                              {cand.matches_other_account && ' · Will move from another account'}
                              {cand.waiting_for_approval && ' · Waiting for approval'}
                            </div>
                          </div>
                        </label>
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          style={{ width: 110 }}
                          value={state.amount}
                          disabled={!state.checked}
                          onChange={(e) =>
                            setSelectedMatches((prev) => ({
                              ...prev,
                              [key]: { ...state, amount: e.target.value },
                            }))
                          }
                        />
                      </div>
                    )
                  })}
                </div>
              )}
              <button
                type="button"
                className="btn small-btn"
                disabled={!matchSumValid || busy}
                onClick={() =>
                  run(() =>
                    bankingApi.match(
                      orgId,
                      txn.id,
                      matchPayload.map((m) => ({
                        record_type: m.record_type,
                        record_id: m.record_id,
                        amount: fromPaise(toPaise(m.amount)),
                      })),
                      txn.version,
                    ),
                  )
                }
              >
                {busy ? 'Matching…' : 'Match selected'}
              </button>
            </div>
          )}

          {mode === 'categorize' && (
            <div className="panel" style={{ padding: 12 }}>
              {splits.map((s, idx) => (
                <div key={idx} className="row-actions" style={{ gap: 8, marginBottom: 8, flexWrap: 'wrap' }}>
                  <select
                    value={s.ledger_account_id}
                    onChange={(e) => setSplits((prev) => prev.map((row, i) => (i === idx ? { ...row, ledger_account_id: e.target.value } : row)))}
                    style={{ minWidth: 240 }}
                  >
                    <option value="">Choose account…</option>
                    {categorizableAccounts.map((a) => (
                      <option key={a.id} value={a.id}>{a.code} · {a.name}</option>
                    ))}
                  </select>
                  <input
                    type="number"
                    step="0.01"
                    min="0.01"
                    style={{ width: 120 }}
                    value={s.amount}
                    onChange={(e) => setSplits((prev) => prev.map((row, i) => (i === idx ? { ...row, amount: e.target.value } : row)))}
                  />
                  <input
                    placeholder="Memo (optional)"
                    value={s.memo}
                    onChange={(e) => setSplits((prev) => prev.map((row, i) => (i === idx ? { ...row, memo: e.target.value } : row)))}
                    style={{ flex: 1, minWidth: 160 }}
                  />
                  {splits.length > 1 && (
                    <button type="button" className="link-btn small" onClick={() => setSplits((prev) => prev.filter((_, i) => i !== idx))}>
                      Remove
                    </button>
                  )}
                </div>
              ))}
              <div className="row-between" style={{ flexWrap: 'wrap', gap: 8 }}>
                <div className="row-actions">
                  <button
                    type="button"
                    className="btn secondary small-btn"
                    onClick={() => setSplits((prev) => [...prev, { ledger_account_id: '', amount: remaining, memo: '' }])}
                  >
                    + Split line
                  </button>
                  {txn.direction === 'out' && bankChargesAcct && gstInputAcct && (
                    <button type="button" className="btn secondary small-btn" onClick={addGstOnFee}>
                      Add GST on this fee (18%)
                    </button>
                  )}
                  <span className="muted small">Remaining: <span className="mono">{remaining}</span></span>
                </div>
                <button
                  type="button"
                  className="btn small-btn"
                  disabled={!splitsValid || busy}
                  onClick={() =>
                    run(() =>
                      bankingApi.categorize(
                        orgId,
                        txn.id,
                        {
                          splits: splits.map((s) => ({
                            ledger_account_id: s.ledger_account_id,
                            amount: fromPaise(toPaise(s.amount)),
                            memo: s.memo.trim() || null,
                          })),
                        },
                        txn.version,
                      ),
                    )
                  }
                >
                  {busy ? 'Saving…' : 'Save category'}
                </button>
              </div>
            </div>
          )}

          {mode === 'transfer' && (
            <div className="panel row-actions" style={{ padding: 12, flexWrap: 'wrap', gap: 8 }}>
              <select value={otherAccountId} onChange={(e) => setOtherAccountId(e.target.value)} style={{ minWidth: 240 }}>
                <option value="">{txn.direction === 'out' ? 'Transferred to account…' : 'Transferred from account…'}</option>
                {otherAccounts.map((a) => (
                  <option key={a.id} value={a.ledger_account_id}>{a.code} · {a.name}</option>
                ))}
              </select>
              <button
                type="button"
                className="btn small-btn"
                disabled={!otherAccountId || busy}
                onClick={() => run(() => bankingApi.createTransferFromLine(orgId, txn.id, { other_account_id: otherAccountId }, txn.version))}
              >
                {busy ? 'Recording…' : 'Record transfer'}
              </button>
            </div>
          )}

          {mode === 'payment' && canCreatePayment && (
            <div className="panel row-actions" style={{ padding: 12, flexWrap: 'wrap', gap: 8 }}>
              <select value={payClientId} onChange={(e) => setPayClientId(e.target.value)} style={{ minWidth: 220 }}>
                <option value="">Choose customer…</option>
                {(customersQuery.data ?? []).map((c) => (
                  <option key={c.id} value={c.id}>{c.name}</option>
                ))}
              </select>
              <select value={payMethod} onChange={(e) => setPayMethod(e.target.value)}>
                <option value="bank_transfer">Bank transfer</option>
                <option value="upi">UPI</option>
                <option value="cheque">Cheque</option>
                <option value="card">Card</option>
                <option value="gateway">Payment gateway</option>
                <option value="cash">Cash</option>
              </select>
              <button
                type="button"
                className="btn small-btn"
                disabled={!payClientId || busy}
                onClick={() => run(() => bankingApi.createPaymentFromLine(orgId, txn.id, { client_id: payClientId, method: payMethod }, txn.version))}
              >
                {busy ? 'Creating…' : `Record payment (${money(txn.amount)})`}
              </button>
            </div>
          )}

          {mode === 'expense' && canCreateExpense && (
            <div className="panel" style={{ padding: 12, display: 'grid', gap: 8 }}>
              <div className="row-actions" style={{ flexWrap: 'wrap', gap: 8 }}>
                <select value={expCategoryId} onChange={(e) => setExpCategoryId(e.target.value)} style={{ minWidth: 200 }}>
                  <option value="">Choose category…</option>
                  {(categoriesQuery.data ?? []).map((c) => (
                    <option key={c.id} value={c.id}>{c.name}</option>
                  ))}
                </select>
                <input placeholder="Description" value={expDesc} onChange={(e) => setExpDesc(e.target.value)} style={{ flex: 1, minWidth: 180 }} />
                <input placeholder="Vendor" value={expVendor} onChange={(e) => setExpVendor(e.target.value)} style={{ width: 160 }} />
                <input type="number" step="0.01" min="0" placeholder="Tax ₹" value={expTax} onChange={(e) => setExpTax(e.target.value)} style={{ width: 100 }} />
              </div>
              <div className="row-between">
                <span className="muted small">
                  Before tax: <span className="mono">{fromPaise(Math.max(0, toPaise(txn.amount) - toPaise(expTax)))}</span>
                </span>
                <button
                  type="button"
                  className="btn small-btn"
                  disabled={!expCategoryId || toPaise(txn.amount) <= toPaise(expTax) || busy}
                  onClick={() =>
                    run(() =>
                      bankingApi.createExpenseFromLine(
                        orgId,
                        txn.id,
                        {
                          category_id: expCategoryId,
                          description: expDesc.trim() || txn.description,
                          vendor_name: expVendor.trim() || null,
                          amount: fromPaise(toPaise(txn.amount) - toPaise(expTax)),
                          tax_amount: fromPaise(toPaise(expTax)),
                        },
                        txn.version,
                      ),
                    )
                  }
                >
                  {busy ? 'Creating…' : 'Record paid expense'}
                </button>
              </div>
            </div>
          )}

          {mode === 'income' && canCreateIncome && (
            <div className="panel" style={{ padding: 12, display: 'grid', gap: 8 }}>
              <div className="row-actions" style={{ flexWrap: 'wrap', gap: 8 }}>
                <select value={incType} onChange={(e) => setIncType(e.target.value)}>
                  {Object.entries(INCOME_TYPES).map(([k, label]) => (
                    <option key={k} value={k}>{label}</option>
                  ))}
                </select>
                <input placeholder="Description" value={incDesc} onChange={(e) => setIncDesc(e.target.value)} style={{ flex: 1, minWidth: 180 }} />
                <input type="number" step="0.01" min="0" placeholder="TDS ₹" value={incTds} onChange={(e) => setIncTds(e.target.value)} style={{ width: 100 }} />
              </div>
              <div className="row-between">
                <span className="muted small">
                  Gross amount: <span className="mono">{fromPaise(toPaise(txn.amount) + toPaise(incTds))}</span>
                </span>
                <button
                  type="button"
                  className="btn small-btn"
                  disabled={busy}
                  onClick={() =>
                    run(() =>
                      bankingApi.createIncomeFromLine(
                        orgId,
                        txn.id,
                        {
                          income_type: incType,
                          description: incDesc.trim() || txn.description,
                          amount: fromPaise(toPaise(txn.amount) + toPaise(incTds)),
                          tax_deducted: fromPaise(toPaise(incTds)),
                        },
                        txn.version,
                      ),
                    )
                  }
                >
                  {busy ? 'Creating…' : 'Record income'}
                </button>
              </div>
            </div>
          )}

          {mode === 'vendor_payment' && canCreateVendorPayment && (
            <div className="panel" style={{ padding: 12, display: 'grid', gap: 8 }}>
              <div className="row-actions" style={{ flexWrap: 'wrap', gap: 8 }}>
                <select value={vpVendorId} onChange={(e) => setVpVendorId(e.target.value)} style={{ minWidth: 220 }}>
                  <option value="">Choose vendor…</option>
                  {(vendorsQuery.data?.data ?? []).map((v) => (
                    <option key={v.id} value={v.id}>{v.name} ({v.code})</option>
                  ))}
                </select>
                <select value={vpMode} onChange={(e) => setVpMode(e.target.value)}>
                  <option value="bank_transfer">Bank transfer</option>
                  <option value="neft">NEFT</option>
                  <option value="rtgs">RTGS</option>
                  <option value="imps">IMPS</option>
                  <option value="upi">UPI</option>
                  <option value="cheque">Cheque</option>
                  <option value="card">Card</option>
                  <option value="cash">Cash</option>
                </select>
                <input placeholder="Reference / UTR" value={vpRef} onChange={(e) => setVpRef(e.target.value)} style={{ minWidth: 160 }} />
              </div>
              <div className="row-between">
                <span className="muted small">
                  Recorded as a vendor payment / advance for <span className="mono">{money(txn.amount)}</span>. Allocate it to open bills on Pay bills.
                </span>
                <button
                  type="button"
                  className="btn small-btn"
                  disabled={!vpVendorId || busy}
                  onClick={() =>
                    run(() =>
                      bankingApi.createVendorPaymentFromLine(
                        orgId,
                        txn.id,
                        { vendor_id: vpVendorId, mode: vpMode, reference: vpRef.trim() || null, allocations: [] },
                        txn.version,
                      ),
                    )
                  }
                >
                  {busy ? 'Creating…' : 'Record bill payment'}
                </button>
              </div>
            </div>
          )}

          {mode === 'statutory_payment' && canCreateStatutoryPayment && (
            <div className="panel" style={{ padding: 12, display: 'grid', gap: 8 }}>
              <div className="row-actions" style={{ flexWrap: 'wrap', gap: 8 }}>
                <select value={statKind} onChange={(e) => setStatKind(e.target.value)}>
                  {STATUTORY_KINDS.map((k) => <option key={k.value} value={k.value}>{k.label}</option>)}
                </select>
                {statKind === 'tds' && (
                  <select value={statTdsSection} onChange={(e) => setStatTdsSection(e.target.value)}>
                    {TDS_SECTIONS.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
                  </select>
                )}
                <input type="month" value={statPeriod} onChange={(e) => setStatPeriod(e.target.value)} title="Period month" />
                <input placeholder="Challan no." value={statChallan} onChange={(e) => setStatChallan(e.target.value)} style={{ width: 140 }} />
                {statKind === 'tds' && (
                  <input placeholder="BSR code" value={statBsr} onChange={(e) => setStatBsr(e.target.value)} style={{ width: 110 }} />
                )}
                <input type="number" step="0.01" min="0" placeholder="Interest ₹" value={statInterest} onChange={(e) => setStatInterest(e.target.value)} style={{ width: 100 }} />
                <input type="number" step="0.01" min="0" placeholder="Late fee ₹" value={statLateFee} onChange={(e) => setStatLateFee(e.target.value)} style={{ width: 100 }} />
              </div>
              <div className="row-between">
                <span className="muted small">
                  Principal: <span className="mono">{fromPaise(Math.max(0, toPaise(txn.amount) - toPaise(statInterest) - toPaise(statLateFee)))}</span>
                </span>
                <button
                  type="button"
                  className="btn small-btn"
                  disabled={!/^\d{4}-(0[1-9]|1[0-2])$/.test(statPeriod) || toPaise(txn.amount) <= toPaise(statInterest) + toPaise(statLateFee) || busy}
                  onClick={() =>
                    run(() =>
                      bankingApi.createStatutoryPaymentFromLine(
                        orgId,
                        txn.id,
                        {
                          kind: statKind,
                          tds_section: statKind === 'tds' ? statTdsSection : null,
                          period_month: statPeriod,
                          challan_no: statChallan.trim() || null,
                          bsr_code: statKind === 'tds' ? (statBsr.trim() || null) : null,
                          amount: fromPaise(toPaise(txn.amount) - toPaise(statInterest) - toPaise(statLateFee)),
                          interest: fromPaise(toPaise(statInterest)),
                          late_fee: fromPaise(toPaise(statLateFee)),
                        },
                        txn.version,
                      ),
                    )
                  }
                >
                  {busy ? 'Creating…' : 'Record statutory payment'}
                </button>
              </div>
            </div>
          )}

          {mode === 'exclude' && (
            <div className="panel row-actions" style={{ padding: 12, flexWrap: 'wrap', gap: 8 }}>
              <input
                placeholder="Why exclude this line? (e.g. bank reversal pair)"
                value={excludeReason}
                onChange={(e) => setExcludeReason(e.target.value)}
                style={{ flex: 1, minWidth: 260 }}
              />
              <button
                type="button"
                className="btn secondary small-btn"
                disabled={!excludeReason.trim() || busy}
                onClick={() => run(() => bankingApi.exclude(orgId, txn.id, excludeReason.trim(), txn.version))}
              >
                {busy ? 'Excluding…' : 'Exclude line'}
              </button>
            </div>
          )}

          {txn.status !== 'unreviewed' && (
            <div>
              <button
                type="button"
                className="link-btn small"
                disabled={busy}
                onClick={() => {
                  if (!window.confirm('Reset this line to To review? Any category entry for it will be reversed.')) return
                  run(() => bankingApi.reset(orgId, txn.id, txn.version))
                }}
              >
                Reset to To review
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}
