import { useRef, useState } from 'react'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { safeExternalUrl } from '../../letters.js'

// Fetches a short-lived file link on click and opens it in a new tab (opened synchronously so browsers allow it).
export default function LetterFileButton({ label = 'Open PDF', loadLink, className = 'btn secondary small-btn', onError }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const locked = useRef(false)

  async function handleOpen() {
    if (locked.current) return
    locked.current = true
    setBusy(true)
    setError(null)
    const tab = window.open('', '_blank')
    try {
      const link = await loadLink()
      const href = safeExternalUrl(link?.url)
      if (!href) throw new Error('The file link could not be opened.')
      if (tab) {
        tab.opener = null
        tab.location.href = href
      } else {
        window.location.assign(href)
      }
    } catch (err) {
      tab?.close()
      if (onError) onError(err)
      else setError(err)
    } finally {
      locked.current = false
      setBusy(false)
    }
  }

  return (
    <>
      <button type="button" className={className} onClick={handleOpen} disabled={busy} aria-busy={busy}>
        {busy ? 'Opening…' : label}
      </button>
      {error && !onError && <ErrorBanner error={error} />}
    </>
  )
}
