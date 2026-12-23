import { useState } from 'react'
import { customerPaymentsApi } from '@/features/customers/api.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import CopyField from '@/shared/components/CopyField.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import SentEmails from '@/shared/components/SentEmails.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import { formatDateTime } from '@/shared/utils/format.js'

function useAction() {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  async function run(action) {
    setBusy(true)
    setError(null)
    try {
      await action()
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }
  return { busy, error, run }
}

function PortalLink({ orgId, customerId, canManage }) {
  const query = useQuery(
    ['portal-links', orgId, customerId],
    ({ signal }) => customerPaymentsApi.portalLinks(orgId, customerId, { signal }),
    { enabled: Boolean(orgId) },
  )
  const { busy, error, run } = useAction()
  // null | 'replace' | 'revoke': both stop the link the customer has.
  const [confirm, setConfirm] = useState(null)
  const link = query.data?.items.find((item) => item.status === 'active')

  const change = (action) =>
    run(async () => {
      await action()
      setConfirm(null)
      invalidate(['portal-links', orgId, customerId])
    })
  const create = () => change(() => customerPaymentsApi.createPortalLink(orgId, customerId))

  return (
    <div className="panel">
      <h2 style={{ fontSize: 17, marginTop: 0 }}>Customer’s link</h2>
      <p className="muted small" style={{ marginTop: 0 }}>
        A private page where the customer sees their invoices and statement and pays. Anyone with the link can open it.
      </p>
      <ErrorBanner error={error || query.error} onRetry={error ? undefined : query.reload} />
      {query.loading ? (
        <PanelSkeleton />
      ) : link ? (
        <>
          {link.url && <CopyField id="portal-link" label="Link" value={link.url} />}
          <p className="muted small">
            Made {formatDateTime(link.created_at)}.{' '}
            {link.last_opened_at ? `Last opened ${formatDateTime(link.last_opened_at)}.` : 'Not opened yet.'}
          </p>
          {canManage && !confirm && (
            <div className="row-actions">
              <button type="button" className="btn secondary small-btn" onClick={() => setConfirm('replace')}>New link…</button>
              <button type="button" className="btn secondary small-btn" onClick={() => setConfirm('revoke')}>Switch off…</button>
            </div>
          )}
          {confirm && (
            <div className="row-actions">
              <span className="small">
                {confirm === 'replace' ? 'The link the customer has now will stop working.' : 'The customer will no longer be able to open it.'}
              </span>
              <button
                type="button"
                className="btn danger small-btn"
                disabled={busy}
                aria-busy={busy}
                onClick={() => (confirm === 'replace' ? create() : change(() => customerPaymentsApi.revokePortalLink(orgId, customerId, link.id)))}
              >
                {confirm === 'replace' ? 'Make a new link' : 'Switch off'}
              </button>
              <button type="button" className="btn secondary small-btn" disabled={busy} onClick={() => setConfirm(null)}>Cancel</button>
            </div>
          )}
        </>
      ) : (
        !query.error && (
          <>
            <p className="muted small">No link is active.</p>
            {canManage && (
              <button type="button" className="btn secondary small-btn" disabled={busy} aria-busy={busy} onClick={create}>
                {busy ? 'Making…' : 'Make a link'}
              </button>
            )}
          </>
        )
      )}
    </div>
  )
}

function Reminders({ orgId, customerId, canManage }) {
  const query = useQuery(
    ['reminder-settings', orgId, customerId],
    ({ signal }) => customerPaymentsApi.reminderSettings(orgId, customerId, { signal }),
    { enabled: Boolean(orgId) },
  )
  const { busy, error, run } = useAction()

  return (
    <div className="panel">
      <h2 style={{ fontSize: 17, marginTop: 0 }}>Payment reminders</h2>
      <ErrorBanner error={error || query.error} onRetry={error ? undefined : query.reload} />
      {query.loading ? (
        <PanelSkeleton />
      ) : query.data && (
        <>
          <label className="inline-check">
            <input
              type="checkbox"
              checked={!query.data.opted_out}
              disabled={!canManage || busy}
              onChange={(e) =>
                run(async () =>
                  query.setData(await customerPaymentsApi.saveReminderSettings(orgId, customerId, { opted_out: !e.target.checked })))
              }
            />
            Send this customer payment reminders
          </label>
          <p className="muted small" style={{ marginBottom: 0 }}>
            Reminders go only while they are switched on for the company under Online payments.
          </p>
        </>
      )}
    </div>
  )
}

function Emails({ orgId, customerId }) {
  const query = useQuery(
    ['customer-emails', orgId, customerId],
    ({ signal }) => customerPaymentsApi.emails(orgId, customerId, { signal }),
    { enabled: Boolean(orgId) },
  )
  return (
    <div className="panel">
      <h2 style={{ fontSize: 17, marginTop: 0 }}>Invoices and statements emailed</h2>
      <ErrorBanner error={query.error} onRetry={query.reload} />
      {query.loading ? <PanelSkeleton /> : !query.error && <SentEmails items={query.data?.items} />}
    </div>
  )
}

// The customer page's payments tab. `can` says which parts the person may see and change.
export default function CustomerPayments({ orgId, customerId, can }) {
  return (
    <>
      {can.invoices && <PortalLink orgId={orgId} customerId={customerId} canManage={can.manageInvoices} />}
      {can.collections && <Reminders orgId={orgId} customerId={customerId} canManage={can.manageCollections} />}
      {can.invoices && <Emails orgId={orgId} customerId={customerId} />}
    </>
  )
}
