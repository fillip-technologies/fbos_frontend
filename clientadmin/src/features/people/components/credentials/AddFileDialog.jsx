import { useRef, useState } from 'react'
import { friendlyMessage } from '@/shared/api/errors.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { runSequentialUploads, validatePendingFiles } from '../../credentials.js'
import { readFileAsBase64 } from '../letters/readBase64.js'
import FileQueuePicker, { createQueueItems } from './FileQueuePicker.jsx'
import '../../credentials.css'

export default function AddFileDialog({ kind, entry, title, client, onClose, onDone }) {
  const [queue, setQueue] = useState([])
  const [progress, setProgress] = useState(null)
  const [limitError, setLimitError] = useState('')
  const [error, setError] = useState(null)
  const [saving, setSaving] = useState(false)
  const [latestEntry, setLatestEntry] = useState(entry)
  const [discardAsk, setDiscardAsk] = useState(false)
  const busyRef = useRef(false)

  const sentCount = queue.filter((i) => i.status === 'sent').length
  const failedCount = queue.filter((i) => i.status === 'failed').length
  const unsentCount = queue.filter((i) => i.status !== 'sent').length
  const existingCount = Array.isArray(latestEntry?.files) ? latestEntry.files.length : 0

  function requestClose() {
    if (saving || busyRef.current) return
    if (sentCount > 0) {
      onDone(latestEntry, { partial: failedCount > 0 })
      return
    }
    if (unsentCount > 0 && !discardAsk) {
      setDiscardAsk(true)
      return
    }
    onClose()
  }

  function handleAddFiles(fileList) {
    const added = createQueueItems(fileList, { defaultLabel: kind === 'education' ? 'marksheet' : 'file' })
    setQueue((prev) => [...prev, ...added])
    setLimitError('')
    setError(null)
    if (discardAsk) setDiscardAsk(false)
  }

  async function handleSubmit(e) {
    e.preventDefault()
    if (busyRef.current) return
    setError(null)
    setLimitError('')
    setDiscardAsk(false)

    const unsent = queue.filter((i) => i.status !== 'sent')
    if (unsent.length === 0) {
      setLimitError('Choose at least one file to upload.')
      return
    }

    const checks = validatePendingFiles(unsent, existingCount, { requireLabel: kind === 'education' })
    if (checks.limit || checks.byId) {
      setLimitError(checks.limit || '')
      if (checks.byId) {
        setQueue((prev) =>
          prev.map((item) => (checks.byId[item.id] ? { ...item, error: checks.byId[item.id] } : item)),
        )
      }
      return
    }

    busyRef.current = true
    setSaving(true)
    try {
      const result = await runSequentialUploads({
        items: queue,
        formatError: (err) => friendlyMessage(err),
        onUpdate: (nextQueue, prog) => {
          setQueue(nextQueue)
          setProgress(prog)
        },
        uploadOne: async (item) => {
          const contentBase64 = await readFileAsBase64(item.file)
          return client.uploadFile(kind, entry.id, {
            label: kind === 'education' ? item.label : 'file',
            file_name: item.file.name,
            content_base64: contentBase64,
          })
        },
      })
      setProgress(null)
      setQueue(result.items)
      if (result.latestEntry) setLatestEntry(result.latestEntry)
      if (result.allSent) {
        onDone(result.latestEntry || latestEntry, { partial: false })
      }
    } catch (err) {
      setProgress(null)
      setError(err)
    } finally {
      busyRef.current = false
      setSaving(false)
    }
  }

  return (
    <Dialog title={`Add files · ${title}`} onClose={requestClose}>
      <form onSubmit={handleSubmit} noValidate>
        {entry.status === 'verified' && (
          <div className="alert warning" role="note" style={{ marginBottom: 14 }}>
            Adding a file sends this entry back to <strong>To verify</strong>.
          </div>
        )}

        {sentCount > 0 && failedCount > 0 && (
          <div className="alert warning" role="alert" style={{ marginBottom: 14 }}>
            {sentCount} {sentCount === 1 ? 'file uploaded' : 'files uploaded'}. {failedCount}{' '}
            {failedCount === 1 ? 'file failed' : 'files failed'}. Retry to send only the failed files.
          </div>
        )}

        <ErrorBanner error={error} />

        <FileQueuePicker
          id={`cred-add-files-${entry.id}`}
          items={queue}
          existingCount={existingCount}
          requireLabel={kind === 'education'}
          disabled={saving}
          progress={progress}
          limitError={limitError}
          onAddFiles={handleAddFiles}
          onLabelChange={(id, label) => setQueue((prev) => prev.map((i) => (i.id === id ? { ...i, label } : i)))}
          onRemoveItem={(id) => {
            setQueue((prev) => prev.filter((i) => i.id !== id))
            setLimitError('')
          }}
        />

        {discardAsk && (
          <div className="warn-discard-bar" role="alert">
            <span className="small">
              <strong>Discard selected files?</strong> Nothing has been uploaded yet.
            </span>
            <div className="row-actions" style={{ margin: 0 }}>
              <button type="button" className="btn secondary small-btn" onClick={() => setDiscardAsk(false)}>
                Keep them
              </button>
              <button type="button" className="btn danger small-btn" onClick={onClose}>
                Discard
              </button>
            </div>
          </div>
        )}

        <div className="dialog-actions">
          <button type="button" className="btn secondary" onClick={requestClose} disabled={saving}>
            {sentCount > 0 ? 'Close' : 'Cancel'}
          </button>
          <button type="submit" className="btn" disabled={saving || unsentCount === 0} aria-busy={saving}>
            {saving ? 'Uploading…' : failedCount > 0 ? 'Retry failed files' : 'Upload files'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
