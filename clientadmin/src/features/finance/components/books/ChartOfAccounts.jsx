import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ledgerApi } from '@/features/finance/api.js'
import { invalidateBooks } from '@/features/finance/components/LedgerBits.jsx'
import { ACCOUNT_TYPES, ACCOUNT_TYPE_SINGULAR, groupAccounts, sourceLabel, sourcePath } from '@/features/finance/ledger.js'
import { money } from '@/features/finance/utils.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { getFieldErrors } from '@/shared/api/errors.js'
import { useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import { formatDate } from '@/shared/utils/format.js'

export function useLedgerAccounts(orgId, asOf) {
  return useQuery(['finance-ledger-accounts', orgId, { asOf: asOf || null }],
    ({ signal }) => ledgerApi.accounts(orgId, { asOf }, { signal }), { enabled: Boolean(orgId), keepPrevious: true })
}

export { invalidateBooks }

// Every account, grouped by type, with its balance; open one to see its entries.
export default function ChartOfAccounts({ canManage }) {
  const { orgId } = useActiveOrg()
  const [asOf, setAsOf] = useState('')
  const [editing, setEditing] = useState(null) // account, or {} for a new one
  const [opened, setOpened] = useState(null)
  const [showOff, setShowOff] = useState(false)
  const list = useLedgerAccounts(orgId, asOf)
  const accounts = list.data?.data ?? []
  const groups = groupAccounts(showOff ? accounts : accounts.filter((a) => a.is_active))

  return (
    <>
      <div className="toolbar">
        <label className="small muted" htmlFor="coa-asof">Balances on</label>
        <input id="coa-asof" type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} />
        <label className="small"><input type="checkbox" checked={showOff} onChange={(e) => setShowOff(e.target.checked)} /> Show switched-off accounts</label>
        <span style={{ flex: 1 }} />
        {canManage && <button className="btn" onClick={() => setEditing({})}>+ Account</button>}
      </div>
      <ErrorBanner error={list.error} onRetry={list.reload} />
      <div className={`panel${list.refreshing ? ' is-refreshing' : ''}`} style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead>
            <tr><th style={{ width: 90 }}>Code</th><th>Account</th><th style={{ textAlign: 'right' }}>Balance</th><th /></tr>
          </thead>
          <tbody>
            {list.loading ? <TableSkeleton cols={4} /> : groups.map((group) => (
              <GroupRows key={group.type} group={group} canManage={canManage} onOpen={setOpened} onEdit={setEditing} />
            ))}
          </tbody>
        </table>
      </div>
      <p className="hint">Balances read in each account’s usual direction: what the company has and spends as debits, what it owes, owns and earns as credits.</p>
      {editing && (
        <AccountForm orgId={orgId} account={editing.id ? editing : null} accounts={accounts} onClose={() => setEditing(null)}
          onSaved={() => { invalidateBooks(orgId); setEditing(null) }} />
      )}
      {opened && <AccountLedger orgId={orgId} account={opened} onClose={() => setOpened(null)} />}
    </>
  )
}

function GroupRows({ group, canManage, onOpen, onEdit }) {
  // Each account's balance is its own entries only (a parent does not include its sub-accounts).
  const total = group.accounts.reduce((sum, a) => sum + Number(a.balance), 0)
  return (
    <>
      <tr className="group-row">
        <td colSpan={2} style={{ fontWeight: 700, paddingTop: 16 }}>{group.label}</td>
        <td className="mono" style={{ textAlign: 'right', fontWeight: 700, paddingTop: 16 }}>{money(total)}</td>
        <td />
      </tr>
      {group.accounts.map((a) => (
        <tr key={a.id} style={{ cursor: 'pointer', opacity: a.is_active ? 1 : 0.55 }} onClick={() => onOpen(a)}>
          <td className="mono">{a.code}</td>
          <td style={{ paddingLeft: 12 + a.depth * 20 }}>
            <div>{a.name}{!a.is_active && <span className="muted small"> (switched off)</span>}</div>
            {a.description && <div className="muted small">{a.description}</div>}
          </td>
          <td className="mono" style={{ textAlign: 'right' }}>{money(a.balance)}</td>
          <td style={{ textAlign: 'right' }}>
            {canManage && (
              <button type="button" className="btn secondary small-btn" onClick={(e) => { e.stopPropagation(); onEdit(a) }}>Edit</button>
            )}
          </td>
        </tr>
      ))}
    </>
  )
}

function AccountForm({ orgId, account, accounts, onClose, onSaved }) {
  const editing = Boolean(account)
  const [form, setForm] = useState(() => ({
    code: account?.code ?? '',
    name: account?.name ?? '',
    account_type: account?.account_type ?? 'asset',
    parent_id: account?.parent_id ?? '',
    description: account?.description ?? '',
    is_active: account?.is_active ?? true,
  }))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const fields = getFieldErrors(error)
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.type === 'checkbox' ? e.target.checked : e.target.value }))
  const locked = Boolean(account?.is_system)
  const parents = accounts.filter((a) => a.account_type === form.account_type && a.id !== account?.id && a.is_active)

  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    const body = {
      name: form.name.trim(),
      description: form.description.trim() || null,
      ...(locked ? {} : {
        code: form.code.trim(),
        account_type: form.account_type,
        parent_id: form.parent_id || null,
        is_active: form.is_active,
      }),
    }
    try {
      if (editing) await ledgerApi.updateAccount(orgId, account.id, body)
      else await ledgerApi.createAccount(orgId, body)
      onSaved()
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <Dialog title={editing ? `Edit ${account.code} ${account.name}` : 'Add an account'} onClose={onClose}>
      <form onSubmit={submit}>
        <ErrorBanner error={error} />
        {locked && <p className="hint" style={{ marginTop: 0 }}>Automatic entries use this account, so only its name and description can change.</p>}
        <div className="grid-2">
          <div className="field">
            <label htmlFor="acc-code">Code</label>
            <input id="acc-code" value={form.code} onChange={set('code')} required maxLength={20} disabled={locked} pattern="[A-Za-z0-9._\-]+" />
            {fields.code && <div className="field-error">{fields.code}</div>}
          </div>
          <div className="field">
            <label htmlFor="acc-type">Kind</label>
            <select id="acc-type" value={form.account_type} onChange={(e) => setForm((f) => ({ ...f, account_type: e.target.value, parent_id: '' }))} disabled={locked}>
              {ACCOUNT_TYPES.map((t) => <option key={t} value={t}>{ACCOUNT_TYPE_SINGULAR[t]}</option>)}
            </select>
            {fields.account_type && <div className="field-error">{fields.account_type}</div>}
          </div>
          <div className="field" style={{ gridColumn: '1 / -1' }}>
            <label htmlFor="acc-name">Name</label>
            <input id="acc-name" value={form.name} onChange={set('name')} required maxLength={120} placeholder="e.g. HDFC current account" />
          </div>
          <div className="field" style={{ gridColumn: '1 / -1' }}>
            <label htmlFor="acc-parent">Under</label>
            <select id="acc-parent" value={form.parent_id} onChange={set('parent_id')} disabled={locked}>
              <option value="">Not under another account</option>
              {parents.map((a) => <option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}
            </select>
            <div className="hint">A second bank account goes under “Bank accounts”, and can then be picked as “paid from”.</div>
            {fields.parent_id && <div className="field-error">{fields.parent_id}</div>}
          </div>
          <div className="field" style={{ gridColumn: '1 / -1' }}>
            <label htmlFor="acc-desc">Description</label>
            <input id="acc-desc" value={form.description} onChange={set('description')} maxLength={500} />
          </div>
          {editing && !locked && (
            <label className="small"><input type="checkbox" checked={form.is_active} onChange={set('is_active')} /> In use (switched-off accounts take no new entries)</label>
          )}
        </div>
        <div className="row-actions" style={{ marginTop: 16, justifyContent: 'flex-end' }}>
          <button type="button" className="btn secondary" onClick={onClose}>Cancel</button>
          <button className="btn" disabled={saving} aria-busy={saving}>{editing ? 'Save' : 'Add account'}</button>
        </div>
      </form>
    </Dialog>
  )
}

// One account's entries with a running balance.
export function AccountLedger({ orgId, account, onClose }) {
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const ledger = useQuery(['finance-account-ledger', orgId, account.id, { from, to }],
    ({ signal }) => ledgerApi.accountTransactions(orgId, account.id, { from, to }, { signal }), { enabled: Boolean(orgId), keepPrevious: true })
  const rows = ledger.data?.data ?? []
  return (
    <Dialog title={`${account.code} ${account.name}`} onClose={onClose} wide>
      <div className="toolbar">
        <label className="small muted" htmlFor="al-from">From</label>
        <input id="al-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} />
        <label className="small muted" htmlFor="al-to">To</label>
        <input id="al-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} />
      </div>
      <ErrorBanner error={ledger.error} onRetry={ledger.reload} />
      <div className={`panel${ledger.refreshing ? ' is-refreshing' : ''}`} style={{ padding: 0, overflowX: 'auto', maxHeight: '60vh' }}>
        <table>
          <thead>
            <tr><th>Date</th><th>Entry</th><th>What</th><th style={{ textAlign: 'right' }}>Debit</th><th style={{ textAlign: 'right' }}>Credit</th><th style={{ textAlign: 'right' }}>Balance</th></tr>
          </thead>
          <tbody>
            {ledger.loading ? <TableSkeleton cols={6} /> : (
              <>
                <tr><td colSpan={5} className="muted">Brought forward</td><td className="mono" style={{ textAlign: 'right' }}>{money(ledger.data?.opening_balance)}</td></tr>
                {rows.length === 0 && <tr><td colSpan={6} className="center-note">No entries in these dates.</td></tr>}
                {rows.map((r, i) => {
                  const recordPath = sourcePath({ source_service: 'finance', source_type: r.source_type, source_id: r.source_id })
                  return (
                    <tr key={`${r.entry_id}-${i}`}>
                      <td>{formatDate(r.entry_date)}</td>
                      <td className="mono"><Link to={`/books/entries/${r.entry_id}`}>{r.entry_no}</Link></td>
                      <td>
                        <div>{r.line_memo || r.memo || sourceLabel(r.source_type)}</div>
                        {recordPath && <Link className="small" to={recordPath}>{sourceLabel(r.source_type)}</Link>}
                      </td>
                      <td className="mono" style={{ textAlign: 'right' }}>{Number(r.debit) ? money(r.debit) : ''}</td>
                      <td className="mono" style={{ textAlign: 'right' }}>{Number(r.credit) ? money(r.credit) : ''}</td>
                      <td className="mono" style={{ textAlign: 'right' }}>{money(r.balance)}</td>
                    </tr>
                  )
                })}
              </>
            )}
          </tbody>
        </table>
      </div>
    </Dialog>
  )
}
