import { useMemo } from 'react'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import {
  getJobDescription,
  getJobProfileHolders,
  getJobProfiles,
  getPublishedJobDescription,
  getWorkerPosts,
} from '@/features/people/api.js'
import '@/features/people/jobDescriptions.css'
import { acceptanceText } from '@/features/people/jobDescriptions.js'
import { POST_TYPE_LABELS, toList } from '@/features/people/utils.js'
import { useLookup, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import PrintableJobDescription from './PrintableJobDescription.jsx'

function PostJobDescriptionCard({
  orgId,
  workerId,
  post,
  profileById,
  canLinkDesignation,
  canManageJD,
}) {
  const profile = post.job_profile_id ? profileById[post.job_profile_id] || null : null
  const kindLabel = POST_TYPE_LABELS[post.post_type] || post.post_type

  const publishedQuery = useQuery(
    ['job-description-published', orgId, post.job_profile_id],
    ({ signal }) => getPublishedJobDescription(post.job_profile_id, { signal }),
    { enabled: Boolean(orgId && post.job_profile_id) },
  )

  const holdersQuery = useQuery(
    ['job-profile-holders', orgId, post.job_profile_id],
    ({ signal }) => getJobProfileHolders(post.job_profile_id, { signal }),
    { enabled: Boolean(orgId && post.job_profile_id && canManageJD) },
  )

  const published = publishedQuery.data || null
  const notPublishedYet =
    publishedQuery.error?.code === 'JOB_DESCRIPTION_NOT_FOUND' ||
    publishedQuery.error?.status === 404

  const snapshotDiffers = Boolean(
    post.job_description_id && published?.id && post.job_description_id !== published.id,
  )
  const snapshotQuery = useQuery(
    ['job-description', orgId, post.job_description_id],
    ({ signal }) => getJobDescription(post.job_description_id, { signal }),
    { enabled: Boolean(orgId && snapshotDiffers) },
  )

  const holderRow = useMemo(() => {
    const list = holdersQuery.data?.data || []
    return list.find((h) => h.worker_id === workerId && h.post_ref === post.post_ref) || null
  }, [holdersQuery.data, workerId, post.post_ref])

  const reportsToTitle = published?.reports_to_job_profile_id
    ? profileById[published.reports_to_job_profile_id]?.title || null
    : null

  if (!post.job_profile_id) {
    return (
      <div className="panel no-print">
        <div className="jd-section-head">
          <h3 style={{ margin: 0 }}>{post.title}</h3>
          <span className="muted small">{kindLabel}</span>
        </div>
        <p className="muted" style={{ margin: 0 }}>
          This post has no designation.
          {canLinkDesignation ? ' Use Set designation on the Posts tab.' : ''}
        </p>
      </div>
    )
  }

  return (
    <div className={published ? undefined : 'panel no-print'}>
      <div className={published ? 'no-print' : undefined} style={{ marginBottom: published ? 8 : 0 }}>
        <div className="jd-section-head" style={{ marginBottom: 4 }}>
          <h3 style={{ margin: 0 }}>{post.title}</h3>
          <span className="muted small">{kindLabel}</span>
        </div>
        {canManageJD && holderRow && acceptanceText(holderRow) && (
          <div className="muted small">{acceptanceText(holderRow)}</div>
        )}
        {snapshotDiffers && snapshotQuery.data?.version != null && (
          <div className="muted small">
            Linked while version {snapshotQuery.data.version} was in force.
          </div>
        )}
      </div>

      {!notPublishedYet && (
        <ErrorBanner error={publishedQuery.error} onRetry={publishedQuery.reload} />
      )}

      {publishedQuery.loading && !published && !publishedQuery.error ? (
        <PanelSkeleton panels={1} lines={4} />
      ) : notPublishedYet ? (
        <p className="muted" style={{ margin: 0 }}>
          The designation {profile?.title || post.title} has no published job description yet.
        </p>
      ) : published ? (
        <PrintableJobDescription
          jd={published}
          profile={profile || { title: post.title }}
          reportsToTitle={reportsToTitle}
        />
      ) : null}
    </div>
  )
}

// Job description tab inside EmployeeDetail: shows active posts' published job descriptions.
export default function EmployeeJobDescriptionTab({ workerId }) {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()

  const canLinkDesignation = hasAccess(user, ACCESS.linkDesignations)
  const canManageJD = hasAccess(user, ACCESS.manageJobDescriptions)

  const postsQuery = useQuery(
    ['worker-posts', orgId, workerId, { showEnded: false }],
    ({ signal }) => getWorkerPosts(workerId, { include_ended: false }, { signal }),
    { enabled: Boolean(orgId && workerId) },
  )
  const profilesQuery = useLookup(
    ['job-profiles', orgId],
    ({ signal }) => getJobProfiles({ signal }),
    { enabled: Boolean(orgId) },
  )

  const activePosts = useMemo(
    () => toList(postsQuery.data).filter((p) => p.status === 'active'),
    [postsQuery.data],
  )
  const profileById = useMemo(
    () => Object.fromEntries(toList(profilesQuery.data).map((p) => [p.id, p])),
    [profilesQuery.data],
  )

  if (postsQuery.loading && !postsQuery.data) {
    return <PanelSkeleton panels={1} lines={4} />
  }

  return (
    <div style={{ display: 'grid', gap: 16 }}>
      <ErrorBanner error={postsQuery.error} onRetry={postsQuery.reload} />

      {activePosts.length === 0 ? (
        <div className="panel no-print">
          <p className="muted" style={{ margin: 0 }}>No active posts.</p>
        </div>
      ) : (
        <>
          <div className="toolbar no-print" style={{ justifyContent: 'flex-end', marginBottom: 0 }}>
            <button type="button" className="btn secondary" onClick={() => window.print()}>
              Print
            </button>
          </div>
          {activePosts.map((post) => (
            <PostJobDescriptionCard
              key={post.post_ref}
              orgId={orgId}
              workerId={workerId}
              post={post}
              profileById={profileById}
              canLinkDesignation={canLinkDesignation}
              canManageJD={canManageJD}
            />
          ))}
        </>
      )}
    </div>
  )
}
