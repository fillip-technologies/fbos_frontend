import { useEffect, useRef, useState } from 'react'
import { letterheadApi } from '@/features/tax/api.js'
import { LETTERHEAD_ACCEPT, LETTERHEAD_PARTS, letterheadFileError } from '@/features/tax/letterhead.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import { formatDate } from '@/shared/utils/format.js'

function readAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ''))
    reader.onerror = () => reject(reader.error || new Error(`Could not read ${file.name}`))
    reader.readAsDataURL(file)
  })
}

// The stored image, fetched with the session (an <img src> to the API would carry no token).
function StoredImage({ orgId, part, version, title }) {
  const { data: blob, error, reload } = useQuery(
    ['letterhead-image', orgId, part, version],
    ({ signal }) => letterheadApi.image(orgId, part, { signal }),
    { enabled: Boolean(orgId) }
  )
  const [url, setUrl] = useState(null)

  useEffect(() => {
    if (!blob) return undefined
    const next = URL.createObjectURL(blob)
    setUrl(next)
    return () => URL.revokeObjectURL(next)
  }, [blob])

  if (error) return <ErrorBanner error={error} onRetry={reload} />
  if (!url) return <PanelSkeleton />
  return (
    <div style={{ border: '1px solid var(--border, #e2e8f0)', borderRadius: 'var(--r)', padding: 12, background: '#fff' }}>
      <img src={url} alt={title} style={{ display: 'block', width: '100%', maxHeight: 160, objectFit: 'contain' }} />
    </div>
  )
}

function LetterheadPart({ orgId, letterhead, config, canManage, onSaved }) {
  const inputRef = useRef(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const isSet = letterhead[config.has]

  async function upload(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    const problem = letterheadFileError(file)
    if (problem) {
      setError(new Error(problem))
      return
    }
    setBusy(true)
    setError(null)
    try {
      onSaved(await letterheadApi.set(orgId, config.part, await readAsDataUrl(file)))
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!window.confirm(`Remove the ${config.title.toLowerCase()} image? New PDFs go back to the plain heading there.`)) return
    setBusy(true)
    setError(null)
    try {
      onSaved(await letterheadApi.remove(orgId, config.part))
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="inline-panel" style={{ marginTop: 0, marginBottom: 14 }}>
      <div className="row-actions" style={{ justifyContent: 'space-between', alignItems: 'start' }}>
        <div>
          <h3 style={{ margin: 0 }}>{config.title}</h3>
          <p className="muted small" style={{ margin: '4px 0 0' }}>{config.hint}</p>
        </div>
        {canManage && (
          <div className="row-actions">
            <input ref={inputRef} type="file" accept={LETTERHEAD_ACCEPT} onChange={upload} hidden />
            <button type="button" className="btn secondary small-btn" disabled={busy} onClick={() => inputRef.current?.click()}>
              {busy ? 'Saving…' : isSet ? 'Replace image' : 'Upload image'}
            </button>
            {isSet && (
              <button type="button" className="btn danger-outline small-btn" disabled={busy} onClick={remove}>Remove</button>
            )}
          </div>
        )}
      </div>
      <ErrorBanner error={error} />
      <div style={{ marginTop: 12 }}>
        {isSet ? (
          <StoredImage orgId={orgId} part={config.part} version={letterhead.version} title={config.title} />
        ) : (
          <div className="muted small">No image. PDFs show {config.part === 'header' ? 'the company name as text' : 'only the page number'} here.</div>
        )}
      </div>
    </section>
  )
}

// The company's letterhead: a top and a bottom image on its proposal, quotation and proforma invoice PDFs.
export default function Letterhead({ orgId, canManage }) {
  const { data: letterhead, error, loading, reload, setData } = useQuery(
    ['letterhead', orgId],
    ({ signal }) => letterheadApi.get(orgId, { signal }),
    { enabled: Boolean(orgId) }
  )

  if (loading) return <PanelSkeleton />
  if (!letterhead) return <ErrorBanner error={error} onRetry={reload} />

  function saved(next) {
    setData(next)
    invalidate(['letterhead-image', orgId])
  }

  return (
    <div>
      <div style={{ marginBottom: 14 }}>
        <h2 style={{ fontSize: 17, margin: 0 }}>Letterhead</h2>
        <p className="muted small" style={{ margin: '4px 0 0' }}>
          Printed on every page of your proposals, quotations and proforma invoices. Upload PNG or JPEG images (up to 2 MB
          each), wide and short, like the top and bottom of your Word letterhead. Empty space around an image is trimmed.
          PDFs already sent to customers keep the letterhead they were sent with. Open a draft proposal&apos;s PDF to check the
          result.
        </p>
        {letterhead.updated_at && <p className="muted small" style={{ margin: '4px 0 0' }}>Last changed {formatDate(letterhead.updated_at)}.</p>}
        {!canManage && <p className="muted small" style={{ margin: '4px 0 0' }}>Only people who manage tax setup can change it.</p>}
      </div>
      {LETTERHEAD_PARTS.map((config) => (
        <LetterheadPart key={config.part} orgId={orgId} letterhead={letterhead} config={config} canManage={canManage} onSaved={saved} />
      ))}
    </div>
  )
}
