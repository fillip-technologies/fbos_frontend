import { useState } from 'react'
import { useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import {
  credentialStatusLabel,
  educationFileLabel,
  formatFileSize,
} from '../../credentials.js'
import useUserNames from '../../useUserNames.js'
import { formatDateTime } from '../../utils.js'
import LetterFileButton from '../letters/LetterFileButton.jsx'
import '../../credentials.css'

export default function EntryHistoryDialog({ orgId, kind, entryId, title, client, onClose }) {
  const [openError, setOpenError] = useState(null)
  const { nameOf } = useUserNames(orgId)

  const query = useQuery(
    ['credential-history', orgId, kind, entryId],
    ({ signal }) => client.history(kind, entryId, { signal }),
    { enabled: Boolean(orgId && entryId) },
  )
  const data = query.data
  const files = Array.isArray(data?.files) ? data.files : []

  return (
    <Dialog title={`History · ${title}`} onClose={onClose} wide>
      <ErrorBanner error={query.error || openError} onRetry={query.reload} />

      {query.loading && !data ? (
        <PanelSkeleton panels={1} lines={5} />
      ) : data ? (
        <>
          <dl className="ltr-meta-grid" style={{ marginBottom: 16 }}>
            <div>
              <dt>Status</dt>
              <dd><StatusBadge status={data.status} label={credentialStatusLabel(data.status)} /></dd>
            </div>
            <div>
              <dt>Added by</dt>
              <dd>
                {nameOf(data.added_by, 'Staff member')}
                <div className="muted small ltr-date">{formatDateTime(data.created_at)}</div>
              </dd>
            </div>
            {data.checked_at && (
              <div>
                <dt>{data.status === 'rejected' ? 'Rejected by' : 'Verified by'}</dt>
                <dd>
                  {nameOf(data.checked_by, 'Staff member')}
                  <div className="muted small ltr-date">{formatDateTime(data.checked_at)}</div>
                </dd>
              </div>
            )}
          </dl>

          <h3 style={{ fontSize: 14, margin: '0 0 10px' }}>All files ({files.length})</h3>
          {files.length === 0 ? (
            <p className="muted small" style={{ margin: 0 }}>No files have been uploaded for this entry yet.</p>
          ) : (
            <ul className="cred-history-list">
              {files.map((file) => (
                <li
                  key={file.id}
                  className={`cred-history-item${file.is_removed ? ' is-removed' : ''}`}
                >
                  <div className="cred-queue-main">
                    <div className="cred-file-info">
                      <span className="cred-file-name">{file.file_name}</span>
                      {kind === 'education' && (
                        <span className="cred-file-label">· {educationFileLabel(file.label)}</span>
                      )}
                      <span className="cred-file-label">· {formatFileSize(file.size)}</span>
                      {file.is_removed && <StatusBadge status="cred-removed" label="Removed" />}
                    </div>
                    <div className="muted small" style={{ marginTop: 3 }}>
                      Uploaded by {nameOf(file.uploaded_by, 'Staff member')} on{' '}
                      <span className="ltr-date">{formatDateTime(file.uploaded_at)}</span>
                    </div>
                    {file.is_removed && (
                      <div className="muted small" style={{ marginTop: 2 }}>
                        Removed by {nameOf(file.removed_by, 'Staff member')} on{' '}
                        <span className="ltr-date">{formatDateTime(file.removed_at)}</span>
                      </div>
                    )}
                  </div>
                  <LetterFileButton
                    label="Open"
                    loadLink={() => client.fileLink(kind, entryId, file.id)}
                    onError={setOpenError}
                  />
                </li>
              ))}
            </ul>
          )}
        </>
      ) : null}

      <div className="dialog-actions">
        <button type="button" className="btn secondary" onClick={onClose}>
          Close
        </button>
      </div>
    </Dialog>
  )
}
