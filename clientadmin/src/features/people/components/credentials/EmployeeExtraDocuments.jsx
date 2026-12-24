import { useMemo, useState } from 'react'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import { workerCredentialsApi } from '../../api.js'
import CredentialsSection from './CredentialsSection.jsx'
import '../../credentials.css'

// Rendered under the onboarding checklist on the employee Documents tab.
// Loads and fails independently from the checklist.
export default function EmployeeExtraDocuments({
  orgId,
  workerId,
  closed = false,
  isSelfRecord = false,
}) {
  const client = useMemo(() => workerCredentialsApi(workerId), [workerId])
  const [notice, setNotice] = useState('')
  const [actionError, setActionError] = useState(null)

  const query = useQuery(
    ['worker-credentials', orgId, workerId],
    ({ signal }) => client.load({ signal }),
    { enabled: Boolean(orgId && workerId) },
  )
  const data = query.data
  const canManage = Boolean(data?.can_manage && !closed)
  const canVerify = Boolean(data?.can_verify && !closed && !isSelfRecord)
  const canMarkHrOnly = Boolean(canManage && !isSelfRecord)
  const showHistory = Boolean(data?.can_manage || data?.can_verify)

  const handleChanged = async (kind) => {
    invalidate(['worker-credentials', orgId, workerId])
    invalidate(['credential-history', orgId, kind])
    await query.reload()
  }

  return (
    <div className="cred-below-checklist">
      <ErrorBanner error={query.error || actionError} onRetry={query.reload} />
      {notice && <div className="alert success" role="status">{notice}</div>}

      {query.loading && !data ? (
        <PanelSkeleton panels={1} lines={3} />
      ) : data ? (
        <CredentialsSection
          orgId={orgId}
          kind="document"
          entries={data.documents}
          client={client}
          canManage={canManage}
          canVerify={canVerify}
          canMarkHrOnly={canMarkHrOnly}
          showHistory={showHistory}
          onChanged={handleChanged}
          onNotice={setNotice}
          onError={setActionError}
        />
      ) : null}
    </div>
  )
}
