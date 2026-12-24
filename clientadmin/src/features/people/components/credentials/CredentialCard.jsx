import StatusBadge from '@/shared/components/StatusBadge.jsx'
import {
  canVerifyEntry,
  credentialStatusLabel,
  educationFileLabel,
  educationLevelLabel,
  extraDocTypeLabel,
  formatEducationMarks,
  formatEducationYears,
  formatFileSize,
  removalHint,
  safeExternalUrl,
} from '../../credentials.js'
import { formatDate } from '../../utils.js'
import LetterFileButton from '../letters/LetterFileButton.jsx'
import '../../credentials.css'

export function entryDisplayTitle(kind, entry) {
  if (kind === 'education') {
    const level = educationLevelLabel(entry.level)
    const detail = entry.degree || entry.board
    return detail ? `${level} · ${detail}` : level
  }
  return entry.name || 'Entry'
}

export default function CredentialCard({
  kind,
  entry,
  client,
  canManage = false,
  canVerify = false,
  showHistory = false,
  verifyingId = null,
  onEdit,
  onAddFile,
  onRemoveEntry,
  onRemoveFile,
  onVerify,
  onReject,
  onHistory,
  onFileError,
}) {
  const title = entryDisplayTitle(kind, entry)
  const files = Array.isArray(entry.files) ? entry.files : []
  const verifyCheck = canVerifyEntry(entry, kind)
  const safeLink = kind === 'certificate' ? safeExternalUrl(entry.link) : null
  const entryHint = canManage && !entry.can_remove ? removalHint(entry) : ''
  const isVerifying = verifyingId === entry.id

  let subtitle = ''
  if (kind === 'education') {
    const parts = [entry.specialisation || entry.stream, entry.institution].filter(Boolean)
    subtitle = parts.join(' · ')
  } else if (kind === 'certificate') {
    subtitle = entry.issued_by || ''
  } else {
    subtitle = extraDocTypeLabel(entry.document_type)
  }

  return (
    <article className="cred-card" aria-label={title}>
      <div className="cred-card-head">
        <div>
          <div className="cred-card-title-row">
            <h3 className="cred-card-title">{title}</h3>
          </div>
          {subtitle && <p className="cred-card-sub">{subtitle}</p>}
        </div>
        <div className="cred-badges">
          {kind === 'document' && entry.hr_only && (
            <StatusBadge status="cred-hr-only" label="HR only" />
          )}
          {entry.is_expired && (
            <StatusBadge status="cred-expired" label="Expired" />
          )}
          <StatusBadge status={entry.status} label={credentialStatusLabel(entry.status)} />
        </div>
      </div>

      {kind === 'education' && (
        <div className="cred-meta">
          {formatEducationYears(entry) && (
            <span><strong>Years:</strong> {formatEducationYears(entry)}</span>
          )}
          {formatEducationMarks(entry) && (
            <span><strong>Marks:</strong> {formatEducationMarks(entry)}</span>
          )}
          {entry.roll_number && (
            <span><strong>Roll number:</strong> <span className="mono">{entry.roll_number}</span></span>
          )}
        </div>
      )}

      {kind === 'certificate' && (
        <div className="cred-meta">
          {entry.certificate_number && (
            <span><strong>Number:</strong> <span className="mono">{entry.certificate_number}</span></span>
          )}
          {entry.issued_on && (
            <span><strong>Issued:</strong> <span className="ltr-date">{formatDate(entry.issued_on)}</span></span>
          )}
          {entry.expires_on && (
            <span><strong>Expires:</strong> <span className="ltr-date">{formatDate(entry.expires_on)}</span></span>
          )}
          {safeLink && (
            <span>
              <a
                className="cred-link"
                href={safeLink}
                target="_blank"
                rel="noopener noreferrer"
              >
                Verification link
              </a>
            </span>
          )}
        </div>
      )}

      {kind === 'document' && (
        <>
          {(entry.issued_on || entry.expires_on) && (
            <div className="cred-meta">
              {entry.issued_on && (
                <span><strong>Issued:</strong> <span className="ltr-date">{formatDate(entry.issued_on)}</span></span>
              )}
              {entry.expires_on && (
                <span><strong>Expires:</strong> <span className="ltr-date">{formatDate(entry.expires_on)}</span></span>
              )}
            </div>
          )}
          {entry.note && <p className="cred-note">{entry.note}</p>}
        </>
      )}

      {entry.status === 'rejected' && entry.rejection_reason && (
        <div className="cred-reject-reason" role="note">
          <strong>Rejected:</strong> {entry.rejection_reason}
        </div>
      )}

      <div className="cred-files">
        {files.length === 0 ? (
          <div className="cred-files-empty">No files attached.</div>
        ) : (
          files.map((file) => {
            const fHint = canManage && !file.can_remove ? removalHint(file) : ''
            return (
              <div key={file.id} className="cred-file-row">
                <div className="cred-file-info">
                  <span className="cred-file-name">{file.file_name}</span>
                  {kind === 'education' && (
                    <span className="cred-file-label">· {educationFileLabel(file.label)}</span>
                  )}
                  {file.size > 0 && (
                    <span className="cred-file-label">· {formatFileSize(file.size)}</span>
                  )}
                </div>
                <div className="cred-file-actions">
                  {fHint && <span className="cred-hint">{fHint}</span>}
                  <LetterFileButton
                    label="Open"
                    loadLink={() => client.fileLink(kind, entry.id, file.id)}
                    onError={onFileError}
                  />
                  {canManage && file.can_remove && (
                    <button
                      type="button"
                      className="btn danger-outline small-btn"
                      onClick={() => onRemoveFile(entry, file)}
                      aria-label={`Remove file ${file.file_name}`}
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
            )
          })
        )}
      </div>

      {(canManage || canVerify || showHistory) && (
        <div className="cred-card-foot">
          <div className="cred-actions">
            {canManage && (
              <>
                <button type="button" className="btn secondary small-btn" onClick={() => onEdit(entry)}>
                  Edit
                </button>
                <button type="button" className="btn secondary small-btn" onClick={() => onAddFile(entry)}>
                  Add file
                </button>
                {entry.can_remove ? (
                  <button
                    type="button"
                    className="btn danger-outline small-btn"
                    onClick={() => onRemoveEntry(entry)}
                  >
                    Remove
                  </button>
                ) : (
                  entryHint && <span className="cred-hint">{entryHint}</span>
                )}
              </>
            )}
            {showHistory && (
              <button type="button" className="btn secondary small-btn" onClick={() => onHistory(entry)}>
                History
              </button>
            )}
          </div>

          {canVerify && (
            <div className="cred-actions">
              {entry.status !== 'verified' && !verifyCheck.ok && (
                <span className="cred-hint">{verifyCheck.reason}</span>
              )}
              {entry.status !== 'verified' && (
                <button
                  type="button"
                  className="btn small-btn"
                  disabled={!verifyCheck.ok || isVerifying}
                  aria-busy={isVerifying}
                  title={!verifyCheck.ok ? verifyCheck.reason : undefined}
                  onClick={() => onVerify(entry)}
                >
                  {isVerifying ? 'Verifying…' : 'Verify'}
                </button>
              )}
              {entry.status !== 'rejected' && (
                <button
                  type="button"
                  className="btn danger-outline small-btn"
                  disabled={isVerifying}
                  onClick={() => onReject(entry)}
                >
                  Reject
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </article>
  )
}
