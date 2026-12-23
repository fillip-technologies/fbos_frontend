import { useState } from 'react'
import { notificationTemplatesApi } from '../settingsApi.js'
import { channelLabel, renderPreview, unknownVariables } from '../settingsUtils.js'
import { invalidate } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'

// The words of one event on one channel. Without a saved message the event's own title and text go out.
export default function MessageEditor({ orgId, event, templates, channels, draft, startOn, onClose }) {
  // A channel chosen in an unsaved draft can be written before the draft is saved.
  const chosen = draft ?? event.setting
  const channelTypes = [...new Set([...chosen.staff_channels, ...chosen.customer_channels])].filter((t) => t !== 'in_app')
  const first = startOn && channelTypes.includes(startOn) ? startOn : channelTypes[0] || ''
  const [channel, setChannel] = useState(first)
  const find = (type) => templates.find((t) => t.event_type === event.code && t.channel_type === type)
  const saved = find(channel)
  const [subject, setSubject] = useState(find(first)?.subject || '')
  const [body, setBody] = useState(find(first)?.body || '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  function pickChannel(type) {
    const next = find(type)
    setChannel(type)
    setSubject(next?.subject || '')
    setBody(next?.body || '')
  }

  async function run(action) {
    setBusy(true)
    setError(null)
    try {
      await action()
      invalidate(['notification-templates', orgId])
      onClose()
    } catch (err) {
      setError(err)
      setBusy(false)
    }
  }

  const missing = unknownVariables(`${subject} ${body}`, event.variables)
  const hasSubject = channel === 'email'
  const label = channels.find((c) => c.channel_type === channel)?.label || channelLabel(channel)

  return (
    <Dialog title={`Message: ${event.label}`} onClose={onClose} wide>
      {channelTypes.length === 0 ? (
        <p className="muted">Turn on a channel other than “In the app” for this event first. In-app notices use the event’s own title and text.</p>
      ) : (
        <div className="ns-editor">
          <div className="tab-bar" role="tablist" aria-label="Channel">
            {channelTypes.map((type) => (
              <button key={type} type="button" role="tab" aria-selected={type === channel} className={type === channel ? 'active' : undefined} onClick={() => pickChannel(type)}>
                {channelLabel(type)}
              </button>
            ))}
          </div>
          <p className="muted small">
            {saved ? `Your own wording for ${label} (version ${saved.version_no}).` : `No wording saved for ${label}: the event’s own title and text are sent.`}
          </p>
          {hasSubject && (
            <label className="field">
              <span>Subject</span>
              <input value={subject} maxLength={255} onChange={(e) => setSubject(e.target.value)} />
            </label>
          )}
          <label className="field">
            <span>Message</span>
            <textarea rows={6} value={body} maxLength={4000} onChange={(e) => setBody(e.target.value)} />
          </label>
          <div className="ns-vars">
            <span className="muted small">Fill in with:</span>
            {event.variables.map((name) => (
              <button key={name} type="button" className="chip" onClick={() => setBody(`${body}{{${name}}}`)} title={`Add {{${name}}}`}>
                {name.replace(/_/g, ' ')}
              </button>
            ))}
          </div>
          {missing.length > 0 && (
            <div className="alert error" role="alert">
              {missing.map((n) => `{{${n}}}`).join(', ')} is not something this event can fill in. Remove it before saving.
            </div>
          )}
          <div className="ns-preview">
            <div className="muted small">How it reads</div>
            {hasSubject && <strong>{renderPreview(subject, event.variables) || '—'}</strong>}
            <p>{renderPreview(body, event.variables) || '—'}</p>
          </div>
          <ErrorBanner error={error} />
          <div className="row-actions">
            <button
              type="button"
              className="btn"
              disabled={busy || !body.trim() || missing.length > 0}
              onClick={() => run(() => notificationTemplatesApi.save(orgId, event.code, channel, { subject: hasSubject ? subject || null : null, body }))}
            >
              {busy ? 'Saving…' : 'Save message'}
            </button>
            {saved && (
              <button type="button" className="btn secondary" disabled={busy} onClick={() => run(() => notificationTemplatesApi.remove(orgId, event.code, channel))}>
                Go back to the default
              </button>
            )}
            <button type="button" className="btn ghost" onClick={onClose}>Close</button>
          </div>
        </div>
      )}
    </Dialog>
  )
}
