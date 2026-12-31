import { useEffect, useState } from 'react'
import { meetingsApi } from '@/features/management/api.js'
import { personName } from '@/features/management/utils.js'
import { useHoldLive } from '@/shared/api/liveHold.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'

export default function MeetingProceedingsTab({ orgId, meeting, onUpdated }) {
  const agenda = meeting.agenda || []
  const [notes, setNotes] = useState(() => Object.fromEntries(agenda.map((a) => [a.id, a.proceedings || ''])))
  const [aob, setAob] = useState(meeting.other_business || '')
  const [savingKey, setSavingKey] = useState(null)
  const [savedKey, setSavedKey] = useState(null)
  const [error, setError] = useState(null)

  useEffect(() => {
    setNotes(Object.fromEntries((meeting.agenda || []).map((a) => [a.id, a.proceedings || ''])))
    setAob(meeting.other_business || '')
  }, [meeting])

  const dirty =
    aob !== (meeting.other_business || '') || agenda.some((a) => (notes[a.id] ?? '') !== (a.proceedings || ''))
  useHoldLive(dirty)

  async function saveAgendaNotes(item) {
    setError(null)
    setSavedKey(null)
    setSavingKey(item.id)
    try {
      const updated = await meetingsApi.updateProceedings(orgId, meeting.id, item.id, notes[item.id] ?? '')
      setSavedKey(item.id)
      onUpdated(updated)
    } catch (err) {
      setError(err)
    } finally {
      setSavingKey(null)
    }
  }

  async function saveOtherBusiness() {
    setError(null)
    setSavedKey(null)
    setSavingKey('aob')
    try {
      const updated = await meetingsApi.updateOtherBusiness(orgId, meeting.id, aob)
      setSavedKey('aob')
      onUpdated(updated)
    } catch (err) {
      setError(err)
    } finally {
      setSavingKey(null)
    }
  }

  return (
    <div>
      <ErrorBanner error={error} />

      {agenda.length === 0 ? (
        <div className="panel" style={{ marginBottom: 16 }}>
          <p className="muted small" style={{ margin: 0 }}>No agenda items defined yet.</p>
        </div>
      ) : (
        agenda.map((item) => (
          <div key={item.id} className="panel" style={{ marginBottom: 16 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', marginBottom: 8 }}>
              <h3 style={{ margin: 0 }}>
                {item.position}. {item.title}
              </h3>
              {item.presenter && <span className="muted small">Presenter: {personName(item.presenter)}</span>}
            </div>
            {meeting.can_take_minutes ? (
              <>
                <div className="field" style={{ marginBottom: 8 }}>
                  <textarea
                    rows={4}
                    aria-label={`Proceedings for ${item.title}`}
                    value={notes[item.id] ?? ''}
                    onChange={(e) => setNotes((prev) => ({ ...prev, [item.id]: e.target.value }))}
                    placeholder="Record discussion summary and key points…"
                  />
                </div>
                <div className="row-actions">
                  <button
                    type="button"
                    className="btn small-btn"
                    disabled={savingKey === item.id}
                    aria-busy={savingKey === item.id}
                    onClick={() => saveAgendaNotes(item)}
                  >
                    {savingKey === item.id ? 'Saving…' : 'Save proceedings'}
                  </button>
                  {savedKey === item.id && <span className="muted small">Saved</span>}
                </div>
              </>
            ) : (
              <p style={{ whiteSpace: 'pre-wrap', margin: 0 }}>
                {item.proceedings?.trim() ? item.proceedings : <span className="muted">No proceedings recorded.</span>}
              </p>
            )}
          </div>
        ))
      )}

      <div className="panel">
        <h3 style={{ marginTop: 0 }}>Any other business</h3>
        {meeting.can_take_minutes ? (
          <>
            <div className="field" style={{ marginBottom: 8 }}>
              <textarea
                rows={3}
                aria-label="Any other business"
                value={aob}
                onChange={(e) => setAob(e.target.value)}
                placeholder="Additional items raised during the meeting…"
              />
            </div>
            <div className="row-actions">
              <button
                type="button"
                className="btn small-btn"
                disabled={savingKey === 'aob'}
                aria-busy={savingKey === 'aob'}
                onClick={saveOtherBusiness}
              >
                {savingKey === 'aob' ? 'Saving…' : 'Save other business'}
              </button>
              {savedKey === 'aob' && <span className="muted small">Saved</span>}
            </div>
          </>
        ) : (
          <p style={{ whiteSpace: 'pre-wrap', margin: 0 }}>
            {meeting.other_business?.trim() ? meeting.other_business : <span className="muted">None recorded.</span>}
          </p>
        )}
      </div>
    </div>
  )
}
