import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { amcSettingsApi, amcsApi } from '@/features/amc/api.js'
import {
  PREVENTIVE_VISITS_CAP,
  amcPlanIdSet,
  pickVisitEntitlementKind,
  summarizeVisitsPage,
} from '@/features/amc/utils.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { formatMoney } from '@/features/customers/utils.js'
import { maintenanceApi } from '@/features/inventory/api.js'
import { inventoryPageOn } from '@/features/inventory/flags.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import { invalidate, useLookup } from '@/shared/api/useQuery.js'
import { todayIso } from '@/shared/utils/dates.js'
import { formatDate } from '@/shared/utils/format.js'

export default function UsageTab({ orgId, amc, onChanged }) {
  const { user } = useAuth()
  const canManage = hasAccess(user, ACCESS.manageAmcs)
  const canReadVisits =
    inventoryPageOn('service') &&
    hasAccess(user, ACCESS.deviceIssues) &&
    hasAccess(user, ACCESS.maintenancePlans)

  const { data: usage, error, loading, reload } = useLookup(
    ['amc-usage', orgId, amc.id],
    ({ signal }) => amcsApi.usage(orgId, amc.id, { signal }),
    { enabled: Boolean(orgId) },
  )
  const { data: settings } = useLookup(
    ['amc-settings', orgId],
    ({ signal }) => amcSettingsApi.get(orgId, { signal }).catch(() => null),
    { enabled: Boolean(orgId) },
  )
  const { data: maintPlans } = useLookup(
    ['amc-maint-plans', orgId],
    ({ signal }) => maintenanceApi.plans(orgId, {}, { signal }).catch(() => []),
    { enabled: Boolean(orgId && canReadVisits) },
  )
  const amcPlanIds = useMemo(
    () => amcPlanIdSet(maintPlans, amc.amc_contract_id),
    [maintPlans, amc.amc_contract_id],
  )
  const { data: visitsPage } = useLookup(
    ['amc-preventive-visits', orgId],
    ({ signal }) =>
      maintenanceApi
        .visits(orgId, { status: 'completed', visit_type: 'preventive', limit: PREVENTIVE_VISITS_CAP }, { signal })
        .catch(() => ({ data: [], page: null })),
    { enabled: Boolean(orgId && canReadVisits && amcPlanIds.size > 0) },
  )

  const entitlements = usage?.entitlements || []
  const entries = usage?.entries || []
  const entitlementOptions = useMemo(() => {
    if (entitlements.length > 0) return entitlements.map((e) => ({ kind: e.kind, label: e.label }))
    return (settings?.entitlement_kinds || []).filter((k) => k.active).map((k) => ({ kind: k.key, label: k.label }))
  }, [entitlements, settings])

  const { pendingVisits, hasMore: visitsTruncated } = useMemo(
    () => summarizeVisitsPage(visitsPage, amcPlanIds, entries),
    [visitsPage, amcPlanIds, entries],
  )
  const visitKind = pickVisitEntitlementKind(amc.terms, settings?.entitlement_kinds)

  const [recording, setRecording] = useState(false)
  const [form, setForm] = useState({ kind: '', quantity: '1', used_on: todayIso(), note: '' })
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState(null)

  async function submitUse(e) {
    e.preventDefault()
    setBusy(true)
    setActionError(null)
    try {
      await amcsApi.recordUsage(orgId, amc.id, {
        kind: form.kind || entitlementOptions[0]?.kind,
        quantity: Number(form.quantity),
        used_on: form.used_on || todayIso(),
        note: form.note.trim() || null,
      })
      setForm({ kind: '', quantity: '1', used_on: todayIso(), note: '' })
      setRecording(false)
      invalidate(['amc-usage', orgId, amc.id])
      reload()
      onChanged()
    } catch (err) {
      setActionError(err)
    } finally {
      setBusy(false)
    }
  }

  async function countVisit(visit) {
    setBusy(true)
    setActionError(null)
    try {
      const dayStr = (visit.check_out_at || visit.scheduled_at || todayIso()).slice(0, 10)
      await amcsApi.recordUsage(orgId, amc.id, {
        kind: visitKind,
        quantity: 1,
        source: 'visit',
        source_id: visit.id,
        used_on: dayStr,
        note: `Preventive visit (${visit.maintenance_plan?.name || 'Inventory'})`,
      })
      invalidate(['amc-usage', orgId, amc.id])
      reload()
      onChanged()
    } catch (err) {
      setActionError(err)
    } finally {
      setBusy(false)
    }
  }

  async function deleteEntry(entryId) {
    if (!window.confirm('Delete this manual usage entry?')) return
    setBusy(true)
    setActionError(null)
    try {
      await amcsApi.deleteUsage(orgId, amc.id, entryId)
      invalidate(['amc-usage', orgId, amc.id])
      reload()
      onChanged()
    } catch (err) {
      setActionError(err)
    } finally {
      setBusy(false)
    }
  }

  if (loading && !usage) return <PanelSkeleton lines={5} />

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      <ErrorBanner error={error || actionError} onRetry={reload} />

      <div className="panel">
        <div className="section-head">
          <h2 style={{ fontSize: 17 }}>Entitlement meters</h2>
          {canManage && !recording && entitlementOptions.length > 0 && (
            <button type="button" className="btn secondary small" onClick={() => setRecording(true)}>
              + Record use
            </button>
          )}
        </div>

        {recording && (
          <form onSubmit={submitUse} className="subpanel" style={{ marginBottom: 14 }}>
            <div className="grid-3">
              <div className="field">
                <label htmlFor="use-kind">Entitlement</label>
                <select
                  id="use-kind"
                  value={form.kind || entitlementOptions[0]?.kind || ''}
                  onChange={(e) => setForm((f) => ({ ...f, kind: e.target.value }))}
                >
                  {entitlementOptions.map((opt) => (
                    <option key={opt.kind} value={opt.kind}>{opt.label}</option>
                  ))}
                </select>
              </div>
              <div className="field">
                <label htmlFor="use-qty">Quantity</label>
                <input
                  id="use-qty"
                  type="number"
                  min="0.01"
                  step="any"
                  required
                  value={form.quantity}
                  onChange={(e) => setForm((f) => ({ ...f, quantity: e.target.value }))}
                />
              </div>
              <div className="field">
                <label htmlFor="use-date">Date used</label>
                <input
                  id="use-date"
                  type="date"
                  value={form.used_on}
                  onChange={(e) => setForm((f) => ({ ...f, used_on: e.target.value }))}
                />
              </div>
            </div>
            <div className="field" style={{ marginTop: 8 }}>
              <label htmlFor="use-note">Note</label>
              <input id="use-note" value={form.note} onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))} />
            </div>
            <div className="row-actions" style={{ marginTop: 10 }}>
              <button type="submit" className="btn small" disabled={busy}>{busy ? 'Recording…' : 'Save usage'}</button>
              <button type="button" className="btn secondary small" onClick={() => setRecording(false)}>Cancel</button>
            </div>
          </form>
        )}

        {entitlements.length === 0 ? (
          <p className="muted small" style={{ margin: 0 }}>No metered entitlements defined on this AMC’s plan.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Entitlement</th>
                <th>Used / Included</th>
                <th>Left</th>
                <th>Current window</th>
                <th>Extra rate</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {entitlements.map((ent) => (
                <tr key={ent.kind} style={{ cursor: 'default' }}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{ent.label}</div>
                    {ent.unit && <div className="muted small">{ent.unit} / {ent.per}</div>}
                  </td>
                  <td>
                    {ent.used} / {ent.quantity == null ? 'Unlimited' : ent.quantity}
                  </td>
                  <td>{ent.left == null ? 'Unlimited' : ent.left}</td>
                  <td className="small">{formatDate(ent.period_start)} – {formatDate(ent.period_end)}</td>
                  <td className="small">{ent.overage_price ? formatMoney(ent.overage_price) : '—'}</td>
                  <td>
                    {ent.over_limit ? <span className="badge expiring">Over limit</span> : <span className="badge active">Within limit</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>

      {pendingVisits.length > 0 && (
        <div className="panel">
          <div className="section-head">
            <h2 style={{ fontSize: 17 }}>Completed preventive visits not yet counted</h2>
          </div>
          <table>
            <thead>
              <tr>
                <th>Maintenance plan</th>
                <th>Completed on</th>
                <th>Technician</th>
                <th>Outcome</th>
                {canManage && <th />}
              </tr>
            </thead>
            <tbody>
              {pendingVisits.map((v) => (
                <tr key={v.id} style={{ cursor: 'default' }}>
                  <td>{v.maintenance_plan?.name || 'Visit'}</td>
                  <td className="small">{formatDate((v.check_out_at || v.scheduled_at || '').slice(0, 10))}</td>
                  <td className="small">{v.technician?.name || '—'}</td>
                  <td className="small">{v.outcome || v.findings || 'Completed'}</td>
                  {canManage && (
                    <td>
                      <button type="button" className="btn secondary small" disabled={busy} onClick={() => countVisit(v)}>
                        Count this visit
                      </button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
          {visitsTruncated && (
            <p className="muted small" style={{ marginTop: 8, marginBottom: 0 }}>
              Showing uncounted matches from the latest {PREVENTIVE_VISITS_CAP} completed preventive visits.
            </p>
          )}
        </div>
      )}

      <div className="panel">
        <div className="section-head">
          <h2 style={{ fontSize: 17 }}>Usage entries</h2>
        </div>
        {entries.length === 0 ? (
          <p className="muted small" style={{ margin: 0 }}>No usage recorded yet.</p>
        ) : (
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Kind</th>
                <th>Qty</th>
                <th>Source</th>
                <th>Note</th>
                <th>Billing</th>
                {canManage && <th />}
              </tr>
            </thead>
            <tbody>
              {entries.map((entry) => (
                <tr key={entry.id} style={{ cursor: 'default' }}>
                  <td className="small">{formatDate(entry.used_on)}</td>
                  <td>{entry.kind.replace(/_/g, ' ')}</td>
                  <td>{entry.quantity}</td>
                  <td className="small">{entry.source}</td>
                  <td className="small">{entry.note || <span className="muted">—</span>}</td>
                  <td>
                    {entry.billable ? (
                      <Link className="badge expiring" to={`/billing-schedules?contract=${amc.amc_contract_id}`}>
                        Extra use billed
                      </Link>
                    ) : (
                      <span className="muted small">Included</span>
                    )}
                  </td>
                  {canManage && (
                    <td>
                      {entry.source === 'manual' && (
                        <button type="button" className="link-btn small" disabled={busy} onClick={() => deleteEntry(entry.id)}>
                          Delete
                        </button>
                      )}
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
