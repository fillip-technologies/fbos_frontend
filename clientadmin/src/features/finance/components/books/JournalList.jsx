import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ledgerApi } from '@/features/finance/api.js'
import { invalidateBooks, useLedgerAccounts } from '@/features/finance/components/books/ChartOfAccounts.jsx'
import { entryTotals, manualEntryBody, sourceLabel } from '@/features/finance/ledger.js'
import { money } from '@/features/finance/utils.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { useQuery } from '@/shared/api/useQuery.js'
import { useNumberedPaging } from '@/shared/api/usePaging.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import Pager from '@/shared/components/Pager.jsx'
import SearchBox from '@/shared/components/SearchBox.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { todayIso } from '@/shared/utils/dates.js'
import { formatDate } from '@/shared/utils/format.js'

const SOURCE_FILTERS = [
  'expense', 'investment', 'income_entry', 'bill', 'vendor_payment',
  'vendor_credit', 'statutory_payment', 'payroll_run', 'manual_journal', 'opening_balance',
]

// Every entry in the books, newest first; accountants add corrections by hand.
export default function JournalList({ canWrite, initialSourceType = '', initialSourceId = '', openNew = false, onNewClosed }) {
  const navigate = useNavigate()
  const { orgId } = useActiveOrg()
  const paging = useNumberedPaging()
  const [filters, setFilters] = useState({
    from: '', to: '', source_type: initialSourceType, source_id: initialSourceId, q: '',
  })
  const [creating, setCreating] = useState(false)
  const showNew = creating || (Boolean(canWrite) && openNew)
  const closeNew = () => {
    setCreating(false)
    onNewClosed?.()
  }
  const setFilter = (key) => (value) => { setFilters((f) => ({ ...f, [key]: value })); paging.reset() }
  const query = Object.fromEntries(Object.entries(filters).filter(([, v]) => v))
  const list = useQuery(['finance-journal', orgId, { ...query, page: paging.page, limit: paging.limit }],
    ({ signal }) => ledgerApi.entries(orgId, { ...query, page: paging.page, limit: paging.limit }, { signal }),
    { enabled: Boolean(orgId), keepPrevious: true })
  const rows = list.data?.data ?? []
  const busy = list.loading || list.refreshing

  return (
    <>
      <div className="toolbar">
        <SearchBox value={filters.q} onChange={setFilter('q')} placeholder="Entry number or description" />
        <label className="small muted" htmlFor="jl-from">From</label>
        <input id="jl-from" type="date" value={filters.from} onChange={(e) => setFilter('from')(e.target.value)} />
        <label className="small muted" htmlFor="jl-to">To</label>
        <input id="jl-to" type="date" value={filters.to} onChange={(e) => setFilter('to')(e.target.value)} />
        <select value={filters.source_type} onChange={(e) => setFilter('source_type')(e.target.value)} aria-label="Made by">
          <option value="">Made by anything</option>
          {SOURCE_FILTERS.map((s) => <option key={s} value={s}>{sourceLabel(s)}</option>)}
        </select>
        {filters.source_id && (
          <button
            type="button"
            className="btn secondary small-btn"
            onClick={() => { setFilters((f) => ({ ...f, source_id: '', source_type: '' })); paging.reset() }}
            title={filters.source_id}
          >
            Filtered by record ×
          </button>
        )}
        <span style={{ flex: 1 }} />
        {canWrite && <button className="btn" onClick={() => setCreating(true)}>+ Journal entry</button>}
      </div>
      <ErrorBanner error={list.error} onRetry={list.reload} />
      <div className={`panel${list.refreshing ? ' is-refreshing' : ''}`} style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead>
            <tr><th>Date</th><th>Entry</th><th>What</th><th>Made by</th><th style={{ textAlign: 'right' }}>Amount</th><th /></tr>
          </thead>
          <tbody>
            {list.loading ? <TableSkeleton cols={6} /> : rows.length === 0 ? (
              <tr><td colSpan={6} className="center-note">No entries here yet. They appear as expenses, investments and income are recorded.</td></tr>
            ) : rows.map((e) => (
              <tr key={e.id} style={{ cursor: 'pointer' }} onClick={() => navigate(`/books/entries/${e.id}`)}>
                <td>{formatDate(e.entry_date)}</td>
                <td className="mono">{e.entry_no}</td>
                <td>{e.memo || <span className="muted">—</span>}</td>
                <td>{e.reversal_of_id ? 'Reversal' : sourceLabel(e.source_type)}</td>
                <td className="mono" style={{ textAlign: 'right' }}>{money(e.total, e.currency)}</td>
                <td>{e.status === 'reversed' && <StatusBadge status="closed" label="Reversed" />}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <Pager {...paging.pagerProps(list.data)} disabled={busy} />
      {showNew && (
        <ManualEntryForm orgId={orgId} onClose={closeNew}
          onSaved={(saved) => { invalidateBooks(orgId); navigate(`/books/entries/${saved.id}`) }} />
      )}
    </>
  )
}

const emptyLine = () => ({ account_id: '', debit: '', credit: '', memo: '' })

function ManualEntryForm({ orgId, onClose, onSaved }) {
  const accounts = useLedgerAccounts(orgId)
  const options = (accounts.data?.data ?? []).filter((a) => a.is_active)
  const [form, setForm] = useState({ entry_date: todayIso(), memo: '', lines: [emptyLine(), emptyLine()] })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const totals = entryTotals(form.lines)
  const setLine = (index, key) => (e) => setForm((f) => ({
    ...f, lines: f.lines.map((l, i) => (i === index ? { ...l, [key]: e.target.value } : l)),
  }))

  async function submit(e) {
    e.preventDefault()
    if (totals.problem) return
    setSaving(true)
    setError(null)
    try {
      onSaved(await ledgerApi.createEntry(orgId, manualEntryBody(form)))
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <Dialog title="New journal entry" onClose={onClose} wide>
      <form onSubmit={submit}>
        <p className="hint" style={{ marginTop: 0 }}>
          For corrections and money moves no record covers, such as capital brought in. Expenses, investments and income post their own entries.
        </p>
        <ErrorBanner error={error} />
        <div className="grid-2">
          <div className="field">
            <label htmlFor="je-date">Date</label>
            <input id="je-date" type="date" value={form.entry_date} onChange={(e) => setForm((f) => ({ ...f, entry_date: e.target.value }))} required />
          </div>
          <div className="field">
            <label htmlFor="je-memo">Why</label>
            <input id="je-memo" value={form.memo} onChange={(e) => setForm((f) => ({ ...f, memo: e.target.value }))} required maxLength={500} placeholder="e.g. Owners bring in capital" />
          </div>
        </div>
        <div style={{ overflowX: 'auto' }}>
          <table>
            <thead>
              <tr><th>Account</th><th style={{ width: 140 }}>Debit</th><th style={{ width: 140 }}>Credit</th><th>Note</th><th /></tr>
            </thead>
            <tbody>
              {form.lines.map((line, i) => (
                <tr key={i}>
                  <td>
                    <select value={line.account_id} onChange={setLine(i, 'account_id')} aria-label={`Account, line ${i + 1}`}>
                      <option value="">Choose…</option>
                      {options.map((a) => <option key={a.id} value={a.id}>{a.code} · {a.name}</option>)}
                    </select>
                  </td>
                  <td><input type="number" min="0" step="0.01" inputMode="decimal" value={line.debit} onChange={setLine(i, 'debit')} aria-label={`Debit, line ${i + 1}`} /></td>
                  <td><input type="number" min="0" step="0.01" inputMode="decimal" value={line.credit} onChange={setLine(i, 'credit')} aria-label={`Credit, line ${i + 1}`} /></td>
                  <td><input value={line.memo} onChange={setLine(i, 'memo')} maxLength={500} aria-label={`Note, line ${i + 1}`} /></td>
                  <td>
                    {form.lines.length > 2 && (
                      <button type="button" className="btn secondary small-btn" aria-label={`Remove line ${i + 1}`}
                        onClick={() => setForm((f) => ({ ...f, lines: f.lines.filter((_, j) => j !== i) }))}>✕</button>
                    )}
                  </td>
                </tr>
              ))}
              <tr>
                <td><button type="button" className="btn secondary small-btn" onClick={() => setForm((f) => ({ ...f, lines: [...f.lines, emptyLine()] }))}>+ Line</button></td>
                <td className="mono">{money(totals.debit)}</td>
                <td className="mono">{money(totals.credit)}</td>
                <td colSpan={2} className={totals.problem ? 'field-error' : 'muted small'}>
                  {totals.problem ?? 'Balanced'}
                  {totals.difference !== 0 && ` (difference ${money(Math.abs(totals.difference))})`}
                </td>
              </tr>
            </tbody>
          </table>
        </div>
        <div className="row-actions" style={{ marginTop: 16, justifyContent: 'flex-end' }}>
          <button type="button" className="btn secondary" onClick={onClose}>Cancel</button>
          <button className="btn" disabled={saving || Boolean(totals.problem)} aria-busy={saving}>Post entry</button>
        </div>
      </form>
    </Dialog>
  )
}
