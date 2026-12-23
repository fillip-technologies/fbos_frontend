import { useState } from 'react'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { booksLockApi, booksStartApi, deferredIncomeApi } from '@/features/money/accountingApi.js'
import { lastMonth } from '@/features/money/filing.js'
import { invalidateBooks } from '@/features/finance/components/books/ChartOfAccounts.jsx'
import { money } from '@/features/finance/utils.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { todayIso } from '@/shared/utils/dates.js'
import { formatDateTime } from '@/shared/utils/format.js'

// The day up to which nothing can be recorded or changed, above the month list.
export default function BooksLock() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const canLock = hasAccess(user, ACCESS.lockBooks)
  const query = useQuery(['finance-books-lock', orgId], ({ signal }) => booksLockApi.get(orgId, { signal }), { enabled: Boolean(orgId) })
  const [day, setDay] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  if (!query.data) return <ErrorBanner error={query.error} onRetry={query.reload} />
  const current = query.data.locked_through
  const movingBack = Boolean(current && (!day || day < current))

  async function save(lockedThrough) {
    setBusy(true)
    setError(null)
    try {
      query.setData(await booksLockApi.set(orgId, { locked_through: lockedThrough, reason: reason.trim() || null }))
      setDay('')
      setReason('')
      invalidateBooks(orgId)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="panel">
      <h2 style={{ marginTop: 0, fontSize: 16 }}>Lock the books</h2>
      <p className="muted small">
        {current ? `Locked up to ${current}: nothing dated on or before it can be recorded, changed or reversed.` : 'Not locked. Lock a date once its accounts are final.'}
      </p>
      <ErrorBanner error={error} />
      {canLock && (
        <form className="toolbar" onSubmit={(e) => { e.preventDefault(); save(day) }}>
          <label className="small muted" htmlFor="bl-day">Lock up to</label>
          <input id="bl-day" type="date" value={day} max={todayIso()} onChange={(e) => setDay(e.target.value)} required />
          {current && (
            <input aria-label="Reason" placeholder="Reason, to move it back or remove it" value={reason} maxLength={500}
              onChange={(e) => setReason(e.target.value)} required={Boolean(day) && movingBack} />
          )}
          <button className="btn secondary" disabled={busy || !day}>Save</button>
          {current && (
            <button type="button" className="btn secondary" disabled={busy || !reason.trim()} onClick={() => save(null)}>Remove the lock</button>
          )}
        </form>
      )}
      {query.data.history.length > 0 && (
        <ul className="muted small" style={{ margin: 0, paddingLeft: 18 }}>
          {query.data.history.slice(0, 5).map((h) => (
            <li key={h.changed_at ?? `${h.old_locked_through}-${h.new_locked_through}`}>
              {formatDateTime(h.changed_at)}: {h.new_locked_through ? `locked up to ${h.new_locked_through}` : 'lock removed'}
              {h.reason ? `, because ${h.reason}` : ''}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// The day the books begin in Growth Management, beside the lock. Records before it are kept as history, not in the books.
export function BooksStart() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const canSet = hasAccess(user, ACCESS.lockBooks)
  const query = useQuery(['finance-books-start', orgId], ({ signal }) => booksStartApi.get(orgId, { signal }), { enabled: Boolean(orgId) })
  const [day, setDay] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  if (!query.data) return <ErrorBanner error={query.error} onRetry={query.reload} />
  const current = query.data.start_date

  async function save(startDate) {
    setBusy(true)
    setError(null)
    try {
      query.setData(await booksStartApi.set(orgId, { start_date: startDate }))
      setDay('')
      invalidateBooks(orgId)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="panel">
      <h2 style={{ marginTop: 0, fontSize: 16 }}>Books start date</h2>
      <p className="muted small">
        {current
          ? `The books start on ${current}. Payments and expenses before that day are kept as history on their customers and projects, and are not in the accounts.`
          : 'Not set. Set the day your accounts begin in Growth Management; anything dated before it is kept as history only.'}
      </p>
      {current && (query.data.history_payments > 0 || query.data.history_expenses > 0) && (
        <p className="muted small">
          {query.data.history_payments} {query.data.history_payments === 1 ? 'payment' : 'payments'} and {query.data.history_expenses}{' '}
          {query.data.history_expenses === 1 ? 'expense' : 'expenses'} are history.
        </p>
      )}
      <p className="small" role="note">
        Confirm this date with your accountant first. Once old payments have been imported, the date can’t be moved
        earlier or removed.
      </p>
      <ErrorBanner error={error} />
      {canSet && (
        <form className="toolbar" onSubmit={(e) => { e.preventDefault(); save(day) }}>
          <label className="small muted" htmlFor="bs-day">Start on</label>
          <input id="bs-day" type="date" value={day} max={todayIso()} onChange={(e) => setDay(e.target.value)} required />
          <button className="btn secondary" disabled={busy || !day}>Save</button>
          {current && (
            <button type="button" className="btn secondary" disabled={busy} onClick={() => save(null)}>Remove the date</button>
          )}
        </form>
      )}
    </div>
  )
}

/** Advance billing held back until each month is over (when that setting is on). */
export function DeferredIncomeRun() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const [month, setMonth] = useState(() => lastMonth(todayIso()))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [note, setNote] = useState('')
  if (!hasAccess(user, ACCESS.writeJournals)) return null

  async function run(e) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    setNote('')
    try {
      const result = await deferredIncomeApi.run(orgId, month)
      setNote(result.posted ? `Moved ${money(result.total)} to income.` : 'Nothing was waiting up to that month.')
      invalidateBooks(orgId)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="panel">
      <h2 style={{ marginTop: 0, fontSize: 16 }}>Income received in advance</h2>
      <p className="muted small">Moves each finished month’s share of advance subscription billing into income.</p>
      <ErrorBanner error={error} />
      <form className="toolbar" onSubmit={run}>
        <label className="small muted" htmlFor="di-month">Up to</label>
        <input id="di-month" type="month" value={month} max={lastMonth(todayIso())} onChange={(e) => setMonth(e.target.value)} required />
        <button className="btn secondary" disabled={busy} aria-busy={busy}>Move to income</button>
        {note && <span className="muted small" role="status">{note}</span>}
      </form>
    </div>
  )
}
