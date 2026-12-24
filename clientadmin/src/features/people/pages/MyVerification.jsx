import { useState } from 'react'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import {
  getMyVerification,
  giveMyVerificationConsent,
  withdrawMyVerificationConsent,
} from '../api.js'
import { formatDate } from '../utils.js'
import {
  consentMethodLabel,
  employeeStageBadge,
  employeeStageLabel,
} from '../verification.js'
import '../verification.css'

export default function MyVerification() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const [notice, setNotice] = useState('')
  const [actionError, setActionError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [withdrawOpen, setWithdrawOpen] = useState(false)

  const query = useQuery(
    ['my-verification', orgId, user?.id],
    ({ signal }) => getMyVerification({ signal }),
    { enabled: Boolean(orgId) },
  )
  const noRecord = query.error?.code === 'WORKER_NOT_FOUND' || query.error?.status === 404
  const data = query.data
  const consent = data?.consent
  const checks = Array.isArray(data?.checks) ? data.checks : []

  async function handleAgree() {
    if (!consent?.wording_version) return
    setBusy(true)
    setActionError(null)
    setNotice('')
    try {
      const updated = await giveMyVerificationConsent(consent.wording_version)
      query.setData(updated)
      invalidate(['my-verification', orgId])
      setNotice('Thank you. Your consent has been recorded.')
    } catch (err) {
      if (err?.code === 'STALE_CONSENT_WORDING') {
        await query.reload()
        setActionError(err)
      } else {
        setActionError(err)
      }
    } finally {
      setBusy(false)
    }
  }

  async function handleWithdraw() {
    setBusy(true)
    setActionError(null)
    setNotice('')
    try {
      const updated = await withdrawMyVerificationConsent()
      query.setData(updated)
      invalidate(['my-verification', orgId])
      setWithdrawOpen(false)
      setNotice('Your consent has been withdrawn. Further checks have stopped.')
    } catch (err) {
      setActionError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>My verification</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Give or withdraw consent for your background verification, and see the stage of each check.
          </p>
        </div>
      </div>

      {noRecord && (
        <div className="alert">
          Your login has no employee record yet, so no verification checks are linked to your account.
        </div>
      )}
      <ErrorBanner error={(noRecord ? null : query.error) || actionError} onRetry={query.reload} />
      {notice && <div className="alert success" role="status">{notice}</div>}

      {!noRecord && (
        query.loading && !data ? (
          <PanelSkeleton panels={2} lines={4} />
        ) : data && consent ? (
          <div className="ver-stack">
            <section className="panel" aria-labelledby="my-ver-consent-heading">
              <div className="ver-consent-head">
                <div>
                  <h2 id="my-ver-consent-heading" className="ver-section-title">
                    Your consent{' '}
                    <StatusBadge
                      status={consent.active ? 'verified' : 'ver-consent-needed'}
                      label={consent.active ? 'Active' : 'Not active'}
                    />
                  </h2>
                  {consent.active && consent.given_at && (
                    <div className="ver-meta-line">
                      <span><strong>Given on:</strong> {formatDate(consent.given_at)}</span>
                      {consent.method && (
                        <span><strong>Method:</strong> {consentMethodLabel(consent.method)}</span>
                      )}
                    </div>
                  )}
                  {!consent.active && consent.withdrawn_at && (
                    <div className="ver-meta-line">
                      <span><strong>Withdrawn on:</strong> {formatDate(consent.withdrawn_at)}</span>
                    </div>
                  )}
                </div>

                {consent.active && (
                  <div className="ver-actions">
                    <button
                      type="button"
                      className="btn danger-outline small-btn"
                      onClick={() => {
                        setActionError(null)
                        setNotice('')
                        setWithdrawOpen(true)
                      }}
                      disabled={busy}
                    >
                      Withdraw consent
                    </button>
                  </div>
                )}
              </div>

              <p className="muted small" style={{ margin: '12px 0 0', maxWidth: '72ch' }}>
                Your employer verifies your background as part of joining records. You control whether checks can proceed.
              </p>

              <blockquote className="ver-wording">{consent.wording}</blockquote>

              {!consent.active && (
                <div className="ver-actions">
                  <button
                    type="button"
                    className="btn"
                    onClick={handleAgree}
                    disabled={busy}
                    aria-busy={busy}
                  >
                    {busy ? 'Saving…' : 'I agree'}
                  </button>
                </div>
              )}
            </section>

            <section className="panel ver-checks-panel" aria-labelledby="my-ver-checks-heading">
              <div className="ver-checks-head">
                <h2 id="my-ver-checks-heading" className="ver-section-title">Checks</h2>
                <span className="muted small">
                  {data.finished ? 'All checks have finished.' : 'Only the stage of each check is shown here.'}
                </span>
              </div>
              <ul className="ver-stage-list">
                {checks.map((item) => (
                  <li key={item.check_type} className="ver-stage-row">
                    <span className="ver-stage-label">{item.label}</span>
                    <StatusBadge
                      status={employeeStageBadge(item.status)}
                      label={employeeStageLabel(item.status)}
                    />
                  </li>
                ))}
              </ul>
            </section>
          </div>
        ) : null
      )}

      {withdrawOpen && (
        <Dialog title="Withdraw consent?" onClose={() => !busy && setWithdrawOpen(false)}>
          <p className="dialog-intro">
            Withdrawing stops any further background verification checks right away.
            Checks that are already recorded stay on file with HR. You can give consent again later if needed.
          </p>
          <ErrorBanner error={actionError} />
          <div className="dialog-actions">
            <button
              type="button"
              className="btn secondary"
              onClick={() => setWithdrawOpen(false)}
              disabled={busy}
            >
              Keep consent
            </button>
            <button
              type="button"
              className="btn danger"
              onClick={handleWithdraw}
              disabled={busy}
              aria-busy={busy}
            >
              {busy ? 'Withdrawing…' : 'Withdraw consent'}
            </button>
          </div>
        </Dialog>
      )}
    </div>
  )
}
