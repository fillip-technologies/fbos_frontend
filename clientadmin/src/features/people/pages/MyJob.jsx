import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { useQuery, useLookup, invalidate } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import { acknowledgeJobDescription, getJobProfiles, getMyJobDescriptions } from '../api.js'
import PrintableJobDescription from '../components/jobDescription/PrintableJobDescription.jsx'
import '../jobDescriptions.css'
import { acceptanceText } from '../jobDescriptions.js'
import useMyWorker from '../useMyWorker.js'
import { formatDate, POST_TYPE_LABELS, toList } from '../utils.js'

// Self-service job description view and acceptance for the signed-in employee.
export default function MyJob() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const { worker, missing, error: workerError } = useMyWorker()

  const jdQuery = useQuery(
    ['my-job-descriptions', orgId, user?.id],
    ({ signal }) => getMyJobDescriptions({ signal }),
    { enabled: Boolean(worker && orgId) },
  )
  const profilesQuery = useLookup(
    ['job-profiles', orgId],
    ({ signal }) => getJobProfiles({ signal }),
    { enabled: Boolean(worker && orgId) },
  )

  const [acceptingId, setAcceptingId] = useState(null)
  const [acceptError, setAcceptError] = useState(null)
  const [acceptedAtByJd, setAcceptedAtByJd] = useState({})

  const profileById = useMemo(
    () => Object.fromEntries(toList(profilesQuery.data).map((p) => [p.id, p])),
    [profilesQuery.data],
  )

  const data = jdQuery.data
  const posts = data?.posts || []
  const hasPrintable = posts.some((p) => Boolean(p.job_description))

  const accept = async (jdId) => {
    setAcceptingId(jdId)
    setAcceptError(null)
    try {
      const ack = await acknowledgeJobDescription(jdId)
      setAcceptedAtByJd((prev) => ({ ...prev, [jdId]: ack?.acknowledged_at || new Date().toISOString() }))
      invalidate(['my-job-descriptions', orgId])
    } catch (err) {
      setAcceptError(err)
      if (err?.code === 'JOB_DESCRIPTION_NOT_PUBLISHED') {
        jdQuery.reload()
      }
    } finally {
      setAcceptingId(null)
    }
  }

  return (
    <div>
      <div className="page-head no-print">
        <div>
          <h1>My Job</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            What your job is, your responsibilities, and how your work is measured.
          </p>
        </div>
        <div className="row-actions" style={{ margin: 0 }}>
          {hasPrintable && (
            <button type="button" className="btn secondary small-btn" onClick={() => window.print()}>
              Print
            </button>
          )}
          <Link className="btn secondary small-btn" to="/people/my-payslips">My payslips</Link>
          <Link className="btn secondary small-btn" to="/people/my-salary">My salary structure</Link>
        </div>
      </div>

      {missing && (
        <div className="alert">
          Your login has no employee record yet, so no job descriptions are linked to your account.
        </div>
      )}

      <ErrorBanner error={workerError || jdQuery.error || acceptError} onRetry={jdQuery.reload} />

      {!missing && !workerError && jdQuery.loading && !data && (
        <PanelSkeleton panels={1} lines={5} />
      )}

      {!missing && data && !data.enabled && (
        <div className="panel">
          <p className="muted" style={{ margin: 0 }}>Your company has not published job descriptions yet.</p>
        </div>
      )}

      {!missing && data && data.enabled && posts.length === 0 && (
        <div className="panel">
          <p className="muted" style={{ margin: 0 }}>Your post has no job description yet.</p>
        </div>
      )}

      {!missing && data && data.enabled && posts.length > 0 && (
        <div style={{ display: 'grid', gap: 16 }}>
          {posts.map((post) => {
            const jd = post.job_description
            const designation = post.job_profile_id ? profileById[post.job_profile_id] : null
            const reportsToTitle = jd?.reports_to_job_profile_id
              ? profileById[jd.reports_to_job_profile_id]?.title || null
              : null
            const kindLabel = POST_TYPE_LABELS[post.post_type] || post.post_type
            const justAcceptedDate = jd ? acceptedAtByJd[jd.id] : null
            const ackLine = acceptanceText(post)

            if (!jd) {
              return (
                <div key={post.post_ref} className="panel no-print">
                  <div className="jd-section-head" style={{ marginBottom: 6 }}>
                    <h2 style={{ margin: 0, fontSize: 16 }}>{post.title}</h2>
                    <span className="muted small">{kindLabel}</span>
                  </div>
                  <p className="muted" style={{ margin: 0 }}>Your post has no job description yet.</p>
                </div>
              )
            }

            return (
              <div key={post.post_ref} style={{ display: 'grid', gap: 10 }}>
                <div className="jd-section-head no-print" style={{ marginBottom: 0 }}>
                  <h2 style={{ margin: 0, fontSize: 16 }}>{post.title}</h2>
                  <span className="muted small">{kindLabel}</span>
                </div>

                <PrintableJobDescription
                  jd={jd}
                  profile={designation || { title: post.title }}
                  reportsToTitle={reportsToTitle}
                />

                <div className="no-print">
                  {justAcceptedDate ? (
                    <div className="alert success">
                      <span>Thank you. Accepted on {formatDate(justAcceptedDate)}.</span>
                    </div>
                  ) : post.needs_acceptance && data.acceptance ? (
                    <div
                      className="alert warning"
                      style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}
                    >
                      <span>Please read your job description. If anything is unclear, ask your manager or HR.</span>
                      <button
                        type="button"
                        className="btn"
                        onClick={() => accept(jd.id)}
                        disabled={acceptingId === jd.id}
                        aria-busy={acceptingId === jd.id}
                      >
                        I have read and accept it
                      </button>
                    </div>
                  ) : ackLine ? (
                    <p className="muted small" style={{ margin: 0 }}>{ackLine}</p>
                  ) : null}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
