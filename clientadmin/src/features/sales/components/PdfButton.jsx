import { useState } from 'react'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'

// Opens a file the server gives (a proposal or quotation PDF) in a new tab. The tab opens on the
// click itself, so the browser doesn't block it, and shows the file once it has arrived. A file a
// browser can't show (an uploaded Word proposal) is downloaded instead, named `fileName`.
export default function PdfButton({ label = 'View PDF', load, fileName, className = 'btn secondary small-btn' }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  async function open() {
    setError(null)
    setBusy(true)
    const tab = window.open('', '_blank')
    try {
      const blob = await load()
      const url = URL.createObjectURL(blob)
      if (blob.type && blob.type !== 'application/pdf') {
        tab?.close()
        const link = document.createElement('a')
        link.href = url
        link.download = fileName || 'proposal'
        document.body.appendChild(link)
        link.click()
        link.remove()
      } else if (tab) {
        tab.location.href = url
      } else {
        window.location.assign(url)
      }
      // The tab (or the download) has its copy by then.
      setTimeout(() => URL.revokeObjectURL(url), 60_000)
    } catch (err) {
      tab?.close()
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button type="button" className={className} onClick={open} disabled={busy} aria-busy={busy}>
        {busy ? 'Opening…' : label}
      </button>
      {error && <ErrorBanner error={error} />}
    </>
  )
}
