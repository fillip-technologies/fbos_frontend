import { useState } from 'react'
import { Link } from 'react-router-dom'
import { amcPlansApi, offeringsAmcApi } from '@/features/amc/api.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { useLookup } from '@/shared/api/useQuery.js'

const REQUIREMENTS = [
  { value: 'none', label: 'No AMC' },
  { value: 'optional', label: 'Optional at onboarding' },
  { value: 'required', label: 'Required at onboarding' },
]

export default function OfferingAmcDialog({ orgId, offering, onSaved, onClose }) {
  const { data: activePlans, loading, error: loadError } = useLookup(
    ['amc-plans', orgId, 'active'],
    ({ signal }) => amcPlansApi.listAll(orgId, { status: 'active' }, { signal }),
    { enabled: Boolean(orgId) },
  )

  const initialOpts = offering.amc_options || []
  const [requirement, setRequirement] = useState(offering.amc_requirement || 'none')
  const [selectedIds, setSelectedIds] = useState(() => initialOpts.map((o) => o.plan_id))
  const [defaultPlanId, setDefaultPlanId] = useState(
    () => initialOpts.find((o) => o.is_default)?.plan_id || '',
  )
  const [saving, setSaving] = useState(false)
  const [saveError, setSaveError] = useState(null)

  const plansById = new Map((activePlans ?? []).map((p) => [p.id, p]))
  for (const o of initialOpts) {
    if (!plansById.has(o.plan_id)) {
      plansById.set(o.plan_id, { id: o.plan_id, code: o.code, name: o.name, retired: true })
    }
  }
  const allPlans = [...plansById.values()]

  function togglePlan(planId) {
    setSelectedIds((prev) => {
      if (prev.includes(planId)) {
        const next = prev.filter((id) => id !== planId)
        if (defaultPlanId === planId) setDefaultPlanId(next[0] || '')
        return next
      }
      return [...prev, planId]
    })
  }

  const missingPlans = requirement !== 'none' && selectedIds.length === 0

  async function save(e) {
    e.preventDefault()
    if (missingPlans) return
    setSaving(true)
    setSaveError(null)
    try {
      const options =
        requirement === 'none'
          ? []
          : selectedIds.map((planId) => ({
              plan_id: planId,
              is_default: planId === defaultPlanId,
            }))
      await offeringsAmcApi.setOptions(orgId, offering.id, { requirement, options })
      onSaved()
    } catch (err) {
      setSaveError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog title={`AMC options — ${offering.name}`} onClose={onClose}>
      <form onSubmit={save} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
        <ErrorBanner error={loadError} />
        <ErrorBanner error={saveError} />

        <div className="field">
          <label>AMC at contract onboarding</label>
          <div style={{ display: 'flex', gap: 14, flexWrap: 'wrap', marginTop: 4 }}>
            {REQUIREMENTS.map((req) => (
              <label key={req.value} className="small" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                <input
                  type="radio"
                  name="amc_requirement"
                  value={req.value}
                  checked={requirement === req.value}
                  onChange={() => setRequirement(req.value)}
                />
                <span>{req.label}</span>
              </label>
            ))}
          </div>
        </div>

        {requirement !== 'none' && (
          <div className="subpanel">
            <div className="subpanel-head">
              <div className="subpanel-title">Offered plans</div>
              <Link className="small" to="/amc/plans">Manage plans</Link>
            </div>
            {loading && !activePlans ? (
              <p className="muted small">Loading AMC plans…</p>
            ) : allPlans.length === 0 ? (
              <p className="muted small" style={{ margin: 0 }}>
                No active AMC plans yet. <Link to="/amc/plans/new">Create one first</Link>.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {allPlans.map((p) => {
                  const checked = selectedIds.includes(p.id)
                  return (
                    <div key={p.id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
                      <label className="small" style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => togglePlan(p.id)}
                        />
                        <span>
                          <strong>{p.name}</strong> <span className="mono muted">({p.code})</span>
                          {p.retired ? ' · retired' : ''}
                        </span>
                      </label>
                      {checked && (
                        <label className="small muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                          <input
                            type="radio"
                            name="default_amc_plan"
                            checked={defaultPlanId === p.id}
                            onChange={() => setDefaultPlanId(p.id)}
                          />
                          <span>Default</span>
                        </label>
                      )}
                    </div>
                  )
                })}
                {defaultPlanId && (
                  <div>
                    <button type="button" className="link-btn small" onClick={() => setDefaultPlanId('')}>
                      Clear default (force manual choice)
                    </button>
                  </div>
                )}
              </div>
            )}
            {missingPlans && (
              <div className="field-error" style={{ marginTop: 8 }}>Pick at least one active AMC plan.</div>
            )}
          </div>
        )}

        <div className="row-actions">
          <button type="submit" className="btn" disabled={saving || missingPlans}>
            {saving ? 'Saving…' : 'Save AMC options'}
          </button>
          <button type="button" className="btn secondary" onClick={onClose} disabled={saving}>Cancel</button>
        </div>
      </form>
    </Dialog>
  )
}
