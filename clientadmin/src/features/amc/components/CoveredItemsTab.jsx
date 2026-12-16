import { useState } from 'react'
import { Link } from 'react-router-dom'
import { amcSettingsApi, amcsApi } from '@/features/amc/api.js'
import { frequencyDaysForAmc, hasSiteMaintenancePlan, preventiveVisitsPerTerm } from '@/features/amc/utils.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { devicesApi, maintenanceApi, warrantiesApi } from '@/features/inventory/api.js'
import { inventoryPageOn } from '@/features/inventory/flags.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import SearchBox from '@/shared/components/SearchBox.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import { invalidate, useLookup, useQuery } from '@/shared/api/useQuery.js'
import { searchRows } from '@/shared/utils/search.js'

function MatchDeviceDialog({ orgId, amcId, item, onMatched, onClose }) {
  const [q, setQ] = useState(item.serial_no || '')
  const { data, loading, error } = useLookup(
    ['devices', orgId, 'amc-match'],
    ({ signal }) => devicesApi.list(orgId, { limit: 100 }, { signal }).then((r) => r.data || []),
    { enabled: Boolean(orgId) },
  )
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState(null)

  const shown = searchRows(data ?? [], q, (d) => [d.name, d.code, d.serial_number, d.customer?.name, d.site?.name])

  async function pick(device) {
    setSaving(true)
    setSaveError(null)
    try {
      await amcsApi.updateItem(orgId, amcId, item.id, {
        kind: 'device',
        inventory_device_id: device.id,
        name: device.name || item.name,
        serial_no: device.serial_number || item.serial_no || null,
        model: device.model?.name || item.model || null,
        location: device.site?.name || item.location || null,
      })
      onMatched()
    } catch (err) {
      setSaveError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog title={`Match “${item.name}” to an Inventory device`} onClose={onClose} wide>
      <ErrorBanner error={error || saveError} />
      <div className="toolbar" style={{ marginTop: 0 }}>
        <SearchBox value={q} placeholder="Search device name, code, serial or site" immediate onChange={setQ} />
      </div>
      {loading ? (
        <PanelSkeleton lines={4} />
      ) : shown.length === 0 ? (
        <p className="muted small">No devices match.</p>
      ) : (
        <div style={{ maxHeight: 340, overflowY: 'auto' }}>
          <table>
            <thead>
              <tr>
                <th>Device</th>
                <th>Serial</th>
                <th>Customer / Site</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {shown.map((d) => (
                <tr key={d.id} style={{ cursor: 'default' }}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{d.name}</div>
                    <div className="muted small mono">{d.code}</div>
                  </td>
                  <td className="mono small">{d.serial_number || '—'}</td>
                  <td className="small">{[d.customer?.name, d.site?.name].filter(Boolean).join(' / ') || '—'}</td>
                  <td>
                    <button type="button" className="btn small" disabled={saving} onClick={() => pick(d)}>
                      Match
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Dialog>
  )
}

function InventoryCoverAction({ orgId, amc, item, maintPlans, entitlementKinds, onDone }) {
  const { user } = useAuth()
  const canCreateWarranty = hasAccess(user, ACCESS.manageWarranties)
  const canCreateMaint = hasAccess(user, ACCESS.manageMaintenancePlans)
  const deviceId = item.inventory_device_id

  const { data: device } = useQuery(
    ['device', orgId, deviceId],
    ({ signal }) => devicesApi.get(orgId, deviceId, { signal }).catch(() => null),
    { enabled: Boolean(orgId && deviceId) },
  )
  const { data: warranties, reload: reloadWarranties } = useQuery(
    ['device', orgId, deviceId, 'warranties'],
    ({ signal }) => devicesApi.warranties(orgId, deviceId, { signal }).catch(() => []),
    { enabled: Boolean(orgId && deviceId && hasAccess(user, ACCESS.warranties)) },
  )

  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState(null)
  const [doneMsg, setDoneMsg] = useState(null)

  const hasWarranty = (warranties ?? []).some((w) => w.contract_id === amc.amc_contract_id && w.warranty_type === 'amc')
  const needsMaint = preventiveVisitsPerTerm(amc.terms, entitlementKinds) > 0
  const frequencyDays = frequencyDaysForAmc(amc.start_date, amc.end_date, amc.terms, entitlementKinds)
  const hasMaintPlan = hasSiteMaintenancePlan(maintPlans, amc.amc_contract_id, device?.site?.id)

  if (!canCreateWarranty && !canCreateMaint) return null
  if (hasWarranty && (!needsMaint || hasMaintPlan)) {
    return <span className="badge active">Cover in Inventory</span>
  }

  async function addCover() {
    setBusy(true)
    setErr(null)
    setDoneMsg(null)
    try {
      let warrantyId = (warranties ?? []).find((w) => w.contract_id === amc.amc_contract_id)?.id || null
      if (canCreateWarranty && !hasWarranty) {
        const w = await warrantiesApi.create(orgId, {
          device_id: deviceId,
          warranty_type: 'amc',
          start_date: amc.start_date,
          end_date: amc.end_date,
          contract_id: amc.amc_contract_id,
          coverage: `${amc.amc_no} (${amc.plan.name})`,
        })
        warrantyId = w.id
      }
      if (canCreateMaint && needsMaint && !hasMaintPlan && frequencyDays) {
        if (!device?.site?.id) {
          setDoneMsg('AMC warranty added. Install this device at a site in Inventory before creating a maintenance plan.')
        } else {
          await maintenanceApi.createPlan(orgId, {
            name: `${amc.amc_no} · ${item.name}`.slice(0, 160),
            site_id: device.site.id,
            zone_id: device.zone?.id || null,
            device_model_id: device.model?.id || null,
            warranty_id: warrantyId,
            contract_id: amc.amc_contract_id,
            frequency_days: frequencyDays,
            next_due_at: amc.start_date,
          })
          setDoneMsg(
            hasWarranty
              ? 'Added preventive maintenance plan in Inventory.'
              : 'Added AMC warranty and preventive maintenance plan in Inventory.',
          )
        }
      } else {
        setDoneMsg('Added AMC cover in Inventory.')
      }
      invalidate(['device', orgId, deviceId, 'warranties'])
      invalidate(['amc-maint-plans', orgId])
      reloadWarranties()
      onDone()
    } catch (e) {
      setErr(e)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div>
      {err && <ErrorBanner error={err} />}
      {doneMsg && <div className="small" style={{ color: 'var(--green-fg)' }}>{doneMsg}</div>}
      <button type="button" className="btn secondary small" disabled={busy} onClick={addCover}>
        {busy ? 'Adding…' : 'Add AMC cover in inventory'}
      </button>
    </div>
  )
}

export default function CoveredItemsTab({ orgId, amc, onChanged }) {
  const { user } = useAuth()
  const canManage = hasAccess(user, ACCESS.manageAmcs)
  const canMatchDevice =
    canManage && inventoryPageOn('devices') && hasAccess(user, ACCESS.devices)
  const canMaintRead =
    inventoryPageOn('devices') && hasAccess(user, ACCESS.maintenancePlans)

  const { data: items, error, loading, reload } = useLookup(
    ['amc-items', orgId, amc.id],
    ({ signal }) => amcsApi.items(orgId, amc.id, { signal }),
    { enabled: Boolean(orgId) },
  )
  const { data: settings } = useLookup(
    ['amc-settings', orgId],
    ({ signal }) => amcSettingsApi.get(orgId, { signal }).catch(() => null),
    { enabled: Boolean(orgId) },
  )
  const { data: maintPlans, reload: reloadPlans } = useLookup(
    ['amc-maint-plans', orgId],
    ({ signal }) => maintenanceApi.plans(orgId, {}, { signal }).catch(() => []),
    { enabled: Boolean(orgId && canMaintRead) },
  )

  const [adding, setAdding] = useState(false)
  const [form, setForm] = useState({ kind: 'device', name: '', serial_no: '', model: '', location: '' })
  const [matchingItem, setMatchingItem] = useState(null)
  const [saving, setSaving] = useState(false)
  const [actionError, setActionError] = useState(null)

  async function addItem(e) {
    e.preventDefault()
    setSaving(true)
    setActionError(null)
    try {
      await amcsApi.addItem(orgId, amc.id, {
        kind: form.kind,
        name: form.name.trim(),
        serial_no: form.serial_no.trim() || null,
        model: form.model.trim() || null,
        location: form.location.trim() || null,
      })
      setForm({ kind: 'device', name: '', serial_no: '', model: '', location: '' })
      setAdding(false)
      reload()
      onChanged()
    } catch (err) {
      setActionError(err)
    } finally {
      setSaving(false)
    }
  }

  async function removeItem(itemId) {
    if (!window.confirm('Remove this covered item from the AMC? History is kept.')) return
    setActionError(null)
    try {
      await amcsApi.removeItem(orgId, amc.id, itemId)
      reload()
      onChanged()
    } catch (err) {
      setActionError(err)
    }
  }

  return (
    <div className="panel">
      <div className="section-head">
        <h2 style={{ fontSize: 17 }}>Covered items</h2>
        {canManage && !adding && (
          <button type="button" className="btn secondary small" onClick={() => setAdding(true)}>
            + Add item
          </button>
        )}
      </div>

      <ErrorBanner error={error || actionError} onRetry={reload} />

      {adding && (
        <form onSubmit={addItem} className="subpanel" style={{ marginBottom: 14 }}>
          <div className="grid-3">
            <div className="field">
              <label htmlFor="ci-kind">Kind</label>
              <select id="ci-kind" value={form.kind} onChange={(e) => setForm((f) => ({ ...f, kind: e.target.value }))}>
                <option value="device">Device</option>
                <option value="site">Site</option>
                <option value="item">Item</option>
              </select>
            </div>
            <div className="field">
              <label htmlFor="ci-name">Name *</label>
              <input id="ci-name" required value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
            </div>
            <div className="field">
              <label htmlFor="ci-serial">Serial no</label>
              <input id="ci-serial" value={form.serial_no} onChange={(e) => setForm((f) => ({ ...f, serial_no: e.target.value }))} />
            </div>
            <div className="field">
              <label htmlFor="ci-model">Model</label>
              <input id="ci-model" value={form.model} onChange={(e) => setForm((f) => ({ ...f, model: e.target.value }))} />
            </div>
            <div className="field">
              <label htmlFor="ci-loc">Location / site</label>
              <input id="ci-loc" value={form.location} onChange={(e) => setForm((f) => ({ ...f, location: e.target.value }))} />
            </div>
          </div>
          <div className="row-actions" style={{ marginTop: 10 }}>
            <button type="submit" className="btn small" disabled={saving}>{saving ? 'Adding…' : 'Add item'}</button>
            <button type="button" className="btn secondary small" onClick={() => setAdding(false)}>Cancel</button>
          </div>
        </form>
      )}

      {loading && !items ? (
        <PanelSkeleton lines={4} />
      ) : (items ?? []).length === 0 ? (
        <p className="muted small" style={{ margin: 0 }}>No covered items yet.</p>
      ) : (
        <table>
          <thead>
            <tr>
              <th>Item</th>
              <th>Kind</th>
              <th>Serial / Model</th>
              <th>Location</th>
              <th>Inventory device</th>
              {canManage && <th />}
            </tr>
          </thead>
          <tbody>
            {(items ?? []).map((item) => (
              <tr key={item.id} style={{ cursor: 'default' }}>
                <td style={{ fontWeight: 600 }}>{item.name}</td>
                <td>{item.kind}</td>
                <td className="small">
                  {[item.serial_no, item.model].filter(Boolean).join(' · ') || <span className="muted">—</span>}
                </td>
                <td className="small">{item.location || <span className="muted">—</span>}</td>
                <td>
                  {item.inventory_device_id ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      {canMatchDevice ? (
                        <Link className="small" to={`/inventory/devices/${item.inventory_device_id}`}>View device</Link>
                      ) : (
                        <span className="small mono">{item.inventory_device_id.slice(0, 8)}</span>
                      )}
                      {canMatchDevice && (
                        <InventoryCoverAction
                          orgId={orgId}
                          amc={amc}
                          item={item}
                          maintPlans={maintPlans}
                          entitlementKinds={settings?.entitlement_kinds}
                          onDone={() => reloadPlans()}
                        />
                      )}
                    </div>
                  ) : canMatchDevice ? (
                    <button type="button" className="link-btn small" onClick={() => setMatchingItem(item)}>
                      Match to device
                    </button>
                  ) : (
                    <span className="muted small">Not linked</span>
                  )}
                </td>
                {canManage && (
                  <td>
                    <button type="button" className="link-btn small" onClick={() => removeItem(item.id)}>
                      Remove
                    </button>
                  </td>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {matchingItem && (
        <MatchDeviceDialog
          orgId={orgId}
          amcId={amc.id}
          item={matchingItem}
          onMatched={() => {
            setMatchingItem(null)
            reload()
            onChanged()
          }}
          onClose={() => setMatchingItem(null)}
        />
      )}
    </div>
  )
}
