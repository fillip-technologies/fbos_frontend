import '@/features/marketing/marketing.css'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { customersApi } from '@/features/customers/api.js'
import useOwners from '@/features/customers/useOwners.js'
import { projectsApi } from '@/features/delivery/api.js'
import { campaignsApi } from '@/features/marketing/api.js'
import {
  CAMPAIGN_FOR_WHOM,
  CAMPAIGN_PLATFORMS,
  CAMPAIGN_STATUS_LABELS,
  formatMoney,
  formatRoas,
} from '@/features/marketing/campaigns.js'
import CampaignForm from '@/features/marketing/components/CampaignForm.jsx'
import DailyCsvImportModal from '@/features/marketing/components/DailyCsvImportModal.jsx'
import LegacyLeadMatchesModal from '@/features/marketing/components/LegacyLeadMatchesModal.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { orgUnitsApi } from '@/features/org-units/api.js'
import { billingSettingsApi } from '@/features/tax/api.js'
import { invalidate, useLookup, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PageSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { usePageSlice } from '@/shared/api/usePaging.js'
import Pager from '@/shared/components/Pager.jsx'

export default function Campaigns() {
  const navigate = useNavigate()
  const { user: me } = useAuth()
  const { orgId, activeOrg } = useActiveOrg()

  const canManage = hasAccess(me, ACCESS.manageCampaigns)
  const canReadCustomers = hasAccess(me, ACCESS.customers)
  const canReadProjects = hasAccess(me, ACCESS.projects)
  const canReadUnits = hasAccess(me, ACCESS.orgUnits)
  const canReadSettings = hasAccess(me, ACCESS.taxSetup)

  const [filters, setFilters] = useState({
    platform: '',
    for_whom: '',
    client_id: '',
    status: '',
    q: '',
  })
  const [panel, setPanel] = useState(null) // null | 'create' | 'import' | 'legacy'
  const [notice, setNotice] = useState(null)

  const queryParams = Object.fromEntries(
    Object.entries(filters).filter(([, v]) => String(v || '').trim() !== ''),
  )

  const listQuery = useQuery(
    ['campaigns', orgId, queryParams],
    ({ signal }) => campaignsApi.list(orgId, queryParams, { signal }),
    { enabled: Boolean(orgId) },
  )
  const summaryQuery = useQuery(
    ['campaigns-summary', orgId, queryParams],
    ({ signal }) => campaignsApi.summary(orgId, queryParams, { signal }),
    { enabled: Boolean(orgId) },
  )
  const legacyQuery = useLookup(
    ['campaigns-legacy-matches', orgId],
    ({ signal }) => campaignsApi.legacyMatches(orgId, { signal }).catch(() => []),
    { enabled: Boolean(orgId && canManage) },
  )
  const customersQuery = useLookup(
    ['customers-all', orgId],
    ({ signal }) => customersApi.listAll(orgId, { signal }).catch(() => []),
    { enabled: Boolean(orgId && canReadCustomers) },
  )
  const projectsQuery = useLookup(
    ['projects', orgId, 'options'],
    ({ signal }) => projectsApi.options(orgId, { signal }).catch(() => []),
    { enabled: Boolean(orgId && canReadProjects) },
  )
  const unitsQuery = useLookup(
    ['org-units', orgId, 'all'],
    ({ signal }) => orgUnitsApi.listAll(orgId, { signal }).catch(() => []),
    { enabled: Boolean(orgId && canReadUnits) },
  )
  const settingsQuery = useLookup(
    ['billing-settings', orgId],
    ({ signal }) => billingSettingsApi.get(orgId, { signal }).catch(() => null),
    { enabled: Boolean(orgId && canReadSettings) },
  )
  const { owners } = useOwners(orgId)

  const campaigns = listQuery.data?.data ?? []
  const pagedCampaigns = usePageSlice(campaigns)
  const sum = summaryQuery.data
  const legacySuggestions = legacyQuery.data ?? []
  const customers = customersQuery.data ?? []
  const currency = activeOrg?.base_currency || 'INR'

  const setFilter = (k, v) => setFilters((prev) => ({ ...prev, [k]: v }))

  async function handleCreate(payload) {
    const created = await campaignsApi.create(orgId, payload)
    invalidate(['campaigns', orgId])
    invalidate(['campaigns-summary', orgId])
    setPanel(null)
    navigate(`/marketing/campaigns/${created.id}`)
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Campaigns</h1>
          {activeOrg && <p className="muted small" style={{ margin: '4px 0 0' }}>In “{activeOrg.name}” · Marketing spend, leads, and ROI</p>}
        </div>
        {canManage && (
          <div className="row-actions" style={{ margin: 0 }}>
            <button
              type="button"
              className="btn secondary"
              onClick={() => setPanel((p) => (p === 'import' ? null : 'import'))}
            >
              {panel === 'import' ? 'Close import' : 'Import CSV'}
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => setPanel((p) => (p === 'create' ? null : 'create'))}
            >
              {panel === 'create' ? 'Cancel' : '+ New campaign'}
            </button>
          </div>
        )}
      </div>

      <ErrorBanner error={listQuery.error || summaryQuery.error} onRetry={listQuery.reload} />
      {notice && <div className="alert success" style={{ marginBottom: 12 }}>{notice}</div>}

      {canManage && legacySuggestions.length > 0 && panel !== 'legacy' && (
        <div className="alert info" style={{ marginBottom: 14, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <span>
            <strong>{legacySuggestions.reduce((acc, s) => acc + s.lead_count, 0)} existing lead(s)</strong> across {legacySuggestions.length} campaign tag(s) can be linked to campaigns.
          </span>
          <button type="button" className="btn secondary small-btn" onClick={() => setPanel('legacy')}>
            Review & link leads…
          </button>
        </div>
      )}

      {panel === 'legacy' && (
        <LegacyLeadMatchesModal
          orgId={orgId}
          suggestions={legacySuggestions}
          campaigns={campaigns}
          onApplied={(res) => {
            setPanel(null)
            setNotice(`Linked ${res.updated_leads} lead(s) across ${res.matched_groups} campaign tag(s).`)
            invalidate(['campaigns', orgId])
            invalidate(['campaigns-summary', orgId])
            invalidate(['campaigns-legacy-matches', orgId])
            invalidate(['leads', orgId])
          }}
          onClose={() => setPanel(null)}
        />
      )}

      {panel === 'import' && (
        <DailyCsvImportModal
          orgId={orgId}
          currency={currency}
          onImported={() => {
            invalidate(['campaigns', orgId])
            invalidate(['campaigns-summary', orgId])
            listQuery.reload()
            summaryQuery.reload()
          }}
          onClose={() => setPanel(null)}
        />
      )}

      {panel === 'create' && (
        <CampaignForm
          customers={customers}
          owners={owners}
          orgUnits={unitsQuery.data ?? []}
          projects={projectsQuery.data ?? []}
          approvalLimit={settingsQuery.data?.ad_campaign_approval_limit ?? null}
          onSubmit={handleCreate}
          onCancel={() => setPanel(null)}
        />
      )}

      {sum && (
        <div className="mkt-summary-grid">
          <div className="mkt-kpi-card">
            <div className="mkt-kpi-label">Campaigns</div>
            <div className="mkt-kpi-value">{sum.campaign_count}</div>
            <div className="mkt-kpi-sub">{sum.live_count} live</div>
          </div>
          <div className="mkt-kpi-card">
            <div className="mkt-kpi-label">Total spend</div>
            <div className="mkt-kpi-value">{formatMoney(sum.total_spend, currency)}</div>
          </div>
          <div className="mkt-kpi-card">
            <div className="mkt-kpi-label">CRM leads</div>
            <div className="mkt-kpi-value">{sum.total_leads}</div>
            <div className="mkt-kpi-sub">{sum.won_leads} won</div>
          </div>
          <div className="mkt-kpi-card">
            <div className="mkt-kpi-label">Cost per lead</div>
            <div className="mkt-kpi-value">{sum.cost_per_lead != null ? formatMoney(sum.cost_per_lead, currency) : '—'}</div>
          </div>
          <div className="mkt-kpi-card">
            <div className="mkt-kpi-label">Attributed revenue</div>
            <div className="mkt-kpi-value">{formatMoney(sum.total_revenue, currency)}</div>
          </div>
          <div className="mkt-kpi-card">
            <div className="mkt-kpi-label">ROAS</div>
            <div className="mkt-kpi-value">{formatRoas(sum.roas)}</div>
          </div>
        </div>
      )}

      <div className="panel" style={{ marginBottom: 14 }}>
        <div className="grid-4" style={{ gap: 10 }}>
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="flt-platform">Platform</label>
            <select id="flt-platform" value={filters.platform} onChange={(e) => setFilter('platform', e.target.value)}>
              <option value="">All platforms</option>
              {Object.entries(CAMPAIGN_PLATFORMS).map(([k, label]) => (
                <option key={k} value={k}>{label}</option>
              ))}
            </select>
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="flt-for">Audience</label>
            <select id="flt-for" value={filters.for_whom} onChange={(e) => setFilter('for_whom', e.target.value)}>
              <option value="">Company & customer</option>
              {Object.entries(CAMPAIGN_FOR_WHOM).map(([k, label]) => (
                <option key={k} value={k}>{label}</option>
              ))}
            </select>
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="flt-status">Status</label>
            <select id="flt-status" value={filters.status} onChange={(e) => setFilter('status', e.target.value)}>
              <option value="">All statuses</option>
              {Object.entries(CAMPAIGN_STATUS_LABELS).map(([k, label]) => (
                <option key={k} value={k}>{label}</option>
              ))}
            </select>
          </div>
          <div className="field" style={{ marginBottom: 0 }}>
            <label htmlFor="flt-q">Search</label>
            <input
              id="flt-q"
              value={filters.q}
              onChange={(e) => setFilter('q', e.target.value)}
              placeholder="Name, code, UTM tag…"
            />
          </div>
        </div>
        {customers.length > 0 && (
          <div className="field" style={{ marginTop: 10, marginBottom: 0, maxWidth: 320 }}>
            <label htmlFor="flt-client">Customer filter</label>
            <select id="flt-client" value={filters.client_id} onChange={(e) => setFilter('client_id', e.target.value)}>
              <option value="">All customers</option>
              {customers.map((c) => (
                <option key={c.id} value={c.id}>{c.name}</option>
              ))}
            </select>
          </div>
        )}
      </div>

      {listQuery.loading && !campaigns.length ? (
        <PageSkeleton />
      ) : !campaigns.length ? (
        <div className="panel">
          <p className="muted" style={{ margin: 0 }}>
            No marketing campaigns match these filters yet. Click <strong>+ New campaign</strong> to plan your first campaign.
          </p>
        </div>
      ) : (
        <>
        <div className="panel" style={{ overflowX: 'auto' }}>
          <table>
            <thead>
              <tr>
                <th>Campaign</th>
                <th>Platform</th>
                <th>Audience</th>
                <th>Budget</th>
                <th>Status</th>
                <th style={{ textAlign: 'right' }}>Spend</th>
                <th style={{ textAlign: 'right' }}>Leads</th>
                <th style={{ textAlign: 'right' }}>CPL</th>
                <th style={{ textAlign: 'right' }}>Revenue</th>
                <th style={{ textAlign: 'right' }}>ROAS</th>
              </tr>
            </thead>
            <tbody>
              {pagedCampaigns.rows.map((c) => (
                <tr key={c.id} onClick={() => navigate(`/marketing/campaigns/${c.id}`)}>
                  <td>
                    <Link to={`/marketing/campaigns/${c.id}`} onClick={(e) => e.stopPropagation()} style={{ fontWeight: 600 }}>
                      {c.name}
                    </Link>
                    <div className="muted small mono">{c.campaign_no}{c.utm_campaign ? ` · ${c.utm_campaign}` : ''}</div>
                  </td>
                  <td>{CAMPAIGN_PLATFORMS[c.platform] || c.platform}</td>
                  <td>{c.for_whom === 'customer' ? (c.client_name || 'Customer') : 'Our company'}</td>
                  <td>
                    {formatMoney(c.budget_amount, c.currency)}
                    <div className="muted small">{c.budget_type}</div>
                  </td>
                  <td>
                    <StatusBadge status={c.status} label={CAMPAIGN_STATUS_LABELS[c.status] || c.status} />
                  </td>
                  <td style={{ textAlign: 'right' }}>{formatMoney(c.totals?.spend ?? 0, c.currency)}</td>
                  <td style={{ textAlign: 'right' }}>
                    {c.totals?.leads ?? 0}
                    {(c.totals?.won_leads ?? 0) > 0 && <div className="muted small">{c.totals.won_leads} won</div>}
                  </td>
                  <td style={{ textAlign: 'right' }}>{c.totals?.cost_per_lead != null ? formatMoney(c.totals.cost_per_lead, c.currency) : '—'}</td>
                  <td style={{ textAlign: 'right' }}>{formatMoney(c.totals?.revenue ?? 0, c.currency)}</td>
                  <td style={{ textAlign: 'right', fontWeight: 600 }}>{formatRoas(c.totals?.roas)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Pager {...pagedCampaigns.pagerProps} />
        </>
      )}
    </div>
  )
}
