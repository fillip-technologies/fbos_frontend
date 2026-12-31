import { useState } from 'react'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { moneyBillingSettingsApi, razorpayApi } from '@/features/tax/api.js'
import {
  DEFAULT_REMINDER_DAYS,
  EVENT_STATUS_LABELS,
  describeReminderDays,
  parseReminderDays,
  razorpayChanges,
  razorpayForm,
  razorpayMissing,
  reminderCutoffDays,
} from '@/features/billing/onlinePayments.js'
import { formatMoney } from '@/features/customers/utils.js'
import { useHoldLive } from '@/shared/api/liveHold.js'
import { getFieldErrors } from '@/shared/api/errors.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import { formatDateTime } from '@/shared/utils/format.js'

function Heading({ title, children }) {
  return (
    <>
      <h2 style={{ fontSize: 17, marginTop: 0 }}>{title}</h2>
      <p className="muted small" style={{ marginTop: 0 }}>{children}</p>
    </>
  )
}

// One save at a time, with its error and "Saved." note.
function useSave() {
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [saved, setSaved] = useState(false)
  async function run(action) {
    setSaving(true)
    setError(null)
    setSaved(false)
    try {
      await action()
      setSaved(true)
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }
  return { saving, error, saved, setSaved, run }
}

function Razorpay({ orgId }) {
  const query = useQuery(['razorpay-settings', orgId], ({ signal }) => razorpayApi.get(orgId, { signal }), { enabled: Boolean(orgId) })
  const saved = query.data
  const [form, setForm] = useState(null)
  useHoldLive(form !== null)
  const save = useSave()
  const [testing, setTesting] = useState(false)
  const [testResult, setTestResult] = useState(null)

  if (query.loading) return <PanelSkeleton />
  if (!saved) return <ErrorBanner error={query.error} onRetry={query.reload} />

  const current = form ?? razorpayForm(saved)
  const changes = razorpayChanges(current, saved)
  const dirty = Object.keys(changes).length > 0
  const missing = razorpayMissing(current, saved)
  const fieldErrors = getFieldErrors(save.error)
  const set = (key, value) => {
    save.setSaved(false)
    setTestResult(null)
    setForm({ ...current, [key]: value })
  }
  const webhookUrl = saved.webhook_path ? `${window.location.origin}${saved.webhook_path}` : null

  function submit(e) {
    e.preventDefault()
    save.run(async () => {
      query.setData(await razorpayApi.save(orgId, changes))
      invalidate(['online-payments', orgId])
      setForm(null)
    })
  }

  async function test() {
    setTesting(true)
    setTestResult(null)
    try {
      setTestResult(await razorpayApi.test(orgId))
      query.reload()
    } catch (err) {
      setTestResult({ ok: false, message: null, error: err })
    } finally {
      setTesting(false)
    }
  }

  const secret = (key, label, has) => (
    <div className="field">
      <label htmlFor={`rzp-${key}`}>{label}</label>
      <input
        id={`rzp-${key}`}
        type="password"
        autoComplete="new-password"
        maxLength={255}
        placeholder={has ? 'Saved. Leave blank to keep it.' : ''}
        value={current[key]}
        onChange={(e) => set(key, e.target.value)}
      />
      {fieldErrors[key] && <div className="field-error">{fieldErrors[key]}</div>}
    </div>
  )

  return (
    <form className="panel" onSubmit={submit}>
      <Heading title="Razorpay">Customers pay an invoice from a link, and the payment is recorded here by itself.</Heading>
      <ErrorBanner error={save.error} />
      {save.saved && <div className="alert success" role="status">Saved.</div>}
      <label className="inline-check" style={{ marginBottom: 12 }}>
        <input type="checkbox" checked={current.enabled} onChange={(e) => set('enabled', e.target.checked)} />
        Take payments online
      </label>
      <div className="grid-3">
        <div className="field">
          <label htmlFor="rzp-key-id">Key ID</label>
          <input id="rzp-key-id" autoComplete="off" maxLength={120} value={current.key_id} onChange={(e) => set('key_id', e.target.value)} />
          {fieldErrors.key_id && <div className="field-error">{fieldErrors.key_id}</div>}
        </div>
        {secret('key_secret', 'Key secret', saved.has_key_secret)}
        {secret('webhook_secret', 'Webhook secret', saved.has_webhook_secret)}
      </div>
      {webhookUrl ? (
        <div className="field">
          <label htmlFor="rzp-webhook">Webhook address to enter in Razorpay</label>
          <input id="rzp-webhook" className="mono" readOnly value={webhookUrl} onFocus={(e) => e.target.select()} />
          <div className="hint">
            In the Razorpay dashboard add a webhook with this address and the same webhook secret, for the events
            payment_link.paid and payment.captured.
          </div>
        </div>
      ) : (
        <p className="muted small">The webhook address to enter in Razorpay appears after the first save.</p>
      )}
      {missing.length > 0 && <p className="muted small">To take payments online, add {missing.join(', ')}.</p>}
      {saved.last_tested_at && !testResult && (
        <p className="muted small">
          Last test {formatDateTime(saved.last_tested_at)}: {saved.last_test_error || 'the keys work.'}
        </p>
      )}
      {testResult?.error && <ErrorBanner error={testResult.error} />}
      {testResult && !testResult.error && <div className={`alert ${testResult.ok ? 'success' : 'error'}`} role="status">{testResult.message}</div>}
      <div className="row-actions">
        <button className="btn" type="submit" disabled={save.saving || !dirty || missing.length > 0} aria-busy={save.saving}>
          {save.saving ? 'Saving…' : 'Save'}
        </button>
        <button
          type="button"
          className="btn secondary"
          onClick={test}
          disabled={testing || dirty || !saved.key_id || !saved.has_key_secret}
          aria-busy={testing}
        >
          {testing ? 'Testing…' : 'Test the saved keys'}
        </button>
      </div>
    </form>
  )
}

function PaymentNotices({ orgId }) {
  const [status, setStatus] = useState('failed')
  const query = useQuery(
    ['razorpay-events', orgId, status],
    ({ signal }) => razorpayApi.events(orgId, { status }, { signal }),
    { enabled: Boolean(orgId), keepPrevious: true },
  )
  const [retrying, setRetrying] = useState(null)
  const [error, setError] = useState(null)
  const rows = query.data?.data ?? []
  const failed = query.data?.failed_count ?? 0

  async function retry(id) {
    setRetrying(id)
    setError(null)
    try {
      await razorpayApi.retryEvent(orgId, id)
      query.reload()
    } catch (err) {
      setError(err)
    } finally {
      setRetrying(null)
    }
  }

  return (
    <div className="panel">
      <Heading title={failed > 0 ? `Payment notices (${failed} failed)` : 'Payment notices'}>
        What Razorpay has told us. A failed one is a payment that is not recorded yet.
      </Heading>
      <div className="field" style={{ maxWidth: 200 }}>
        <label htmlFor="notice-status">Show</label>
        <select id="notice-status" value={status} onChange={(e) => setStatus(e.target.value)}>
          <option value="failed">Failed</option>
          <option value="">All</option>
        </select>
      </div>
      <ErrorBanner error={error || query.error} onRetry={error ? undefined : query.reload} />
      {query.loading ? (
        <PanelSkeleton />
      ) : rows.length === 0 ? (
        <p className="muted small">{status === 'failed' ? 'No failed notices.' : 'No notices yet.'}</p>
      ) : (
        <div className="table-wrap" aria-busy={query.refreshing}>
          <table>
            <thead>
              <tr>
                <th>Received</th>
                <th>Status</th>
                <th>Invoice</th>
                <th style={{ textAlign: 'right' }}>Amount</th>
                <th>Problem</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} style={{ cursor: 'default' }}>
                  <td>{formatDateTime(row.received_at)}</td>
                  <td>{EVENT_STATUS_LABELS[row.status] || row.status}</td>
                  <td className="mono">{row.invoice_no || '—'}</td>
                  <td style={{ textAlign: 'right' }}>{row.amount ? formatMoney({ amount: row.amount, currency: row.currency }) : '—'}</td>
                  <td className="small">
                    {row.last_error || '—'}
                    {row.payment_id && <div className="muted mono">{row.payment_id}</div>}
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    {row.status === 'failed' && (
                      <button type="button" className="btn secondary small-btn" disabled={retrying === row.id} aria-busy={retrying === row.id} onClick={() => retry(row.id)}>
                        Try again
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}

function UpiAndReminders({ orgId, canManage }) {
  const query = useQuery(['money-billing-settings', orgId], ({ signal }) => moneyBillingSettingsApi.get(orgId, { signal }), { enabled: Boolean(orgId), live: false })
  const saved = query.data
  if (query.loading) return <PanelSkeleton />
  if (!saved) return <ErrorBanner error={query.error} onRetry={query.reload} />
  return (
    <>
      <Upi orgId={orgId} saved={saved} onSaved={query.setData} canManage={canManage} />
      <Reminders orgId={orgId} saved={saved} onSaved={query.setData} canManage={canManage} />
    </>
  )
}

function Upi({ orgId, saved, onSaved, canManage }) {
  const [form, setForm] = useState(null)
  const save = useSave()
  const current = form ?? { upi_id: saved.upi_id || '', upi_payee_name: saved.upi_payee_name || '' }
  const fieldErrors = getFieldErrors(save.error)
  const set = (key, value) => {
    save.setSaved(false)
    setForm({ ...current, [key]: value })
  }

  function submit(e) {
    e.preventDefault()
    save.run(async () => {
      onSaved(await moneyBillingSettingsApi.update(orgId, saved, {
        upi_id: current.upi_id.trim(),
        upi_payee_name: current.upi_payee_name.trim(),
      }))
      setForm(null)
    })
  }

  return (
    <form className="panel" onSubmit={submit}>
      <Heading title="UPI">
        Puts a UPI QR code on rupee invoices and statements. There is no gateway fee; record the payment when it reaches your bank.
      </Heading>
      <ErrorBanner error={save.error} />
      {save.saved && <div className="alert success" role="status">Saved.</div>}
      <div className="grid-2">
        <div className="field">
          <label htmlFor="upi-id">UPI ID</label>
          <input id="upi-id" placeholder="name@bank" maxLength={120} disabled={!canManage} value={current.upi_id} onChange={(e) => set('upi_id', e.target.value)} />
          {fieldErrors.upi_id && <div className="field-error">{fieldErrors.upi_id}</div>}
          <div className="hint">Blank removes the QR code.</div>
        </div>
        <div className="field">
          <label htmlFor="upi-name">Name shown to the payer</label>
          <input id="upi-name" maxLength={120} disabled={!canManage} value={current.upi_payee_name} onChange={(e) => set('upi_payee_name', e.target.value)} />
          <div className="hint">Blank uses the company’s name.</div>
        </div>
      </div>
      {canManage && (
        <div className="row-actions">
          <button className="btn" type="submit" disabled={save.saving || !form} aria-busy={save.saving}>{save.saving ? 'Saving…' : 'Save'}</button>
        </div>
      )}
    </form>
  )
}

function Reminders({ orgId, saved, onSaved, canManage }) {
  const savedDays = saved.invoice_reminder_days?.length ? saved.invoice_reminder_days : DEFAULT_REMINDER_DAYS
  const [form, setForm] = useState(null)
  const save = useSave()
  const current = form ?? { enabled: Boolean(saved.invoice_reminders_enabled), days: savedDays.join(', ') }
  const parsed = parseReminderDays(current.days)
  const set = (key, value) => {
    save.setSaved(false)
    setForm({ ...current, [key]: value })
  }

  function submit(e) {
    e.preventDefault()
    save.run(async () => {
      onSaved(await moneyBillingSettingsApi.update(orgId, saved, {
        invoice_reminders_enabled: current.enabled,
        invoice_reminder_days: parsed.days,
      }))
      setForm(null)
    })
  }

  return (
    <form className="panel" onSubmit={submit}>
      <Heading title="Payment reminders">
        Emails the customer’s primary contact about an unpaid invoice, with its PDF and a link to pay. You can switch them off
        for one customer on the customer’s page.
      </Heading>
      <ErrorBanner error={save.error} />
      {save.saved && <div className="alert success" role="status">Saved.</div>}
      <label className="inline-check">
        <input type="checkbox" disabled={!canManage} checked={current.enabled} onChange={(e) => set('enabled', e.target.checked)} />
        Send payment reminders
      </label>
      {parsed.days && (
        <p className="muted small" style={{ margin: '4px 0 14px' }}>
          Invoices already more than {reminderCutoffDays(parsed.days)} days overdue are never reminded. Email those by hand from
          the invoice.
        </p>
      )}
      <div className="field" style={{ maxWidth: 360 }}>
        <label htmlFor="reminder-days">Days from the due date</label>
        <input id="reminder-days" disabled={!canManage} value={current.days} onChange={(e) => set('days', e.target.value)} />
        {parsed.error && <div className="field-error">{parsed.error}</div>}
        <div className="hint">{parsed.days ? `Sent ${describeReminderDays(parsed.days)}.` : 'A minus means before the due date.'}</div>
      </div>
      {canManage && (
        <div className="row-actions">
          <button className="btn" type="submit" disabled={save.saving || !form || !parsed.days} aria-busy={save.saving}>
            {save.saving ? 'Saving…' : 'Save'}
          </button>
        </div>
      )}
    </form>
  )
}

export default function OnlinePayments() {
  const { user: me } = useAuth()
  const { orgId, activeOrg } = useActiveOrg()
  const canGateway = hasAccess(me, ACCESS.manageGateway)

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Online payments</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            How customers pay {activeOrg ? `“${activeOrg.name}”` : 'this company'} online, and the reminders they get.
          </p>
        </div>
        <OrgSwitcher />
      </div>
      {canGateway && (
        <>
          <Razorpay key={`rzp-${orgId}`} orgId={orgId} />
          <PaymentNotices key={`notices-${orgId}`} orgId={orgId} />
        </>
      )}
      {hasAccess(me, ACCESS.taxSetup) && <UpiAndReminders key={orgId} orgId={orgId} canManage={hasAccess(me, ACCESS.manageTax)} />}
    </div>
  )
}
