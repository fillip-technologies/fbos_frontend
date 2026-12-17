import { useState } from 'react'
import { getTrainingCertificateFile } from '../../api.js'
import { friendlyMessage } from '@/shared/api/errors.js'

export default function CertificateDownloadLink({ enrollmentId, fileName = 'Certificate' }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const openFile = async () => {
    setBusy(true)
    setError('')
    try {
      const res = await getTrainingCertificateFile(enrollmentId)
      if (res?.url) window.open(res.url, '_blank', 'noopener,noreferrer')
    } catch (err) {
      setError(friendlyMessage(err))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <button type="button" className="btn secondary small-btn" onClick={openFile} disabled={busy} aria-busy={busy}>
        {busy ? 'Opening…' : fileName}
      </button>
      {error && <div className="field-error" role="alert">{error}</div>}
    </>
  )
}
