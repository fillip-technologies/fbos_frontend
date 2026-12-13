import '@/features/marketing/marketing.css'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { customersApi } from '@/features/customers/api.js'
import useOwners from '@/features/customers/useOwners.js'
import { projectsApi } from '@/features/delivery/api.js'
import { DOCUMENT_SUBJECTS } from '@/features/documents/api.js'
import DocumentPanel from '@/features/documents/components/DocumentPanel.jsx'
import { campaignsApi } from '@/features/marketing/api.js'
import {
  CAMPAIGN_BUDGET_TYPES,
  CAMPAIGN_OBJECTIVES,
  CAMPAIGN_PLATFORMS,
  CAMPAIGN_STATUS_LABELS,
  CHECKLIST_LABEL_BY_KEY,
  chartSeriesFromDaily,
  formatMoney,
  formatRoas,
} from '@/features/marketing/campaigns.js'
import CampaignForm from '@/features/marketing/components/CampaignForm.jsx'
import DailyCsvImportModal from '@/features/marketing/components/DailyCsvImportModal.jsx'
import MetaLeadImportPanel from '@/features/marketing/components/MetaLeadImportPanel.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { orgUnitsApi } from '@/features/org-units/api.js'
import RecordTasks from '@/features/sales/components/RecordTasks.jsx'
import { billingSettingsApi } from '@/features/tax/api.js'
import { invalidate, useLookup, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { DetailSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDate } from '@/shared/utils/format.js'

const TABS = [
  ['overview', 'Overview'],
  ['daily', 'Daily results'],
  ['leads', 'Leads'],
  ['tasks', 'Tasks'],
  ['files', 'Files'],
]

function SpendVsLeadsChart({ daily, currency }) {
  const { points, maxSpend, maxLeads } = chartSeriesFromDaily(daily)
  if (points.length === 0) {
    return (
      <p className="muted small" style={{ margin: 0 }}>
        No daily results recorded yet. Add a day or import a Google Ads / Meta CSV on the Daily results tab to chart spend vs leads.
      </p>
    )
  }

  const width = Math.max(520, points.length * 36 + 60)
  const height = 190
  const padLeft = 18
  const padRight = 18
  const padTop = 16
  const padBottom = 28
  const chartW = width - padLeft - padRight
  const chartH = height - padTop - padBottom
  const barStep = chartW / points.length
  const barW = Math.min(22, Math.max(8, barStep * 0.55))

  const polyPoints = points
    .map((pt, idx) => {
      const cx = padLeft + idx * barStep + barStep / 2
      const cy = padTop + chartH - pt.leadsRatio * chartH
      return `${cx},${cy}`
    })
    .join(' ')

  return (
    <div className="mkt-chart-wrap">
      <div className="row-actions small" style={{ marginBottom: 6, justifyContent: 'space-between' }}>
        <span className="muted">
          Bars: Daily spend (max {formatMoney(maxSpend, currency)}) · Line: Reported leads (max {maxLeads})
        </span>
      </div>
      <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`} role="img" aria-label="Daily campaign spend versus reported leads">
        <line x1={padLeft} y1={padTop + chartH} x2={width - padRight} y2={padTop + chartH} stroke="#cbd5e1" strokeWidth="1" />
        {points.map((pt, idx) => {
          const bx = padLeft + idx * barStep + (barStep - barW) / 2
          const bh = pt.spend > 0 ? Math.max(2, pt.spendRatio * chartH) : 0
          const by = padTop + chartH - bh
          const showLabel = points.length <= 12 || idx % Math.ceil(points.length / 8) === 0 || idx === points.length - 1
          return (
            <g key={pt.date}>
              <rect x={bx} y={by} width={barW} height={bh} rx="3" fill="#93c5fd">
                <title>{`${formatDate(pt.date)}: ${formatMoney(pt.spend, currency)} · ${pt.leads} lead(s) reported`}</title>
              </rect>
              {showLabel && (
                <text x={bx + barW / 2} y={height - 8} textAnchor="middle" fontSize="10" fill="#64748b">
                  {formatDate(pt.date).slice(0, 5)}
                </text>
              )}
            </g>
          )
        })}
        {points.length > 1 && (
          <polyline fill="none" stroke="#1d4ed8" strokeWidth="2.2" points={polyPoints} />
        )}
        {points.map((pt, idx) => {
          const cx = padLeft + idx * barStep + barStep / 2
          const cy = padTop + chartH - pt.leadsRatio * chartH
          return (
            <circle key={`dot-${pt.date}`} cx={cx} cy={cy} r="3.5" fill="#1d4ed8">
              <title>{`${formatDate(pt.date)}: ${pt.leads} lead(s)`}</title>
            </circle>
          )
        })}
      </svg>
    </div>
  )
}

export default function CampaignDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user: me } = useAuth()
  const { orgId, activeOrg } = useActiveOrg()

  const canManage = hasAccess(me, ACCESS.manageCampaigns)
  const canImportLeads = hasAccess(me, ACCESS.importLeads)
  const canReadCustomers = hasAccess(me, ACCESS.customers)
  const canReadProjects = hasAccess(me, ACCESS.projects)
  const canReadUnits = hasAccess(me, ACCESS.orgUnits)
  const canReadSettings = hasAccess(me, ACCESS.taxSetup)

  const [tab, setTab] = useState('overview')
  const [editing, setEditing] = useState(false)
  const [showCsvImport, setShowCsvImport] = useState(false)
  const [showLeadImport, setShowLeadImport] = useState(false)
  const [leadFile, setLeadFile] = useState(null)
  const [showSendBack, setShowSendBack] = useState(false)
  const [sendBackReason, setSendBackReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [actionError, setActionError] = useState(null)

  const [dailyForm, setDailyForm] = useState({
    metric_date: new Date().toISOString().slice(0, 10),
    spend: '',
    impressions: '0',
    clicks: '0',
    leads_reported: '0',
    conversions: '0',
  })

  const campaignQuery = useQuery(
    ['campaign', orgId, id],
    ({ signal }) => campaignsApi.get(orgId, id, { signal }),
    { enabled: Boolean(orgId && id) },
  )
  const dailyQuery = useQuery(
    ['campaign-daily', orgId, id],
    ({ signal }) => campaignsApi.listDaily(orgId, id, {}, { signal }),
    { enabled: Boolean(orgId && id) },
  )
  const leadsQuery = useQuery(
    ['campaign-leads', orgId, id],
    ({ signal }) => campaignsApi.listLeads(orgId, id, {}, { signal }),
    { enabled: Boolean(orgId && id && tab === 'leads') },
  )
  const customersQuery = useLookup(
    ['customers-all', orgId],
    ({ signal }) => customersApi.listAll(orgId, { signal }).catch(() => []),
    { enabled: Boolean(orgId && editing && canReadCustomers) },
  )
  const projectsQuery = useLookup(
    ['projects', orgId, 'options'],
    ({ signal }) => projectsApi.options(orgId, { signal }).catch(() => []),
    { enabled: Boolean(orgId && editing && canReadProjects) },
  )
  const unitsQuery = useLookup(
    ['org-units', orgId, 'all'],
    ({ signal }) => orgUnitsApi.listAll(orgId, { signal }).catch(() => []),
    { enabled: Boolean(orgId && canReadUnits) },
  )
  const settingsQuery = useLookup(
    ['billing-settings', orgId],
    ({ signal }) => billingSettingsApi.get(orgId, { signal }).catch(() => null),
    { enabled: Boolean(orgId && editing && canReadSettings) },
  )
  const { owners, ownerName } = useOwners(orgId)

  const campaign = campaignQuery.data
  const daily = dailyQuery.data ?? []
  const leads = leadsQuery.data?.data ?? []
  const unitsById = Object.fromEntries((unitsQuery.data ?? []).map((u) => [u.id, u.name]))

  async function runAction(fn) {
    setActionError(null)
    setBusy(true)
    try {
      const updated = await fn()
      campaignQuery.setData(updated)
      invalidate(['campaigns', orgId])
      invalidate(['campaigns-summary', orgId])
      invalidate(['record-tasks', orgId])
    } catch (err) {
      setActionError(err)
      if (err?.code === 'VERSION_CONFLICT') campaignQuery.reload()
    } finally {
      setBusy(false)
    }
  }

  async function handleSaveEdit(payload) {
    const updated = await campaignsApi.update(orgId, campaign.id, campaign.version, payload)
    campaignQuery.setData(updated)
    setEditing(false)
    invalidate(['campaigns', orgId])
    invalidate(['campaigns-summary', orgId])
    invalidate(['record-tasks', orgId])
  }

  async function handleDailySubmit(e) {
    e.preventDefault()
    setActionError(null)
    setBusy(true)
    try {
      await campaignsApi.upsertDaily(orgId, campaign.id, {
        metric_date: dailyForm.metric_date,
        spend: Number(dailyForm.spend || 0),
        impressions: Number(dailyForm.impressions || 0),
        clicks: Number(dailyForm.clicks || 0),
        leads_reported: Number(dailyForm.leads_reported || 0),
        conversions: Number(dailyForm.conversions || 0),
      })
      dailyQuery.reload()
      campaignQuery.reload()
      invalidate(['campaigns', orgId])
      invalidate(['campaigns-summary', orgId])
      setDailyForm((f) => ({ ...f, spend: '' }))
    } catch (err) {
      setActionError(err)
    } finally {
      setBusy(false)
    }
  }

  if (campaignQuery.loading) return <DetailSkeleton />
  if (!campaign) {
    return (
      <div>
        <ErrorBanner error={campaignQuery.error} onRetry={campaignQuery.reload} />
        <button type="button" className="btn secondary" onClick={() => navigate('/marketing/campaigns')}>← Campaigns</button>
      </div>
    )
  }

  const currency = campaign.currency || activeOrg?.base_currency || 'INR'
  const t = campaign.totals || {}
  const ctr = t.impressions > 0 ? ((t.clicks / t.impressions) * 100).toFixed(2) : null

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>
            {campaign.name} <StatusBadge status={campaign.status} label={CAMPAIGN_STATUS_LABELS[campaign.status] || campaign.status} />
          </h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            <span className="mono">{campaign.campaign_no}</span>
            {` · ${CAMPAIGN_PLATFORMS[campaign.platform] || campaign.platform}`}
            {campaign.for_whom === 'customer' && campaign.client_name && (
              <>
                {' · For '}
                <Link to={`/customers/${campaign.client_id}`}>{campaign.client_name}</Link>
                {campaign.spend_paid_by === 'agency' ? ' · Ad spend paid by us' : ' · Ad spend paid by the customer'}
              </>
            )}
          </p>
        </div>

        <div className="row-actions" style={{ margin: 0 }}>
          {canManage && campaign.status === 'draft' && (
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => runAction(() => campaignsApi.launch(orgId, campaign.id, campaign.version))}
            >
              Launch campaign
            </button>
          )}
          {canManage && campaign.status === 'live' && (
            <button
              type="button"
              className="btn secondary"
              disabled={busy}
              onClick={() => runAction(() => campaignsApi.pause(orgId, campaign.id, campaign.version))}
            >
              Pause
            </button>
          )}
          {canManage && campaign.status === 'paused' && (
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => runAction(() => campaignsApi.resume(orgId, campaign.id, campaign.version))}
            >
              Resume
            </button>
          )}
          {canManage && ['draft', 'live', 'paused'].includes(campaign.status) && (
            <button
              type="button"
              className="btn secondary"
              disabled={busy}
              onClick={() => setEditing((v) => !v)}
            >
              {editing ? 'Cancel edit' : 'Edit'}
            </button>
          )}
          {canManage && ['live', 'paused', 'pending_approval'].includes(campaign.status) && (
            <button
              type="button"
              className="btn danger-outline"
              disabled={busy}
              onClick={() => {
                if (window.confirm(`End "${campaign.name}" and stop its repeating tasks?`)) {
                  runAction(() => campaignsApi.end(orgId, campaign.id, campaign.version))
                }
              }}
            >
              End campaign
            </button>
          )}
          <Link className="btn secondary" to="/marketing/campaigns">← All campaigns</Link>
        </div>
      </div>

      <ErrorBanner error={actionError || campaignQuery.error} />

      {campaign.status === 'pending_approval' && (
        <div className="alert warning" style={{ marginBottom: 14 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
            <div>
              <strong>Waiting for budget approval.</strong> Requested budget:{' '}
              {formatMoney(campaign.pending_budget_amount ?? campaign.budget_amount, currency)}.
              {campaign.approved_budget_amount != null && (
                <> Previously approved cap: {formatMoney(campaign.approved_budget_amount, currency)}.</>
              )}
            </div>
            <div className="row-actions" style={{ margin: 0 }}>
              <button
                type="button"
                className="btn secondary small-btn"
                disabled={busy}
                onClick={() => setShowSendBack((v) => !v)}
              >
                Send back…
              </button>
              <button
                type="button"
                className="btn small-btn"
                disabled={busy}
                onClick={() => runAction(() => campaignsApi.approve(orgId, campaign.id, campaign.version))}
              >
                Approve budget
              </button>
            </div>
          </div>
          {showSendBack && (
            <form
              style={{ marginTop: 10, display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}
              onSubmit={async (e) => {
                e.preventDefault()
                if (!sendBackReason.trim()) return
                await runAction(() => campaignsApi.sendBack(orgId, campaign.id, campaign.version, sendBackReason.trim()))
                setShowSendBack(false)
                setSendBackReason('')
              }}
            >
              <input
                required
                placeholder="Reason for sending back…"
                value={sendBackReason}
                onChange={(e) => setSendBackReason(e.target.value)}
                style={{ flex: '1 1 260px' }}
              />
              <button type="submit" className="btn secondary small-btn" disabled={busy}>Confirm send back</button>
            </form>
          )}
        </div>
      )}

      {editing && (
        <CampaignForm
          initial={campaign}
          customers={customersQuery.data ?? []}
          owners={owners}
          orgUnits={unitsQuery.data ?? []}
          projects={projectsQuery.data ?? []}
          approvalLimit={settingsQuery.data?.ad_campaign_approval_limit ?? null}
          onSubmit={handleSaveEdit}
          onCancel={() => setEditing(false)}
        />
      )}

      <div className="mkt-tabs" role="tablist">
        {TABS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="tab"
            aria-selected={tab === key}
            className={`mkt-tab${tab === key ? ' active' : ''}`}
            onClick={() => setTab(key)}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'overview' && (
        <>
          <div className="mkt-summary-grid">
            <div className="mkt-kpi-card">
              <div className="mkt-kpi-label">Spend</div>
              <div className="mkt-kpi-value">{formatMoney(t.spend ?? 0, currency)}</div>
              <div className="mkt-kpi-sub">Budget {formatMoney(campaign.budget_amount, currency)} ({CAMPAIGN_BUDGET_TYPES[campaign.budget_type] || campaign.budget_type})</div>
            </div>
            <div className="mkt-kpi-card">
              <div className="mkt-kpi-label">Traffic</div>
              <div className="mkt-kpi-value">{t.clicks ?? 0} clicks</div>
              <div className="mkt-kpi-sub">{t.impressions ?? 0} impr.{ctr ? ` (${ctr}% CTR)` : ''}</div>
            </div>
            <div className="mkt-kpi-card">
              <div className="mkt-kpi-label">CRM leads</div>
              <div className="mkt-kpi-value">{t.leads ?? 0}</div>
              <div className="mkt-kpi-sub">{t.won_leads ?? 0} won · {t.leads_reported ?? 0} platform</div>
            </div>
            <div className="mkt-kpi-card">
              <div className="mkt-kpi-label">Cost per lead</div>
              <div className="mkt-kpi-value">{t.cost_per_lead != null ? formatMoney(t.cost_per_lead, currency) : '—'}</div>
            </div>
            <div className="mkt-kpi-card">
              <div className="mkt-kpi-label">Revenue & ROAS</div>
              <div className="mkt-kpi-value">{formatRoas(t.roas)}</div>
              <div className="mkt-kpi-sub">{formatMoney(t.revenue ?? 0, currency)}</div>
            </div>
          </div>

          <div className="panel" style={{ marginBottom: 16 }}>
            <h2 style={{ fontSize: 16, marginTop: 0 }}>Spend vs reported leads</h2>
            <SpendVsLeadsChart daily={daily} currency={currency} />
          </div>

          <div className="panel">
            <h2 style={{ fontSize: 16, marginTop: 0 }}>Campaign details</h2>
            <div className="details-grid">
              <div>
                <div className="detail-label">Objective</div>
                <div className="detail-value">{CAMPAIGN_OBJECTIVES[campaign.objective] || campaign.objective}</div>
              </div>
              <div>
                <div className="detail-label">Owner</div>
                <div className="detail-value">{campaign.owner_user_id ? (ownerName(campaign.owner_user_id) || 'Assigned') : '—'}</div>
              </div>
              <div>
                <div className="detail-label">Marketing team</div>
                <div className="detail-value">{campaign.team_unit_id ? (unitsById[campaign.team_unit_id] || 'Team') : '—'}</div>
              </div>
              <div>
                <div className="detail-label">Schedule</div>
                <div className="detail-value">
                  {campaign.start_date ? formatDate(campaign.start_date) : 'No start'} → {campaign.end_date ? formatDate(campaign.end_date) : 'Ongoing'}
                </div>
              </div>
              <div>
                <div className="detail-label">UTM tag</div>
                <div className="detail-value mono">{campaign.utm_campaign || '—'}</div>
              </div>
              <div>
                <div className="detail-label">Landing page</div>
                <div className="detail-value">
                  {campaign.landing_page_url ? <a href={campaign.landing_page_url} target="_blank" rel="noreferrer">{campaign.landing_page_url}</a> : '—'}
                </div>
              </div>
            </div>
            {(campaign.checklist || []).length > 0 && (
              <div style={{ marginTop: 14 }}>
                <div className="detail-label">Checklist repeating tasks {campaign.status === 'live' ? `(${campaign.recurring_rule_ids?.length || 0} active)` : '(active while live)'}</div>
                <div className="row-actions" style={{ marginTop: 6 }}>
                  {campaign.checklist.map((item) => (
                    <span key={item} className="badge info">{CHECKLIST_LABEL_BY_KEY[item] || item}</span>
                  ))}
                </div>
              </div>
            )}
            {campaign.notes && (
              <div style={{ marginTop: 14 }}>
                <div className="detail-label">Notes</div>
                <div className="detail-value" style={{ whiteSpace: 'pre-wrap' }}>{campaign.notes}</div>
              </div>
            )}
          </div>
        </>
      )}

      {tab === 'daily' && (
        <>
          {canManage && (
            <div className="row-actions" style={{ marginBottom: 12 }}>
              <button
                type="button"
                className="btn secondary"
                onClick={() => setShowCsvImport((v) => !v)}
              >
                {showCsvImport ? 'Hide CSV import' : 'Import Google Ads / Meta CSV'}
              </button>
            </div>
          )}

          {showCsvImport && canManage && (
            <DailyCsvImportModal
              orgId={orgId}
              campaignId={campaign.id}
              objective={campaign.objective}
              currency={currency}
              onLeadFile={canImportLeads ? (file) => {
                setLeadFile(file)
                setShowCsvImport(false)
                setShowLeadImport(true)
                setTab('leads')
              } : null}
              onImported={() => {
                dailyQuery.reload()
                campaignQuery.reload()
                invalidate(['campaigns', orgId])
                invalidate(['campaigns-summary', orgId])
              }}
              onClose={() => setShowCsvImport(false)}
            />
          )}

          {canManage && (
            <form className="panel" style={{ marginBottom: 16 }} onSubmit={handleDailySubmit}>
              <h3 style={{ fontSize: 16, marginTop: 0 }}>Record or update a day manually</h3>
              <div className="grid-3">
                <div className="field">
                  <label htmlFor="d-date">Date *</label>
                  <input id="d-date" type="date" required value={dailyForm.metric_date} onChange={(e) => setDailyForm((f) => ({ ...f, metric_date: e.target.value }))} />
                </div>
                <div className="field">
                  <label htmlFor="d-spend">Spend ({currency}) *</label>
                  <input id="d-spend" type="number" min="0" step="0.01" required value={dailyForm.spend} onChange={(e) => setDailyForm((f) => ({ ...f, spend: e.target.value }))} />
                </div>
                <div className="field">
                  <label htmlFor="d-impr">Impressions</label>
                  <input id="d-impr" type="number" min="0" value={dailyForm.impressions} onChange={(e) => setDailyForm((f) => ({ ...f, impressions: e.target.value }))} />
                </div>
              </div>
              <div className="grid-3">
                <div className="field">
                  <label htmlFor="d-clicks">Clicks</label>
                  <input id="d-clicks" type="number" min="0" value={dailyForm.clicks} onChange={(e) => setDailyForm((f) => ({ ...f, clicks: e.target.value }))} />
                </div>
                <div className="field">
                  <label htmlFor="d-leads">Platform leads reported</label>
                  <input id="d-leads" type="number" min="0" value={dailyForm.leads_reported} onChange={(e) => setDailyForm((f) => ({ ...f, leads_reported: e.target.value }))} />
                </div>
                <div className="field">
                  <label htmlFor="d-conv">Conversions</label>
                  <input id="d-conv" type="number" min="0" value={dailyForm.conversions} onChange={(e) => setDailyForm((f) => ({ ...f, conversions: e.target.value }))} />
                </div>
              </div>
              <button type="submit" className="btn" disabled={busy}>{busy ? 'Saving…' : 'Save daily entry'}</button>
            </form>
          )}

          <div className="panel" style={{ overflowX: 'auto' }}>
            {daily.length === 0 ? (
              <p className="muted small" style={{ margin: 0 }}>No daily results recorded yet.</p>
            ) : (
              <table>
                <thead>
                  <tr>
                    <th>Date</th>
                    <th style={{ textAlign: 'right' }}>Spend</th>
                    <th style={{ textAlign: 'right' }}>Impressions</th>
                    <th style={{ textAlign: 'right' }}>Clicks</th>
                    <th style={{ textAlign: 'right' }}>Leads reported</th>
                    <th style={{ textAlign: 'right' }}>Conversions</th>
                    <th>Source</th>
                  </tr>
                </thead>
                <tbody>
                  {[...daily].reverse().map((r) => (
                    <tr key={r.id} style={{ cursor: 'default' }}>
                      <td>{formatDate(r.metric_date)}</td>
                      <td style={{ textAlign: 'right' }}>{formatMoney(r.spend, currency)}</td>
                      <td style={{ textAlign: 'right' }}>{r.impressions}</td>
                      <td style={{ textAlign: 'right' }}>{r.clicks}</td>
                      <td style={{ textAlign: 'right' }}>{r.leads_reported}</td>
                      <td style={{ textAlign: 'right' }}>{r.conversions}</td>
                      <td className="muted small">{r.source === 'csv_import' ? 'CSV import' : 'Manual'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </>
      )}

      {tab === 'leads' && canImportLeads && (
        <div className="row-actions" style={{ marginBottom: 12 }}>
          <button type="button" className="btn secondary" onClick={() => setShowLeadImport((v) => !v)}>
            {showLeadImport ? 'Hide lead import' : 'Import leads from Meta lead form CSV'}
          </button>
        </div>
      )}

      {tab === 'leads' && canImportLeads && showLeadImport && (
        <MetaLeadImportPanel
          key={leadFile ? `${leadFile.fileName}-${leadFile.text.length}` : 'empty'}
          orgId={orgId}
          campaign={campaign}
          initialFile={leadFile}
          onImported={() => {
            leadsQuery.reload()
            campaignQuery.reload()
            invalidate(['leads', orgId])
            invalidate(['lead-imports', orgId])
            invalidate(['import-history', orgId])
            invalidate(['campaigns', orgId])
            invalidate(['campaigns-summary', orgId])
          }}
          onClose={() => { setShowLeadImport(false); setLeadFile(null) }}
        />
      )}

      {tab === 'leads' && (
        <div className="panel" style={{ overflowX: 'auto' }}>
          <h2 style={{ fontSize: 16, marginTop: 0 }}>Leads from this campaign</h2>
          {leadsQuery.loading ? (
            <p className="muted small">Loading leads…</p>
          ) : leads.length === 0 ? (
            <p className="muted small" style={{ margin: 0 }}>
              No CRM leads are linked to this campaign yet. Leads matching UTM tag <span className="mono">{campaign.utm_campaign || '—'}</span> or picked on a lead form appear here.
            </p>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Lead</th>
                  <th>Contact</th>
                  <th>Source</th>
                  <th>Campaign tag</th>
                  <th>Status</th>
                  <th>Added</th>
                </tr>
              </thead>
              <tbody>
                {leads.map((l) => (
                  <tr key={l.id} onClick={() => navigate(`/leads/${l.id}`)}>
                    <td className="mono small"><Link to={`/leads/${l.id}`} onClick={(e) => e.stopPropagation()}>{l.code}</Link></td>
                    <td>
                      <div>{l.contact_name || '—'}</div>
                      {l.company_name && <div className="muted small">{l.company_name}</div>}
                    </td>
                    <td className="small">{l.source || '—'}</td>
                    <td className="mono small">{l.campaign_ref || '—'}</td>
                    <td><StatusBadge status={l.status} /></td>
                    <td className="muted small">{formatDate(l.created_at.slice(0, 10))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      )}

      {tab === 'tasks' && (
        <RecordTasks
          orgId={orgId}
          subjectType="revenue.ad_campaign"
          subjectId={campaign.id}
          personName={ownerName}
          title="Campaign tasks"
          emptyText="Checklist repeating tasks appear here automatically once the campaign goes live."
        />
      )}

      {tab === 'files' && (
        <DocumentPanel
          orgId={orgId}
          subjectType={DOCUMENT_SUBJECTS.campaign}
          subjectId={campaign.id}
          canAttach={canManage}
          title="Creatives & campaign files"
          emptyText="Upload ad creatives, campaign briefs, and reports here."
        />
      )}
    </div>
  )
}
