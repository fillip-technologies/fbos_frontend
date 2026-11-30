import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { accessApi } from '@/features/access/api.js'
import { ABILITIES, peopleAccess } from '@/features/access/permissions.js'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'

// Who has what access, one row per person: their roles, and what that adds up to in everyday words.
// "Who can…" narrows the list to the people who can do one thing, which answers "who can approve work?".
// A person's own Access tab (under Users) still has the exact permissions, teams and end dates.
async function loadEveryone(orgId, signal) {
  const users = []
  let cursor
  do {
    const page = await accessApi.people(orgId, { limit: 100, status: 'active', cursor }, { signal })
    users.push(...page.data)
    cursor = page.page?.has_more ? page.page.next_cursor : null
  } while (cursor && users.length < 500)

  // Each person's effective permissions, a few at a time; one that fails is marked unread, not empty.
  const byUser = {}
  for (let i = 0; i < users.length; i += 8) {
    await Promise.all(
      users.slice(i, i + 8).map((u) =>
        accessApi.personAccess(orgId, u.id, { signal }).then(
          (res) => { byUser[u.id] = res.permissions ?? [] },
          () => {}
        )
      )
    )
  }
  return { users, byUser }
}

export default function PeopleAccess({ orgId, catalog, roles }) {
  const { data, error, loading, reload } = useQuery(['people-access', orgId], ({ signal }) => loadEveryone(orgId, signal), { enabled: Boolean(orgId) })
  const [ability, setAbility] = useState('')
  const [search, setSearch] = useState('')

  const rows = useMemo(() => {
    if (!data) return []
    const roleNames = Object.fromEntries(roles.map((r) => [r.code, r.name]))
    return peopleAccess(data.users, data.byUser, catalog.map((p) => p.code), roleNames)
  }, [data, catalog, roles])

  const term = search.trim().toLowerCase()
  const shown = rows.filter((r) => {
    if (term && !`${r.user.name} ${r.user.email}`.toLowerCase().includes(term)) return false
    if (ability) return r.abilities.some((a) => a.key === ability && a.state === 'all')
    return true
  })
  const unread = rows.filter((r) => !r.loaded).length
  const chosen = ABILITIES.find((a) => a.key === ability)

  return (
    <div className="panel">
      <h2 style={{ marginTop: 0, fontSize: 17 }}>Who has what access</h2>
      <p className="muted small" style={{ marginTop: 0 }}>
        Everyone in the company, with the roles they hold and what that lets them do. Pick something under “Who can…” to see only the people who can do it.
      </p>
      <ErrorBanner error={error} onRetry={reload} />
      <div className="toolbar">
        <input type="search" aria-label="Search people" placeholder="Search a person" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select aria-label="Who can" value={ability} onChange={(e) => setAbility(e.target.value)}>
          <option value="">Who can… (everyone)</option>
          {ABILITIES.map((a) => <option key={a.key} value={a.key}>Who can: {a.label}</option>)}
        </select>
      </div>
      {chosen && <p className="small"><strong>{shown.length}</strong> {shown.length === 1 ? 'person can' : 'people can'}: {chosen.label.toLowerCase()}.</p>}

      {loading && !data ? (
        <TableSkeleton rows={6} cols={4} />
      ) : (
        <table className="table">
          <thead>
            <tr><th>Person</th><th>Team</th><th>Roles</th><th>Can do</th></tr>
          </thead>
          <tbody>
            {shown.map((r) => (
              <tr key={r.user.id}>
                <td>
                  <Link to={`/users/${r.user.id}`}><strong>{r.user.name}</strong></Link>
                  <div className="muted small">{r.user.email}</div>
                </td>
                <td className="small">{r.user.home_unit?.name ?? '—'}</td>
                <td className="small">
                  {!r.loaded ? <span className="muted">Could not be read</span> : (
                    <>
                      {r.roles.length > 0 ? r.roles.join(', ') : <span className="muted">No role</span>}
                      {r.extra && <div className="muted">+ extra access given directly</div>}
                    </>
                  )}
                </td>
                <td className="small">
                  {!r.loaded ? '—' : r.abilities.length === 0 ? <span className="muted">Only the basics</span> : (
                    <>
                      {r.abilities.slice(0, 4).map((a) => a.label).join(' · ')}
                      {r.abilities.length > 4 && <span className="muted"> · and {r.abilities.length - 4} more</span>}
                    </>
                  )}
                </td>
              </tr>
            ))}
            {shown.length === 0 && (
              <tr><td colSpan={4} className="center-note">{rows.length === 0 ? 'No people yet.' : 'Nobody matches.'}</td></tr>
            )}
          </tbody>
        </table>
      )}
      {unread > 0 && <p className="muted small">{unread} {unread === 1 ? 'person’s access' : 'people’s access'} could not be read, so they are not counted above.</p>}
      <p className="muted small">Open a person to see their exact permissions, teams and end dates. “Can do” leaves out which team or records a permission covers.</p>
    </div>
  )
}
