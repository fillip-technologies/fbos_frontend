import { useEffect, useState } from 'react'
import { myPreferencesApi } from '../settingsApi.js'
import { channelLabel, offSwitches, preferencesFrom } from '../settingsUtils.js'
import { useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'

// A person's own switches. Each kind of notice lists only the channels the company has switched on for it;
// a locked kind is shown ticked and cannot be changed.
export default function MyNotifications() {
  const kinds = useQuery(['my-notification-categories'], (o) => myPreferencesApi.categories(o))
  const prefs = useQuery(['my-notification-preferences'], (o) => myPreferencesApi.get(o))
  const [off, setOff] = useState({})
  const [state, setState] = useState('idle') // idle | saving | saved
  const [error, setError] = useState(null)

  useEffect(() => {
    if (prefs.data) setOff(offSwitches(prefs.data.preferences))
  }, [prefs.data])

  const categories = kinds.data?.categories ?? []
  const lockedKinds = categories.filter((c) => c.locked).map((c) => c.category)
  const loading = kinds.loading || prefs.loading

  async function change(key, on) {
    const next = { ...off, [key]: !on }
    setOff(next)
    setState('saving')
    setError(null)
    try {
      await myPreferencesApi.save(preferencesFrom(next, lockedKinds))
      setState('saved')
    } catch (err) {
      setOff(off)
      setError(err)
      setState('idle')
    }
  }

  return (
    <div className="panel form-section ns-mine">
      <div className="section-head">
        <div>
          <h2>My notifications</h2>
          <p className="muted small" style={{ margin: '2px 0 0' }}>
            Tick where you want to hear about each kind of notice. Your company decides which channels are used and keeps some notices on whatever you choose.
          </p>
        </div>
        <span className="muted small" role="status">{state === 'saving' ? 'Saving…' : state === 'saved' ? 'Saved' : ''}</span>
      </div>
      <ErrorBanner error={error || kinds.error || prefs.error} onRetry={() => { kinds.reload(); prefs.reload() }} />
      {loading ? (
        <div className="ns-mine-list" aria-busy="true">
          {[0, 1, 2, 3].map((i) => <span key={i} className="skeleton" style={{ display: 'block', height: 36, marginBottom: 8 }} />)}
        </div>
      ) : categories.length === 0 && !kinds.error ? (
        <p className="center-note">Your company has not switched any notice on yet.</p>
      ) : (
        <ul className="ns-mine-list">
          {categories.map((kind) => (
            <li key={kind.category} className="ns-mine-row">
              <div>
                <div className="ns-event-title">{kind.label}</div>
                {kind.locked && <div className="muted small">Your company keeps this on, so you cannot switch it off.</div>}
              </div>
              <div className="ns-group">
                {kind.channels.length === 0 && <span className="muted small">No channel is switched on.</span>}
                {kind.channels.map((channel) => {
                  const key = `${kind.category}:${channel}`
                  return (
                    <label key={channel} className="ns-check">
                      <input
                        type="checkbox"
                        checked={kind.locked || !off[key]}
                        disabled={kind.locked}
                        onChange={(e) => change(key, e.target.checked)}
                      />
                      {channelLabel(channel)}
                    </label>
                  )
                })}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
