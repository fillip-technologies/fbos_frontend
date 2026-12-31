import { useState } from 'react'
import { Link } from 'react-router-dom'
import { tasksApi } from '@/features/delivery/api.js'
import { useHoldLive } from '@/shared/api/liveHold.js'
import CustomFieldInputs from '@/shared/components/CustomFieldInputs.jsx'
import CustomFieldValues from '@/shared/components/CustomFieldValues.jsx'
import {
  CustomEntriesEditor,
  CustomEntriesList,
  CustomFieldsEditor,
  CustomFieldsList,
  FormattedFieldValue,
} from '@/shared/components/DynamicFieldsEditors.jsx'
import { attributeErrors, taskFieldContext } from '@/features/delivery/taskFields.js'
import {
  checkCustomEntries,
  checkCustomFields,
  checkFields,
  customEntriesToAttributes,
  customEntriesToForm,
  customFieldsToAttributes,
  customFieldsToForm,
  isEmpty,
  isShown,
  toAttributes,
  toFormValues,
} from '@/shared/utils/customFields.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'

// The task's own fields (from its type and the company's custom fields), plus runtime custom
// fields and repeatable entries, how it turned out, and where it sits in a cadence. Its
// assignee or a task manager can update these at any point while the task is open.
export default function TaskAttributes({ orgId, task, setTask, taskType, fields }) {
  const { user: me } = useAuth()
  const canEdit =
    (task.assignee?.id === me?.id || hasAccess(me, ACCESS.manageTasks)) &&
    !['done', 'cancelled'].includes(task.status)
  const [editing, setEditing] = useState(false)
  useHoldLive(editing)
  const [values, setValues] = useState({})
  const [customFields, setCustomFields] = useState([])
  const [customEntries, setCustomEntries] = useState([])
  const [problems, setProblems] = useState({})
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  const outcome = taskType?.outcomes?.find((o) => o.code === task.outcome)
  const hasCadence = task.cadence_step > 1 || task.follow_up_task_id || task.attributes?.follow_up_of
  const storedCustomFields = Array.isArray(task.attributes?.custom_fields) ? task.attributes.custom_fields : []
  const storedCustomEntries = Array.isArray(task.attributes?.custom_entries) ? task.attributes.custom_entries : []
  const taskCtx = taskFieldContext(task)
  const visibleFields = fields.filter((f) => isShown(f, task.attributes, taskCtx))
  const scalarFields = visibleFields.filter((f) => f.type !== 'entries')
  const entriesFields = visibleFields.filter((f) => f.type === 'entries')

  if (
    !visibleFields.length &&
    !storedCustomFields.length &&
    !storedCustomEntries.length &&
    !outcome &&
    !hasCadence &&
    !canEdit
  ) {
    return null
  }

  function startEditing() {
    setValues(toFormValues(fields, task.attributes))
    setCustomFields(customFieldsToForm(task.attributes?.custom_fields))
    setCustomEntries(customEntriesToForm(task.attributes?.custom_entries))
    setProblems({})
    setError(null)
    setEditing(true)
  }

  async function save(e) {
    e.preventDefault()
    const found = {
      ...checkFields(fields, values, 'create', taskCtx),
      ...checkCustomFields(customFields, 'custom_fields'),
      ...checkCustomEntries(customEntries, 'custom_entries'),
    }
    setProblems(found)
    if (Object.keys(found).length) return

    // Cleared or now-hidden fields are sent empty (`null`) so the backend removes them.
    const cleared = Object.fromEntries(
      fields
        .filter((f) => !isEmpty(task.attributes?.[f.key]) && (!isShown(f, values, taskCtx) || isEmpty(values[f.key])))
        .map((f) => [f.key, null])
    )
    const nextCustomFields = customFieldsToAttributes(customFields)
    const nextCustomEntries = customEntriesToAttributes(customEntries)
    const attributesPayload = {
      ...cleared,
      ...toAttributes(fields, values, taskCtx),
      ...(nextCustomFields.length
        ? { custom_fields: nextCustomFields }
        : storedCustomFields.length
          ? { custom_fields: null }
          : {}),
      ...(nextCustomEntries.length
        ? { custom_entries: nextCustomEntries }
        : storedCustomEntries.length
          ? { custom_entries: null }
          : {}),
    }

    setBusy(true)
    setError(null)
    try {
      setTask(await tasksApi.update(orgId, task.id, task.version, { attributes: attributesPayload }))
      setEditing(false)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  const serverProblems = attributeErrors(error)
  const allErrors = { ...serverProblems, ...problems }
  const hasAnySavedData =
    visibleFields.length > 0 || storedCustomFields.length > 0 || storedCustomEntries.length > 0

  return (
    <div className="panel">
      <div className="row-actions" style={{ justifyContent: 'space-between', alignItems: 'center' }}>
        <h2 style={{ margin: 0, fontSize: 17 }}>{taskType ? `${taskType.name} details` : 'Details & findings'}</h2>
        {canEdit && !editing && (
          <button className="btn secondary small-btn" onClick={startEditing}>
            {hasAnySavedData ? 'Update data' : '+ Add fields / findings'}
          </button>
        )}
      </div>

      {(outcome || hasCadence) && (
        <div className="row-actions" style={{ flexWrap: 'wrap', alignItems: 'center', margin: '10px 0 4px' }}>
          {outcome && <span className={`outcome ${outcome.kind} chosen static`}>{outcome.label}</span>}
          {task.cadence_step > 1 && <span className="chip subtle">Touch {task.cadence_step}</span>}
          {task.attributes?.follow_up_of && <Link className="small" to={`/tasks/${task.attributes.follow_up_of}`}>← Previous touch</Link>}
          {task.follow_up_task_id && <Link className="small" to={`/tasks/${task.follow_up_task_id}`}>Next touch →</Link>}
        </div>
      )}

      {editing ? (
        <form onSubmit={save} style={{ marginTop: 12 }}>
          {error && Object.keys(serverProblems).length === 0 && <ErrorBanner error={error} />}
          <CustomFieldInputs
            fields={fields}
            values={values}
            onChange={setValues}
            errors={allErrors}
            idPrefix="edit"
            context={taskCtx}
          />
          <CustomFieldsEditor
            items={customFields}
            onChange={setCustomFields}
            errors={allErrors}
            errorPrefix="custom_fields"
            title="Custom task fields"
            addLabel="+ Add custom field"
          />
          <CustomEntriesEditor
            items={customEntries}
            onChange={setCustomEntries}
            errors={allErrors}
            errorPrefix="custom_entries"
          />
          <div className="form-actions">
            <button className="btn" type="submit" disabled={busy} aria-busy={busy}>{busy ? 'Saving…' : 'Save changes'}</button>
            <button className="btn secondary" type="button" onClick={() => setEditing(false)} disabled={busy}>Cancel</button>
          </div>
        </form>
      ) : hasAnySavedData ? (
        <div style={{ marginTop: 12 }}>
          {scalarFields.length > 0 && (
            <div className="details-grid">
              {scalarFields.map((field) => (
                <div key={field.key} className={field.type === 'long_text' || field.type === 'multi_choice' ? 'span-all' : undefined}>
                  <div className="detail-label">
                    {field.label}
                    {field.required_on_submit && isEmpty(task.attributes?.[field.key]) && (
                      <span className="needed"> · needed to submit</span>
                    )}
                  </div>
                  <div className="detail-value" style={field.type === 'long_text' ? { whiteSpace: 'pre-wrap' } : undefined}>
                    <FormattedFieldValue field={field} value={task.attributes?.[field.key]} />
                  </div>
                </div>
              ))}
            </div>
          )}
          {entriesFields.length > 0 && (
            <div style={{ marginTop: scalarFields.length ? 8 : 0 }}>
              {entriesFields
                .filter((field) => field.required_on_submit && isEmpty(task.attributes?.[field.key]))
                .map((field) => (
                  <div key={field.key} className="muted small" style={{ marginTop: 6 }}>
                    {field.label}: <span className="needed">needed to submit</span>
                  </div>
                ))}
              <CustomFieldValues fields={entriesFields} attributes={task.attributes} context={taskCtx} />
            </div>
          )}
          {storedCustomFields.length > 0 && (
            <div style={{ marginTop: visibleFields.length ? 14 : 0 }}>
              <div className="detail-label" style={{ marginBottom: 6 }}>Custom fields</div>
              <CustomFieldsList items={storedCustomFields} />
            </div>
          )}
          {storedCustomEntries.length > 0 && (
            <div style={{ marginTop: visibleFields.length || storedCustomFields.length ? 14 : 0 }}>
              <div className="detail-label" style={{ marginBottom: 6 }}>
                Findings / entries ({storedCustomEntries.length})
              </div>
              <CustomEntriesList items={storedCustomEntries} />
            </div>
          )}
        </div>
      ) : (
        canEdit && (
          <p className="muted small" style={{ margin: '10px 0 0' }}>
            Nothing extra recorded yet. Use “+ Add fields / findings” to add details or notes to this task.
          </p>
        )
      )}
    </div>
  )
}
