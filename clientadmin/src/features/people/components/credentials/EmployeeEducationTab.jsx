import { useMemo, useState } from 'react'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import { workerCredentialsApi } from '../../api.js'
import CredentialsSection from './CredentialsSection.jsx'
import { EarlierUploadCard, TrainingCertificatesCard } from './ReadOnlySections.jsx'
import '../../credentials.css'

export default function EmployeeEducationTab({
  orgId,
  workerId,
  closed = false,
  isSelfRecord = false,
  onEducationChanged,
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
  const showHistory = Boolean(data?.can_manage || data?.can_verify)

  const handleChanged = async (kind) => {
    invalidate(['worker-credentials', orgId, workerId])
    invalidate(['credential-history', orgId, kind])
    await query.reload()
    if (kind === 'education') {
      await onEducationChanged?.()
    }
  }

  return (
    <div>
      <ErrorBanner error={query.error || actionError} onRetry={query.reload} />
      {notice && <div className="alert success" role="status">{notice}</div>}

      {query.loading && !data ? (
        <PanelSkeleton panels={2} lines={4} />
      ) : data ? (
        <div className="cred-sections">
          <CredentialsSection
            orgId={orgId}
            kind="education"
            entries={data.education}
            client={client}
            canManage={canManage}
            canVerify={canVerify}
            showHistory={showHistory}
            onChanged={handleChanged}
            onNotice={setNotice}
            onError={setActionError}
          />

          <CredentialsSection
            orgId={orgId}
            kind="certificate"
            entries={data.certificates}
            client={client}
            canManage={canManage}
            canVerify={canVerify}
            showHistory={showHistory}
            onChanged={handleChanged}
            onNotice={setNotice}
            onError={setActionError}
          />

          <TrainingCertificatesCard items={data.training_certificates} />

          <EarlierUploadCard
            earlier={data.earlier_upload}
            loadLink={() => client.earlierUploadFile()}
            onError={setActionError}
          />
        </div>
      ) : null}
    </div>
  )
}
