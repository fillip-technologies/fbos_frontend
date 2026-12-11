import '@/features/people/jobDescriptions.css'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { formatDate } from '@/features/people/utils.js'
import JobDescriptionView from './JobDescriptionView.jsx'

// Formal print wrapper for a published job description (hides navigation chrome on print).
export default function PrintableJobDescription({ jd, profile, reportsToTitle }) {
  const { user } = useAuth()
  if (!jd) return null

  const orgName = user?.organization?.name
  const subParts = [profile?.job_family, profile?.job_level].filter(Boolean).join(' · ')
  const publishedDate = jd.published_at ? formatDate(jd.published_at) : null

  return (
    <div className="jd-print">
      <div className="jd-print-head">
        {orgName && <div className="jd-print-org">{orgName}</div>}
        <h2 className="jd-print-title">{profile?.title || 'Job description'}</h2>
        {(profile?.job_code || subParts) && (
          <div className="jd-print-sub">
            {profile?.job_code && <span className="mono">{profile.job_code}</span>}
            {profile?.job_code && subParts && <span>·</span>}
            {subParts && <span>{subParts}</span>}
          </div>
        )}
      </div>

      <JobDescriptionView jd={jd} reportsToTitle={reportsToTitle} />

      <div className="jd-print-foot">
        {publishedDate ? `Version ${jd.version}, published ${publishedDate}` : `Version ${jd.version}`}
      </div>
    </div>
  )
}
