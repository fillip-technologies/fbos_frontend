import { useState } from 'react'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import {
  getVerificationConsentFileLink,
  getVerificationProofLink,
  getWorkerVerification,
  requestVerificationConsent,
} from '../../api.js'
import useUserNames from '../../useUserNames.js'
import { DOC_STATUS_LABELS, formatDate, formatDateTime } from '../../utils.js'
import {
  actionLockReason,
  buildDetailsSummary,
  checkBadgeStatus,
  checkStatusLabel,
  consentMethodLabel,
  educationEntryTitle,
  formatEducationEntryMeta,
  nextStepMessage,
  overallResultMeta,
} from '../../verification.js'
import LetterFileButton from '../letters/LetterFileButton.jsx'
import PaperConsentDialog from './PaperConsentDialog.jsx'
import RecordResultDialog from './RecordResultDialog.jsx'
import UploadProofDialog from './UploadProofDialog.jsx'
import '../../verification.css'

export default function EmployeeVerificationTab({
  orgId,
  workerId,
  closed = false,
  onVerificationChanged,
}) {
  const { nameOf } = useUserNames(orgId)
  const [notice, setNotice] = useState('')
  const [actionError, setActionError] = useState(null)
  const [requestingConsent, setRequestingConsent] = useState(false)
  const [historyOpen, setHistoryOpen] = useState(false)
  const [paperDialogOpen, setPaperDialogOpen] = useState(false)
  const [resultTarget, setResultTarget] = useState(null)
  const [proofTarget, setProofTarget] = useState(null)

  const query = useQuery(
    ['worker-verification', orgId, workerId],
    ({ signal }) => getWorkerVerification(workerId, { signal }),
    { enabled: Boolean(orgId && workerId) },
  )
  const data = query.data

  const handleUpdated = async (updated, message = '') => {
    query.setData(updated)
    invalidate(['worker-verification', orgId, workerId])
    if (message) setNotice(message)
    setActionError(null)
    await onVerificationChanged?.()
  }

  const handleRequestConsent = async () => {
    try {
      setRequestingConsent(true)
      setActionError(null)
      setNotice('')
      await requestVerificationConsent(workerId)
      setNotice('Consent request sent to the employee.')
    } catch (err) {
      setActionError(err)
    } finally {
      setRequestingConsent(false)
    }
  }

  if (query.loading && !data) {
    return <PanelSkeleton panels={3} lines={4} />
  }

  if (!data) {
    return <ErrorBanner error={query.error} onRetry={query.reload} />
  }

  const overall = overallResultMeta(data.overall_result)
  const activeConsent = data.active_consent
  const history = Array.isArray(data.consent_history) ? data.consent_history : []
  const checks = Array.isArray(data.checks) ? data.checks : []
  const educationChecks = Array.isArray(data.education_checks) ? data.education_checks : []
  const identityEvidence = Array.isArray(data.identity_evidence) ? data.identity_evidence : []
  const canManage = Boolean(data.can_manage && !closed)
  const canActOnChecks = Boolean(canManage && activeConsent)
  const lockReason = actionLockReason({
    canManage: Boolean(data.can_manage),
    hasActiveConsent: Boolean(activeConsent),
    closed,
  })
  const nextStep = nextStepMessage(data)

  return (
    <div className="ver-stack">
      <ErrorBanner error={query.error || actionError} onRetry={query.reload} />
      {notice && <div className="alert success" role="status">{notice}</div>}

      <section className="panel" aria-labelledby="ver-overall-heading">
        <div className="ver-summary-head">
          <div>
            <h2 id="ver-overall-heading" className="ver-summary-title">
              <span>Background verification</span>
              <StatusBadge status={overall.badgeStatus} label={overall.label} />
            </h2>
            {nextStep && <p className="ver-next-step">{nextStep}</p>}
          </div>
        </div>
        {lockReason && (
          <p className="ver-lock-note" role="note">{lockReason}</p>
        )}
      </section>

      <section className="panel" aria-labelledby="ver-consent-heading">
        <div className="ver-consent-head">
          <div>
            <h2 id="ver-consent-heading" className="ver-section-title">
              Consent{' '}
              <StatusBadge
                status={activeConsent ? 'verified' : 'ver-consent-needed'}
                label={activeConsent ? 'Active' : 'Needed'}
              />
            </h2>
            {activeConsent ? (
              <div className="ver-meta-line">
                <span><strong>Method:</strong> {consentMethodLabel(activeConsent.method)}</span>
                <span><strong>Given:</strong> {formatDate(activeConsent.given_at)}</span>
                <span><strong>Recorded by:</strong> {nameOf(activeConsent.recorded_by, 'Staff member')}</span>
              </div>
            ) : (
              <p className="muted small" style={{ margin: '6px 0 0' }}>
                {data.has_login
                  ? 'No active consent is on file. Ask the employee in the app or record a signed paper copy.'
                  : 'This employee does not have a login. Record a signed paper copy to start checks.'}
              </p>
            )}
            {activeConsent?.note && (
              <p className="ver-check-note">{activeConsent.note}</p>
            )}
          </div>

          <div className="ver-actions">
            {activeConsent?.has_scan && (
              <LetterFileButton
                label="Open scan"
                loadLink={() => getVerificationConsentFileLink(workerId, activeConsent.id)}
                onError={setActionError}
              />
            )}
            {canManage && !activeConsent && (
              <>
                {data.has_login && (
                  <button
                    type="button"
                    className="btn small-btn"
                    onClick={handleRequestConsent}
                    disabled={requestingConsent}
                    aria-busy={requestingConsent}
                  >
                    {requestingConsent ? 'Sending…' : 'Ask for consent'}
                  </button>
                )}
                <button
                  type="button"
                  className={data.has_login ? 'btn secondary small-btn' : 'btn small-btn'}
                  onClick={() => {
                    setActionError(null)
                    setNotice('')
                    setPaperDialogOpen(true)
                  }}
                >
                  Record paper consent
                </button>
              </>
            )}
          </div>
        </div>

        {history.length > 0 && (
          <div className="ver-history">
            <button
              type="button"
              className="ver-history-toggle"
              aria-expanded={historyOpen}
              onClick={() => setHistoryOpen((open) => !open)}
            >
              {historyOpen ? 'Hide consent history' : `Show consent history (${history.length})`}
            </button>

            {historyOpen && (
              <ul className="ver-history-list">
                {history.map((item) => (
                  <li key={item.id} className="ver-history-item">
                    <div>
                      <strong>{consentMethodLabel(item.method)}</strong>{' '}
                      <StatusBadge
                        status={item.withdrawn_at ? 'ver-open' : 'verified'}
                        label={item.withdrawn_at ? 'Withdrawn' : 'Active'}
                      />
                      <div className="muted small" style={{ marginTop: 4 }}>
                        Given {formatDateTime(item.given_at)} · Recorded by {nameOf(item.recorded_by, 'Staff member')}
                        {item.withdrawn_at && (
                          <> · Withdrawn {formatDateTime(item.withdrawn_at)}</>
                        )}
                      </div>
                      {item.note && <div className="small" style={{ marginTop: 4 }}>{item.note}</div>}
                    </div>
                    {item.has_scan && (
                      <LetterFileButton
                        label="Open scan"
                        loadLink={() => getVerificationConsentFileLink(workerId, item.id)}
                        onError={setActionError}
                      />
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
      </section>

      <section className="panel ver-checks-panel" aria-labelledby="ver-checks-heading">
        <div className="ver-checks-head">
          <h2 id="ver-checks-heading" className="ver-section-title">Checks</h2>
          <span className="muted small">Five background checks, recorded by HR.</span>
        </div>

        {checks.map((check) => {
          const isEducation = check.check_type === 'education'
          const hasEducationEntries = isEducation && educationChecks.length > 0
          const isIdentity = check.check_type === 'identity'
          const detailItems = buildDetailsSummary(check.check_type, check.details)

          return (
            <div key={check.check_type} className="ver-check-row">
              <div className="ver-check-top">
                <div className="ver-check-title-wrap">
                  <h3 className="ver-check-title">
                    <span>{check.label}</span>
                    <StatusBadge
                      status={checkBadgeStatus(check.status)}
                      label={checkStatusLabel(check.status)}
                    />
                  </h3>
                  {!hasEducationEntries && check.checked_at && (
                    <div className="ver-meta-line">
                      <span>
                        Checked by {nameOf(check.checked_by, 'Staff member')} on {formatDateTime(check.checked_at)}
                      </span>
                    </div>
                  )}
                </div>

                {canActOnChecks && !hasEducationEntries && (
                  <div className="ver-actions">
                    <button
                      type="button"
                      className="btn secondary small-btn"
                      onClick={() => {
                        setActionError(null)
                        setNotice('')
                        setResultTarget({
                          checkType: check.check_type,
                          row: check,
                          title: `Record result · ${check.label}`,
                          hasEducationEntry: !isEducation,
                          educationEntryId: null,
                        })
                      }}
                    >
                      Record result
                    </button>
                  </div>
                )}
              </div>

              {isIdentity && (
                <div className="ver-evidence-block">
                  <div className="ver-evidence-title">On file in Documents</div>
                  {identityEvidence.length === 0 ? (
                    <div className="muted small">No PAN or Aadhaar is on file yet.</div>
                  ) : (
                    <ul className="ver-evidence-list">
                      {identityEvidence.map((item) => (
                        <li key={item.document_type} className="ver-evidence-item">
                          <strong>{item.label}</strong>
                          <StatusBadge
                            status={item.status === 'uploaded' ? 'to_verify' : item.status === 'pending' ? 'missing' : item.status}
                            label={DOC_STATUS_LABELS[item.status] || item.status}
                          />
                          {item.number_masked && <span className="mono small">{item.number_masked}</span>}
                          {item.verified_at && (
                            <span className="muted small">Verified {formatDate(item.verified_at)}</span>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}

              {hasEducationEntries ? (
                <div className="ver-subrows">
                  {educationChecks.map((item) => {
                    const entryTitle = educationEntryTitle(item.education_entry)
                    const entryMeta = formatEducationEntryMeta(item.education_entry)
                    return (
                      <div key={item.education_entry_id || item.item_key} className="ver-subrow">
                        <div className="ver-check-top">
                          <div className="ver-check-title-wrap">
                            <div className="ver-check-title">
                              <span>{entryTitle}</span>
                              <StatusBadge
                                status={checkBadgeStatus(item.status)}
                                label={checkStatusLabel(item.status)}
                              />
                            </div>
                            {entryMeta && <div className="muted small" style={{ marginTop: 3 }}>{entryMeta}</div>}
                            {item.stale && (
                              <p className="ver-stale-note" role="note">Changed since it was checked</p>
                            )}
                            {item.checked_at && (
                              <div className="ver-meta-line">
                                <span>
                                  Checked by {nameOf(item.checked_by, 'Staff member')} on {formatDateTime(item.checked_at)}
                                </span>
                              </div>
                            )}
                          </div>

                          {canActOnChecks && (
                            <div className="ver-actions">
                              <button
                                type="button"
                                className="btn secondary small-btn"
                                onClick={() => {
                                  setActionError(null)
                                  setNotice('')
                                  setResultTarget({
                                    checkType: 'education',
                                    row: item,
                                    title: `Record result · ${entryTitle}`,
                                    hasEducationEntry: true,
                                    educationEntryId: item.education_entry_id,
                                  })
                                }}
                              >
                                Record result
                              </button>
                            </div>
                          )}
                        </div>

                        {item.result_note && <p className="ver-check-note">{item.result_note}</p>}

                        <div className="ver-proof-line">
                          <span className="muted">Proof:</span>
                          {item.has_proof ? (
                            <>
                              <span className="ver-proof-name">{item.proof?.file_name || 'Proof file'}</span>
                              <LetterFileButton
                                label="Open proof"
                                loadLink={() => getVerificationProofLink(workerId, 'education', item.education_entry_id)}
                                onError={setActionError}
                              />
                              {canActOnChecks && (
                                <button
                                  type="button"
                                  className="btn secondary small-btn"
                                  onClick={() => setProofTarget({
                                    checkType: 'education',
                                    title: entryTitle,
                                    hasExisting: true,
                                    educationEntryId: item.education_entry_id,
                                  })}
                                >
                                  Replace proof
                                </button>
                              )}
                            </>
                          ) : (
                            <>
                              <span className="muted">None attached</span>
                              {canActOnChecks && (
                                <button
                                  type="button"
                                  className="btn secondary small-btn"
                                  onClick={() => setProofTarget({
                                    checkType: 'education',
                                    title: entryTitle,
                                    hasExisting: false,
                                    educationEntryId: item.education_entry_id,
                                  })}
                                >
                                  Add proof
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <>
                  {isEducation && (
                    <p className="muted small" style={{ margin: '8px 0 0' }}>
                      No education entries are on file. You can mark this Not needed or Could not verify.
                    </p>
                  )}

                  {detailItems.length > 0 && (
                    <dl className="ver-details-list">
                      {detailItems.map((detail) => (
                        <div key={detail.key}>
                          <dt>{detail.label}</dt>
                          <dd>{detail.value}</dd>
                        </div>
                      ))}
                    </dl>
                  )}

                  {check.result_note && <p className="ver-check-note">{check.result_note}</p>}

                  <div className="ver-proof-line">
                    <span className="muted">Proof:</span>
                    {check.has_proof ? (
                      <>
                        <span className="ver-proof-name">{check.proof?.file_name || 'Proof file'}</span>
                        <LetterFileButton
                          label="Open proof"
                          loadLink={() => getVerificationProofLink(workerId, check.check_type, null)}
                          onError={setActionError}
                        />
                        {canActOnChecks && (
                          <button
                            type="button"
                            className="btn secondary small-btn"
                            onClick={() => setProofTarget({
                              checkType: check.check_type,
                              title: check.label,
                              hasExisting: true,
                              educationEntryId: null,
                            })}
                          >
                            Replace proof
                          </button>
                        )}
                      </>
                    ) : (
                      <>
                        <span className="muted">None attached</span>
                        {canActOnChecks && (
                          <button
                            type="button"
                            className="btn secondary small-btn"
                            onClick={() => setProofTarget({
                              checkType: check.check_type,
                              title: check.label,
                              hasExisting: false,
                              educationEntryId: null,
                            })}
                          >
                            Add proof
                          </button>
                        )}
                      </>
                    )}
                  </div>
                </>
              )}
            </div>
          )
        })}
      </section>

      {paperDialogOpen && (
        <PaperConsentDialog
          workerId={workerId}
          wordingVersion={data.wording_version}
          onClose={() => setPaperDialogOpen(false)}
          onStaleWording={() => query.reload()}
          onSaved={async (updated) => {
            setPaperDialogOpen(false)
            await handleUpdated(updated, 'Paper consent recorded.')
          }}
        />
      )}

      {resultTarget && (
        <RecordResultDialog
          workerId={workerId}
          checkType={resultTarget.checkType}
          row={resultTarget.row}
          title={resultTarget.title}
          hasEducationEntry={resultTarget.hasEducationEntry}
          educationEntryId={resultTarget.educationEntryId}
          onClose={() => setResultTarget(null)}
          onSaved={async (updated) => {
            setResultTarget(null)
            await handleUpdated(updated, 'Verification result saved.')
          }}
        />
      )}

      {proofTarget && (
        <UploadProofDialog
          workerId={workerId}
          checkType={proofTarget.checkType}
          title={proofTarget.title}
          hasExisting={proofTarget.hasExisting}
          educationEntryId={proofTarget.educationEntryId}
          onClose={() => setProofTarget(null)}
          onSaved={async (updated) => {
            setProofTarget(null)
            await handleUpdated(updated, proofTarget.hasExisting ? 'Proof file replaced.' : 'Proof file uploaded.')
          }}
        />
      )}
    </div>
  )
}
