import { useState } from 'react'
import { projectsApi } from '@/features/delivery/api.js'
import CustomFieldsSection, { CustomizeFormLink } from '@/features/custom-fields/components/CustomFieldsSection.jsx'
import { useFormCategories } from '@/features/custom-fields/useFormFields.js'
import useFormFields from '@/features/custom-fields/useFormFields.js'
import { useHoldLive } from '@/shared/api/liveHold.js'
import { getFieldErrors } from '@/shared/api/errors.js'
import { invalidate } from '@/shared/api/useQuery.js'
import CustomFieldValues from '@/shared/components/CustomFieldValues.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import {
  buildCategoryValuesPatch,
  checkFields,
  groupFieldsByCategories,
  toFormValues,
} from '@/shared/utils/customFields.js'

// Renders project custom attributes grouped into category cards (PD-3):
// "X of Y filled", per-card inline edit + partial save (`PATCH /attribute-categories/{key}`),
// and empty cards folded cleanly for viewers.
export default function ProjectCategoryCards({ orgId, project, setProject, names, canManage }) {
  const categories = useFormCategories(orgId, 'work.work_unit')
  const fields = useFormFields(orgId, 'work.work_unit', {
    values: {
      work_unit_type_code: project.type?.code,
      priority: project.priority,
      vertical_id: project.vertical?.id,
    },
    keepHidden: false,
  })
  const cards = groupFieldsByCategories({
    categories,
    fields,
    kindCode: project.type?.code,
    attributes: project.attributes || {},
  })

  if (!cards.length) return null

  return (
    <>
      {cards.map((card) => (
        <ProjectCategoryCard
          key={card.key}
          orgId={orgId}
          project={project}
          setProject={setProject}
          names={names}
          card={card}
          canManage={canManage}
        />
      ))}
    </>
  )
}

function ProjectCategoryCard({ orgId, project, setProject, names, card, canManage }) {
  const [editing, setEditing] = useState(false)
  useHoldLive(editing)
  const [saved, setSaved] = useState(false)
  const [values, setValues] = useState({})
  const [problems, setProblems] = useState({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const startEdit = () => {
    setValues(toFormValues(card.fields, project.attributes || {}))
    setProblems({})
    setError(null)
    setSaved(false)
    setEditing(true)
  }

  const cancelEdit = () => {
    setEditing(false)
    setProblems({})
    setError(null)
  }

  const saveCard = async (e) => {
    e.preventDefault()
    const found = checkFields(card.fields, values)
    setProblems(found)
    if (Object.keys(found).length > 0) return

    setBusy(true)
    setError(null)
    try {
      const patch = buildCategoryValuesPatch(card.fields, values)
      const updated = await projectsApi.updateCategoryAttributes(
        orgId,
        project.id,
        project.version,
        card.key,
        patch,
      )
      setProject(updated)
      setEditing(false)
      setSaved(true)
      invalidate(['tasks', orgId])
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  const countBadge = `${card.filledCount} of ${card.totalCount} filled`
  const teamLabel = card.team_unit_id && names?.unitName ? names.unitName({ id: card.team_unit_id }) : null
  const fieldErrors = { ...getFieldErrors(error), ...problems }

  // Empty cards fold neatly for viewers so non-applicable sections stay unobtrusive.
  if (!canManage && !editing && card.filledCount === 0) {
    return (
      <details className="panel" style={{ padding: '12px 16px' }}>
        <summary style={{ cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
          <span>
            <strong>{card.label}</strong>
            {teamLabel && teamLabel !== '—' && <span className="muted small"> · {teamLabel}</span>}
          </span>
          <span className="muted small">{countBadge}</span>
        </summary>
        {card.description && <p className="muted small" style={{ margin: '8px 0 0' }}>{card.description}</p>}
        <p className="muted small" style={{ margin: '8px 0 0' }}>No details filled in yet.</p>
      </details>
    )
  }

  return (
    <div className="panel">
      <div className="section-head">
        <div>
          <h2 style={{ fontSize: 17 }}>
            {card.label}
            {teamLabel && teamLabel !== '—' && (
              <span className="chip subtle cf-pill" style={{ marginLeft: 8, fontWeight: 400 }}>{teamLabel}</span>
            )}
          </h2>
          {card.description && <p className="form-panel-sub">{card.description}</p>}
        </div>
        <div className="row-actions" style={{ alignItems: 'center', margin: 0 }}>
          <span className="muted small">{countBadge}</span>
          <CustomizeFormLink formCode="work.work_unit" />
          {canManage && !editing && (
            <button type="button" className="btn secondary small-btn" onClick={startEdit}>
              Edit
            </button>
          )}
          {editing && (
            <button type="button" className="btn secondary small-btn" onClick={cancelEdit} disabled={busy}>
              Close
            </button>
          )}
        </div>
      </div>

      {editing ? (
        <form onSubmit={saveCard}>
          {error && Object.keys(fieldErrors).length === 0 && <ErrorBanner error={error} />}
          <CustomFieldsSection
            formCode="work.work_unit"
            fields={card.fields}
            values={values}
            onChange={setValues}
            errors={fieldErrors}
            idPrefix={`cat_${card.key}`}
            hideHeader
          />
          <div className="form-actions">
            <button className="btn" type="submit" disabled={busy} aria-busy={busy}>
              {busy ? 'Saving…' : 'Save changes'}
            </button>
            <button className="btn secondary" type="button" onClick={cancelEdit} disabled={busy}>
              Cancel
            </button>
          </div>
        </form>
      ) : (
        <>
          {saved && <div className="alert success" role="status">{card.label} saved.</div>}
          {card.filledCount > 0 ? (
            <CustomFieldValues fields={card.fields} attributes={project.attributes} />
          ) : (
            <p className="muted small" style={{ margin: 0 }}>
              Nothing filled in yet. Click Edit to fill in this section.
            </p>
          )}
        </>
      )}
    </div>
  )
}
