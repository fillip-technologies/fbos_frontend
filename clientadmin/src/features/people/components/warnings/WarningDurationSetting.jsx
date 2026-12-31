import { useEffect, useState } from 'react'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import { getJobDescriptionSettings, updateJobDescriptionSettings } from '../../api.js'
import {
  WARNING_ACTIVE_MONTHS_MAX,
  WARNING_ACTIVE_MONTHS_MIN,
  validateWarningActiveMonths,
} from '../../warnings.js'

// Company setting shown on the Warnings page only for people with both manageWarnings and manageJobDescriptions.
export default function WarningDurationSetting({ orgId }) {
  const query = useQuery(
    ['job-description-settings', orgId],
    ({ signal }) => getJobDescriptionSettings({ signal }),
    { enabled: Boolean(orgId), live: false },
  )
  const current = query.data?.warning_active_months

  const [value, setValue] = useState('')
  const [clientError, setClientError] = useState('')
  const [saveError, setSaveError] = useState(null)
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState('')

  useEffect(() => {
    if (typeof current === 'number') setValue(String(current))
  }, [current])

  const dirty = typeof current === 'number' && String(value).trim() !== String(current)

  async function handleSave(e) {
    e.preventDefault()
    setNotice('')
    setSaveError(null)
    const problem = validateWarningActiveMonths(value)
    if (problem) {
      setClientError(problem)
      return
    }
    setClientError('')
    setSaving(true)
    try {
      const saved = await updateJobDescriptionSettings({
        warning_active_months: Number(value),
      })
      query.setData(saved)
      invalidate(['job-description-settings', orgId])
      setNotice('Saved. This applies to new decisions only.')
    } catch (err) {
      setSaveError(err)
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="panel" style={{ marginTop: 18 }} aria-labelledby="warn-duration-heading">
      <div className="warn-setting-bar" style={{ marginTop: 0 }}>
        <div>
          <h2 id="warn-duration-heading" style={{ fontSize: 15, margin: '0 0 4px' }}>
            How long a warning stays active
          </h2>
          <p className="muted small" style={{ margin: 0 }}>
            Set from {WARNING_ACTIVE_MONTHS_MIN} to {WARNING_ACTIVE_MONTHS_MAX} months. Applies to new decisions only.
          </p>
        </div>

        {query.loading && !query.data ? (
          <div style={{ minWidth: 180 }}><PanelSkeleton panels={1} lines={1} /></div>
        ) : query.data ? (
          <form className="warn-setting-form" onSubmit={handleSave} noValidate>
            <label className="field" style={{ margin: 0 }}>
              <span className="small muted">Months</span>
              <input
                type="number"
                className="warn-setting-input"
                min={WARNING_ACTIVE_MONTHS_MIN}
                max={WARNING_ACTIVE_MONTHS_MAX}
                step={1}
                value={value}
                onChange={(e) => {
                  setValue(e.target.value)
                  if (clientError) setClientError('')
                  if (notice) setNotice('')
                }}
              />
            </label>
            <button
              type="submit"
              className="btn secondary"
              disabled={!dirty || saving}
              aria-busy={saving}
            >
              {saving ? 'Saving…' : 'Save setting'}
            </button>
          </form>
        ) : null}
      </div>

      {clientError && <p className="field-error" style={{ marginTop: 8 }}>{clientError}</p>}
      <ErrorBanner error={query.error || saveError} onRetry={query.reload} />
      {notice && <div className="alert success" role="status" style={{ marginTop: 10, marginBottom: 0 }}>{notice}</div>}
    </section>
  )
}
