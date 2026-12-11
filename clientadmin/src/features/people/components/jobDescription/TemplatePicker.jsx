import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { createJobDescriptionDraft, getJobDescriptionTemplates } from '@/features/people/api.js'
import '@/features/people/jobDescriptions.css'
import { toList } from '@/features/people/utils.js'
import { useLookup } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'

// Pick a starter template to populate a new draft job description.
export default function TemplatePicker({ orgId, profileId, jobFamily = '', onCreated, onClose }) {
  const templates = useLookup(
    ['job-description-templates', orgId],
    ({ signal }) => getJobDescriptionTemplates({ signal }),
    { enabled: Boolean(orgId) },
  )
  const [query, setQuery] = useState('')
  const [sameFamilyOnly, setSameFamilyOnly] = useState(null)
  const [busyCode, setBusyCode] = useState(null)
  const [pickError, setPickError] = useState(null)

  const list = useMemo(() => toList(templates.data), [templates.data])
  const familyLower = String(jobFamily || '').trim().toLowerCase()
  const hasFamilyMatch = useMemo(
    () => Boolean(familyLower) && list.some((t) => String(t.job_family || '').trim().toLowerCase() === familyLower),
    [familyLower, list],
  )
  const filterByFamily = sameFamilyOnly ?? hasFamilyMatch

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return list.filter((t) => {
      if (filterByFamily && familyLower && String(t.job_family || '').trim().toLowerCase() !== familyLower) {
        return false
      }
      if (!q) return true
      return (
        String(t.title || '').toLowerCase().includes(q) ||
        String(t.job_family || '').toLowerCase().includes(q) ||
        String(t.job_level || '').toLowerCase().includes(q)
      )
    })
  }, [list, filterByFamily, familyLower, query])

  // A company template is started by its id, a built-in starter by its code.
  const keyOf = (t) => t.id || t.code
  const choose = async (t) => {
    setBusyCode(keyOf(t))
    setPickError(null)
    try {
      const draft = await createJobDescriptionDraft(
        profileId,
        t.source === 'company' ? { templateId: t.id } : { templateCode: t.code },
      )
      onCreated?.(draft)
    } catch (err) {
      setPickError(err)
    } finally {
      setBusyCode(null)
    }
  }

  return (
    <Dialog title="Start from a template" onClose={onClose} wide>
      <ErrorBanner error={templates.error || pickError} onRetry={templates.reload} />

      <div className="jd-template-controls">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search by title or job family"
          aria-label="Search templates"
        />
        {jobFamily && (
          <label className="inline-check">
            <input
              type="checkbox"
              checked={filterByFamily}
              onChange={(e) => setSameFamilyOnly(e.target.checked)}
            />
            Same job family only
          </label>
        )}
        <Link to="/people/job-description-templates" className="small" style={{ marginLeft: 'auto' }}>
          Manage templates
        </Link>
      </div>

      {templates.loading ? (
        <PanelSkeleton panels={2} lines={3} />
      ) : visible.length === 0 ? (
        <p className="muted">No templates match.</p>
      ) : (
        <div className="jd-template-list">
          {visible.map((t) => {
            const count = (t.responsibilities || []).length
            return (
              <div key={keyOf(t)} className="jd-template-card">
                <div className="jd-template-head">
                  <div>
                    <div className="jd-template-title">
                      {t.title}{' '}
                      <span className="muted small">{t.source === 'company' ? '· Your company' : '· Starter'}</span>
                    </div>
                    <div className="jd-template-sub">
                      {[t.job_family, t.job_level, `${count} ${count === 1 ? 'responsibility' : 'responsibilities'}`]
                        .filter(Boolean)
                        .join(' · ')}
                    </div>
                  </div>
                  <button
                    type="button"
                    className="btn small-btn"
                    disabled={Boolean(busyCode)}
                    aria-busy={busyCode === keyOf(t)}
                    onClick={() => choose(t)}
                  >
                    Use this
                  </button>
                </div>
                {t.purpose && <p className="jd-template-purpose">{t.purpose}</p>}
              </div>
            )
          })}
        </div>
      )}
    </Dialog>
  )
}
