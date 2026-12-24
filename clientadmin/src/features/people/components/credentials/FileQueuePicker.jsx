import {
  CREDENTIAL_FILE_ACCEPT,
  CREDENTIAL_MAX_FILES,
  EDUCATION_FILE_LABELS,
  credentialFileError,
  formatFileSize,
} from '../../credentials.js'
import StatusBadge from '@/shared/components/StatusBadge.jsx'

export function createQueueItems(fileList, { defaultLabel = 'marksheet' } = {}) {
  const files = Array.from(fileList || [])
  return files.map((file, idx) => ({
    id: `${Date.now()}-${idx}-${Math.random().toString(36).slice(2, 8)}`,
    file,
    label: defaultLabel,
    status: 'pending',
    error: credentialFileError(file) || '',
  }))
}

export default function FileQueuePicker({
  id = 'cred-files-input',
  items,
  existingCount = 0,
  requireLabel = false,
  disabled = false,
  progress = null,
  limitError = '',
  onAddFiles,
  onLabelChange,
  onRemoveItem,
}) {
  const unsentCount = items.filter((i) => i.status !== 'sent').length
  const remaining = Math.max(0, CREDENTIAL_MAX_FILES - existingCount - unsentCount)
  const canPickMore = !disabled && remaining > 0

  return (
    <div>
      <div className="field">
        <label htmlFor={id}>
          {existingCount > 0 ? 'Add more files' : 'Files'}
        </label>
        <input
          id={id}
          type="file"
          multiple
          accept={CREDENTIAL_FILE_ACCEPT}
          disabled={!canPickMore}
          onChange={(e) => {
            if (e.target.files?.length) onAddFiles(e.target.files)
            e.target.value = ''
          }}
        />
        <div className="hint">
          PDF, PNG or JPEG, up to 10 MB each. Up to {CREDENTIAL_MAX_FILES} files per entry
          {existingCount > 0 ? ` (${existingCount} already attached, ${remaining} left).` : ` (${remaining} left).`}
        </div>
        {limitError && <div className="field-error" role="alert">{limitError}</div>}
      </div>

      {progress && (
        <div className="cred-progress" role="status" aria-live="polite">
          Uploading {progress.current} of {progress.total}: <strong>{progress.fileName}</strong>…
        </div>
      )}

      {items.length > 0 && (
        <div className="cred-queue" aria-label="Selected files">
          {items.map((item) => {
            const isSent = item.status === 'sent'
            const isFailed = item.status === 'failed'
            const isUploading = item.status === 'uploading'
            const rowClass = isFailed ? ' is-failed' : isSent ? ' is-sent' : ''
            return (
              <div key={item.id} className={`cred-queue-row${rowClass}`}>
                <div className="cred-queue-main">
                  <div className="cred-file-name">
                    {item.file.name}{' '}
                    <span className="muted small">({formatFileSize(item.file.size) || '0 B'})</span>
                  </div>
                  {item.error && (
                    <div className="cred-queue-error" role="alert">
                      {item.error}
                    </div>
                  )}
                </div>
                <div className="cred-queue-controls">
                  {requireLabel && (
                    <select
                      aria-label={`Label for ${item.file.name}`}
                      value={item.label}
                      disabled={disabled || isSent || isUploading}
                      onChange={(e) => onLabelChange(item.id, e.target.value)}
                    >
                      {EDUCATION_FILE_LABELS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  )}
                  {isSent && <StatusBadge status="verified" label="Uploaded" />}
                  {isUploading && <span className="small muted">Uploading…</span>}
                  {isFailed && <StatusBadge status="rejected" label="Failed" />}
                  {!isSent && !isUploading && (
                    <button
                      type="button"
                      className="btn secondary small-btn"
                      disabled={disabled}
                      onClick={() => onRemoveItem(item.id)}
                      aria-label={`Remove ${item.file.name}`}
                    >
                      Remove
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
