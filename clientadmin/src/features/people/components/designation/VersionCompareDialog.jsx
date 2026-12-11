import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import { useQuery } from '@/shared/api/useQuery.js'
import { compareJobDescriptions } from '../../api.js'
import JobDescriptionCompare from '../jobDescription/JobDescriptionCompare.jsx'

// Two versions of a designation's job description, side by side.
export default function VersionCompareDialog({ orgId, fromVersion, toVersion, onClose }) {
  const cmp = useQuery(
    ['job-description-compare', orgId, fromVersion.id, toVersion.id],
    ({ signal }) => compareJobDescriptions(fromVersion.id, toVersion.id, { signal }),
    { enabled: Boolean(fromVersion?.id && toVersion?.id) },
  )
  return (
    <Dialog title={`Compare v${fromVersion.version} with v${toVersion.version}`} onClose={onClose} wide>
      <ErrorBanner error={cmp.error} onRetry={cmp.reload} />
      {cmp.loading ? (
        <PanelSkeleton panels={1} lines={5} />
      ) : (
        <JobDescriptionCompare comparison={cmp.data} />
      )}
    </Dialog>
  )
}
