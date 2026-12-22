import { useState } from 'react'
import { notificationTemplatesApi } from '../settingsApi.js'
import {
  channelLabel, cleanValues, renderPreview, templateIdHelp, unknownVariables, usesProviderTemplate,
} from '../settingsUtils.js'
import { invalidate } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'

// The words of one event on one channel. Without a saved message the event's own title and text go out
// (on SMS and WhatsApp, the channel's default message first). `onlyChannels` fixes the channels shown,
// for the default message, which belongs to no event.
export default function MessageEditor({ orgId, event, templates, channels, draft, startOn, onlyChannels, onClose }) {
  // A channel chosen in an unsaved draft can be written before the draft is saved.
  const chosen = draft ?? event.setting
  const channelTypes = onlyChannels
    ?? [...new Set([...chosen.staff_channels, ...chosen.customer_channels])].filter((t) => t !== 'in_app')
  const isDefault = event.code === 'default'
  const first = startOn && channelTypes.includes(startOn) ? startOn : channelTypes[0] || ''
  const [channel, setChannel] = useState(first)
  const find = (type) => templates.find((t) => t.event_type === event.code && t.channel_type === type)
  const saved = find(channel)
  const [subject, setSubject] = useState(find(first)?.subject || '')
  const [body, setBody] = useState(find(first)?.body || '')
  const [templateId, setTemplateId] = useState(find(first)?.provider_template_id || '')
  const [values, setValues] = useState(find(first)?.values?.length ? find(first).values : [''])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  function pickChannel(type) {
    const next = find(type)
    setChannel(type)
    setSubject(next?.subject || '')
    setBody(next?.body || '')
    setTemplateId(next?.provider_template_id || '')
    setValues(next?.values?.length ? next.values : [''])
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

  const hasSubject = channel === 'email'
  const connected = channels.find((c) => c.channel_type === channel)
  const label = connected?.label || channelLabel(channel)
  // SMS and WhatsApp messages name a template the provider holds (Twilio takes none: it matches the text).
  const idHelp = usesProviderTemplate(channel) ? templateIdHelp(connected?.provider) : null
  const usedValues = idHelp ? cleanValues(values) : []
  const missing = unknownVariables(`${subject} ${body} ${usedValues.join(' ')}`, event.variables)
  const setValue = (i, text) => setValues(values.map((v, j) => (j === i ? text : v)))

  return (
    <Dialog title={isDefault ? `Default message: ${channelLabel(channelTypes[0] || "")}` : `Message: ${event.label}`} onClose={onClose} wide>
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
            {saved
              ? `Your own wording for ${label} (version ${saved.version_no}).`
              : isDefault
                ? `No default message for ${label}: events without their own message send their title and text.`
                : `No wording saved for ${label}: ${usesProviderTemplate(channel) ? 'the channel’s default message is sent, or else' : ''} the event’s own title and text.`}
          </p>
          {hasSubject && (
            <label className="field">
              <span>Subject</span>
              <input value={subject} maxLength={255} onChange={(e) => setSubject(e.target.value)} />
            </label>
          )}
          {usesProviderTemplate(channel) && (
            <p className="muted small">
              {connected?.provider === 'twilio'
                ? 'Twilio matches the message to your registered DLT template: write it here exactly as registered.'
                : 'Write the message as registered (for your records and the preview). What is sent is the template below, filled with the values.'}
            </p>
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
          {idHelp && (
            <div className="ns-template">
              <label className="field">
                <span>{idHelp.label}</span>
                <input value={templateId} maxLength={100} onChange={(e) => setTemplateId(e.target.value)} />
                <small className="muted">{idHelp.help}</small>
              </label>
              <fieldset className="ns-values">
                <legend>Values, in order</legend>
                <p className="muted small">
                  One per variable of the template{channel === 'sms' ? ', each cut to 30 characters' : ''}. Empty means the event’s title.
                </p>
                {values.map((value, i) => (
                  <div key={i} className="ns-value-row">
                    <span className="muted small">{i + 1}</span>
                    <input
                      value={value} maxLength={200} placeholder={i === 0 ? '{{title}}' : ''}
                      aria-label={`Value ${i + 1}`} onChange={(e) => setValue(i, e.target.value)}
                    />
                    {values.length > 1 && (
                      <button type="button" className="btn ghost small-btn" onClick={() => setValues(values.filter((_, j) => j !== i))}>Remove</button>
                    )}
                  </div>
                ))}
                {values.length < 10 && (
                  <button type="button" className="btn ghost small-btn" onClick={() => setValues([...values, ''])}>Add a value</button>
                )}
              </fieldset>
            </div>
          )}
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
              onClick={() => run(() => notificationTemplatesApi.save(orgId, event.code, channel, {
                subject: hasSubject ? subject || null : null,
                body,
                ...(idHelp ? { provider_template_id: templateId.trim() || null, values: usedValues } : {}),
              }))}
            >
              {busy ? 'Saving…' : 'Save message'}
            </button>
            {saved && (
              <button type="button" className="btn secondary" disabled={busy} onClick={() => run(() => notificationTemplatesApi.remove(orgId, event.code, channel))}>
                {isDefault ? 'Remove the default message' : 'Go back to the default'}
              </button>
            )}
            <button type="button" className="btn ghost" onClick={onClose}>Close</button>
          </div>
        </div>
      )}
    </Dialog>
  )
}
