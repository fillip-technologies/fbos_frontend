import { useEffect, useState } from 'react'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import { isAbortError } from '@/shared/api/http.js'

// Shows a PDF fetched with the authenticated client through a temporary object URL,
// revoking the URL as soon as the dialog closes or reloads.
export default function LetterPdfPreviewDialog({ title = 'Letter preview', note, loadBlob, onClose }) {
  const [url, setUrl] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    let objectUrl = null
    setLoading(true)
    setError(null)
    setUrl(null)

    loadBlob({ signal: controller.signal })
      .then((blob) => {
        if (controller.signal.aborted) return
        objectUrl = URL.createObjectURL(blob)
        setUrl(objectUrl)
      })
      .catch((err) => {
        if (controller.signal.aborted || isAbortError(err)) return
        setError(err)
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })

    return () => {
      controller.abort()
      if (objectUrl) URL.revokeObjectURL(objectUrl)
    }
  }, [attempt, loadBlob])

  return (
    <Dialog title={title} onClose={onClose} wide>
      {note && <p className="dialog-intro">{note}</p>}
      <ErrorBanner error={error} onRetry={() => setAttempt((n) => n + 1)} />
      {loading && <PanelSkeleton lines={6} />}
      {!loading && url && (
        <iframe className="ltr-preview-frame" title={title} src={url} />
      )}
      <div className="dialog-actions">
        {url && (
          <a className="btn secondary" href={url} target="_blank" rel="noopener noreferrer">
            Open in new tab
          </a>
        )}
        <button type="button" className="btn" onClick={onClose}>Close</button>
      </div>
    </Dialog>
  )
}
