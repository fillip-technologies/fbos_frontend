import { useState } from 'react'
import { Link } from 'react-router-dom'
import { financeSettingsApi, ledgerApi } from '@/features/finance/api.js'
import { invalidateBooks, useLedgerAccounts } from '@/features/finance/components/books/ChartOfAccounts.jsx'
import { groupAccounts, openingBody, openingDifference } from '@/features/finance/ledger.js'
import { money } from '@/features/finance/utils.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import { formatDate } from '@/shared/utils/format.js'

const EQUITY_KEY = 'opening_balance_equity'

function amountsOf(opening) {
  const out = {}
  for (const row of opening?.data ?? []) {
    out[row.account.id] = { debit: Number(row.debit) ? row.debit : '', credit: Number(row.credit) ? row.credit : '' }
  }
  return out
}

// What each account held on the day the books start, and the default bank or cash account.
export default function OpeningBalances({ canManage }) {
  const { orgId } = useActiveOrg()
  const opening = useQuery(['finance-opening', orgId], ({ signal }) => ledgerApi.openingBalances(orgId, { signal }), { enabled: Boolean(orgId) })
  const accounts = useLedgerAccounts(orgId)
  const [editing, setEditing] = useState(false)

  if (opening.loading || accounts.loading) return <PanelSkeleton />
  const data = opening.data
  return (
    <>
      <ErrorBanner error={opening.error || accounts.error} onRetry={() => { opening.reload(); accounts.reload() }} />
      <DefaultAccount orgId={orgId} canManage={canManage} />
      {editing ? (
        <OpeningForm orgId={orgId} opening={data} accounts={accounts.data?.data ?? []} onDone={() => setEditing(false)} />
      ) : (
        <div className="panel">
          <div className="row-actions" style={{ justifyContent: 'space-between' }}>
            <div>
              <h2 style={{ margin: 0 }}>Opening balances</h2>
              <p className="muted small" style={{ margin: '4px 0 0' }}>
                {data?.entry
                  ? <>On {formatDate(data.as_of)}, entry <Link to={`/books/entries/${data.entry.id}`}>{data.entry.entry_no}</Link>.</>
                  : 'None yet. Enter what each bank, cash, loan and other account held on the day before you start keeping the books here.'}
              </p>
            </div>
            {canManage && <button className="btn" onClick={() => setEditing(true)}>{data?.entry ? 'Change' : 'Enter opening balances'}</button>}
          </div>
          {data?.data?.length > 0 && (
            <table style={{ marginTop: 12 }}>
              <thead><tr><th>Account</th><th style={{ textAlign: 'right' }}>Debit</th><th style={{ textAlign: 'right' }}>Credit</th></tr></thead>
              <tbody>
                {data.data.map((r) => (
                  <tr key={r.account.id}>
                    <td><span className="mono">{r.account.code}</span> {r.account.name}</td>
                    <td className="mono" style={{ textAlign: 'right' }}>{Number(r.debit) ? money(r.debit) : ''}</td>
                    <td className="mono" style={{ textAlign: 'right' }}>{Number(r.credit) ? money(r.credit) : ''}</td>
                  </tr>
                ))}
                {Number(data.balancing_amount) !== 0 && (
                  <tr>
                    <td className="muted">Opening balance adjustments (the difference)</td>
                    <td className="mono" style={{ textAlign: 'right' }}>{Number(data.balancing_amount) > 0 ? money(data.balancing_amount) : ''}</td>
                    <td className="mono" style={{ textAlign: 'right' }}>{Number(data.balancing_amount) < 0 ? money(-Number(data.balancing_amount)) : ''}</td>
                  </tr>
                )}
              </tbody>
            </table>
          )}
        </div>
      )}
    </>
  )
}

function OpeningForm({ orgId, opening, accounts, onDone }) {
  const [asOf, setAsOf] = useState(opening?.as_of ?? '')
  const [amounts, setAmounts] = useState(() => amountsOf(opening))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const usable = accounts.filter((a) => a.is_active && a.system_key !== EQUITY_KEY && a.account_type !== 'income' && a.account_type !== 'expense')
  const difference = openingDifference(amounts)
  const set = (id, side) => (e) => setAmounts((all) => ({ ...all, [id]: { ...all[id], [side]: e.target.value } }))

  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      await ledgerApi.setOpeningBalances(orgId, openingBody(asOf, amounts))
      invalidateBooks(orgId)
      onDone()
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <form className="panel" onSubmit={submit}>
      <h2 style={{ marginTop: 0 }}>Opening balances</h2>
      <ErrorBanner error={error} />
      <div className="field" style={{ maxWidth: 260 }}>
        <label htmlFor="ob-asof">Balances on</label>
        <input id="ob-asof" type="date" value={asOf} onChange={(e) => setAsOf(e.target.value)} required />
        <div className="hint">Usually the last day before the books start here, e.g. 31 March.</div>
      </div>
      <table>
        <thead><tr><th>Account</th><th style={{ width: 160 }}>Debit</th><th style={{ width: 160 }}>Credit</th></tr></thead>
        <tbody>
          {groupAccounts(usable).map((group) => (
            <GroupInputs key={group.type} group={group} amounts={amounts} set={set} />
          ))}
          <tr>
            <td className="muted">Opening balance adjustments take the difference</td>
            <td className="mono">{difference < 0 ? money(-difference) : ''}</td>
            <td className="mono">{difference > 0 ? money(difference) : ''}</td>
          </tr>
        </tbody>
      </table>
      <p className="hint">Leave a row empty for an account that held nothing. Saving again replaces the earlier balances.</p>
      <div className="row-actions" style={{ justifyContent: 'flex-end' }}>
        <button type="button" className="btn secondary" onClick={onDone}>Cancel</button>
        <button className="btn" disabled={saving || !asOf} aria-busy={saving}>Save opening balances</button>
      </div>
    </form>
  )
}

function GroupInputs({ group, amounts, set }) {
  return (
    <>
      <tr><td colSpan={3} style={{ fontWeight: 700, paddingTop: 14 }}>{group.label}</td></tr>
      {group.accounts.map((a) => (
        <tr key={a.id}>
          <td style={{ paddingLeft: 12 + a.depth * 20 }}><span className="mono">{a.code}</span> {a.name}</td>
          <td><input type="number" min="0" step="0.01" inputMode="decimal" value={amounts[a.id]?.debit ?? ''} onChange={set(a.id, 'debit')} aria-label={`${a.name} debit`} /></td>
          <td><input type="number" min="0" step="0.01" inputMode="decimal" value={amounts[a.id]?.credit ?? ''} onChange={set(a.id, 'credit')} aria-label={`${a.name} credit`} /></td>
        </tr>
      ))}
    </>
  )
}

// The bank or cash account money is paid from and received into unless a record names one.
function DefaultAccount({ orgId, canManage }) {
  const settings = useQuery(['finance-settings', orgId], ({ signal }) => financeSettingsApi.get(orgId, { signal }), { enabled: Boolean(orgId) })
  const moneyAccounts = useQuery(['finance-money-accounts', orgId], ({ signal }) => ledgerApi.moneyAccounts(orgId, { signal }), { enabled: Boolean(orgId) })
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)
  if (!settings.data || !moneyAccounts.data) return null
  const current = settings.data.default_money_account_id ?? ''

  async function change(e) {
    setSaving(true)
    setError(null)
    try {
      const saved = await financeSettingsApi.update(orgId, { default_money_account_id: e.target.value || null })
      settings.setData(saved)
      invalidate(['finance-money-accounts', orgId])
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="panel" style={{ marginBottom: 12 }}>
      <ErrorBanner error={error} />
      <div className="field" style={{ maxWidth: 420, marginBottom: 0 }}>
        <label htmlFor="ob-default">Paid from and received into, unless a record says otherwise</label>
        <select id="ob-default" value={current} onChange={change} disabled={!canManage || saving}>
          <option value="">Bank accounts (1010)</option>
          {moneyAccounts.data.data.map((a) => <option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}
        </select>
      </div>
    </div>
  )
}
