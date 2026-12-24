import { useState } from 'react'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import { myCredentialsApi } from '../api.js'
import CredentialsSection from '../components/credentials/CredentialsSection.jsx'
import { EarlierUploadCard, TrainingCertificatesCard } from '../components/credentials/ReadOnlySections.jsx'
import '../credentials.css'

export default function MyEducation() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const [notice, setNotice] = useState('')
  const [actionError, setActionError] = useState(null)

  const query = useQuery(
    ['my-credentials', orgId, user?.id],
    ({ signal }) => myCredentialsApi.load({ signal }),
    { enabled: Boolean(orgId) },
  )
  const noRecord = query.error?.code === 'WORKER_NOT_FOUND' || query.error?.status === 404
  const data = query.data
  const canManage = Boolean(data?.can_manage)

  const handleChanged = async () => {
    invalidate(['my-credentials', orgId])
    await query.reload()
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>My education</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Keep your degrees, school records and certificates with their files.
          </p>
        </div>
      </div>

      {noRecord && (
        <div className="alert">
          Your login has no employee record yet, so no education or certificates are linked to your account.
        </div>
      )}
      <ErrorBanner error={(noRecord ? null : query.error) || actionError} onRetry={query.reload} />
      {notice && <div className="alert success" role="status">{notice}</div>}

      {!noRecord && (
        query.loading && !data ? (
          <PanelSkeleton panels={2} lines={4} />
        ) : data ? (
          <div className="cred-sections">
            <CredentialsSection
              orgId={orgId}
              kind="education"
              entries={data.education}
              client={myCredentialsApi}
              canManage={canManage}
              onChanged={handleChanged}
              onNotice={setNotice}
              onError={setActionError}
            />

            <CredentialsSection
              orgId={orgId}
              kind="certificate"
              entries={data.certificates}
              client={myCredentialsApi}
              canManage={canManage}
              onChanged={handleChanged}
              onNotice={setNotice}
              onError={setActionError}
            />

            <TrainingCertificatesCard items={data.training_certificates} />

            <EarlierUploadCard
              earlier={data.earlier_upload}
              loadLink={() => myCredentialsApi.earlierUploadFile()}
              onError={setActionError}
            />
          </div>
        ) : null
      )}
    </div>
  )
}
