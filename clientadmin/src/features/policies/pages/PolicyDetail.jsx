import { useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { documentsApi } from '@/features/documents/api.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { policiesApi, policyLookups } from '@/features/policies/api.js'
import PolicyFormDialog from '@/features/policies/components/PolicyFormDialog.jsx'
import PolicyLinksDialog from '@/features/policies/components/PolicyLinksDialog.jsx'
import {
  canAcknowledgePolicy,
  canEditPolicyMetadata,
  canPublishPolicy,
  canSeePolicyHistory,
  isReviewOverdue,
  splitAcknowledgementStatus,
} from '@/features/policies/policies.js'
import '@/features/policies/policies.css'
import { invalidate, useLookup, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { DetailSkeleton, TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import SimpleText from '@/shared/text/simpleText.js'
import { todayIso } from '@/shared/utils/dates.js'
import { formatDate, formatDateTime } from '@/shared/utils/format.js'

function MetaItem({ label, children }) {
  return (
    <div>
      <div className="detail-label">{label}</div>
      <div className="detail-value">{children || <span className="muted">—</span>}</div>
    </div>
  )
}

export default function PolicyDetail() {
  const { id } = useParams()
  const [params, setParams] = useSearchParams()
  const { user } = useAuth()
  const { orgId } = useActiveOrg()

  const [dialog, setDialog] = useState(null) // 'edit' | 'new-version' | 'links' | null
  const [actionError, setActionError] = useState(null)
  const [busy, setBusy] = useState(false)
  const [downloadingDoc, setDownloadingDoc] = useState(false)
  const [previewVersionNo, setPreviewVersionNo] = useState(null)

  const detail = useQuery(
    ['policy-detail', orgId, id],
    ({ signal }) => policiesApi.get(orgId, id, { signal }),
    { enabled: Boolean(orgId && id) },
  )
  const policy = detail.data

  const showManagerTabs = Boolean(policy) && canSeePolicyHistory(policy, user)
  const requestedTab = params.get('tab')
  const tab = showManagerTabs && ['versions', 'sign-off'].includes(requestedTab) ? requestedTab : 'read'
  const setTab = (next) => setParams(next === 'read' ? {} : { tab: next }, { replace: true })

  const canReadUnits = hasAccess(user, ACCESS.orgUnits)
  const canReadUsers = hasAccess(user, ACCESS.users)
  const canReadDocs = hasAccess(user, ACCESS.documents)

  const unitsQuery = useLookup(['org-units', orgId], ({ signal }) => policyLookups.units(orgId, { signal }), {
    enabled: Boolean(orgId && canReadUnits),
  })
  const usersQuery = useLookup(['users-active', orgId], ({ signal }) => policyLookups.users(orgId, { signal }), {
    enabled: Boolean(orgId && canReadUsers),
  })
  const docQuery = useQuery(
    ['document', orgId, policy?.document_id],
    ({ signal }) => documentsApi.get(orgId, policy.document_id, { signal }),
    { enabled: Boolean(orgId && policy?.document_id && canReadDocs) },
  )

  const forMeQuery = useQuery(
    ['policies', orgId, 'for-me'],
    ({ signal }) => policiesApi.list(orgId, { for_me: 'true', limit: 100 }, { signal }),
    {
      enabled: Boolean(
        orgId &&
          policy &&
          policy.status === 'active' &&
          policy.acknowledgement_required &&
          !policy.acknowledged_by_me &&
          (policy.audience_unit_ids?.length ?? 0) > 0,
      ),
    },
  )

  const signOffQuery = useQuery(
    ['policy-ack-status', orgId, id],
    ({ signal }) => policiesApi.acknowledgementStatus(orgId, id, { signal }),
    { enabled: Boolean(orgId && id && showManagerTabs && tab === 'sign-off') },
  )

  const unitById = useMemo(
    () => Object.fromEntries((unitsQuery.data ?? []).map((u) => [u.id, u])),
    [unitsQuery.data],
  )
  const userById = useMemo(
    () => Object.fromEntries((usersQuery.data ?? []).map((u) => [u.id, u])),
    [usersQuery.data],
  )

  if (detail.loading && !policy) return <DetailSkeleton />
  if (!policy) {
    return (
      <div>
        <ErrorBanner error={detail.error} onRetry={detail.reload} />
        <Link className="btn secondary" to="/policies">← Back to policies & SOPs</Link>
      </div>
    )
  }

  const today = todayIso()
  const overdue = isReviewOverdue(policy, today)
  const canEdit = canEditPolicyMetadata(policy, user)
  const canPublish = canPublishPolicy(policy, user)
  const inForMe =
    policy.acknowledgement_required && (policy.audience_unit_ids?.length ?? 0) > 0 && forMeQuery.data
      ? (forMeQuery.data.data ?? []).some((p) => p.id === policy.id)
      : null
  const showAckButton = canAcknowledgePolicy(policy, user, { inForMe, unitById })

  const ownerLabel =
    policy.owner_user_id === user?.id
      ? `${user.name || 'You'} (you)`
      : userById[policy.owner_user_id]?.name || 'Assigned owner'

  const audienceNames = (policy.audience_unit_ids ?? []).map((uid) => unitById[uid]?.name || 'Team / unit')
  const audienceLabel = audienceNames.length === 0 ? 'Everyone in the company' : audienceNames.join(', ')

  const signOff = signOffQuery.data ? splitAcknowledgementStatus(signOffQuery.data) : null
  const inspectedVersion =
    previewVersionNo != null
      ? (policy.versions ?? []).find((v) => v.version_no === previewVersionNo)
      : null

  async function runAction(fn) {
    setBusy(true)
    setActionError(null)
    try {
      const updated = await fn()
      // Acknowledging answers the acknowledgement, not the policy: only a policy replaces the page's data.
      if (updated?.id && updated.code) detail.setData(updated)
      invalidate(['policies', orgId])
      invalidate(['policy-detail', orgId, id])
      invalidate(['policy-ack-status', orgId, id])
    } catch (err) {
      setActionError(err)
    } finally {
      setBusy(false)
    }
  }

  async function openDocument() {
    if (!policy.document_id) return
    setDownloadingDoc(true)
    setActionError(null)
    try {
      const doc = docQuery.data ?? (await documentsApi.get(orgId, policy.document_id))
      const versionNo = doc?.current_version?.version_no ?? 1
      const link = await documentsApi.downloadUrl(orgId, policy.document_id, versionNo)
      window.open(link.url, '_blank', 'noopener')
    } catch (err) {
      setActionError(err)
    } finally {
      setDownloadingDoc(false)
    }
  }

  return (
    <div className="sop-reading-shell">
      <div className="page-head">
        <div>
          <div className="small muted" style={{ marginBottom: 4 }}>
            <Link to="/policies">← Policies & SOPs</Link>
          </div>
          <h1>
            {policy.title}{' '}
            <StatusBadge
              status={policy.status === 'active' ? 'active' : policy.status === 'retired' ? 'inactive' : 'draft'}
              label={policy.status}
            />{' '}
            <span className="badge">{String(policy.kind || 'policy').toUpperCase()}</span>{' '}
            <span className="badge mono">v{policy.version_no}</span>
          </h1>
          <div className="muted small mono" style={{ marginTop: 4 }}>
            {policy.code}
            {policy.category ? ` · ${policy.category}` : ''}
            {overdue ? ' · Review overdue' : ''}
          </div>
        </div>

        <div className="row-actions">
          {canEdit && (
            <>
              <button type="button" className="btn secondary" onClick={() => setDialog('edit')}>
                Edit
              </button>
              <button type="button" className="btn secondary" onClick={() => setDialog('new-version')}>
                New version
              </button>
              <button type="button" className="btn secondary" onClick={() => setDialog('links')}>
                Link to work
              </button>
            </>
          )}
          {canPublish && (
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => runAction(() => policiesApi.publish(orgId, policy.id))}
            >
              Publish draft
            </button>
          )}
          {canEdit && policy.status === 'active' && (
            <button
              type="button"
              className="btn secondary"
              disabled={busy}
              onClick={() => runAction(() => policiesApi.retire(orgId, policy.id))}
            >
              Retire
            </button>
          )}
        </div>
      </div>

      <ErrorBanner error={actionError || detail.error} onRetry={detail.reload} />

      {showManagerTabs && (
        <div className="version-tabs" role="tablist" aria-label="Policy sections">
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'read'}
            className={`version-tab${tab === 'read' ? ' active' : ''}`}
            onClick={() => setTab('read')}
          >
            Read
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'versions'}
            className={`version-tab${tab === 'versions' ? ' active' : ''}`}
            onClick={() => setTab('versions')}
          >
            Versions ({(policy.versions ?? []).length})
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={tab === 'sign-off'}
            className={`version-tab${tab === 'sign-off' ? ' active' : ''}`}
            onClick={() => setTab('sign-off')}
          >
            Sign-off ({policy.acknowledgement_count})
          </button>
        </div>
      )}

      {tab === 'read' && (
        <>
          <div className="panel">
            <div className="sop-meta-bar">
              <MetaItem label="Code"><span className="mono">{policy.code}</span></MetaItem>
              <MetaItem label="Live version"><span className="mono">v{policy.version_no}</span></MetaItem>
              <MetaItem label="Effective from">{formatDate(policy.effective_from)}</MetaItem>
              <MetaItem label="Next review">
                <span className={overdue ? 'overdue' : undefined}>
                  {formatDate(policy.review_by)}
                  {overdue ? ' (overdue)' : ''}
                </span>
              </MetaItem>
              <MetaItem label="Owner">
                {ownerLabel}
                {policy.owner_unit_id && unitById[policy.owner_unit_id]
                  ? ` · ${unitById[policy.owner_unit_id].name}`
                  : ''}
              </MetaItem>
              <MetaItem label="Audience">{audienceLabel}</MetaItem>
              <MetaItem label="Sign-off">{policy.acknowledgement_required ? 'Required' : 'Optional'}</MetaItem>
            </div>
          </div>

          <div className="panel">
            <div className="sop-doc-body">
              {policy.summary && <p className="sop-summary">{policy.summary}</p>}

              {(policy.steps?.length ?? 0) > 0 && (
                <div style={{ marginBottom: policy.content ? 20 : 0 }}>
                  <h2 style={{ marginTop: 0 }}>Procedure steps</h2>
                  <ol className="sop-steps">
                    {policy.steps.map((step, idx) => (
                      <li key={`step-${step.no ?? idx}`} className="sop-step">
                        <span className="sop-step-no">{step.no ?? idx + 1}</span>
                        <div>
                          <div className="sop-step-head">
                            <span className="sop-step-title">{step.title}</span>
                            {step.role && <span className="sop-step-role">{step.role}</span>}
                          </div>
                          {step.detail && <p className="sop-step-detail">{step.detail}</p>}
                        </div>
                      </li>
                    ))}
                  </ol>
                </div>
              )}

              {policy.content ? (
                <SimpleText text={policy.content} />
              ) : (policy.steps?.length ?? 0) === 0 ? (
                <p className="muted small" style={{ margin: 0 }}>No procedure steps or guidance text recorded for this version.</p>
              ) : null}
            </div>
          </div>

          {policy.document_id && (
            <div className="panel" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <div>
                <div className="detail-label">Attached document</div>
                <div className="detail-value">
                  {docQuery.data?.title || docQuery.data?.current_version?.file_name || 'Reference file attached'}
                </div>
              </div>
              {canReadDocs ? (
                <button
                  type="button"
                  className="btn secondary"
                  disabled={downloadingDoc}
                  aria-busy={downloadingDoc}
                  onClick={openDocument}
                >
                  {downloadingDoc ? 'Opening…' : 'Open file'}
                </button>
              ) : (
                <span className="muted small">Requires document access to download</span>
              )}
            </div>
          )}

          {((policy.links?.length ?? 0) > 0 || canEdit) && (
            <div className="panel">
              <div className="section-head" style={{ marginBottom: 8 }}>
                <h2 style={{ margin: 0 }}>Applies to</h2>
                {canEdit && (
                  <button type="button" className="btn secondary small-btn" onClick={() => setDialog('links')}>
                    Manage links
                  </button>
                )}
              </div>
              {(policy.links?.length ?? 0) === 0 ? (
                <p className="muted small" style={{ margin: 0 }}>Not linked to any task types or workflows yet.</p>
              ) : (
                <div className="chips">
                  {policy.links.map((link) => (
                    <span key={link.id} className="chip">
                      <span className="muted" style={{ marginRight: 6 }}>
                        {link.target_type === 'task_type' ? 'Task type:' : 'Workflow:'}
                      </span>
                      {link.label}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {policy.status === 'active' && (policy.acknowledged_by_me || showAckButton) && (
            <div className={`sop-ack-bar ${policy.acknowledged_by_me ? 'is-done' : 'is-pending'}`}>
              <div>
                {policy.acknowledged_by_me ? (
                  <>
                    <strong>Acknowledged</strong>
                    <div className="muted small">You confirmed you read and understood v{policy.version_no}.</div>
                  </>
                ) : (
                  <>
                    <strong>Confirm you have read this version</strong>
                    <div className="muted small">Sign off on {policy.code} v{policy.version_no}.</div>
                  </>
                )}
              </div>
              {showAckButton && (
                <button
                  type="button"
                  className="btn"
                  disabled={busy}
                  aria-busy={busy}
                  onClick={() => runAction(() => policiesApi.acknowledge(orgId, policy.id))}
                >
                  I have read and understood this
                </button>
              )}
            </div>
          )}
        </>
      )}

      {tab === 'versions' && showManagerTabs && (
        <div className="sop-reading-shell">
          <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
            <table>
              <thead>
                <tr>
                  <th>Version</th>
                  <th>Status</th>
                  <th>Effective from</th>
                  <th>Review by</th>
                  <th>Published</th>
                  <th>Published by</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {(policy.versions ?? []).length === 0 ? (
                  <tr><td colSpan={7} className="center-note">No version records found.</td></tr>
                ) : (
                  (policy.versions ?? []).map((v) => (
                    <tr key={v.id}>
                      <td className="mono">v{v.version_no}</td>
                      <td>
                        <StatusBadge
                          status={v.status === 'published' ? 'active' : v.status === 'superseded' ? 'inactive' : 'draft'}
                          label={v.status}
                        />
                      </td>
                      <td className="small muted">{formatDate(v.effective_from)}</td>
                      <td className="small muted">{formatDate(v.review_by)}</td>
                      <td className="small muted">{formatDateTime(v.published_at)}</td>
                      <td className="small muted">
                        {v.published_by ? userById[v.published_by]?.name || 'User' : '—'}
                      </td>
                      <td>
                        <button
                          type="button"
                          className="btn secondary small-btn"
                          onClick={() => setPreviewVersionNo(previewVersionNo === v.version_no ? null : v.version_no)}
                        >
                          {previewVersionNo === v.version_no ? 'Hide' : 'Inspect'}
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          {inspectedVersion && (
            <div className="panel">
              <div className="section-head" style={{ marginBottom: 8 }}>
                <h2 style={{ margin: 0 }}>Version v{inspectedVersion.version_no} ({inspectedVersion.status})</h2>
                <button type="button" className="btn secondary small-btn" onClick={() => setPreviewVersionNo(null)}>
                  Close
                </button>
              </div>
              {inspectedVersion.summary && <p className="sop-summary">{inspectedVersion.summary}</p>}
              {(inspectedVersion.steps?.length ?? 0) > 0 && (
                <ol className="sop-steps" style={{ marginBottom: 16 }}>
                  {inspectedVersion.steps.map((step, idx) => (
                    <li key={`pv-${idx}`} className="sop-step">
                      <span className="sop-step-no">{step.no ?? idx + 1}</span>
                      <div>
                        <div className="sop-step-head">
                          <span className="sop-step-title">{step.title}</span>
                          {step.role && <span className="sop-step-role">{step.role}</span>}
                        </div>
                        {step.detail && <p className="sop-step-detail">{step.detail}</p>}
                      </div>
                    </li>
                  ))}
                </ol>
              )}
              {inspectedVersion.content ? (
                <SimpleText text={inspectedVersion.content} />
              ) : (
                <p className="muted small" style={{ margin: 0 }}>No text in this version.</p>
              )}
            </div>
          )}
        </div>
      )}

      {tab === 'sign-off' && showManagerTabs && (
        <div className="sop-reading-shell">
          <ErrorBanner error={signOffQuery.error} onRetry={signOffQuery.reload} />

          {signOff && !signOff.complete && (
            <div className="alert warn">
              This audience has more people than one lookup carries, so the list below may not include everyone.
            </div>
          )}

          {signOff && (
            <div className="cards">
              <div className="panel">
                <div className="stat-label">Audience (v{signOff.versionNo})</div>
                <div className="stat-value">{signOff.audienceSize}</div>
              </div>
              <div className="panel">
                <div className="stat-label">Acknowledged</div>
                <div className="stat-value">{signOff.acknowledgedCount}</div>
              </div>
              <div className="panel">
                <div className="stat-label">Pending</div>
                <div className="stat-value">{signOff.pendingAllCount}</div>
              </div>
            </div>
          )}

          <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
            <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--line)' }}>
              <strong>Acknowledged ({signOff?.acknowledgedCount ?? 0})</strong>
            </div>
            <table>
              <thead>
                <tr>
                  <th>Person</th>
                  <th>Acknowledged at</th>
                </tr>
              </thead>
              <tbody>
                {signOffQuery.loading ? (
                  <TableSkeleton cols={2} rows={3} />
                ) : (signOff?.acknowledged.length ?? 0) === 0 ? (
                  <tr><td colSpan={2} className="center-note">Nobody has acknowledged this version yet.</td></tr>
                ) : (
                  signOff.acknowledged.map((row) => (
                    <tr key={row.user_id}>
                      <td>{row.name || 'Former or external user'}</td>
                      <td className="small muted">{formatDateTime(row.acknowledged_at)}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>

          <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
            <div style={{ padding: '12px 16px', borderBottom: '1px solid var(--line)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <strong>Pending ({signOff?.pendingAllCount ?? 0})</strong>
              {signOff?.pendingTruncated && (
                <span className="muted small">
                  Showing the first 200 of {signOff.pendingAllCount} pending people.
                </span>
              )}
            </div>
            <table>
              <thead>
                <tr>
                  <th>Person</th>
                  <th>Unit</th>
                </tr>
              </thead>
              <tbody>
                {signOffQuery.loading ? (
                  <TableSkeleton cols={2} rows={3} />
                ) : (signOff?.pendingShown.length ?? 0) === 0 ? (
                  <tr><td colSpan={2} className="center-note">Everyone in the audience has acknowledged this version.</td></tr>
                ) : (
                  signOff.pendingShown.map((row) => (
                    <tr key={row.user_id}>
                      <td>{row.name}</td>
                      <td className="small muted">{row.unit_id ? unitById[row.unit_id]?.name || 'Assigned unit' : '—'}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {(dialog === 'edit' || dialog === 'new-version') && (
        <PolicyFormDialog
          orgId={orgId}
          mode={dialog}
          policyId={policy.id}
          initialPolicy={policy}
          onClose={() => setDialog(null)}
          onSaved={(saved) => {
            setDialog(null)
            if (saved?.id) detail.setData(saved)
            invalidate(['policies', orgId])
            invalidate(['policy-detail', orgId, id])
            invalidate(['policy-ack-status', orgId, id])
          }}
        />
      )}

      {dialog === 'links' && (
        <PolicyLinksDialog
          orgId={orgId}
          policy={policy}
          onClose={() => setDialog(null)}
          onSaved={(saved) => {
            setDialog(null)
            if (saved?.id) detail.setData(saved)
            invalidate(['policies', orgId])
            invalidate(['policy-detail', orgId, id])
          }}
        />
      )}
    </div>
  )
}
