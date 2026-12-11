import { useState } from 'react'
import { Link } from 'react-router-dom'
import { documentCategoriesApi, documentsApi, formatFileSize } from '@/features/documents/api.js'
import { subjectLink } from '@/features/documents/subjects.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { useLookup, useQuery } from '@/shared/api/useQuery.js'
import { useNumberedPaging } from '@/shared/api/usePaging.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import Pager from '@/shared/components/Pager.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import { toDisplayDate } from '@/shared/utils/dates.js'

const day = (value) => toDisplayDate(value) ?? value

// Every file in one place. Files are still added on their record (a project, a contract, an
// employee); this lists them and links back there.
export default function DocumentLibrary() {
  const { orgId } = useActiveOrg()
  const [q, setQ] = useState('')
  const [category, setCategory] = useState('')
  const paging = useNumberedPaging()
  const [error, setError] = useState(null)
  const params = { q: q.trim() || undefined, category_code: category || undefined, limit: paging.limit, page: paging.page }
  const { data, error: loadError, loading, refreshing, reload } = useQuery(
    ['documents', orgId, 'library', params],
    ({ signal }) => documentsApi.list(orgId, params, { signal }),
    { enabled: Boolean(orgId), keepPrevious: true },
  )
  const { data: categories } = useLookup(
    ['document-categories', orgId],
    ({ signal }) => documentCategoriesApi.list(orgId, { signal }),
    { enabled: Boolean(orgId) },
  )
  const documents = data?.data ?? []

  const open = async (doc) => {
    setError(null)
    try {
      const link = await documentsApi.downloadUrl(orgId, doc.id, doc.current_version.version_no)
      window.open(link.url, '_blank', 'noopener')
    } catch (err) {
      setError(err)
    }
  }

  const filter = (set) => (e) => {
    set(e.target.value)
    paging.reset()
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Central Document Repository</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Files attached to records, in one place. To add one, open its record (project, contract, employee and so on).
            A client administrator sees the whole company's files; everyone else sees the ones they uploaded.
          </p>
        </div>
        <OrgSwitcher />
      </div>

      <ErrorBanner error={error || loadError} onRetry={error ? undefined : reload} />

      <div className="toolbar">
        <input type="search" aria-label="Search documents" placeholder="Search by title or number" value={q} onChange={filter(setQ)} />
        <select aria-label="Category" value={category} onChange={filter(setCategory)}>
          <option value="">All categories</option>
          {(categories?.data ?? []).map((c) => <option key={c.id} value={c.code}>{c.name}</option>)}
        </select>
      </div>

      {loading ? (
        <TableSkeleton />
      ) : (
        <div className={`panel${refreshing ? ' is-refreshing' : ''}`} style={{ padding: 0, overflowX: 'auto' }}>
          <table className="table-plain">
            <thead>
              <tr>
                <th>Document</th>
                <th>Category</th>
                <th>Attached to</th>
                <th>Added</th>
                <th className="right">File</th>
              </tr>
            </thead>
            <tbody>
              {documents.length === 0 && (
                <tr><td colSpan={5} className="center-note">{q || category ? 'No documents match.' : 'No documents yet.'}</td></tr>
              )}
              {documents.map((doc) => (
                <tr key={doc.id}>
                  <td>
                    <strong>{doc.title}</strong>
                    <div className="muted small mono">{doc.code}</div>
                  </td>
                  <td>{doc.category?.name}</td>
                  <td>
                    {doc.links.map((l) => {
                      const record = subjectLink(l.subject)
                      const key = `${l.subject.type}-${l.subject.id}`
                      return <div key={key}>{record.to ? <Link to={record.to}>{record.text}</Link> : record.text}</div>
                    })}
                  </td>
                  <td>{day(doc.created_at)}</td>
                  <td className="right">
                    {doc.current_version && (
                      <button type="button" className="btn secondary small-btn" onClick={() => open(doc)}>
                        Open ({formatFileSize(doc.current_version.size_bytes)})
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Pager {...paging.pagerProps(data)} disabled={loading || refreshing} />
    </div>
  )
}
