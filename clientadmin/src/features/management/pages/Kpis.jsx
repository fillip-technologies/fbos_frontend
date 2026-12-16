import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { kpisApi, planningApi } from '@/features/management/api.js'
import KpiActuals from '@/features/management/components/KpiActuals.jsx'
import KpiLibrary from '@/features/management/components/KpiLibrary.jsx'
import KpiTargets from '@/features/management/components/KpiTargets.jsx'
import { byStart, covering } from '@/features/management/utils.js'
import { orgUnitsApi } from '@/features/org-units/api.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { invalidate, useLookup, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { todayIso } from '@/shared/utils/dates.js'
import { formatDate } from '@/shared/utils/format.js'

// KPIs, the targets set for the company, each unit and each person, and the values recorded
// against them. The Scorecard (Insights) shows how goals do with these numbers.
export default function Kpis() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const canReadKpis = hasAccess(user, ACCESS.kpis)
  const canManageKpis = hasAccess(user, ACCESS.manageKpis)
  const canReadTargets = hasAccess(user, ACCESS.kpiTargets)
  const canManageTargets = hasAccess(user, ACCESS.manageKpiTargets)
  const canReadResults = hasAccess(user, ACCESS.kpiResults)
  const canRecord = hasAccess(user, ACCESS.recordKpiValues)
  const tabs = [
    ...(canReadKpis ? [['library', 'KPIs']] : []),
    ...(canReadTargets ? [['targets', 'Targets']] : []),
    ...(canReadResults ? [['actuals', 'Recorded values']] : []),
  ]
  const [params, setParams] = useSearchParams()
  const wanted = params.get('tab')
  const tab = tabs.some(([k]) => k === wanted) ? wanted : tabs[0]?.[0]
  const setTab = (next) => setParams(next === tabs[0]?.[0] ? {} : { tab: next }, { replace: true })
  const [creating, setCreating] = useState(false)
  const [yearId, setYearId] = useState('')
  const [periodId, setPeriodId] = useState('')

  const kpis = useQuery(['kpis', orgId], ({ signal }) => kpisApi.list(orgId, { signal }), { enabled: Boolean(orgId && canReadKpis) })
  const units = useLookup(['org-units', orgId, 'all'], ({ signal }) => orgUnitsApi.listAll(orgId, { signal }), {
    enabled: Boolean(orgId && hasAccess(user, ACCESS.orgUnits)),
  })
  const people = useLookup(['users', orgId, 'structure'], ({ signal }) => orgUnitsApi.listPeople(orgId, { signal }), {
    enabled: Boolean(orgId && hasAccess(user, ACCESS.users)),
  })
  const goals = useQuery(['mgmt-goals', orgId], ({ signal }) => planningApi.goals(orgId, { limit: 100 }, { signal }), {
    enabled: Boolean(orgId && hasAccess(user, ACCESS.goals)),
  })
  const needsPeriod = tab === 'targets' || tab === 'actuals'
  const years = useLookup(['mgmt-years', orgId], ({ signal }) => planningApi.fiscalYears(orgId, { signal }).then(byStart), {
    enabled: Boolean(orgId && needsPeriod),
  })
  const periods = useLookup(['mgmt-periods', orgId, yearId], ({ signal }) => planningApi.periods(orgId, yearId, { signal }).then(byStart), {
    enabled: Boolean(orgId && yearId && needsPeriod),
  })

  // Open on the year covering today, then on its quarter covering today (as the Scorecard does).
  useEffect(() => {
    if (!yearId && years.data?.length) setYearId(covering(years.data, todayIso()).id)
  }, [years.data, yearId])
  useEffect(() => {
    if (!periods.data?.length || periods.data.some((p) => p.id === periodId)) return
    const quarters = periods.data.filter((p) => p.period_type === 'quarter')
    setPeriodId(covering(quarters.length ? quarters : periods.data, todayIso()).id)
  }, [periods.data, periodId])

  const activeUnits = (units.data ?? []).filter((u) => u.status !== 'inactive').sort((a, b) => a.name.localeCompare(b.name))
  const activePeople = (people.data ?? []).filter((p) => p.status !== 'inactive' && p.status !== 'deactivated')
    .sort((a, b) => (a.name || a.email || '').localeCompare(b.name || b.email || ''))
  const period = (periods.data ?? []).find((p) => p.id === periodId) || null
  const reloadKpis = () => invalidate(['kpis', orgId])

  const createLabel = { library: canManageKpis && '+ KPI', targets: canManageTargets && '+ Targets', actuals: canRecord && '+ Value' }[tab]

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>KPIs &amp; targets</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            What the company measures, the target for the company, each department, team and person, and the values recorded against them.
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher />
          {createLabel && <button className="btn" onClick={() => setCreating(true)} disabled={needsPeriod && !period}>{createLabel}</button>}
        </div>
      </div>

      {tabs.length > 1 && (
        <div className="version-tabs" role="tablist" aria-label="KPI views" style={{ marginBottom: 16 }}>
          {tabs.map(([key, label]) => (
            <button key={key} type="button" role="tab" aria-selected={tab === key} className={`version-tab${tab === key ? ' active' : ''}`}
              onClick={() => { setCreating(false); setTab(key) }}>
              {label}
            </button>
          ))}
        </div>
      )}

      {needsPeriod && (
        <>
          <ErrorBanner error={years.error || periods.error} />
          {!years.loading && !years.data?.length ? (
            <div className="panel center-note">No fiscal year yet. Create one under Planning first: targets and values belong to a period.</div>
          ) : (
            <div className="toolbar" style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <select value={yearId} onChange={(e) => { setYearId(e.target.value); setPeriodId('') }} aria-label="Fiscal year">
                {(years.data ?? []).map((y) => <option key={y.id} value={y.id}>{y.code}</option>)}
              </select>
              <select value={periodId} onChange={(e) => setPeriodId(e.target.value)} aria-label="Period">
                {(periods.data ?? []).map((p) => (
                  <option key={p.id} value={p.id}>{p.name} ({formatDate(p.start_date)} – {formatDate(p.end_date)}){p.status === 'closed' ? ' · closed' : ''}</option>
                ))}
              </select>
            </div>
          )}
        </>
      )}

      {tab === 'library' && (
        <KpiLibrary orgId={orgId} kpis={kpis} people={activePeople} units={activeUnits} canManage={canManageKpis}
          onChanged={reloadKpis} creating={creating} onCloseCreate={() => setCreating(false)} />
      )}
      {tab === 'targets' && years.data?.length > 0 && (
        <KpiTargets orgId={orgId} period={period} kpis={kpis.data ?? []} units={activeUnits} people={activePeople}
          goals={goals.data?.data ?? []} canManage={canManageTargets} canCalculate={canManageKpis} canReadResults={canReadResults}
          creating={creating} onCloseCreate={() => setCreating(false)} />
      )}
      {tab === 'actuals' && years.data?.length > 0 && (
        <KpiActuals orgId={orgId} period={period} kpis={kpis.data ?? []} units={activeUnits} people={activePeople}
          canRecord={canRecord} creating={creating} onCloseCreate={() => setCreating(false)} />
      )}
      {!tab && <div className="panel center-note">You don&rsquo;t have access to KPIs.</div>}
    </div>
  )
}
