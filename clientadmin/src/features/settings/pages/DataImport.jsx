import { useMemo } from 'react'
import { useSearchParams } from 'react-router-dom'
import { hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { HISTORY_SOURCES, IMPORT_SPECS } from '@/shared/api/imports.js'
import { useQuery } from '@/shared/api/useQuery.js'
import CsvImportWizard from '@/shared/components/CsvImportWizard.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDate } from '@/shared/utils/format.js'
import '@/shared/components/filter-chips.css'
import '@/features/settings/pages/dataImport.css'

// Settings → Data import: run a check-first CSV import across any allowed domain or review past jobs.
export default function DataImport() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const [params, setParams] = useSearchParams()

  const allowedSpecs = useMemo(() => IMPORT_SPECS.filter((s) => hasAccess(user, s.access)), [user])
  const allowedHistory = useMemo(() => HISTORY_SOURCES.filter((s) => hasAccess(user, s.access)), [user])
  // One row per sidebar section, in the order the kinds are listed (an order that also suits a first import).
  const groups = useMemo(() => {
    const byGroup = new Map()
    for (const spec of allowedSpecs) byGroup.set(spec.group, [...(byGroup.get(spec.group) || []), spec])
    return [...byGroup]
  }, [allowedSpecs])

  const tab = params.get('tab') === 'history' ? 'history' : 'import'
  const requestedType = params.get('type')
  const activeSpec = allowedSpecs.find((s) => s.key === requestedType) || allowedSpecs[0] || null

  const setTab = (next) => {
    const p = {}
    if (next === 'history') p.tab = 'history'
    else if (activeSpec) p.type = activeSpec.key
    setParams(p, { replace: true })
  }

  const selectType = (key) => setParams({ type: key }, { replace: true })

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Data import</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Bring records in from CSV spreadsheets. Every file is validated row by row before anything is saved.
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher />
        </div>
      </div>

      <div className="two-level-nav">
        <div className="version-tabs" role="tablist" aria-label="Data import views">
          <button type="button" role="tab" aria-selected={tab === 'import'} className={`version-tab${tab === 'import' ? ' active' : ''}`} onClick={() => setTab('import')}>
            Run import
          </button>
          <button type="button" role="tab" aria-selected={tab === 'history'} className={`version-tab${tab === 'history' ? ' active' : ''}`} onClick={() => setTab('history')}>
            Past jobs
          </button>
        </div>
      </div>

      {tab === 'history' ? (
        <PastJobs orgId={orgId} sources={allowedHistory} />
      ) : !activeSpec ? (
        <div className="panel">No import types are available with your current access.</div>
      ) : (
        <>
          <div className="import-kinds" aria-label="What to import">
            {groups.map(([group, specs]) => (
              <div key={group} className="import-kind-group" role="group" aria-label={group}>
                <span className="import-kind-group-name">{group}</span>
                <div className="filter-chips">
                  {specs.map((spec) => (
                    <button
                      key={spec.key}
                      type="button"
                      aria-pressed={spec.key === activeSpec.key}
                      className={`filter-chip${spec.key === activeSpec.key ? ' active' : ''}`}
                      onClick={() => selectType(spec.key)}
                    >
                      {spec.label}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
          <CsvImportWizard key={activeSpec.key} spec={activeSpec} embedded />
        </>
      )}
    </div>
  )
}

function PastJobs({ orgId, sources }) {
  const history = useQuery(
    ['import-history', orgId, sources.map((s) => s.key).join(',')],
    async ({ signal }) => {
      const settled = await Promise.allSettled(
        sources.map(async (src) => {
          const rows = await src.fetch(orgId, { signal })
          return (rows || []).map((job) => ({
            ...job,
            _area: src.area,
            _kindLabel: src.kindLabel(job),
          }))
        }),
      )
      const jobs = []
      const errors = []
      settled.forEach((res, i) => {
        if (res.status === 'fulfilled') jobs.push(...res.value)
        else errors.push(`${sources[i].area}: ${res.reason?.message || 'Could not load'}`)
      })
      jobs.sort((a, b) => String(b.started_at || '').localeCompare(String(a.started_at || '')))
      return { jobs, errors }
    },
    { enabled: Boolean(orgId) && sources.length > 0 },
  )

  return (
    <div>
      <ErrorBanner error={history.error} onRetry={history.reload} />
      {history.data?.errors?.length > 0 && (
        <div className="alert warning" style={{ marginBottom: 12 }}>
          {history.data.errors.map((m) => <div key={m}>{m}</div>)}
        </div>
      )}
      <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>Area</th>
              <th>Kind</th>
              <th>File</th>
              <th>Started</th>
              <th>Status</th>
              <th>Rows</th>
              <th>Added</th>
              <th>Updated</th>
              <th>Left out</th>
            </tr>
          </thead>
          <tbody>
            {history.loading ? (
              <TableSkeleton cols={9} />
            ) : (history.data?.jobs ?? []).length === 0 ? (
              <tr><td colSpan={9} className="center-note">No import jobs recorded yet.</td></tr>
            ) : (
              history.data.jobs.map((j) => (
                <tr key={`${j._area}-${j.id}`}>
                  <td className="small muted">{j._area}</td>
                  <td>{j._kindLabel}</td>
                  <td>
                    {j.file_name}
                    {j.failure && <div className="small" style={{ color: 'var(--danger)' }}>{j.failure}</div>}
                  </td>
                  <td className="muted small">{j.started_at ? formatDate(j.started_at.slice(0, 10)) : '—'} · {j.started_by?.name || '—'}</td>
                  <td>
                    <StatusBadge
                      status={j.status === 'checking' ? 'draft' : j.status === 'imported' ? 'done' : 'failed'}
                      label={j.status === 'checking' ? 'Not imported' : j.status === 'imported' ? 'Imported' : 'Failed'}
                    />
                  </td>
                  <td>{Number(j.total_rows ?? 0).toLocaleString('en-IN')}</td>
                  <td>{Number(j.created ?? 0).toLocaleString('en-IN')}</td>
                  <td>{Number(j.updated ?? 0).toLocaleString('en-IN')}</td>
                  <td>{Number(j.skipped ?? 0).toLocaleString('en-IN')}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  )
}
