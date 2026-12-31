import { useEffect, useState } from 'react'
import { amcSettingsApi } from '@/features/amc/api.js'
import {
  ENTITLEMENT_COUNTED_BY,
  ENTITLEMENT_UNITS,
  moveListItem,
  normalizeSettingsPayload,
  suggestSettingKey,
  validateSettingsList,
} from '@/features/amc/utils.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import { invalidate, useLookup } from '@/shared/api/useQuery.js'

const LIST_DEFS = [
  {
    slug: 'coverage-types',
    field: 'coverage_types',
    title: 'Coverage types',
    hint: 'High-level service scope labels picked on AMC plans (e.g. Comprehensive, Labour only).',
    isEntitlement: false,
  },
  {
    slug: 'entitlement-kinds',
    field: 'entitlement_kinds',
    title: 'Entitlement kinds',
    hint: 'What customers get each period or term, its unit, and whether usage is counted from tickets, visits or manual entry.',
    isEntitlement: true,
  },
  {
    slug: 'exclusions',
    field: 'exclusions',
    title: 'Standard exclusions',
    hint: 'Reusable checklist items plans can mark as excluded.',
    isEntitlement: false,
  },
]

function SettingsListCard({ orgId, def, initialItems, canManage, onSaved }) {
  const [rows, setRows] = useState(() =>
    (initialItems || []).map((item) => ({ ...item, _persisted: true })),
  )
  const [dirty, setDirty] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const [savedNotice, setSavedNotice] = useState(false)

  useEffect(() => {
    setRows((initialItems || []).map((item) => ({ ...item, _persisted: true })))
    setDirty(false)
    setError(null)
  }, [initialItems, orgId])

  const inUseKeys = new Set(
    error?.code === 'AMC_SETTING_IN_USE' && Array.isArray(error?.details?.detail?.meta?.keys)
      ? error.details.detail.meta.keys
      : [],
  )
  const problems = validateSettingsList(def.slug, rows)

  function updateRow(idx, patch) {
    setSavedNotice(false)
    setDirty(true)
    setRows((prev) =>
      prev.map((row, i) => {
        if (i !== idx) return row
        const next = { ...row, ...patch }
        if (!row._persisted && 'label' in patch && !row._keyTouched) {
          const otherKeys = prev.filter((_, j) => j !== idx).map((r) => r.key)
          next.key = suggestSettingKey(patch.label, otherKeys)
        }
        return next
      }),
    )
  }

  function addRow() {
    setSavedNotice(false)
    setDirty(true)
    setRows((prev) => [
      ...prev,
      {
        key: '',
        label: '',
        unit: def.isEntitlement ? 'visit' : null,
        counted_by: def.isEntitlement ? 'manual' : null,
        active: true,
        sort: prev.length,
        _persisted: false,
        _keyTouched: false,
      },
    ])
  }

  function removeRow(idx) {
    setSavedNotice(false)
    setDirty(true)
    setRows((prev) => prev.filter((_, i) => i !== idx))
  }

  function moveRow(idx, delta) {
    setSavedNotice(false)
    setDirty(true)
    setRows((prev) => moveListItem(prev, idx, delta))
  }

  async function save() {
    if (problems.length > 0) return
    setSaving(true)
    setError(null)
    setSavedNotice(false)
    try {
      const payload = normalizeSettingsPayload(def.slug, rows)
      const updated = await amcSettingsApi.saveList(orgId, def.slug, payload)
      invalidate(['amc-settings', orgId])
      onSaved(updated)
      setDirty(false)
      setSavedNotice(true)
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="panel">
      <div className="subpanel-head" style={{ marginBottom: 8 }}>
        <div>
          <h2 style={{ margin: 0, fontSize: '1.05rem' }}>{def.title}</h2>
          <p className="muted small" style={{ margin: '2px 0 0' }}>{def.hint}</p>
        </div>
        {canManage && (
          <div className="row-actions">
            <button type="button" className="btn secondary small" onClick={addRow} disabled={saving}>
              + Add option
            </button>
            <button
              type="button"
              className="btn small"
              disabled={!dirty || saving || problems.length > 0}
              onClick={save}
            >
              {saving ? 'Saving…' : 'Save list'}
            </button>
          </div>
        )}
      </div>

      <ErrorBanner error={error} />
      {dirty && problems.length > 0 && (
        <div className="alert warn small" style={{ marginBottom: 10 }}>
          {problems.map((msg) => <div key={msg}>{msg}</div>)}
        </div>
      )}
      {savedNotice && !dirty && (
        <div className="alert success small" style={{ marginBottom: 10 }}>
          Saved {def.title.toLowerCase()}.
        </div>
      )}

      <div style={{ overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>Label</th>
              <th>Key</th>
              {def.isEntitlement && <th>Unit</th>}
              {def.isEntitlement && <th>Counted from</th>}
              <th>Active</th>
              {canManage && <th style={{ width: 150 }}>Order / Remove</th>}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, idx) => {
              const flagged = row.key && inUseKeys.has(row.key)
              return (
                <tr key={row._persisted ? row.key : `new-${idx}`} style={flagged ? { background: 'var(--amber-bg)' } : undefined}>
                  <td>
                    {canManage ? (
                      <input
                        aria-label={`${def.title} label ${idx + 1}`}
                        value={row.label}
                        onChange={(e) => updateRow(idx, { label: e.target.value })}
                        placeholder="Option label"
                      />
                    ) : (
                      row.label
                    )}
                  </td>
                  <td>
                    {canManage && !row._persisted ? (
                      <input
                        aria-label={`${def.title} key ${idx + 1}`}
                        className="mono-input"
                        value={row.key}
                        onChange={(e) => updateRow(idx, { key: e.target.value.toLowerCase(), _keyTouched: true })}
                        placeholder="snake_case_key"
                      />
                    ) : (
                      <span className="mono small">{row.key}</span>
                    )}
                    {flagged && <div className="small" style={{ color: 'var(--amber-fg)' }}>In use by an existing plan</div>}
                  </td>
                  {def.isEntitlement && (
                    <td>
                      {canManage ? (
                        <select
                          aria-label={`Unit for ${row.label || idx + 1}`}
                          value={row.unit || 'visit'}
                          onChange={(e) => updateRow(idx, { unit: e.target.value })}
                        >
                          {Object.entries(ENTITLEMENT_UNITS).map(([val, lbl]) => (
                            <option key={val} value={val}>{lbl}</option>
                          ))}
                        </select>
                      ) : (
                        ENTITLEMENT_UNITS[row.unit] || row.unit
                      )}
                    </td>
                  )}
                  {def.isEntitlement && (
                    <td>
                      {canManage ? (
                        <select
                          aria-label={`Counted from for ${row.label || idx + 1}`}
                          value={row.counted_by || 'manual'}
                          onChange={(e) => updateRow(idx, { counted_by: e.target.value })}
                        >
                          {Object.entries(ENTITLEMENT_COUNTED_BY).map(([val, lbl]) => (
                            <option key={val} value={val}>{lbl}</option>
                          ))}
                        </select>
                      ) : (
                        ENTITLEMENT_COUNTED_BY[row.counted_by] || row.counted_by
                      )}
                    </td>
                  )}
                  <td>
                    {canManage ? (
                      <label className="small" style={{ display: 'inline-flex', alignItems: 'center', gap: 6, cursor: 'pointer' }}>
                        <input
                          type="checkbox"
                          checked={Boolean(row.active)}
                          onChange={(e) => updateRow(idx, { active: e.target.checked })}
                        />
                        <span>{row.active ? 'On' : 'Off'}</span>
                      </label>
                    ) : (
                      <span>{row.active ? 'On' : 'Off'}</span>
                    )}
                  </td>
                  {canManage && (
                    <td>
                      <div className="row-actions">
                        <button
                          type="button"
                          className="btn secondary small"
                          aria-label={`Move ${row.label || row.key || idx + 1} up`}
                          disabled={idx === 0}
                          onClick={() => moveRow(idx, -1)}
                        >
                          ↑
                        </button>
                        <button
                          type="button"
                          className="btn secondary small"
                          aria-label={`Move ${row.label || row.key || idx + 1} down`}
                          disabled={idx === rows.length - 1}
                          onClick={() => moveRow(idx, 1)}
                        >
                          ↓
                        </button>
                        <button
                          type="button"
                          className="link-btn small"
                          disabled={rows.length <= 1}
                          onClick={() => removeRow(idx)}
                        >
                          Remove
                        </button>
                      </div>
                    </td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
    </section>
  )
}

export default function AmcSettings() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const canManage = hasAccess(user, ACCESS.amcPlans)
  const { data, error, loading, reload } = useLookup(
    ['amc-settings', orgId],
    ({ signal }) => amcSettingsApi.get(orgId, { signal }),
    { enabled: Boolean(orgId), live: !canManage },
  )

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>AMC options</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            The building blocks your AMC plans are made from.
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher />
        </div>
      </div>

      <ErrorBanner error={error} onRetry={reload} />
      {loading && !data ? (
        <PanelSkeleton lines={5} />
      ) : data ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
          {LIST_DEFS.map((def) => (
            <SettingsListCard
              key={`${orgId}-${def.slug}`}
              orgId={orgId}
              def={def}
              initialItems={data[def.field] || []}
              canManage={canManage}
              onSaved={() => reload()}
            />
          ))}
        </div>
      ) : null}
    </div>
  )
}
