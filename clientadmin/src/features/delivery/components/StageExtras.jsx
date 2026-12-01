import { documentCategoriesApi } from '@/features/documents/api.js'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { workflowsApi } from '@/features/delivery/api.js'
import useTaskReviewers from '@/features/delivery/useTaskReviewers.js'
import { useLookup } from '@/shared/api/useQuery.js'

const REVIEW_PERMISSION = 'delivery.task.review'

// What a stage of a task workflow asks for beyond its name, status and team: who checks it (a
// review stage), its own checklist, documents to attach while there, and its own time limit.
// Delivery enforces each: only the checker moves the task on from a review stage, and the task
// can't move forward while an item of this stage is open or a document is missing.
export default function StageExtras({ orgId, stage, units, names, onChange }) {
  const { user: me } = useAuth()
  const isReview = stage.status_category === 'in_review'
  const options = useLookup(['workflow-builder-options', orgId], ({ signal }) => workflowsApi.builderOptions(orgId, { signal }), {
    enabled: Boolean(orgId),
  })
  const categories = useLookup(['document-categories', orgId], ({ signal }) => documentCategoriesApi.list(orgId, { signal }), {
    enabled: Boolean(orgId) && hasAccess(me, ACCESS.documents),
  })
  const reviewers = useTaskReviewers(orgId, isReview && !names.people)
  const people = names.people ?? reviewers.people
  const categoryList = Array.isArray(categories.data) ? categories.data : categories.data?.data ?? []
  const permissions = options.data?.permissions ?? [REVIEW_PERMISSION]

  const selector = stage.reviewer_selector ?? null
  const checkerMode = !selector ? 'anyone' : selector.user_id && !selector.unit_id ? 'person' : 'team'
  const checklist = stage.checklist ?? []
  const evidence = stage.evidence ?? []

  const setChecker = (mode) => {
    if (mode === 'anyone') onChange({ reviewer_selector: null })
    else if (mode === 'person') onChange({ reviewer_selector: { user_id: selector?.user_id ?? '' } })
    else onChange({ reviewer_selector: { unit_id: selector?.unit_id ?? '', permission: selector?.permission ?? REVIEW_PERMISSION } })
  }
  const setList = (key, list) => onChange({ [key]: list })
  const hours = stage.sla_minutes ? stage.sla_minutes / 60 : ''

  return (
    <div className="stage-extras" style={{ display: 'grid', gap: 12, padding: '8px 4px 12px' }}>
      {isReview && (
        <div className="field" style={{ margin: 0 }}>
          <label>Who checks this stage?</label>
          <div className="row-actions" role="radiogroup" aria-label="Who checks this stage">
            {[['anyone', 'Anyone allowed to review'], ['team', 'A team’s reviewers'], ['person', 'One person']].map(([value, label]) => (
              <label key={value} className="inline-check">
                <input type="radio" name={`checker-${stage.code}`} checked={checkerMode === value} onChange={() => setChecker(value)} /> {label}
              </label>
            ))}
          </div>
          {checkerMode === 'team' && (
            <div className="grid-3" style={{ marginTop: 6 }}>
              <select aria-label="Checking team" value={selector?.unit_id ?? ''} onChange={(e) => onChange({ reviewer_selector: { ...selector, unit_id: e.target.value } })}>
                <option value="">Choose the team…</option>
                {units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </select>
              <select aria-label="Permission they hold" value={selector?.permission ?? REVIEW_PERMISSION} onChange={(e) => onChange({ reviewer_selector: { ...selector, permission: e.target.value } })}>
                {permissions.map((code) => <option key={code} value={code}>{code === REVIEW_PERMISSION ? 'Allowed to review tasks' : code}</option>)}
              </select>
            </div>
          )}
          {checkerMode === 'person' && (
            <select style={{ marginTop: 6, maxWidth: 320 }} aria-label="Checker" value={selector?.user_id ?? ''} onChange={(e) => onChange({ reviewer_selector: { user_id: e.target.value } })}>
              <option value="">Choose who checks it…</option>
              {people.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
            </select>
          )}
          <div className="hint">
            {checkerMode === 'anyone'
              ? 'Its reviewer, or anyone allowed to review tasks, passes it.'
              : 'Only they move the task on from this stage. Whoever did the work never checks it when review rules are on.'}
          </div>
        </div>
      )}

      <div className="field" style={{ margin: 0 }}>
        <label>Checklist for this stage</label>
        {checklist.map((item, i) => (
          <div key={i} className="row-actions" style={{ marginBottom: 4 }}>
            <input aria-label="Item" value={item.text} style={{ flex: 1 }}
              onChange={(e) => setList('checklist', checklist.map((x, j) => (j === i ? { ...x, text: e.target.value } : x)))} />
            <label className="inline-check small">
              <input type="checkbox" checked={item.mandatory !== false}
                onChange={(e) => setList('checklist', checklist.map((x, j) => (j === i ? { ...x, mandatory: e.target.checked } : x)))} /> Required
            </label>
            <button type="button" className="btn secondary small-btn" onClick={() => setList('checklist', checklist.filter((_, j) => j !== i))}>Remove</button>
          </div>
        ))}
        <button type="button" className="btn secondary small-btn" onClick={() => setList('checklist', [...checklist, { text: '', mandatory: true }])}>+ Add an item</button>
        <div className="hint">Made on the task each time it reaches this stage; required ones must be ticked before it moves on.</div>
      </div>

      <div className="field" style={{ margin: 0 }}>
        <label>Documents to attach in this stage</label>
        {evidence.map((item, i) => (
          <div key={i} className="row-actions" style={{ marginBottom: 4 }}>
            <input aria-label="What it is" placeholder="e.g. Client approval" value={item.label} style={{ flex: 1 }}
              onChange={(e) => setList('evidence', evidence.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
            {categoryList.length > 0 ? (
              <select aria-label="Document category" value={item.document_category_code}
                onChange={(e) => setList('evidence', evidence.map((x, j) => (j === i ? { ...x, document_category_code: e.target.value } : x)))}>
                <option value="">Category…</option>
                {categoryList.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
              </select>
            ) : (
              <input aria-label="Document category code" placeholder="Category code" value={item.document_category_code}
                onChange={(e) => setList('evidence', evidence.map((x, j) => (j === i ? { ...x, document_category_code: e.target.value } : x)))} />
            )}
            <label className="inline-check small">
              <input type="checkbox" checked={item.mandatory !== false}
                onChange={(e) => setList('evidence', evidence.map((x, j) => (j === i ? { ...x, mandatory: e.target.checked } : x)))} /> Required
            </label>
            <button type="button" className="btn secondary small-btn" onClick={() => setList('evidence', evidence.filter((_, j) => j !== i))}>Remove</button>
          </div>
        ))}
        <button type="button" className="btn secondary small-btn" onClick={() => setList('evidence', [...evidence, { label: '', document_category_code: '', mandatory: true }])}>+ Ask for a document</button>
        <div className="hint">A document of that category must be attached to the task while it is in this stage, each time it is here.</div>
      </div>

      <div className="field" style={{ margin: 0, maxWidth: 320 }}>
        <label htmlFor={`sla-${stage.code}`}>Time limit for this stage <span className="muted">(hours, optional)</span></label>
        <input id={`sla-${stage.code}`} type="number" min="0.25" step="0.25" value={hours} placeholder="None"
          onChange={(e) => onChange({ sla_minutes: e.target.value === '' ? null : Math.max(1, Math.round(Number(e.target.value) * 60)) })} />
        <div className="hint">Starts when the task reaches this stage; warned and escalated like task time limits when alerts are on.</div>
      </div>
    </div>
  )
}

// What a stage of a task workflow asks for, as delivery takes it: empty extras left out (a version
// replaces the last one whole, so leaving one out clears it, and a delivery without these fields
// still takes the version). Problems: what publishing would refuse.
export function stageExtrasFor(stage) {
  const out = { ...stage }
  const selector = stage.reviewer_selector
  const cleanSelector = selector && Object.fromEntries(Object.entries(selector).filter(([, v]) => v))
  if (stage.status_category === 'in_review' && cleanSelector && (cleanSelector.user_id || cleanSelector.unit_id)) out.reviewer_selector = cleanSelector
  else delete out.reviewer_selector
  const checklist = (stage.checklist ?? []).map((i) => ({ text: i.text.trim(), mandatory: i.mandatory !== false })).filter((i) => i.text)
  if (checklist.length) out.checklist = checklist
  else delete out.checklist
  const evidence = (stage.evidence ?? [])
    .map((i) => ({ label: i.label.trim(), document_category_code: (i.document_category_code || '').trim(), mandatory: i.mandatory !== false }))
    .filter((i) => i.label || i.document_category_code)
  if (evidence.length) out.evidence = evidence
  else delete out.evidence
  if (stage.sla_minutes) out.sla_minutes = stage.sla_minutes
  else delete out.sla_minutes
  return out
}

export function stageExtrasProblems(stage) {
  const name = stage.name || 'A stage'
  const found = []
  const selector = stage.reviewer_selector
  if (stage.status_category === 'in_review' && selector && !selector.user_id && !selector.unit_id) {
    found.push(`Say who checks “${name}”.`)
  }
  if ((stage.evidence ?? []).some((i) => (i.label || i.document_category_code) && !(i.label && i.document_category_code))) {
    found.push(`Each document “${name}” asks for needs a name and a category.`)
  }
  return found
}
