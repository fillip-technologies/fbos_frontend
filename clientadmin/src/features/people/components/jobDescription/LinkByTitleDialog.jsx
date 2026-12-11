import { useState } from 'react'
import { getTitleMatches, linkTitleMatches } from '@/features/people/api.js'
import '@/features/people/jobDescriptions.css'
import { POST_TYPE_LABELS, toList } from '@/features/people/utils.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'

// Preview and bulk-link posts whose title matches a designation's exact title.
export default function LinkByTitleDialog({ orgId, onClose, onLinked }) {
  const query = useQuery(
    ['job-title-matches', orgId],
    ({ signal }) => getTitleMatches({ signal }),
    { enabled: Boolean(orgId), staleTime: 0 },
  )
  const [linking, setLinking] = useState(false)
  const [error, setError] = useState(null)
  const [linkedResult, setLinkedResult] = useState(null)

  const matches = toList(query.data)

  const submit = async () => {
    setLinking(true)
    setError(null)
    try {
      const res = await linkTitleMatches()
      setLinkedResult(res)
      invalidate(['job-title-matches', orgId])
      invalidate(['job-profiles', orgId])
      invalidate(['job-profile', orgId])
      invalidate(['worker-posts', orgId])
      invalidate(['job-profile-holders', orgId])
      onLinked?.(res)
    } catch (err) {
      setError(err)
    } finally {
      setLinking(false)
    }
  }

  return (
    <Dialog title="Link posts by title" onClose={onClose} wide>
      <p className="dialog-intro">
        These posts have no designation, but their title is the title of one. Linking them gives each its designation and job description.
      </p>

      <div className="alert warning" style={{ marginBottom: 14 }}>
        <span>For people with a login, the designation then no longer follows their role in Users.</span>
      </div>

      <ErrorBanner error={query.error || error} onRetry={query.reload} />

      {linkedResult ? (
        <div className="alert success" style={{ marginBottom: 14 }}>
          <span>
            Linked {linkedResult.linked} {linkedResult.linked === 1 ? 'post' : 'posts'}.
          </span>
        </div>
      ) : (
        <div className="panel" style={{ padding: 0, overflowX: 'auto', marginBottom: 14 }}>
          <table className="table-plain">
            <thead>
              <tr>
                <th>Person</th>
                <th>Kind of post</th>
                <th>Post title</th>
                <th>Designation</th>
              </tr>
            </thead>
            <tbody>
              {query.loading ? (
                <TableSkeleton cols={4} rows={4} />
              ) : matches.length === 0 ? (
                <tr>
                  <td colSpan={4} className="center-note">
                    Nothing to link: no post without a designation has a designation&apos;s exact title.
                  </td>
                </tr>
              ) : (
                matches.map((m) => (
                  <tr key={m.post_ref}>
                    <td>{m.name}</td>
                    <td>{POST_TYPE_LABELS[m.post_type] || m.post_type}</td>
                    <td>{m.title}</td>
                    <td><strong>{m.job_profile_title}</strong></td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      <div className="dialog-actions">
        <button type="button" className="btn secondary" onClick={onClose} disabled={linking}>
          {linkedResult ? 'Done' : 'Close'}
        </button>
        {!linkedResult && matches.length > 0 && (
          <button
            type="button"
            className="btn"
            onClick={submit}
            disabled={linking || query.loading}
            aria-busy={linking}
          >
            Link {matches.length} {matches.length === 1 ? 'post' : 'posts'}
          </button>
        )}
      </div>
    </Dialog>
  )
}
