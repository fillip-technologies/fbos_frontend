import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import { customFieldsApi } from '@/features/custom-fields/api.js'
import { FORMS } from '@/features/custom-fields/forms.js'
import { fieldCounts } from '@/features/custom-fields/utils.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'

export default function CustomFields() {
  const { orgId, activeOrg } = useActiveOrg()
  const live = useQuery(
    ['custom-fields', orgId, 'live'],
    ({ signal }) => customFieldsApi.list(orgId, { status: 'published' }, { signal }),
    { enabled: Boolean(orgId) },
  )
  const counts = useMemo(() => fieldCounts(live.data ?? []), [live.data])
  const known = live.data !== undefined
  const readyForms = FORMS.filter((f) => f.ready)
  const plannedForms = FORMS.filter((f) => !f.ready)
  const totalFields = readyForms.reduce((sum, f) => sum + (counts[f.code] || 0), 0)

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Custom fields</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Choose a form to configure extra sections and fields for {activeOrg ? `“${activeOrg.name}”` : 'your company'}.
            {known && ` ${totalFields} published field${totalFields === 1 ? '' : 's'} across ${readyForms.length} active forms.`}
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher />
        </div>
      </div>

      <ErrorBanner error={live.error} onRetry={live.reload} />

      <div className="cf-forms-grid">
        {readyForms.map((form) => {
          const count = counts[form.code] || 0
          const ruleHint = form.inputs?.length
            ? `Conditions: ${form.inputs.map((i) => i.label).join(', ')}`
            : 'Always shown'
          return (
            <Link key={form.code} to={`/custom-fields/${form.code}`} className="panel cf-form-card">
              <div>
                <div className="cf-form-card-top">
                  <span className="cf-form-card-group">{form.group}</span>
                  {known && (
                    <span className={`badge ${count ? 'open' : 'inactive'} cf-count-badge`}>
                      {count ? `${count} field${count === 1 ? '' : 's'}` : 'No fields yet'}
                    </span>
                  )}
                </div>
                <h2 className="cf-form-card-title">{form.name}</h2>
                <p className="muted small" style={{ margin: 0 }}>{form.screens}</p>
              </div>
              <div className="cf-form-card-foot">
                <span>{ruleHint}</span>
                <span className="cf-form-card-cta">Open builder</span>
              </div>
            </Link>
          )
        })}
      </div>

      {plannedForms.length > 0 && (
        <div className="panel">
          <div className="section-head">
            <div>
              <h2 style={{ fontSize: 16 }}>Planned forms</h2>
              <p className="form-panel-sub">Custom field support for these records is coming soon.</p>
            </div>
            <span className="badge inactive">Coming soon</span>
          </div>
          <div className="cf-planned-grid">
            {plannedForms.map((form) => (
              <div key={form.code} className="cf-planned-item">
                <div>
                  <div className="cf-form-card-group">{form.group}</div>
                  <strong style={{ fontSize: 14 }}>{form.name}</strong>
                  <div className="muted small">{form.screens}</div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
