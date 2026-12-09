import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { documentsApi } from '@/features/documents/api.js'
import { friendlyMessage } from '@/shared/api/errors.js'
import { ApiError } from '@/shared/api/http.js'
import AuthFrame from '@/shared/components/AuthFrame.jsx'
import PasswordInput from '@/shared/components/PasswordInput.jsx'

// Deduplicate initial StrictMode double-effect mounts per token so max_downloads isn't spent twice.
const initialLoads = new Map()

function loadOnce(token) {
  if (!initialLoads.has(token)) {
    initialLoads.set(
      token,
      documentsApi.openPublicShare(token).catch((err) => {
        initialLoads.delete(token)
        throw err
      }),
    )
  }
  return initialLoads.get(token)
}

export default function PublicShare() {
  const { token } = useParams()
  const [phase, setPhase] = useState('loading') // 'loading' | 'password' | 'ready' | 'error'
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const [result, setResult] = useState(null)

  useEffect(() => {
    let active = true
    setPhase('loading')
    setError('')
    loadOnce(token)
      .then((res) => {
        if (!active) return
        setResult(res)
        setPhase('ready')
      })
      .catch((err) => {
        if (!active) return
        if (err instanceof ApiError && err.code === 'SHARE_PASSWORD_REQUIRED') {
          setPhase('password')
          return
        }
        setError(friendlyMessage(err))
        setPhase('error')
      })
    return () => {
      active = false
    }
  }, [token])

  async function handleUnlock(e) {
    e.preventDefault()
    setError('')
    setSubmitting(true)
    try {
      const res = await documentsApi.openPublicShare(token, password)
      setResult(res)
      setPhase('ready')
    } catch (err) {
      setError(friendlyMessage(err))
      if (!(err instanceof ApiError && err.code === 'SHARE_PASSWORD_REQUIRED')) {
        setPhase('error')
      }
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <AuthFrame>
      <div className="panel auth-card">
        <h1>Shared document</h1>

        {phase === 'loading' && (
          <p className="sub">Checking share link…</p>
        )}

        {phase === 'password' && (
          <>
            <p className="sub">This document is protected with a password.</p>
            {error && <div className="alert error" role="alert">{error}</div>}
            <form onSubmit={handleUnlock}>
              <div className="field">
                <label htmlFor="share-password">Share password</label>
                <PasswordInput
                  id="share-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  autoFocus
                />
              </div>
              <button className="btn" type="submit" disabled={submitting} style={{ width: '100%' }}>
                {submitting ? 'Unlocking…' : 'Unlock document'}
              </button>
            </form>
          </>
        )}

        {phase === 'ready' && result && (
          <>
            <p className="sub">Your file is ready to download.</p>
            <div className="panel" style={{ marginBottom: 16 }}>
              <strong>{result.file_name}</strong>
              {result.expires_at && (
                <div className="muted small" style={{ marginTop: 4 }}>
                  Download link valid until {new Date(result.expires_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                </div>
              )}
            </div>
            <a
              className="btn"
              href={result.url}
              target="_blank"
              rel="noopener noreferrer"
              style={{ width: '100%', textAlign: 'center', display: 'inline-block' }}
            >
              Download {result.file_name}
            </a>
          </>
        )}

        {phase === 'error' && (
          <>
            <p className="sub">Unable to open this shared document.</p>
            <div className="alert error" role="alert">{error || 'This link is invalid or no longer active.'}</div>
          </>
        )}
      </div>
    </AuthFrame>
  )
}
