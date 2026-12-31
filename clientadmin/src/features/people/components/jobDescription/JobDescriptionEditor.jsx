import { useEffect, useMemo, useState } from 'react'
import {
  compareJobDescriptions,
  deleteJobDescription,
  updateJobDescription,
} from '@/features/people/api.js'
import '@/features/people/jobDescriptions.css'
import { draftChanged, draftProblems, toDraftBody, toDraftForm } from '@/features/people/jobDescriptions.js'
import { useHoldLive } from '@/shared/api/liveHold.js'
import { getFieldErrors } from '@/shared/api/errors.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import JobDescriptionCompare from './JobDescriptionCompare.jsx'
import JobDescriptionFields from './JobDescriptionFields.jsx'
import PublishDialog from './PublishDialog.jsx'

function DraftCompareDialog({ orgId, published, draft, dirty, onClose }) {
  const cmp = useQuery(
    ['job-description-compare', orgId, published.id, draft.id],
    ({ signal }) => compareJobDescriptions(published.id, draft.id, { signal }),
    { enabled: Boolean(published?.id && draft?.id), staleTime: 0 },
  )

  return (
    <Dialog title={`Compare v${published.version} with draft`} onClose={onClose} wide>
      {dirty && (
        <div className="alert info" style={{ marginBottom: 12 }}>
          Save the draft to compare your latest changes.
        </div>
      )}
      <ErrorBanner error={cmp.error} onRetry={cmp.reload} />
      {cmp.loading ? (
        <PanelSkeleton panels={1} lines={5} />
      ) : (
        <JobDescriptionCompare comparison={cmp.data} />
      )}
    </Dialog>
  )
}

// Form editor for a draft job description.
export default function JobDescriptionEditor({
  orgId,
  draft,
  published = null,
  designations = [],
  canPublish = false,
  holdersCount = null,
  jdEnabled = false,
  onSaved,
  onDiscarded,
  onPublished,
  onDirtyChange,
}) {
  const [form, setForm] = useState(() => toDraftForm(draft))
  const [base, setBase] = useState(() => toDraftForm(draft))
  const [saving, setSaving] = useState(false)
  const [discarding, setDiscarding] = useState(false)
  const [error, setError] = useState(null)
  const [showCompare, setShowCompare] = useState(false)
  const [showPublish, setShowPublish] = useState(false)
  const [problems, setProblems] = useState([])
  const fieldErrors = getFieldErrors(error)

  useEffect(() => {
    const next = toDraftForm(draft)
    setForm(next)
    setBase(next)
    setError(null)
    setProblems([])
  }, [draft?.id, draft?.updated_at])

  const dirty = useMemo(() => draftChanged(form, base), [form, base])
  useHoldLive(dirty)

  useEffect(() => {
    onDirtyChange?.(dirty)
  }, [dirty, onDirtyChange])

  useEffect(() => () => onDirtyChange?.(false), [onDirtyChange])


  const saveDraft = async () => {
    const found = draftProblems(form)
    setProblems(found)
    if (found.length > 0) return null
    setSaving(true)
    setError(null)
    try {
      const saved = await updateJobDescription(draft.id, toDraftBody(form))
      invalidate(['job-description-compare', orgId])
      const synced = toDraftForm(saved)
      setForm(synced)
      setBase(synced)
      onSaved?.(saved)
      return saved
    } catch (err) {
      setError(err)
      return null
    } finally {
      setSaving(false)
    }
  }

  const discardDraft = async () => {
    if (!window.confirm('Throw this draft away? The published version stays as it is.')) return
    setDiscarding(true)
    setError(null)
    try {
      await deleteJobDescription(draft.id)
      onDirtyChange?.(false)
      onDiscarded?.()
    } catch (err) {
      setError(err)
    } finally {
      setDiscarding(false)
    }
  }

  const startPublish = async () => {
    if (dirty) {
      const saved = await saveDraft()
      if (!saved) return
    }
    setShowPublish(true)
  }

  const busy = saving || discarding

  return (
    <div className="jd-editor">
      <JobDescriptionFields
        form={form}
        setForm={setForm}
        fieldErrors={fieldErrors}
        busy={busy}
        designations={designations || []}
        ownProfileId={draft?.job_profile_id}
      />

      {problems.length > 0 && (
        <div className="alert error" role="alert">
          <div>
            {problems.map((p) => <div key={p}>{p}</div>)}
          </div>
        </div>
      )}
      <ErrorBanner error={error} />

      <div className="jd-sticky-bar no-print">
        <div className="jd-sticky-group">
          <button
            type="button"
            className="btn danger-outline"
            onClick={discardDraft}
            disabled={busy}
            aria-busy={discarding}
          >
            Discard draft
          </button>
          {published && (
            <button
              type="button"
              className="btn secondary"
              onClick={() => setShowCompare(true)}
              disabled={busy}
            >
              Compare with published
            </button>
          )}
        </div>

        <div className="jd-sticky-group">
          <button
            type="button"
            className={canPublish ? 'btn secondary' : 'btn'}
            onClick={saveDraft}
            disabled={!dirty || busy}
            aria-busy={saving}
          >
            {saving ? 'Saving...' : 'Save draft'}
          </button>
          {canPublish ? (
            <button
              type="button"
              className="btn"
              onClick={startPublish}
              disabled={busy}
            >
              Publish
            </button>
          ) : (
            <span className="muted small">HR publishes it.</span>
          )}
        </div>
      </div>

      {showCompare && published && (
        <DraftCompareDialog
          orgId={orgId}
          published={published}
          draft={draft}
          dirty={dirty}
          onClose={() => setShowCompare(false)}
        />
      )}

      {showPublish && (
        <PublishDialog
          draftId={draft.id}
          hasPublished={Boolean(published)}
          holdersCount={holdersCount}
          jdEnabled={jdEnabled}
          onClose={() => setShowPublish(false)}
          onPublished={(publishedJd) => {
            setShowPublish(false)
            onDirtyChange?.(false)
            onPublished?.(publishedJd)
          }}
        />
      )}
    </div>
  )
}
