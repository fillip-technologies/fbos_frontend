import { useEffect, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { amcSettingsApi, amcsApi } from '@/features/amc/api.js'
import CoveredItemsTab from '@/features/amc/components/CoveredItemsTab.jsx'
import UsageTab from '@/features/amc/components/UsageTab.jsx'
import {
  AMC_STATUS_LABELS,
  COVERS_LABELS,
  SERVICE_HOUR_LABELS,
} from '@/features/amc/utils.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import CustomFieldsSection from '@/features/custom-fields/components/CustomFieldsSection.jsx'
import useFormFields from '@/features/custom-fields/useFormFields.js'
import { formatMoney } from '@/features/customers/utils.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { supportApi } from '@/features/support/api.js'
import { usersApi } from '@/features/users/api.js'
import { useHoldLive } from '@/shared/api/liveHold.js'
import CustomFieldValues from '@/shared/components/CustomFieldValues.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { DetailSkeleton, PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { invalidate, useLookup, useQuery } from '@/shared/api/useQuery.js'
import { checkFields, toAttributes, toFormValues } from '@/shared/utils/customFields.js'
import { formatDate } from '@/shared/utils/format.js'

const TABS = [
  ['coverage', 'Coverage'],
  ['items', 'Covered items'],
  ['usage', 'Usage'],
  ['tickets', 'Tickets'],
  ['billing', 'Billing'],
  ['history', 'History / renewal'],
]

function Detail({ label, children }) {
  return (
    <div>
      <div className="detail-label">{label}</div>
      <div className="detail-value">{children || <span className="muted">—</span>}</div>
    </div>
  )
}

function CoverageTab({ orgId, amc, customFields }) {
  const { data: settings } = useLookup(
    ['amc-settings', orgId],
    ({ signal }) => amcSettingsApi.get(orgId, { signal }).catch(() => null),
    { enabled: Boolean(orgId) },
  )
  const terms = amc.terms || {}
  const covLabel =
    settings?.coverage_types?.find((c) => c.key === terms.coverage_type)?.label ||
    String(terms.coverage_type || '').replace(/_/g, ' ')
  const entLabels = new Map((settings?.entitlement_kinds || []).map((k) => [k.key, k]))
  const exLabels = new Map((settings?.exclusions || []).map((k) => [k.key, k.label]))

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <div className="panel">
        <div className="section-head">
          <h2 style={{ fontSize: 17 }}>Copied terms (locked from {amc.plan.name} v{amc.plan_version_no})</h2>
        </div>
        <div className="details-grid">
          <Detail label="Coverage type">{covLabel}</Detail>
          <Detail label="Covers">{COVERS_LABELS[terms.covers] || terms.covers}</Detail>
          <Detail label="Term">{terms.term_months} months ({terms.billing_period}, billed in {terms.bill_timing})</Detail>
          <Detail label="Starts">
            {terms.start_rule?.type === 'after_months'
              ? `${terms.start_rule.months} months after sale starts`
              : 'With sale contract'}
          </Detail>
          <Detail label="Service hours">{SERVICE_HOUR_LABELS[terms.service_hours] || terms.service_hours}</Detail>
          <Detail label="Renewal defaults">
            {terms.renewal?.reminder_days ?? 30}d reminder · {terms.renewal?.uplift_percent ?? 0}% uplift ·{' '}
            {terms.renewal?.make_quotation ? 'Auto draft quote' : 'No auto quote'}
          </Detail>
        </div>

        {(terms.service_levels || []).length > 0 && (
          <div style={{ marginTop: 16 }}>
            <div className="subpanel-title" style={{ marginBottom: 6 }}>Service levels</div>
            <table>
              <thead>
                <tr>
                  <th>Priority</th>
                  <th>Response target</th>
                  <th>Resolution target</th>
                  <th>On-site</th>
                </tr>
              </thead>
              <tbody>
                {terms.service_levels.map((sl) => (
                  <tr key={sl.priority} style={{ cursor: 'default' }}>
                    <td>{sl.priority}</td>
                    <td>{sl.response_hours} h</td>
                    <td>{sl.resolution_hours} h</td>
                    <td>{sl.on_site ? 'Yes' : 'Remote only'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {(terms.entitlements || []).length > 0 && (
          <div style={{ marginTop: 16 }}>
            <div className="subpanel-title" style={{ marginBottom: 6 }}>Included entitlements</div>
            <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
              {terms.entitlements.map((e) => {
                const meta = entLabels.get(e.kind)
                const name = meta?.label || e.kind.replace(/_/g, ' ')
                const qty = e.quantity == null ? 'Unlimited' : `${e.quantity}${meta?.unit ? ` ${meta.unit}` : ''}`
                return (
                  <li key={e.kind}>
                    <strong>{name}</strong>: {qty} per {e.per}
                    {e.overage_price ? ` · extra at ${formatMoney(e.overage_price)}` : ''}
                  </li>
                )
              })}
            </ul>
          </div>
        )}

        {((terms.exclusions || []).length > 0 || (terms.extra_exclusions || []).length > 0) && (
          <div style={{ marginTop: 16 }}>
            <div className="subpanel-title" style={{ marginBottom: 6 }}>Exclusions</div>
            <ul className="small" style={{ margin: 0, paddingLeft: 18 }}>
              {(terms.exclusions || []).map((key) => (
                <li key={key}>{exLabels.get(key) || key.replace(/_/g, ' ')}</li>
              ))}
              {(terms.extra_exclusions || []).map((text, idx) => (
                <li key={`extra-${idx}`}>{text}</li>
              ))}
            </ul>
          </div>
        )}

        {terms.notes && (
          <div style={{ marginTop: 14 }}>
            <div className="detail-label">Notes</div>
            <div className="small">{terms.notes}</div>
          </div>
        )}
      </div>

      {customFields.length > 0 && (
        <div className="panel">
          <div className="section-head"><h2 style={{ fontSize: 17 }}>Additional details</h2></div>
          <CustomFieldValues fields={customFields} attributes={amc.attributes || {}} />
        </div>
      )}
    </div>
  )
}

function TicketsTab({ orgId, amc }) {
  const { user } = useAuth()
  const canRead = hasAccess(user, ACCESS.support)
  const { data, error, loading, reload } = useLookup(
    ['amc-tickets', orgId, amc.id],
    ({ signal }) => supportApi.list(orgId, { amc_id: amc.id, limit: 100 }, { signal }),
    { enabled: Boolean(orgId && canRead) },
  )

  if (!canRead) return <div className="panel muted small">You do not have permission to view support tickets.</div>
  if (loading && !data) return <PanelSkeleton lines={4} />

  const rows = data?.data || []
  return (
    <div className="panel">
      <div className="section-head">
        <h2 style={{ fontSize: 17 }}>Support tickets on this AMC</h2>
        <Link className="btn secondary small" to={`/support?customer=${amc.client.id}&amc=${amc.id}`}>
          Open support desk
        </Link>
      </div>
      <ErrorBanner error={error} onRetry={reload} />
      {rows.length === 0 ? (
        <p className="muted small" style={{ margin: 0 }}>No support tickets linked to this AMC yet.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Ticket</th>
              <th>Subject</th>
              <th>Priority</th>
              <th>SLA</th>
              <th>Coverage</th>
              <th>Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => (
              <tr key={t.id} style={{ cursor: 'default' }}>
                <td className="mono"><Link to={`/support?ticket=${t.id}`}>{t.ticket_no}</Link></td>
                <td>{t.subject}</td>
                <td>{t.priority}</td>
                <td><StatusBadge status={t.sla_status} /></td>
                <td className="small">
                  {t.amc?.covered ? (t.amc.over_limit ? 'Over limit' : 'Covered') : 'Not covered'}
                </td>
                <td><StatusBadge status={t.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  )
}

function HistoryTab({ orgId, amc, onRenewed }) {
  const { user } = useAuth()
  const canManage = hasAccess(user, ACCESS.manageAmcs)
  const canRenew = canManage && ['active', 'expiring', 'expired'].includes(amc.status) && !amc.renewed_by_amc_id
  const [renewing, setRenewing] = useState(false)
  const [error, setError] = useState(null)

  async function renew() {
    if (!window.confirm('Renew this AMC into a new term now? Covered items will carry forward into a draft AMC awaiting signature.')) return
    setRenewing(true)
    setError(null)
    try {
      const next = await amcsApi.renew(orgId, amc.id, {})
      invalidate(['amc', orgId, amc.id])
      invalidate(['amcs', orgId])
      onRenewed(next)
    } catch (err) {
      setError(err)
      setRenewing(false)
    }
  }

  return (
    <div className="panel">
      <div className="section-head">
        <h2 style={{ fontSize: 17 }}>History & renewal</h2>
        {canRenew && (
          <button type="button" className="btn small" disabled={renewing} onClick={renew}>
            {renewing ? 'Renewing…' : 'Renew AMC'}
          </button>
        )}
      </div>
      <ErrorBanner error={error} />
      <div className="details-grid">
        <Detail label="Previous AMC">
          {amc.previous_amc_id && <Link to={`/amc/${amc.previous_amc_id}`}>Open previous term</Link>}
        </Detail>
        <Detail label="Renewed by AMC">
          {amc.renewed_by_amc_id && <Link to={`/amc/${amc.renewed_by_amc_id}`}>Open next term</Link>}
        </Detail>
        <Detail label="Renewal quotation">
          {amc.renewal_quotation_id && (
            <Link to={`/quotations/${amc.renewal_quotation_id}`}>
              {amc.renewal_quotation_no || 'Open draft quotation'}
            </Link>
          )}
        </Detail>
      </div>
    </div>
  )
}

export default function AmcDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const [params, setParams] = useSearchParams()
  const tab = TABS.some(([k]) => k === params.get('tab')) ? params.get('tab') : 'coverage'
  const canManage = hasAccess(user, ACCESS.manageAmcs)
  const canReadUsers = hasAccess(user, ACCESS.users)

  const { data: amc, error, loading, reload } = useQuery(
    ['amc', orgId, id],
    ({ signal }) => amcsApi.get(orgId, id, { signal }),
    { enabled: Boolean(orgId) },
  )
  const { data: users } = useLookup(
    ['users', orgId, 'amc-owners'],
    ({ signal }) => usersApi.list(orgId, { limit: 100, status: 'active' }, { signal }).then((r) => r.data || []).catch(() => []),
    { enabled: Boolean(orgId && canReadUsers) },
  )

  const [editing, setEditing] = useState(false)
  const [editForm, setEditForm] = useState({ owner_user_id: '', start_date: '', price: '' })
  useHoldLive(editing)
  const [customValues, setCustomValues] = useState({})
  const [fieldProblems, setFieldProblems] = useState({})
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState(null)

  const customFields = useFormFields(orgId, 'revenue.amc', { values: customValues })

  useEffect(() => {
    if (!amc) return
    setEditForm({
      owner_user_id: amc.owner_user_id || '',
      start_date: amc.start_date || '',
      price: String(Number(amc.price?.amount ?? 0)),
    })
    setCustomValues(toFormValues(customFields, amc.attributes || {}))
  }, [amc, customFields.length])

  if (loading && !amc) return <DetailSkeleton />
  if (!amc) {
    return (
      <div>
        <ErrorBanner error={error} onRetry={reload} />
        <Link className="btn secondary" to="/amc">← Back to AMCs</Link>
      </div>
    )
  }

  const ownerName = (users ?? []).find((u) => u.id === amc.owner_user_id)?.name || (amc.owner_user_id ? amc.owner_user_id.slice(0, 8) : null)

  async function saveEdit(e) {
    e.preventDefault()
    const cfProblems = checkFields(customFields, customValues)
    setFieldProblems(cfProblems)
    if (Object.keys(cfProblems).length > 0) return

    setSaving(true)
    setSaveError(null)
    try {
      const body = {}
      if (editForm.owner_user_id !== (amc.owner_user_id || '')) {
        body.owner_user_id = editForm.owner_user_id || null
      }
      if (editForm.start_date && editForm.start_date !== amc.start_date) {
        body.start_date = editForm.start_date
      }
      const nextPrice = Number(editForm.price)
      if (!Number.isNaN(nextPrice) && nextPrice !== Number(amc.price?.amount ?? 0)) {
        body.price = { amount: nextPrice, currency: amc.currency || 'INR' }
      }
      const attrs = toAttributes(customFields, customValues)
      if (customFields.length > 0) body.attributes = attrs

      await amcsApi.update(orgId, amc.id, amc.version, body)
      invalidate(['amc', orgId, id])
      invalidate(['amcs', orgId])
      setEditing(false)
      reload()
    } catch (err) {
      setSaveError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <div className="muted small"><Link to="/amc">AMCs</Link> / <span className="mono">{amc.amc_no}</span></div>
          <h1 style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
            <span className="mono">{amc.amc_no}</span>
            <StatusBadge status={amc.status} label={AMC_STATUS_LABELS[amc.status]} />
            {amc.usage_warning && <span className="badge expiring">Usage near / over limit</span>}
          </h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            <Link to={`/customers/${amc.client.id}`}>{amc.client.name}</Link>
            {' · '}
            <Link to={`/amc/plans/${amc.plan.id}`}>{amc.plan.name} (v{amc.plan_version_no})</Link>
            {' · '}
            {formatDate(amc.start_date)} – {formatDate(amc.end_date)}
            {' · '}
            <strong>{formatMoney(amc.price)}</strong>
          </p>
        </div>
        <div className="row-actions">
          {canManage && !editing && (
            <button type="button" className="btn secondary" onClick={() => setEditing(true)}>
              Edit
            </button>
          )}
          <Link className="btn secondary" to="/amc">← Back</Link>
        </div>
      </div>

      <ErrorBanner error={error} onRetry={reload} />

      {amc.status === 'expiring' && (
        <div className="alert warn" role="status" style={{ marginBottom: 14 }}>
          This AMC ends on <strong>{formatDate(amc.end_date)}</strong>.{' '}
          {amc.renewal_quotation_id ? (
            <>
              A renewal quotation is ready:{' '}
              <Link to={`/quotations/${amc.renewal_quotation_id}`}>
                <strong>{amc.renewal_quotation_no || 'Open renewal quotation'}</strong>
              </Link>.
            </>
          ) : (
            <Link to="?tab=history" onClick={(e) => { e.preventDefault(); setParams({ tab: 'history' }, { replace: true }) }}>
              Go to History / renewal to renew
            </Link>
          )}
        </div>
      )}

      <div className="panel" style={{ marginBottom: 16 }}>
        <div className="details-grid">
          <Detail label="AMC contract">
            <Link className="mono" to={`/contracts/${amc.amc_contract_id}`}>{amc.amc_contract_no}</Link>
          </Detail>
          <Detail label="Sale contract">
            {amc.sale_contract_id && (
              <Link className="mono" to={`/contracts/${amc.sale_contract_id}`}>{amc.sale_contract_no || 'Open sale contract'}</Link>
            )}
          </Detail>
          <Detail label="Owner">{ownerName}</Detail>
          <Detail label="Covered items">{amc.covered_items}</Detail>
        </div>

        {editing && (
          <form onSubmit={saveEdit} className="subpanel" style={{ marginTop: 14 }}>
            <div className="subpanel-head">
              <div className="subpanel-title">Edit AMC</div>
              <button type="button" className="link-btn small" onClick={() => setEditing(false)}>Cancel</button>
            </div>
            <ErrorBanner error={saveError} />
            <div className="grid-3">
              <div className="field">
                <label htmlFor="amc-owner">Owner</label>
                {canReadUsers ? (
                  <select
                    id="amc-owner"
                    value={editForm.owner_user_id}
                    onChange={(e) => setEditForm((f) => ({ ...f, owner_user_id: e.target.value }))}
                  >
                    <option value="">Unassigned</option>
                    {(users ?? []).map((u) => (
                      <option key={u.id} value={u.id}>{u.name}</option>
                    ))}
                  </select>
                ) : (
                  <input id="amc-owner" disabled value={ownerName || 'No user directory access'} />
                )}
              </div>
              <div className="field">
                <label htmlFor="amc-start">Start date (before invoicing)</label>
                <input
                  id="amc-start"
                  type="date"
                  value={editForm.start_date}
                  onChange={(e) => setEditForm((f) => ({ ...f, start_date: e.target.value }))}
                />
              </div>
              <div className="field">
                <label htmlFor="amc-price">Price ({amc.currency}, before invoicing)</label>
                <input
                  id="amc-price"
                  type="number"
                  min="0"
                  step="0.01"
                  value={editForm.price}
                  onChange={(e) => setEditForm((f) => ({ ...f, price: e.target.value }))}
                />
              </div>
            </div>
            <div style={{ marginTop: 12 }}>
              <CustomFieldsSection
                formCode="revenue.amc"
                fields={customFields}
                values={customValues}
                onChange={setCustomValues}
                errors={fieldProblems}
                idPrefix="amc_cf"
              />
            </div>
            <div className="row-actions" style={{ marginTop: 12 }}>
              <button type="submit" className="btn small" disabled={saving}>{saving ? 'Saving…' : 'Save changes'}</button>
            </div>
          </form>
        )}
      </div>

      <div className="version-tabs" role="tablist">
        {TABS.map(([k, label]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            className={`version-tab${tab === k ? ' active' : ''}`}
            onClick={() => setParams(k === 'coverage' ? {} : { tab: k }, { replace: true })}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'coverage' && <CoverageTab orgId={orgId} amc={amc} customFields={customFields} />}
      {tab === 'items' && <CoveredItemsTab orgId={orgId} amc={amc} onChanged={reload} />}
      {tab === 'usage' && <UsageTab orgId={orgId} amc={amc} onChanged={reload} />}
      {tab === 'tickets' && <TicketsTab orgId={orgId} amc={amc} />}
      {tab === 'billing' && (
        <div className="panel">
          <div className="section-head"><h2 style={{ fontSize: 17 }}>Billing schedule</h2></div>
          <p className="muted small">
            Invoices and extra-use charges for this AMC are raised from its AMC contract billing schedule.
          </p>
          <div className="row-actions">
            <Link className="btn secondary" to={`/billing-schedules?contract=${amc.amc_contract_id}`}>
              Open billing schedule
            </Link>
            <Link className="btn secondary" to={`/contracts/${amc.amc_contract_id}`}>
              Open AMC contract ({amc.amc_contract_no})
            </Link>
          </div>
        </div>
      )}
      {tab === 'history' && (
        <HistoryTab
          orgId={orgId}
          amc={amc}
          onRenewed={(next) => navigate(`/amc/${next.id}`)}
        />
      )}
    </div>
  )
}
