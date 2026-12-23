import { useState } from 'react'
import { notificationChannelsApi, notificationDefaultsApi } from '../settingsApi.js'
import { DEFAULT_TEMPLATE_EVENT, countryCodeOf, credentialLabel, providerLabel, usesProviderTemplate } from '../settingsUtils.js'
import MessageEditor from './MessageEditor.jsx'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'

const STATUS_TEXT = { active: 'Connected', disabled: 'Switched off', not_set_up: 'Not set up' }

// What a message can go out on. The built-in channels need nothing; the rest are connected here with
// the provider's details, which are kept encrypted and never shown again.
export default function ChannelsPanel({ orgId, channels, templates = [] }) {
  const [connecting, setConnecting] = useState(null)
  const [writingDefault, setWritingDefault] = useState(null)
  const [testing, setTesting] = useState(null)
  const [busyId, setBusyId] = useState(null)
  const [error, setError] = useState(null)
  const [result, setResult] = useState(null)

  async function toggle(channel) {
    setBusyId(channel.channel_type)
    setError(null)
    try {
      await notificationChannelsApi.update(orgId, channel.id, { status: channel.status === 'active' ? 'disabled' : 'active' })
      invalidate(['notification-channels', orgId])
    } catch (err) {
      setError(err)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div>
      <ErrorBanner error={error || channels.error} onRetry={channels.reload} />
      {result && (
        <div className={`alert ${result.ok ? 'success' : 'error'}`} role="status">
          {result.ok ? 'The test message was sent.' : `The test failed: ${result.error || 'no reason given'}`}
        </div>
      )}
      <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead>
            <tr><th>Channel</th><th>Status</th><th>Sends from</th><th>Provider</th><th><span className="ns-sr">Actions</span></th></tr>
          </thead>
          <tbody>
            {channels.loading ? (
              <TableSkeleton cols={5} rows={4} />
            ) : (channels.data ?? []).map((c) => (
              <tr key={c.channel_type}>
                <td>{c.label}</td>
                <td><StatusBadge status={c.status === 'active' ? 'active' : 'inactive'} label={STATUS_TEXT[c.status] || c.status} /></td>
                <td className="small">{c.built_in ? 'Built in' : c.sender_identity || '—'}</td>
                <td className="small">{c.provider ? providerLabel(c.provider) : '—'}</td>
                <td>
                  <div className="row-actions">
                    {!c.built_in && (
                      <button type="button" className="btn secondary small-btn" onClick={() => setConnecting(c)}>
                        {c.id ? 'Change details' : 'Connect'}
                      </button>
                    )}
                    {c.id && (
                      <>
                        {usesProviderTemplate(c.channel_type) && (
                          <button type="button" className="btn secondary small-btn" onClick={() => setWritingDefault(c)}>
                            {templates.some((t) => t.event_type === 'default' && t.channel_type === c.channel_type) ? 'Default message' : 'Set default message'}
                          </button>
                        )}
                        <button type="button" className="btn secondary small-btn" onClick={() => setTesting(c)}>Send a test</button>
                        <button type="button" className="btn ghost small-btn" disabled={busyId === c.channel_type} onClick={() => toggle(c)}>
                          {c.status === 'active' ? 'Switch off' : 'Switch on'}
                        </button>
                      </>
                    )}
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <DefaultsCard orgId={orgId} />
      {writingDefault && (
        <MessageEditor
          orgId={orgId} event={DEFAULT_TEMPLATE_EVENT} templates={templates} channels={channels.data ?? []}
          onlyChannels={[writingDefault.channel_type]} onClose={() => setWritingDefault(null)}
        />
      )}
      {connecting && <ConnectDialog orgId={orgId} channel={connecting} onClose={() => setConnecting(null)} />}
      {testing && <TestDialog orgId={orgId} channel={testing} onClose={() => setTesting(null)} onResult={setResult} />}
    </div>
  )
}

// What to have ready before connecting a provider.
const PROVIDER_HELP = {
  msg91:
    'Copy the auth key from MSG91 (API, then Auth key). Your DLT sender ID goes in Sender ID. Map each approved DLT ' +
    'template to a flow in MSG91, then put the flow’s ID on the message (or on the default message) here.',
  fast2sms:
    'Copy the API key from Fast2SMS (Settings, then API key). Add your sender ID and approved templates in Fast2SMS’s ' +
    'DLT Manager first; the message ID it shows goes on the message here. Indian numbers only.',
  twilio:
    'Copy the Account SID and Auth token from Twilio’s console. For India, register your DLT sender ID and templates ' +
    'with Twilio first. Twilio takes no template ID: each message must read exactly as its registered template.',
  waalfa:
    'Make an API token in Waalfa under Settings, API tokens, and copy your WhatsApp phone number ID from Waalfa (or Meta’s WhatsApp Manager). Give the name of a template Meta has approved with one ' +
    'variable, which takes the message. Or type "text" to send plain messages: WhatsApp only delivers those to someone ' +
    'who wrote to you in the last 24 hours.',
}

// Settings for every channel of the company, and whether this server sends at all.
function DefaultsCard({ orgId }) {
  const defaults = useQuery(['notification-defaults', orgId], (o) => notificationDefaultsApi.get(orgId, o), { enabled: Boolean(orgId) })
  const [code, setCode] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [saved, setSaved] = useState(false)
  const current = defaults.data?.phone_country_code ?? ''
  const typed = code ?? current
  const valid = countryCodeOf(typed)

  async function save(e) {
    e.preventDefault()
    if (!valid) return
    setBusy(true)
    setError(null)
    setSaved(false)
    try {
      defaults.setData(await notificationDefaultsApi.save(orgId, { phone_country_code: valid }))
      setCode(null)
      setSaved(true)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  if (defaults.error) return <ErrorBanner error={defaults.error} onRetry={defaults.reload} />
  if (!defaults.data) return null
  return (
    <section className="ns-defaults" aria-labelledby="ns-defaults-title">
      <h2 id="ns-defaults-title">For every channel</h2>
      <p className={`ns-sending${defaults.data.sending_enabled ? '' : ' off'}`}>
        {defaults.data.sending_enabled
          ? 'This server sends email, SMS, WhatsApp and webhooks.'
          : 'This server does not send email, SMS, WhatsApp or webhooks. Notices in the app still arrive. Sending is switched on for the live server only.'}
      </p>
      <form className="ns-defaults-form" onSubmit={save}>
        <label className="field">
          <span>Country code for phone numbers written without one</span>
          <div className="ns-code">
            <span aria-hidden="true">+</span>
            <input
              value={typed} inputMode="numeric" maxLength={4} aria-invalid={typed !== '' && !valid}
              onChange={(e) => { setCode(e.target.value); setSaved(false) }}
            />
          </div>
        </label>
        <button type="submit" className="btn secondary small-btn" disabled={busy || !valid || valid === current}>
          {busy ? 'Saving…' : 'Save'}
        </button>
        {saved && <span className="muted small" role="status">Saved.</span>}
      </form>
      {typed !== '' && !valid && <p className="ns-warn small">A country code is 1 to 3 digits, like 91.</p>}
      <ErrorBanner error={error} />
    </section>
  )
}

function ConnectDialog({ orgId, channel, onClose }) {
  const providers = Object.keys(channel.providers)
  const [provider, setProvider] = useState(channel.provider || providers[0] || '')
  const [sender, setSender] = useState(channel.sender_identity || '')
  const [credentials, setCredentials] = useState({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const names = channel.providers[provider] || []

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      if (channel.id) {
        const changedCredentials = names.some((n) => credentials[n])
        await notificationChannelsApi.update(orgId, channel.id, {
          provider, sender_identity: sender, ...(changedCredentials ? { credentials } : {}),
        })
      } else {
        await notificationChannelsApi.connect(orgId, { channel_type: channel.channel_type, provider, sender_identity: sender, credentials })
      }
      invalidate(['notification-channels', orgId])
      onClose()
    } catch (err) {
      setError(err)
      setBusy(false)
    }
  }

  return (
    <Dialog title={`${channel.id ? 'Change' : 'Connect'} ${channel.label}`} onClose={onClose}>
      <form onSubmit={submit} className="ns-form">
        {providers.length > 1 && (
          <label className="field">
            <span>Provider</span>
            <select value={provider} onChange={(e) => { setProvider(e.target.value); setCredentials({}) }}>
              {providers.map((p) => <option key={p} value={p}>{providerLabel(p)}</option>)}
            </select>
          </label>
        )}
        {PROVIDER_HELP[provider] && <p className="muted small">{PROVIDER_HELP[provider]}</p>}
        <label className="field">
          <span>{channel.sender_identity_label}</span>
          <input value={sender} required maxLength={255} onChange={(e) => setSender(e.target.value)} />
        </label>
        {names.map((name) => (
          <label key={name} className="field">
            <span>{credentialLabel(name)}</span>
            <input
              type="password"
              autoComplete="off"
              value={credentials[name] || ''}
              required={!channel.has_credentials}
              placeholder={channel.has_credentials ? 'Kept as saved. Type to replace.' : ''}
              onChange={(e) => setCredentials({ ...credentials, [name]: e.target.value })}
            />
          </label>
        ))}
        <ErrorBanner error={error} />
        <div className="row-actions">
          <button type="submit" className="btn" disabled={busy}>{busy ? 'Saving…' : channel.id ? 'Save changes' : 'Connect'}</button>
          <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Dialog>
  )
}

function TestDialog({ orgId, channel, onClose, onResult }) {
  const [address, setAddress] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const needsAddress = channel.channel_type !== 'webhook'

  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      onResult(await notificationChannelsApi.test(orgId, channel.id, needsAddress ? address : undefined))
      onClose()
    } catch (err) {
      setError(err)
      setBusy(false)
    }
  }

  return (
    <Dialog title={`Send a test on ${channel.label}`} onClose={onClose}>
      <form onSubmit={submit} className="ns-form">
        {needsAddress && (
          <label className="field">
            <span>{channel.channel_type === 'email' ? 'Email address' : 'Phone number'}</span>
            <input value={address} required onChange={(e) => setAddress(e.target.value)} />
          </label>
        )}
        <ErrorBanner error={error} />
        <div className="row-actions">
          <button type="submit" className="btn" disabled={busy}>{busy ? 'Sending…' : 'Send the test'}</button>
          <button type="button" className="btn ghost" onClick={onClose}>Cancel</button>
        </div>
      </form>
    </Dialog>
  )
}
