import { useState } from 'react'
import {
  CAMPAIGN_BUDGET_TYPES,
  CAMPAIGN_CHECKLIST_OPTIONS,
  CAMPAIGN_FOR_WHOM,
  CAMPAIGN_OBJECTIVES,
  CAMPAIGN_PLATFORMS,
  CAMPAIGN_SPEND_PAID_BY,
  buildCampaignPayload,
  campaignNeedsApproval,
  formatMoney,
} from '@/features/marketing/campaigns.js'
import { useHoldLive } from '@/shared/api/liveHold.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import SearchableSelect from '@/shared/components/SearchableSelect.jsx'

export default function CampaignForm({
  initial = null,
  customers = [],
  owners = [],
  orgUnits = [],
  projects = [],
  approvalLimit = null,
  onSubmit,
  onCancel,
}) {
  useHoldLive()
  const [form, setForm] = useState({
    campaign_no: initial?.campaign_no || '',
    name: initial?.name || '',
    platform: initial?.platform || 'google',
    objective: initial?.objective || 'leads',
    for_whom: initial?.for_whom || 'company',
    client_id: initial?.client_id || '',
    project_id: initial?.project_id || '',
    spend_paid_by: initial?.spend_paid_by || 'client',
    ad_account_id: initial?.ad_account_id || '',
    budget_type: initial?.budget_type || 'monthly',
    budget_amount: initial?.budget_amount ?? '',
    currency: initial?.currency || 'INR',
    start_date: initial?.start_date || '',
    end_date: initial?.end_date || '',
    owner_user_id: initial?.owner_user_id || '',
    team_unit_id: initial?.team_unit_id || '',
    utm_campaign: initial?.utm_campaign || '',
    landing_page_url: initial?.landing_page_url || '',
    checklist: Array.isArray(initial?.checklist) ? initial.checklist : ['daily_spend_check', 'weekly_optimisation'],
    notes: initial?.notes || '',
  })
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))
  const toggleChecklist = (key) => {
    setForm((f) => ({
      ...f,
      checklist: f.checklist.includes(key)
        ? f.checklist.filter((k) => k !== key)
        : [...f.checklist, key],
    }))
  }

  const needsApproval = campaignNeedsApproval(
    form.budget_amount,
    approvalLimit,
    initial?.approved_budget_amount ?? null,
  )

  async function handleSubmit(e) {
    e.preventDefault()
    setError(null)
    setSaving(true)
    try {
      const payload = buildCampaignPayload(form)
      if (initial) delete payload.campaign_no
      await onSubmit(payload)
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <form className="panel" onSubmit={handleSubmit} style={{ marginBottom: 16 }}>
      <div className="section-head" style={{ marginBottom: 12 }}>
        <h2 style={{ fontSize: 17, margin: 0 }}>{initial ? `Edit ${initial.campaign_no}` : 'New ad campaign'}</h2>
      </div>
      <ErrorBanner error={error} />

      {needsApproval && (
        <div className="alert warning" style={{ marginBottom: 12 }}>
          Budget exceeds the company approval limit ({formatMoney(approvalLimit, form.currency)}). Launching or raising to this budget will go to approvals before running.
        </div>
      )}

      <div className="grid-3">
        <div className="field">
          <label htmlFor="cmp-name">Campaign name *</label>
          <input
            id="cmp-name"
            required
            maxLength={255}
            value={form.name}
            onChange={(e) => set('name', e.target.value)}
            placeholder="e.g. Q4 Search Lead Gen"
          />
        </div>
        <div className="field">
          <label htmlFor="cmp-platform">Platform *</label>
          <select id="cmp-platform" value={form.platform} onChange={(e) => set('platform', e.target.value)}>
            {Object.entries(CAMPAIGN_PLATFORMS).map(([k, label]) => (
              <option key={k} value={k}>{label}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="cmp-objective">Objective</label>
          <select id="cmp-objective" value={form.objective} onChange={(e) => set('objective', e.target.value)}>
            {Object.entries(CAMPAIGN_OBJECTIVES).map(([k, label]) => (
              <option key={k} value={k}>{label}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="grid-3">
        <div className="field">
          <label htmlFor="cmp-for">Run for</label>
          <select
            id="cmp-for"
            value={form.for_whom}
            onChange={(e) => {
              const next = e.target.value
              setForm((f) => ({ ...f, for_whom: next, client_id: next === 'company' ? '' : f.client_id }))
            }}
          >
            {Object.entries(CAMPAIGN_FOR_WHOM).map(([k, label]) => (
              <option key={k} value={k}>{label}</option>
            ))}
          </select>
        </div>
        {form.for_whom === 'customer' && (
          <div className="field">
            <label htmlFor="cmp-client">Customer *</label>
            <SearchableSelect
              id="cmp-client"
              required
              searchPlaceholder="Search customer…"
              value={form.client_id}
              onChange={(e) => set('client_id', e.target.value)}
            >
              <option value="">— Pick a customer —</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </SearchableSelect>
          </div>
        )}
        <div className="field">
          <label htmlFor="cmp-project">Project (optional)</label>
          <SearchableSelect id="cmp-project" searchPlaceholder="Search project…" value={form.project_id} onChange={(e) => set('project_id', e.target.value)}>
            <option value="">— None —</option>
            {projects.map((p) => (
              <option key={p.id} value={p.id}>{p.code ? `${p.code} · ` : ''}{p.name}</option>
            ))}
          </SearchableSelect>
          {form.for_whom === 'customer' && (
            <div className="hint">A contract’s fees on ad spend count only campaigns on its projects.</div>
          )}
        </div>
      </div>

      <div className="grid-3">
        {form.for_whom === 'customer' && (
          <div className="field">
            <label htmlFor="cmp-paid-by">Who pays the ad platform</label>
            <select id="cmp-paid-by" value={form.spend_paid_by} onChange={(e) => set('spend_paid_by', e.target.value)}>
              {Object.entries(CAMPAIGN_SPEND_PAID_BY).map(([k, label]) => (
                <option key={k} value={k}>{label}</option>
              ))}
            </select>
            <div className="hint">Spend we pay counts as this project's cost each month.</div>
          </div>
        )}
        <div className="field">
          <label htmlFor="cmp-btype">Budget schedule</label>
          <select id="cmp-btype" value={form.budget_type} onChange={(e) => set('budget_type', e.target.value)}>
            {Object.entries(CAMPAIGN_BUDGET_TYPES).map(([k, label]) => (
              <option key={k} value={k}>{label}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="cmp-bamt">Budget amount</label>
          <input
            id="cmp-bamt"
            type="number"
            min="0"
            step="0.01"
            value={form.budget_amount}
            onChange={(e) => set('budget_amount', e.target.value)}
            placeholder="0"
          />
        </div>
        <div className="field">
          <label htmlFor="cmp-cur">Currency</label>
          <input id="cmp-cur" maxLength={10} value={form.currency} onChange={(e) => set('currency', e.target.value)} />
        </div>
      </div>

      <div className="grid-3">
        <div className="field">
          <label htmlFor="cmp-start">Start date</label>
          <input id="cmp-start" type="date" value={form.start_date} onChange={(e) => set('start_date', e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="cmp-end">End date</label>
          <input id="cmp-end" type="date" value={form.end_date} onChange={(e) => set('end_date', e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="cmp-utm">UTM campaign tag</label>
          <input
            id="cmp-utm"
            maxLength={255}
            value={form.utm_campaign}
            onChange={(e) => set('utm_campaign', e.target.value)}
            placeholder="e.g. q4_search_leads"
          />
          <div className="hint">Used to auto-link incoming leads & CSV imports.</div>
        </div>
      </div>

      <div className="grid-3">
        <div className="field">
          <label htmlFor="cmp-owner">Campaign owner</label>
          <SearchableSelect id="cmp-owner" searchPlaceholder="Search owners…" value={form.owner_user_id} onChange={(e) => set('owner_user_id', e.target.value)}>
            <option value="">— Unassigned —</option>
            {owners.map((u) => (
              <option key={u.id} value={u.id}>{u.name}</option>
            ))}
          </SearchableSelect>
        </div>
        <div className="field">
          <label htmlFor="cmp-unit">Marketing team</label>
          <SearchableSelect id="cmp-unit" searchPlaceholder="Search teams…" value={form.team_unit_id} onChange={(e) => set('team_unit_id', e.target.value)}>
            <option value="">— None —</option>
            {orgUnits.map((u) => (
              <option key={u.id} value={u.id}>{u.name}</option>
            ))}
          </SearchableSelect>
        </div>
        <div className="field">
          <label htmlFor="cmp-acct">Ad account id (optional)</label>
          <input id="cmp-acct" maxLength={120} value={form.ad_account_id} onChange={(e) => set('ad_account_id', e.target.value)} />
        </div>
      </div>

      <div className="field">
        <label htmlFor="cmp-url">Landing page URL (optional)</label>
        <input id="cmp-url" type="url" maxLength={1000} value={form.landing_page_url} onChange={(e) => set('landing_page_url', e.target.value)} placeholder="https://..." />
      </div>

      <div className="field">
        <label>Repeating checklist while campaign is live</label>
        <div className="mkt-checklist-grid">
          {CAMPAIGN_CHECKLIST_OPTIONS.map((item) => (
            <label key={item.key} className="mkt-check-card">
              <input
                type="checkbox"
                checked={form.checklist.includes(item.key)}
                onChange={() => toggleChecklist(item.key)}
              />
              <span>
                <div style={{ fontWeight: 500, fontSize: 13 }}>{item.label}</div>
                <div className="muted small">{item.cadence}</div>
              </span>
            </label>
          ))}
        </div>
      </div>

      <div className="field">
        <label htmlFor="cmp-notes">Notes</label>
        <textarea id="cmp-notes" rows={2} value={form.notes} onChange={(e) => set('notes', e.target.value)} />
      </div>

      <div className="row-actions">
        <button className="btn" type="submit" disabled={saving}>{saving ? 'Saving…' : initial ? 'Save changes' : 'Create campaign'}</button>
        {onCancel && <button className="btn secondary" type="button" onClick={onCancel} disabled={saving}>Cancel</button>}
      </div>
    </form>
  )
}
