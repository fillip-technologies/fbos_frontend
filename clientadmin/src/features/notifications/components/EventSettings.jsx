import { useMemo, useState } from 'react'
import { notificationSettingsApi } from '../settingsApi.js'
import {
  allowedChannelsFor, channelLabel, draftOf, filterModules, hasMessage, joinWords, reachesNobody, recipientLabel, recipientOptions, sameDraft, reachOf, toggled,
  withValidFallback,
} from '../settingsUtils.js'
import { invalidate } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import SearchBox from '@/shared/components/SearchBox.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'

// One event per row: on or off, who it goes to, and on which channels. A change is saved at once and
// can be undone from the bar above the list until the next change.
export default function EventSettings({ orgId, settings, channels, templates, onEditMessage }) {
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState(null) // event code of the row being edited
  const [drafts, setDrafts] = useState({}) // code -> draft while a row is open
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState(null)
  const [undo, setUndo] = useState(null) // { code, label, before }
  const [needsMessage, setNeedsMessage] = useState(null) // { code, channel }: a customer channel with no message yet
  const [asking, setAsking] = useState(null) // { code, draft }: a save that would reach nobody, waiting for a yes

  const modules = useMemo(() => filterModules(settings.data?.modules ?? [], query), [settings.data, query])

  function edit(event, change) {
    const current = drafts[event.code] ?? draftOf(event.setting)
    setDrafts({ ...drafts, [event.code]: withValidFallback({ ...current, ...change }) })
  }

  // A save that would leave the event on but reaching nobody waits for an inline yes.
  function requestSave(event, draft) {
    setNeedsMessage(null)
    // A customer reads only words the company wrote: the editor opens first for a channel with none.
    const missing = draft.customer_channels.find((type) => !hasMessage(templates, event.code, type))
    if (missing) {
      setNeedsMessage({ code: event.code, channel: missing })
      setDrafts({ ...drafts, [event.code]: draft })
      onEditMessage(event, { channel: missing, draft })
    } else if (reachesNobody(draft)) setAsking({ code: event.code, draft })
    else save(event, draft)
  }

  async function save(event, draft, { remember = true } = {}) {
    setAsking(null)
    setBusy(event.code)
    setError(null)
    try {
      await notificationSettingsApi.save(orgId, event.code, draft)
      if (remember) setUndo({ code: event.code, label: event.label, before: draftOf(event.setting) })
      else setUndo(null)
      setDrafts(({ [event.code]: _saved, ...rest }) => rest)
      invalidate(['notification-settings', orgId])
    } catch (err) {
      setError(err)
    } finally {
      setBusy(null)
    }
  }

  const switchOnOff = (event) => requestSave(event, { ...draftOf(event.setting), enabled: !event.setting.enabled })

  async function undoLast() {
    if (!undo) return
    const event = (settings.data?.modules ?? []).flatMap((m) => m.events).find((e) => e.code === undo.code)
    if (event) await save(event, undo.before, { remember: false })
  }

  return (
    <div>
      <div className="toolbar ns-toolbar">
        <SearchBox value={query} onChange={setQuery} placeholder="Search events" immediate />
        {undo && (
          <div className="ns-undo" role="status">
            <span>Saved “{undo.label}”.</span>
            <button type="button" className="btn ghost small-btn" onClick={undoLast} disabled={busy !== null}>Undo</button>
          </div>
        )}
      </div>
      <ErrorBanner error={error || settings.error} onRetry={settings.reload} />

      {settings.loading ? (
        <div className="panel" style={{ padding: 0 }}><table><tbody><TableSkeleton cols={3} rows={6} /></tbody></table></div>
      ) : modules.length === 0 ? (
        <p className="center-note">{query ? 'No event matches your search.' : 'There are no events to set up.'}</p>
      ) : (
        modules.map((module) => (
          <section key={module.module} className="ns-module" aria-labelledby={`ns-${module.module}`}>
            <header className="ns-module-head">
              <h2 id={`ns-${module.module}`}>{module.label}</h2>
              <span className="ns-module-count">
                {module.events.filter((e) => e.raised && e.setting.enabled).length} of {module.events.length} on
              </span>
            </header>
            <ul className="ns-events">
              {module.events.map((event) => (
                <EventRow
                  key={event.code}
                  event={event}
                  channels={channels}
                  draft={drafts[event.code]}
                  isOpen={open === event.code}
                  busy={busy === event.code}
                  onToggleOpen={() => setOpen(open === event.code ? null : event.code)}
                  onSwitch={() => switchOnOff(event)}
                  onEdit={(change) => edit(event, change)}
                  asking={asking?.code === event.code ? asking.draft : null}
                  needsMessage={needsMessage?.code === event.code ? needsMessage.channel : null}
                  onSave={(draft) => requestSave(event, draft)}
                  onConfirm={() => save(event, asking.draft)}
                  onDecline={() => setAsking(null)}
                  onCancel={() => setDrafts(({ [event.code]: _dropped, ...rest }) => rest)}
                  onEditMessage={(e) => onEditMessage(e, { draft: drafts[e.code] })}
                />
              ))}
            </ul>
          </section>
        ))
      )}
    </div>
  )
}

function EventRow({ event, channels, draft, isOpen, busy, asking, needsMessage, onToggleOpen, onSwitch, onEdit, onSave, onConfirm, onDecline, onCancel, onEditMessage }) {
  const setting = event.setting
  const current = draft ?? draftOf(setting)
  const changed = draft ? !sameDraft(draft, draftOf(setting)) : false
  const staffChoices = allowedChannelsFor(channels, event.allowed_channels, current.staff_channels)
  const customerChoices = allowedChannelsFor(channels, event.allowed_channels, current.customer_channels)
    .filter((c) => c.channel_type !== 'in_app' && !event.blocked_customer_channels.includes(c.channel_type))
  const talksToCustomer = event.audience !== 'staff'
  const notRaised = !event.raised
  const options = recipientOptions(event)
  const reach = reachOf(setting)

  return (
    <li className={`ns-event${setting.enabled && !notRaised ? '' : ' off'}`}>
      <div className="ns-event-head">
        <label className="ns-switch" title={setting.enabled ? 'Turn this event off' : 'Turn this event on'}>
          <input
            type="checkbox" role="switch" checked={setting.enabled && !notRaised} disabled={busy || notRaised}
            onChange={onSwitch} aria-label={`${event.label}: on`}
          />
          <span className="ns-switch-track" aria-hidden="true" />
        </label>
        <div className="ns-event-text">
          <div className="ns-event-title">{event.label}</div>
          <div className="ns-event-desc">{event.description}</div>
          {setting.locked && !notRaised && <div className="ns-event-flag">Locked: people can’t switch it off for themselves</div>}
        </div>
        <p className={`ns-reach${reach.warn ? ' warn' : ''}`}>
          {notRaised ? 'Not available yet. Nothing in Growth Management sends this event so far.' : reach.text}
        </p>
        {!notRaised && (
          <button type="button" className="btn ghost small-btn ns-change" aria-expanded={isOpen} onClick={onToggleOpen}>
            {isOpen ? 'Close' : 'Change'}
          </button>
        )}
      </div>

      {asking && (
        <div className="ns-confirm" role="alert">
          <span>Nobody will get this. Save anyway?</span>
          <button type="button" className="btn small-btn" disabled={busy} onClick={onConfirm}>Save anyway</button>
          <button type="button" className="btn secondary small-btn" onClick={onDecline}>Go back</button>
        </div>
      )}

      {needsMessage && (
        <div className="ns-confirm" role="alert">Write the customer’s message first. Then save again.</div>
      )}

      {isOpen && !notRaised && (
        <div className="ns-edit">
          <fieldset className="ns-group">
            <legend>Staff get it on</legend>
            {staffChoices.map((c) => (
              <label key={c.channel_type} className="ns-check">
                <input
                  type="checkbox"
                  checked={current.staff_channels.includes(c.channel_type)}
                  onChange={(e) => onEdit({ staff_channels: toggled(current.staff_channels, c.channel_type, e.target.checked) })}
                />
                {channelLabel(c.channel_type)}
              </label>
            ))}
            {staffChoices.length === 0 && <span className="muted small">No channel is connected yet.</span>}
            {Array.isArray(event.allowed_channels) && event.allowed_channels.length > 0 && (
              <span className="muted small">
                Limited to {joinWords(event.allowed_channels.map((type) => channelLabel(type).toLowerCase()))} only.
              </span>
            )}
          </fieldset>

          {talksToCustomer && !event.customer_raised && (
            <p className="muted small">The customer is not told about this yet. Not available yet.</p>
          )}
          {talksToCustomer && event.customer_raised && (
            <fieldset className="ns-group">
              <legend>The customer gets it on</legend>
              {customerChoices.map((c) => (
                <label key={c.channel_type} className="ns-check">
                  <input
                    type="checkbox"
                    checked={current.customer_channels.includes(c.channel_type)}
                    onChange={(e) => onEdit({ customer_channels: toggled(current.customer_channels, c.channel_type, e.target.checked) })}
                  />
                  {channelLabel(c.channel_type)}
                </label>
              ))}
              {event.blocked_customer_channels.length > 0 && (
                <span className="muted small">Email is sent from the Send email window, so it is not offered here.</span>
              )}
              {customerChoices.length === 0 && <span className="muted small">No channel is connected yet.</span>}
            </fieldset>
          )}

          <fieldset className="ns-group">
            <legend>Who gets it</legend>
            {options.map((code) => (
              <label key={code} className="ns-check">
                <input
                  type="checkbox"
                  checked={current.recipients.includes(code)}
                  onChange={(e) => onEdit({ recipients: toggled(current.recipients, code, e.target.checked) })}
                />
                {recipientLabel(code)}
              </label>
            ))}
            {talksToCustomer && <span className="muted small">The customer is addressed by the channels above.</span>}
          </fieldset>

          <div className="ns-line">
            <label className="field">
              <span>If sending fails, try</span>
              <select
                value={current.fallback_channel || ''}
                onChange={(e) => onEdit({ fallback_channel: e.target.value || null })}
                disabled={current.staff_channels.length < 2}
              >
                <option value="">Nothing else</option>
                {current.staff_channels.map((type) => <option key={type} value={type}>{channelLabel(type)}</option>)}
              </select>
            </label>
            <label className="ns-check">
              <input type="checkbox" checked={current.locked} onChange={(e) => onEdit({ locked: e.target.checked })} />
              Nobody can switch this off for themselves
            </label>
          </div>

          <div className="row-actions">
            <button type="button" className="btn" disabled={!changed || busy} onClick={() => onSave(current)}>
              {busy ? 'Saving…' : 'Save'}
            </button>
            <button type="button" className="btn secondary" disabled={!draft || busy} onClick={onCancel}>Discard changes</button>
            <button type="button" className="btn ghost" onClick={() => onEditMessage(event)}>Edit the message</button>
          </div>
        </div>
      )}
    </li>
  )
}
