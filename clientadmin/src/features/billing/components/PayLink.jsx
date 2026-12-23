import { useState } from 'react'
import { invoicesApi } from '@/features/billing/api.js'
import { formatMoney } from '@/features/customers/utils.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import CopyField from '@/shared/components/CopyField.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import { formatDateTime } from '@/shared/utils/format.js'

// The invoice's online payment link. The server cancels it when the balance changes, so the query
// is keyed by the invoice's version.
export default function PayLink({ orgId, invoice, canManage }) {
  const query = useQuery(
    ['pay-link', orgId, invoice.id, invoice.version],
    ({ signal }) => invoicesApi.payLink(orgId, invoice.id, { signal }),
    { enabled: Boolean(orgId) },
  )
  // With online payments off there is no link to make, so say that instead of offering a button.
  const online = useQuery(
    ['online-payments', orgId],
    ({ signal }) => invoicesApi.onlinePayments(orgId, { signal }),
    { enabled: Boolean(orgId) && canManage },
  )
  const off = online.data?.enabled === false
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const link = query.data

  async function run(action) {
    setBusy(true)
    setError(null)
    try {
      await action()
      invalidate(['pay-link', orgId, invoice.id])
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="panel">
      <h2 style={{ fontSize: 17, marginTop: 0 }}>Online payment link</h2>
      <ErrorBanner error={error || query.error} onRetry={error ? undefined : query.reload} />
      {query.loading || (canManage && online.loading) ? (
        <PanelSkeleton />
      ) : link ? (
        <>
          <p className="muted small" style={{ marginTop: 0 }}>
            Active: asks for {formatMoney({ amount: link.amount, currency: link.currency })}, made {formatDateTime(link.created_at)}.
          </p>
          <CopyField id="pay-link" label="Pay link" value={link.short_url} />
          {canManage && (
            <div className="row-actions">
              <button type="button" className="btn secondary small-btn" disabled={busy} aria-busy={busy} onClick={() => run(() => invoicesApi.cancelPayLink(orgId, invoice.id))}>
                Cancel link
              </button>
            </div>
          )}
        </>
      ) : (
        !query.error && (
          <>
            <p className="muted small" style={{ marginTop: 0 }}>
              {off ? 'Online payments are off. Set them up under Settings → Online payments.' : 'No active link for this invoice.'}
            </p>
            {canManage && !off && (
              <button type="button" className="btn secondary small-btn" disabled={busy} aria-busy={busy} onClick={() => run(() => invoicesApi.createPayLink(orgId, invoice.id))}>
                {busy ? 'Creating…' : 'Create pay link'}
              </button>
            )}
          </>
        )
      )}
    </div>
  )
}
