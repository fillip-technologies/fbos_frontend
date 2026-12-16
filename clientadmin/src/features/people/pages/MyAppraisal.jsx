import { Link } from 'react-router-dom'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { getAppraisals } from '../api.js'
import { RATING_LABEL, STAGE_BADGE, STAGE_LABEL, standingRating } from '../appraisals.js'

const NEXT = {
  self: 'Rate yourself on each line, then hand it in.',
  manager: 'Your manager is rating you.',
  review: 'The head of your unit is reviewing it.',
  hr: 'HR is finishing it.',
}

// The signed-in employee's own appraisals, newest cycle first.
export default function MyAppraisal() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const list = useQuery(['appraisals', orgId, { role: 'employee', me: user?.id }], ({ signal }) => getAppraisals({ role: 'employee' }, { signal }), {
    enabled: Boolean(orgId && user),
  })
  const rows = list.data?.data ?? []

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>My appraisal</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            How your work in each review period is rated: by you, your manager, the head of your unit and HR.
          </p>
        </div>
        <div className="row-actions">
          <Link className="btn secondary small-btn" to="/people/my-job">My job</Link>
        </div>
      </div>
      <ErrorBanner error={list.error} onRetry={list.reload} />
      {list.loading && !list.data ? (
        <PanelSkeleton panels={1} lines={4} />
      ) : !rows.length ? (
        <div className="panel center-note">You have no appraisal yet. HR opens one for each review period.</div>
      ) : (
        <div style={{ display: 'grid', gap: 12 }}>
          {rows.map((a) => {
            const rating = standingRating(a)
            return (
              <div className="panel" key={a.id} style={{ display: 'flex', justifyContent: 'space-between', gap: 16, flexWrap: 'wrap', alignItems: 'center' }}>
                <div>
                  <h2 style={{ margin: 0, fontSize: 16 }}>{a.cycle_name}</h2>
                  <div className="muted small" style={{ marginTop: 4 }}>
                    {a.stage === 'done' && rating ? `Final rating ${rating}: ${RATING_LABEL[rating]}` : NEXT[a.stage] || STAGE_LABEL[a.stage]}
                  </div>
                </div>
                <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
                  <StatusBadge status={STAGE_BADGE[a.stage]} label={STAGE_LABEL[a.stage]} />
                  <Link className={`btn small-btn${a.my_part ? '' : ' secondary'}`} to={`/people/appraisals/${a.id}`}>
                    {a.my_part ? 'Rate yourself' : 'Open'}
                  </Link>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
