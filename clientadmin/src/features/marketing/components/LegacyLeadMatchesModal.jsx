import { useState } from 'react'
import { campaignsApi } from '@/features/marketing/api.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'

export default function LegacyLeadMatchesModal({
  orgId,
  suggestions = [],
  campaigns = [],
  onApplied,
  onClose,
}) {
  const [selected, setSelected] = useState(() =>
    Object.fromEntries(
      suggestions.map((s) => [s.company_ref, s.suggested_campaign_id || '']),
    ),
  )
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  const mappingsToApply = Object.entries(selected)
    .filter(([, cid]) => Boolean(cid))
    .map(([company_ref, campaign_id]) => ({ company_ref, campaign_id }))

  async function handleApply() {
    if (mappingsToApply.length === 0) return
    setSaving(true)
    setError(null)
    try {
      const res = await campaignsApi.applyLegacyMatches(orgId, mappingsToApply)
      onApplied?.(res)
    } catch (err) {
      setError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="panel" style={{ marginBottom: 16 }}>
      <div className="section-head" style={{ marginBottom: 8 }}>
        <div>
          <h3 style={{ fontSize: 16, margin: 0 }}>Confirm legacy campaign links on existing leads</h3>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            These existing leads carry a typed campaign name without a linked campaign. Choose which campaign to link; original lead text is always kept.
          </p>
        </div>
        {onClose && <button type="button" className="btn secondary small-btn" onClick={onClose}>Close</button>}
      </div>
      <ErrorBanner error={error} />
      <div style={{ overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>Typed campaign tag</th>
              <th>Leads</th>
              <th>Match hint</th>
              <th>Link to campaign</th>
            </tr>
          </thead>
          <tbody>
            {suggestions.map((s) => (
              <tr key={s.company_ref} style={{ cursor: 'default' }}>
                <td className="mono small">{s.company_ref}</td>
                <td>{s.lead_count}</td>
                <td className="muted small">
                  {s.match_reason
                    ? `${s.suggested_campaign_no} · ${s.suggested_campaign_name} (${s.match_reason.replace(/_/g, ' ')})`
                    : 'No automatic match'}
                </td>
                <td>
                  <select
                    value={selected[s.company_ref] || ''}
                    onChange={(e) => setSelected((prev) => ({ ...prev, [s.company_ref]: e.target.value }))}
                  >
                    <option value="">— Leave unlinked —</option>
                    {campaigns.map((c) => (
                      <option key={c.id} value={c.id}>{c.campaign_no} · {c.name}</option>
                    ))}
                  </select>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="row-actions" style={{ marginTop: 12 }}>
        <button
          type="button"
          className="btn"
          disabled={saving || mappingsToApply.length === 0}
          onClick={handleApply}
        >
          {saving ? 'Linking…' : `Link ${mappingsToApply.length} selected group(s)`}
        </button>
      </div>
    </div>
  )
}
