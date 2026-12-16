import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { contractsApi } from '@/features/sales/api.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { formatMoney } from '@/features/customers/utils.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import JourneyPath from '@/features/journey/components/JourneyPath.jsx'
import OnboardingChecklist from '@/features/sales/components/OnboardingChecklist.jsx'
import useContractProject from '@/features/journey/useContractProject.js'
import { DetailSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDate } from '@/shared/utils/format.js'
import ActivityTimeline from '@/features/sales/components/ActivityTimeline.jsx'
import RecordTasks from '@/features/sales/components/RecordTasks.jsx'
import CustomerEmailForm, { contractEmailProps } from '@/features/sales/components/CustomerEmailForm.jsx'
import DocumentPanel from '@/features/documents/components/DocumentPanel.jsx'
import { DOCUMENT_SUBJECTS } from '@/features/documents/api.js'
import { feeTermLine } from '@/features/sales/sellingTerms.js'
import RetainerChanges from '@/features/sales/components/RetainerChanges.jsx'
import { CancelContract, CorrectContract } from '@/features/sales/components/ContractCorrection.jsx'
import { CORRECTABLE_CONTRACT, canCorrectContract } from '@/features/sales/contractCorrection.js'
import { isRunningRetainer, termDates } from '@/features/sales/retainers.js'
import { CONTRACT_EMAILABLE, CONTRACT_TYPES, PAYMENT_TRIGGERS, SUBJECTS, formatDateTime } from '@/features/sales/utils.js'
import ContractAmcsPanel from '@/features/amc/components/ContractAmcsPanel.jsx'

function Detail({ label, children }) {
  return (
    <div>
      <div className="detail-label">{label}</div>
      <div className="detail-value">{children || <span className="muted">—</span>}</div>
    </div>
  )
}

export default function ContractDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user: me } = useAuth()
  const { orgId } = useActiveOrg()
  const {
    data: contract,
    error: loadError,
    loading,
    reload,
    setData,
  } = useQuery(['contract', orgId, id], ({ signal }) => contractsApi.get(orgId, id, { signal }), {
    enabled: Boolean(orgId),
  })
  // Saves a changed contract into the cache; its list is refetched on the next visit.
  const setContract = (next) => {
    setData(next)
    invalidate(['contracts', orgId])
  }
  // Its project, if one was started, and the one "Start the project" link every page uses.
  const delivery = useContractProject(orgId, contract)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [emailing, setEmailing] = useState(false)
  const [emailed, setEmailed] = useState(null)
  // 'correct' | 'cancel' while that form is open; `fixed` says what the last one did.
  const [fixing, setFixing] = useState(null)
  const [fixed, setFixed] = useState(null)
  // Remounts the timeline: signing, activating and emailing each add a line to it.
  const [timelineKey, setTimelineKey] = useState(0)

  async function save(change) {
    setError(null)
    setBusy(true)
    try {
      setContract(await change())
      setTimelineKey((k) => k + 1)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  async function activate() {
    if (!window.confirm('Activate this contract? Delivery and billing start from it: its billing schedule is made from the payment terms.')) return
    await save(() => contractsApi.activate(orgId, contract))
  }

  if (loading) return <DetailSkeleton />
  if (!contract)
    return (
      <div>
        <ErrorBanner error={loadError} onRetry={reload} />
        <button className="btn secondary" onClick={() => navigate('/contracts')}>← Back</button>
      </div>
    )

  const signable = ['draft', 'pending_signature'].includes(contract.status)
  const canManage = hasAccess(me, ACCESS.manageContracts)
  // What its offerings are delivered as: the next steps once it is active.
  const fulfilment = contract.fulfilment || []
  const canActivate = canManage && signable
  const hasSignedCopy = Boolean(contract.signed_document_id)
  // A finished contract keeps its files but takes no new ones (the backend enforces it too).
  const canAttach =
    canManage && hasAccess(me, ACCESS.uploadDocuments) && !['completed', 'terminated', 'expired', 'cancelled'].includes(contract.status)
  // Before activation the button here starts the project, unless the onboarding checklist below
  // already offers it; once active, the journey's next step does. Never once a project exists.
  const noProjectYet = delivery.canSee ? !delivery.loading && !delivery.project : true
  const correctable = canManage && canCorrectContract(contract)
  // Revenue refuses to cancel while a project is linked: don't offer it once one is known.
  const cancellable = canManage && CORRECTABLE_CONTRACT.includes(contract.status) && !delivery.project
  const openFix = (kind) => {
    setFixed(null)
    setEmailing(false)
    setFixing(kind)
  }
  const afterFix = (next, text) => {
    setFixing(null)
    if (!next) {
      setFixed('Nothing was changed.')
      return
    }
    setContract(next)
    setFixed(text)
    setTimelineKey((k) => k + 1)
    invalidate(['billing-schedules', orgId])
    invalidate(['billing-schedule-lines', orgId])
    invalidate(['journey', orgId])
  }
  const offerProject =
    hasAccess(me, ACCESS.manageProjects) && signable && noProjectYet && !fulfilment.includes('project')

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>
            <span className="mono">{contract.contract_no}</span> <StatusBadge status={contract.status} />
          </h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            <Link to={`/customers/${contract.client.id}`}>{contract.client.name}</Link>
            {contract.opportunity_id && (
              <>
                {' · '}
                <Link to={`/opportunities/${contract.opportunity_id}`}>Opportunity</Link>
              </>
            )}
            {contract.accepted_quotation_id && (
              <>
                {' · '}
                <Link to={`/quotations/${contract.accepted_quotation_id}`}>Accepted quotation</Link>
              </>
            )}
            {contract.amc_of && (
              <>
                {' · AMC '}
                <Link to={`/amc/${contract.amc_of.amc_id}`}>{contract.amc_of.amc_no}</Link>
                {contract.amc_of.sale_contract_id && (
                  <>
                    {' (for sale '}
                    <Link to={`/contracts/${contract.amc_of.sale_contract_id}`}>contract</Link>
                    {')'}
                  </>
                )}
              </>
            )}
          </p>
        </div>
        <div className="row-actions">
          {canActivate && (
            <button
              className="btn"
              disabled={busy || !hasSignedCopy}
              title={hasSignedCopy ? undefined : 'Attach the signed copy first'}
              onClick={activate}
            >
              Activate
            </button>
          )}
          {canManage && CONTRACT_EMAILABLE.includes(contract.status) && !emailing && (
            <button
              className="btn secondary"
              onClick={() => {
                setEmailed(null)
                setFixing(null)
                setEmailing(true)
              }}
            >
              Email contract
            </button>
          )}
          {/* Delivery, linked by route only: the project form reads the customer, contract and sale. */}
          {offerProject && (
            <Link className="btn secondary" to={delivery.startPath}>
              Start the project
            </Link>
          )}
          {delivery.project && (
            <Link className="btn secondary" to={`/projects/${delivery.project.id}`}>
              Open the project
            </Link>
          )}
          {correctable && fixing !== 'correct' && (
            <button className="btn secondary" disabled={busy} onClick={() => openFix('correct')}>Correct contract</button>
          )}
          {cancellable && fixing !== 'cancel' && (
            <button className="btn danger-outline" disabled={busy} onClick={() => openFix('cancel')}>Cancel contract</button>
          )}
          <button className="btn secondary" onClick={() => navigate('/contracts')}>← Back</button>
        </div>
      </div>

      <ErrorBanner error={error || loadError} onRetry={error ? undefined : reload} />
      <JourneyPath subject="contract" id={contract.id} version={contract.version} />
      <OnboardingChecklist orgId={orgId} contract={contract} delivery={delivery} />
      {/* What comes after activation (project, services) is a step of the onboarding checklist above. */}
      {emailed && (
        <div className="alert success" role="status">
          Emailed to {emailed.to.join(', ')}
          {emailed.attachments.length > 0 && ` with ${emailed.attachments.map((f) => f.file_name).join(', ')}`}.
        </div>
      )}
      {fixed && <div className="alert success" role="status">{fixed}</div>}
      {fixing === 'correct' && (
        <CorrectContract
          orgId={orgId}
          contract={contract}
          onSaved={(next) => afterFix(next, 'Contract corrected. The change is on its history below.')}
          onCancel={() => setFixing(null)}
        />
      )}
      {fixing === 'cancel' && (
        <CancelContract
          orgId={orgId}
          contract={contract}
          onCancelled={(next) => afterFix(next, 'Contract cancelled. Its quotation can be onboarded again.')}
          onClose={() => setFixing(null)}
        />
      )}
      {contract.status === 'cancelled' && (
        <div className="alert warn" role="status">
          This contract was cancelled{contract.end_reason ? `: ${contract.end_reason}` : '.'} Nothing on it is billed.
        </div>
      )}
      {emailing && (
        <CustomerEmailForm
          orgId={orgId}
          {...contractEmailProps(orgId, contract)}
          canSeeFiles={hasAccess(me, ACCESS.documents)}
          onSent={(sent) => {
            setContract(sent.contract)
            setEmailed(sent)
            setEmailing(false)
            setTimelineKey((k) => k + 1)
          }}
          onCancel={() => setEmailing(false)}
        />
      )}
      <div className="panel">
        <div className="section-head">
          <h2 style={{ fontSize: 17 }}>Contract summary</h2>
          {canActivate && !hasSignedCopy && canAttach && (
            <button
              type="button"
              className="btn secondary small-btn"
              onClick={() => document.getElementById('contract-files')?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
            >
              Upload signed copy
            </button>
          )}
        </div>
        <div className="details-grid">
          <Detail label="Type">{CONTRACT_TYPES[contract.contract_type] || contract.contract_type}</Detail>
          <Detail label="Value">{formatMoney(contract.total_value)}</Detail>
          <Detail label="Starts">{formatDate(contract.start_date)}</Detail>
          <Detail label="Ends">{contract.end_date && formatDate(contract.end_date)}</Detail>
          <Detail label="Signed">{contract.signed_at && formatDateTime(contract.signed_at)}</Detail>
          <Detail label="Customer’s PO">
            {contract.customer_po_number && (
              <>
                <span className="mono">{contract.customer_po_number}</span>
                {contract.customer_po_date && ` dated ${formatDate(contract.customer_po_date)}`}
              </>
            )}
          </Detail>
        </div>
        {canActivate && !hasSignedCopy && (canAttach ? (
          <div className="alert info" role="status" style={{ margin: '14px 0 0' }}>
            Upload the signed contract below and click <strong>Use as signed copy</strong> to enable activation.
          </div>
        ) : (
          // Without the upload permission the Activate button stays greyed out with no way forward: say why.
          <div className="alert warn" style={{ margin: '14px 0 0' }}>
            It can be activated once the signed copy is uploaded, and you can’t upload files. Ask an administrator to give
            your role “Upload and share documents”, or ask someone who has it to upload the signed contract here.
          </div>
        ))}
      </div>

      {hasAccess(me, ACCESS.documents) && (
        <div id="contract-files" style={{ marginTop: 16 }}>
          <DocumentPanel
            orgId={orgId}
            subjectType={DOCUMENT_SUBJECTS.contract}
            subjectId={contract.id}
            title="Contract files & signed copy"
            subtitle="Attach contract files or upload the signed PDF and click “Use as signed copy” before activating."
            canAttach={canAttach}
            defaultCategory="contract"
            linkRole={signable && !hasSignedCopy ? 'signed_copy' : 'attachment'}
            rowAction={(doc) =>
              doc.id === contract.signed_document_id ? (
                <span className="chip">Signed copy</span>
              ) : (
                canManage &&
                signable && (
                  <button
                    type="button"
                    className="btn secondary small-btn"
                    disabled={busy}
                    onClick={() => save(() => contractsApi.setSignedDocument(orgId, contract, doc.id))}
                  >
                    Use as signed copy
                  </button>
                )
              )
            }
          />
        </div>
      )}

      <div className="panel">
        <div className="section-head">
          <h2 style={{ fontSize: 17 }}>Payment schedule</h2>
          {(hasAccess(me, ACCESS.billingSchedules) || hasAccess(me, ACCESS.manageInvoices)) && contract.status === 'active' && (
            <div className="row-actions" style={{ margin: 0, flexWrap: 'wrap' }}>
              {hasAccess(me, ACCESS.billingSchedules) && (
                <Link className="btn secondary small-btn" to={`/billing-schedules?contract=${contract.id}`}>Billing schedule</Link>
              )}
              {hasAccess(me, ACCESS.manageInvoices) && (
                <Link className="btn secondary small-btn" to={`/invoices/new?customer=${contract.client.id}&contract=${contract.id}`}>
                  Invoice an extra charge
                </Link>
              )}
            </div>
          )}
        </div>
        <table>
          <thead>
            <tr>
              <th>#</th>
              <th>When</th>
              <th>Share</th>
              <th>Due</th>
            </tr>
          </thead>
          <tbody>
            {contract.payment_terms.map((t) => (
              <tr key={t.seq} style={{ cursor: 'default' }}>
                <td>{t.seq}</td>
                <td>
                  <div>{PAYMENT_TRIGGERS[t.trigger_type] || t.trigger_type}</div>
                  {t.milestone_code && <div className="muted small">{t.milestone_code}</div>}
                </td>
                <td>
                  {t.trigger_type === 'recurring' ? feeTermLine(t, formatMoney(t.amount), t.minimum_fee ? formatMoney(t.minimum_fee) : null) : t.percent != null ? `${t.percent}%` : formatMoney(t.amount)}
                  {t.trigger_type === 'recurring' && termDates(t, formatDate) && <div className="muted small">{termDates(t, formatDate)}</div>}
                </td>
                <td className="muted small">{t.due_offset_days} days after invoice</td>
              </tr>
            ))}
          </tbody>
        </table>
        {contract.status === 'pending_signature' && (
          <p className="muted small" style={{ margin: '12px 0 0' }}>Once activated, each term is billed from the contract’s billing schedule as it falls due.</p>
        )}
      </div>

      {isRunningRetainer(contract) && (
        <RetainerChanges
          orgId={orgId}
          contract={contract}
          canManage={canManage}
          onSaved={(next) => {
            setContract(next)
            setTimelineKey((k) => k + 1)
            invalidate(['retainers-screen', orgId])
          }}
        />
      )}

      <ContractAmcsPanel orgId={orgId} contract={contract} onAdded={reload} />

      {hasAccess(me, ACCESS.tasks) && <RecordTasks orgId={orgId} subjectType={SUBJECTS.contract} subjectId={contract.id} />}
      {hasAccess(me, ACCESS.activities) && (
        <ActivityTimeline
          key={timelineKey}
          orgId={orgId}
          subjectType={SUBJECTS.contract}
          subjectId={contract.id}
          historyOf={{ contract_id: contract.id }}
          clientId={contract.client?.id || null}
          recordName={contract.contract_no || ''}
        />
      )}
    </div>
  )
}
