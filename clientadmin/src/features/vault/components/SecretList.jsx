import { useEffect, useRef, useState } from 'react'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { KIND_LABELS, SCOPE_LABELS, VAULT_KINDS, VAULT_SCOPES, safeHttpUrl, vaultApi } from '@/features/vault/api.js'
import useVaultLookups from '@/features/vault/components/useVaultLookups.js'
import '@/features/vault/vault.css'
import { useNumberedPaging } from '@/shared/api/usePaging.js'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import Pager from '@/shared/components/Pager.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import { timeAgo } from '@/shared/utils/dates.js'
import { formatDateTime } from '@/shared/utils/format.js'

const LEVEL_TONE = {
  view: 'open',
  edit: 'active',
  manage: 'medium',
}

export function VaultAccessBadge({ level, canManage }) {
  if (level) {
    return <span className={`badge ${LEVEL_TONE[level] || ''}`}>{level}</span>
  }
  if (canManage) {
    return <span className="badge amber">Break-glass</span>
  }
  return <span className="muted small">—</span>
}

function ScopeSummary({ item, lookups }) {
  if (item.scope === 'company') {
    return <span>Company</span>
  }
  if (item.scope === 'client') {
    return (
      <span>
        {lookups.customerName(item.client_id, item.client_name)}
        {item.client_status && item.client_status !== 'active' && (
          <span className={`badge ${item.client_status}`} style={{ marginLeft: 6 }}>{item.client_status}</span>
        )}
      </span>
    )
  }
  const projectLabel = lookups.projectName(item.work_unit_id, item.project_name)
  const clientLabel = item.client_name || (item.client_id ? lookups.customerName(item.client_id) : null)
  return (
    <div>
      <div>{projectLabel}</div>
      {clientLabel && <div className="muted small">{clientLabel}</div>}
    </div>
  )
}

export default function SecretList({
  orgId,
  scope = null,
  clientId = null,
  workUnitId = null,
  title = null,
  subtitle = null,
  addLabel = '+ Add secret',
  onAdd = null,
  onSelect,
  showScopeFilter = !scope,
  showScopeColumn = scope !== 'company' && !workUnitId,
  pageSize = 25,
}) {
  const { user: me } = useAuth()
  const lookups = useVaultLookups(orgId)
  const canCreate = hasAccess(me, ACCESS.vaultWrite)
  const canBreakGlass = hasAccess(me, ACCESS.vaultManage)

  const [searchInput, setSearchInput] = useState('')
  const [debouncedQ, setDebouncedQ] = useState('')
  const [scopeFilter, setScopeFilter] = useState('')
  const [kindFilter, setKindFilter] = useState('')
  const [includeArchived, setIncludeArchived] = useState(false)
  const debounceTimer = useRef(null)

  const paging = useNumberedPaging(pageSize)
  const { page, limit } = paging

  const effectiveScope = scope || scopeFilter || undefined
  const queryParams = {
    page,
    limit,
    scope: effectiveScope,
    client_id: clientId || undefined,
    work_unit_id: workUnitId || undefined,
    kind: kindFilter || undefined,
    q: debouncedQ.trim() || undefined,
    include_archived: includeArchived ? true : undefined,
  }

  const { data, error, loading, refreshing, reload } = useQuery(
    ['vault', orgId, 'list', queryParams],
    ({ signal }) => vaultApi.list(orgId, queryParams, { signal }),
    { enabled: Boolean(orgId), keepPrevious: true }
  )

  const rows = data?.data ?? []
  const colCount = showScopeColumn ? 8 : 7

  useEffect(() => () => clearTimeout(debounceTimer.current), [])

  function handleSearchChange(val) {
    setSearchInput(val)
    clearTimeout(debounceTimer.current)
    debounceTimer.current = setTimeout(() => {
      paging.reset()
      setDebouncedQ(val)
    }, 200)
  }

  return (
    <section>
      {(title || (canCreate && onAdd)) && (
        <div className="vault-section-head">
          <div>
            {title && <h3>{title}</h3>}
            {subtitle && <p className="muted small" style={{ margin: '2px 0 0' }}>{subtitle}</p>}
          </div>
          {canCreate && onAdd && (
            <button type="button" className="btn secondary small-btn" onClick={onAdd}>
              {addLabel}
            </button>
          )}
        </div>
      )}

      <div className="toolbar">
        <input
          type="search"
          placeholder="Search name, username, URL..."
          aria-label="Search secrets"
          value={searchInput}
          onChange={(e) => handleSearchChange(e.target.value)}
        />
        {showScopeFilter && (
          <select
            aria-label="Filter scope"
            value={scopeFilter}
            onChange={(e) => {
              paging.reset()
              setScopeFilter(e.target.value)
            }}
          >
            <option value="">All scopes</option>
            {VAULT_SCOPES.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
        )}
        <select
          aria-label="Filter kind"
          value={kindFilter}
          onChange={(e) => {
            paging.reset()
            setKindFilter(e.target.value)
          }}
        >
          <option value="">All kinds</option>
          {VAULT_KINDS.map((k) => (
            <option key={k.value} value={k.value}>{k.label}</option>
          ))}
        </select>
        <label className="inline-check">
          <input
            type="checkbox"
            checked={includeArchived}
            onChange={(e) => {
              paging.reset()
              setIncludeArchived(e.target.checked)
            }}
          />
          Include archived
        </label>
      </div>

      <ErrorBanner error={error} onRetry={reload} />

      <div className={`panel${refreshing ? ' is-refreshing' : ''}`} style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>Secret</th>
              <th>Kind</th>
              {showScopeColumn && <th>{scope === 'client' ? 'Customer' : scope === 'project' ? 'Project' : 'Client / Project'}</th>}
              <th>Username</th>
              <th>URL</th>
              <th>Updated</th>
              <th>My access</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <TableSkeleton cols={colCount} rows={5} />
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={colCount} className="center-note">
                  {debouncedQ || kindFilter || scopeFilter || includeArchived
                    ? 'No credentials match your filters.'
                    : canCreate && onAdd
                      ? 'No credentials yet. Use the add button to store the first one.'
                      : 'No credentials shared with you here.'}
                </td>
              </tr>
            ) : (
              rows.map((item) => {
                const href = safeHttpUrl(item.url)
                return (
                  <tr key={item.id} onClick={() => onSelect(item)}>
                    <td>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                        <strong>{item.name}</strong>
                        {item.archived_at && <span className="badge archived">Archived</span>}
                      </div>
                      {item.description && <div className="muted small">{item.description}</div>}
                    </td>
                    <td>
                      <div>{KIND_LABELS[item.kind] || item.kind}</div>
                      {!showScopeColumn && <div className="muted small">{SCOPE_LABELS[item.scope] || item.scope}</div>}
                    </td>
                    {showScopeColumn && (
                      <td>
                        <div className="muted small">{SCOPE_LABELS[item.scope] || item.scope}</div>
                        <ScopeSummary item={item} lookups={lookups} />
                      </td>
                    )}
                    <td>
                      {item.username ? <span className="mono">{item.username}</span> : <span className="muted">—</span>}
                    </td>
                    <td>
                      {href ? (
                        <a
                          href={href}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="small"
                          onClick={(e) => e.stopPropagation()}
                        >
                          {item.url}
                        </a>
                      ) : item.url ? (
                        <span className="muted small">{item.url}</span>
                      ) : (
                        <span className="muted">—</span>
                      )}
                    </td>
                    <td title={formatDateTime(item.updated_at)}>
                      <span className="mono">v{item.current_version ?? 1}</span>
                      <div className="muted small">{timeAgo(item.updated_at)}</div>
                    </td>
                    <td>
                      <VaultAccessBadge level={item.my_level} canManage={canBreakGlass} />
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        className="btn secondary small-btn"
                        onClick={(e) => {
                          e.stopPropagation()
                          onSelect(item)
                        }}
                      >
                        Open
                      </button>
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>

      <Pager {...paging.pagerProps(data)} />
    </section>
  )
}
