import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { useHoldLive } from '@/shared/api/liveHold.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { DetailSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import {
  cancelAppraisal, getAppraisal, getAppraisalCycle, saveAppraisalPart, sendBackAppraisal, submitAppraisalPart, updateAppraisalPeople,
} from '../api.js'
import {
  canSendBack, PART_ACTION, RATINGS, RATING_LABEL, ratingFromScore, ratingOf, ratingPrefix, splitLines, STAGE_BADGE, STAGE_LABEL,
  unrated, weightedScore,
} from '../appraisals.js'
import { KpiLineFact, PersonFacts } from '../components/appraisal/AppraisalFacts.jsx'
import AppraisalPay from '../components/appraisal/AppraisalPay.jsx'
import AppraisalTrainingNeeds from '../components/training/AppraisalTrainingNeeds.jsx'
import RatingScale from '../components/appraisal/RatingScale.jsx'
import useAppraisalNames from '../components/appraisal/useAppraisalNames.js'
import '../appraisals.css'

const COMMENT_FIELD = { self: 'self_comment', manager: 'manager_comment', review: 'review_comment', hr: 'hr_comment' }
const COMMENT_BY = [
  ['self_comment', 'The employee'], ['manager_comment', 'The manager'], ['review_comment', 'Head of unit'], ['hr_comment', 'HR'],
]

// One person's appraisal: the steps, the lines with each side's ratings, the facts beside them, and
// whatever the viewer can do at the step it is at.
export default function AppraisalDetail() {
  const { id } = useParams()
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const isHr = hasAccess(user, ACCESS.manageAppraisals)
  const names = useAppraisalNames(orgId)
  const query = useQuery(['appraisal', orgId, id], ({ signal }) => getAppraisal(id, { signal }), { enabled: Boolean(orgId && id) })
  const appraisal = query.data
  const cycleQuery = useQuery(['appraisal-cycle', orgId, appraisal?.cycle_id], ({ signal }) => getAppraisalCycle(appraisal.cycle_id, { signal }), {
    enabled: Boolean(orgId && appraisal?.cycle_id),
  })
  const cycle = cycleQuery.data

  const [draft, setDraft] = useState({}) // { [lineId]: { rating, comment } }
  const [comment, setComment] = useState(null) // null: untouched
  const [final, setFinal] = useState({ rating: '', reason: '' })
  const [busy, setBusy] = useState(null)
  const [error, setError] = useState(null)
  const [problem, setProblem] = useState(null)

  if (query.loading && !appraisal) return <DetailSkeleton />
  if (!appraisal) return <ErrorBanner error={query.error} onRetry={query.reload} />

  const part = appraisal.my_part
  const prefix = ratingPrefix(part)
  const lines = appraisal.lines || []
  const { duties, kpis } = splitLines(lines)
  const stepComment = comment ?? (part ? appraisal[COMMENT_FIELD[part]] || '' : '')
  const isEmployee = appraisal.employee_user_id === user?.id
  const managerPreview = part === 'manager' && cycle
    ? weightedScore(lines, cycle.duties_weight_pct, (line) => ratingOf(line, 'manager', draft))
    : null

  const saved = (next) => {
    query.setData(next)
    setDraft({})
    setComment(null)
    invalidate(['appraisals', orgId])
    invalidate(['appraisal-cycles', orgId])
    invalidate(['appraisal-summary', orgId])
  }
  const run = async (kind, fn) => {
    setBusy(kind)
    setError(null)
    setProblem(null)
    try {
      saved(await fn())
    } catch (err) {
      setError(err)
    } finally {
      setBusy(null)
    }
  }
  const changes = () => ({
    lines: Object.entries(draft).map(([lineId, value]) => ({ id: lineId, ...value })),
    ...(comment !== null ? { comment } : {}),
  })
  const save = () => run('save', () => saveAppraisalPart(appraisal.id, changes()))
  const handIn = () => {
    const left = unrated(lines, prefix, draft)
    if (left) return setProblem(`Rate every line first: ${left} left.`)
    if (part === 'hr') {
      const finalRating = final.rating ? Number(final.rating) : null
      if (finalRating && finalRating !== appraisal.computed_rating && !final.reason.trim()) {
        return setProblem('Say why the final rating differs from the one the score gives.')
      }
    }
    return run('submit', async () => {
      if (Object.keys(draft).length) await saveAppraisalPart(appraisal.id, changes())
      const body = { ...(comment !== null ? { comment } : {}) }
      if (part === 'hr' && final.rating) {
        body.final_rating = Number(final.rating)
        if (final.reason.trim()) body.calibration_reason = final.reason.trim()
      }
      return submitAppraisalPart(appraisal.id, body)
    })
  }
  const sendBack = () => {
    const reason = window.prompt('Why is it going back? The person before you will see this.')
    if (reason?.trim()) run('back', () => sendBackAppraisal(appraisal.id, reason.trim()))
  }
  const cancel = () => {
    const reason = window.prompt(`Cancel ${appraisal.employee.name}'s appraisal? Say why.`)
    if (reason?.trim()) run('cancel', () => cancelAppraisal(appraisal.id, reason.trim()))
  }
  const setLine = (lineId, key, value) => setDraft((d) => ({ ...d, [lineId]: { ...d[lineId], [key]: value } }))

  const steps = [
    ...(appraisal.employee_user_id ? ['self'] : []), 'manager', ...(appraisal.reviewer_user_id ? ['review'] : []), 'hr',
  ]
  const here = steps.indexOf(appraisal.stage)

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>{appraisal.employee.name}</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            {[appraisal.job_title, names.unitName(appraisal.unit_id, ''), appraisal.cycle_name].filter(Boolean).join(' · ')}
          </p>
        </div>
        <div className="row-actions">
          <StatusBadge status={STAGE_BADGE[appraisal.stage]} label={STAGE_LABEL[appraisal.stage]} />
          <Link className="btn secondary small-btn" to={isEmployee ? '/people/my-appraisal' : '/people/appraisals'}>Back</Link>
        </div>
      </div>

      <ErrorBanner error={error} />

      <div className="panel">
        <ol className="ap-steps" aria-label="Steps">
          {steps.map((step, i) => (
            <li key={step} className={appraisal.stage === 'done' || (here >= 0 && i < here) ? 'done' : i === here ? 'here' : ''}
              aria-current={i === here ? 'step' : undefined}>
              {STAGE_LABEL[step]}
            </li>
          ))}
        </ol>
        <p className="small" style={{ margin: '12px 0 0' }}>
          Rated by {names.personName(appraisal.manager_user_id, appraisal.manager_user_id ? 'their manager' : 'nobody yet')}
          {appraisal.reviewer_user_id && <>, reviewed by {names.personName(appraisal.reviewer_user_id, 'the head of their unit')}</>}.
          {cycle && dueOf(cycle, appraisal.stage) && <> This step is due {dueOf(cycle, appraisal.stage)}.</>}
        </p>
        {isHr && OPEN(appraisal) && <WhoRates appraisal={appraisal} names={names} onSaved={saved} />}
      </div>

      <PersonFacts orgId={orgId} appraisal={appraisal} cycle={cycle} />

      {[['Duties', duties, 'From the job description, weighted as it weighs them.'], ['KPIs', kpis, 'From approved KPI targets for the period; each counts the same.']]
        .filter(([, rows]) => rows.length)
        .map(([title, rows, hint]) => (
          <div className="panel" key={title}>
            <div className="ap-part-head">
              <h2>{title}</h2>
              {cycle && <span className="muted small">{title === 'Duties' ? cycle.duties_weight_pct : 100 - cycle.duties_weight_pct}% of the score</span>}
            </div>
            <p className="muted small" style={{ marginTop: 0 }}>{hint}</p>
            {rows.map((line) => (
              <LineRow key={line.id} orgId={orgId} line={line} prefix={prefix} draft={draft[line.id]} appraisal={appraisal}
                onRate={(value) => setLine(line.id, 'rating', value)} onComment={(value) => setLine(line.id, 'comment', value)} />
            ))}
          </div>
        ))}
      {!lines.length && <div className="panel center-note">Nothing to rate: no job description duties and no approved KPI targets were found when the cycle opened.</div>}

      <div className="panel">
        <div className="ap-part-head">
          <h2>Overall</h2>
          {(appraisal.score !== null && appraisal.score !== undefined) ? (
            <span className="small">Score <strong>{appraisal.score}</strong> · {appraisal.computed_rating} {RATING_LABEL[appraisal.computed_rating]}</span>
          ) : managerPreview !== null ? (
            <span className="small muted">With these ratings: {managerPreview} · {RATING_LABEL[ratingFromScore(managerPreview)]}</span>
          ) : null}
        </div>
        {appraisal.final_rating && (
          <p className="small" style={{ margin: '0 0 8px' }}>
            Final rating <strong>{appraisal.final_rating}: {RATING_LABEL[appraisal.final_rating]}</strong>
            {appraisal.calibration_reason && <> (changed by HR: {appraisal.calibration_reason})</>}
          </p>
        )}
        {COMMENT_BY.filter(([field]) => appraisal[field] && field !== COMMENT_FIELD[part]).map(([field, who]) => (
          <p key={field} className="small" style={{ margin: '0 0 8px' }}><strong>{who}:</strong> {appraisal[field]}</p>
        ))}

        {part && (
          <>
            <div className="field">
              <label htmlFor="step-comment">{part === 'self' ? 'Your comments on the period' : 'Your comments'}</label>
              <textarea id="step-comment" rows={3} maxLength={8000} value={stepComment} onChange={(e) => setComment(e.target.value)} />
            </div>
            {part === 'hr' && (
              <div style={{ display: 'grid', gridTemplateColumns: 'minmax(200px, 1fr) 2fr', gap: 12 }}>
                <div className="field">
                  <label htmlFor="final-rating">Final rating</label>
                  <select id="final-rating" value={final.rating} onChange={(e) => setFinal((f) => ({ ...f, rating: e.target.value }))}>
                    <option value="">As the score gives ({appraisal.computed_rating ?? '—'})</option>
                    {RATINGS.map(([rating, label]) => <option key={rating} value={rating}>{rating}: {label}</option>)}
                  </select>
                </div>
                {final.rating && Number(final.rating) !== appraisal.computed_rating && (
                  <div className="field">
                    <label htmlFor="final-reason">Why it differs</label>
                    <input id="final-reason" value={final.reason} maxLength={4000} onChange={(e) => setFinal((f) => ({ ...f, reason: e.target.value }))} />
                  </div>
                )}
              </div>
            )}
            {problem && <div className="field-error" role="alert" style={{ marginBottom: 8 }}>{problem}</div>}
            <div className="row-actions">
              {(prefix || part === 'review' || part === 'hr') && (
                <button className="btn secondary" onClick={save} disabled={Boolean(busy)} aria-busy={busy === 'save'}>Save for later</button>
              )}
              {canSendBack(appraisal) && <button className="btn secondary" onClick={sendBack} disabled={Boolean(busy)}>Send back</button>}
              <button className="btn" onClick={handIn} disabled={Boolean(busy)} aria-busy={busy === 'submit'}>{PART_ACTION[part]}</button>
            </div>
          </>
        )}
        {!part && OPEN(appraisal) && (
          <p className="muted small" style={{ margin: 0 }}>
            Waiting for the {STAGE_LABEL[appraisal.stage].toLowerCase()}.{isEmployee && appraisal.stage !== 'self' && ' You will see your manager’s ratings once they hand them in.'}
          </p>
        )}
        {isHr && OPEN(appraisal) && !isEmployee && (
          <div style={{ marginTop: 12 }}>
            <button className="btn secondary small-btn" onClick={cancel} disabled={Boolean(busy)}>Cancel this appraisal</button>
          </div>
        )}
      </div>

      {appraisal.stage === 'done' && hasAccess(user, ACCESS.appraisalPay) && !isEmployee && (
        <AppraisalPay appraisal={appraisal} onSaved={saved} />
      )}
      <AppraisalTrainingNeeds orgId={orgId} appraisal={appraisal} />
    </div>
  )
}

const OPEN = (appraisal) => ['self', 'manager', 'review', 'hr'].includes(appraisal.stage)

function dueOf(cycle, stage) {
  const due = { self: cycle.self_due, manager: cycle.manager_due, review: cycle.review_due, hr: cycle.final_due }[stage]
  return due ? new Date(`${due}T00:00:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : null
}

function LineRow({ orgId, line, prefix, draft = {}, appraisal, onRate, onComment }) {
  const mine = prefix ? (draft.rating !== undefined ? draft.rating : line[`${prefix}_rating`]) : null
  const myComment = prefix ? (draft.comment !== undefined ? draft.comment : line[`${prefix}_comment`] || '') : ''
  const others = [['self', 'The employee'], ['manager', 'The manager']].filter(([side]) => side !== prefix && line[`${side}_rating`])
  return (
    <div className="ap-line">
      <div>
        <h3>{line.title}</h3>
        {line.area && line.kind === 'duty' && <div className="muted small">{line.area}</div>}
        <div className="small" style={{ marginTop: 6 }}>
          {line.measure && <div><span className="muted">Measured by</span> {line.measure}</div>}
          {line.target && <div><span className="muted">Target</span> {line.target}</div>}
          {line.kind === 'duty' && <div className="muted">Weight {line.weight}</div>}
        </div>
        {line.kind === 'kpi' && (
          <div style={{ marginTop: 6 }}><KpiLineFact orgId={orgId} line={line} userId={appraisal.employee_user_id} /></div>
        )}
      </div>
      <div className="ap-rate">
        {prefix ? (
          <>
            <RatingScale name={`rate-${line.id}`} value={mine ?? null} onChange={onRate} label={`Your rating for ${line.title}`} />
            <textarea rows={2} maxLength={4000} placeholder="What went well, what didn't (optional)" value={myComment}
              onChange={(e) => onComment(e.target.value)} aria-label={`Your comment on ${line.title}`} />
          </>
        ) : !others.length ? (
          <span className="muted small">Not rated yet.</span>
        ) : null}
        {others.map(([side, who]) => (
          <div key={side} className="ap-other">
            <strong>{who}:</strong> {line[`${side}_rating`]} {RATING_LABEL[line[`${side}_rating`]]}
            {line[`${side}_comment`] && <div>{line[`${side}_comment`]}</div>}
          </div>
        ))}
      </div>
    </div>
  )
}

function WhoRates({ appraisal, names, onSaved }) {
  const [editing, setEditing] = useState(false)
  useHoldLive(editing)
  const [manager, setManager] = useState(appraisal.manager_user_id || '')
  const [reviewer, setReviewer] = useState(appraisal.reviewer_user_id || '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const people = names.users.filter((u) => u.id !== appraisal.employee_user_id)

  if (!editing) {
    return <button className="btn secondary small-btn" style={{ marginTop: 8 }} onClick={() => setEditing(true)}>Change who rates</button>
  }
  if (!people.length) return <p className="muted small">You can&rsquo;t see the list of people, so you can&rsquo;t name who rates.</p>

  const save = async () => {
    const body = {}
    if ((appraisal.manager_user_id || '') !== manager) body.manager_user_id = manager || null
    if ((appraisal.reviewer_user_id || '') !== reviewer) body.reviewer_user_id = reviewer || null
    if (!Object.keys(body).length) return setEditing(false)
    setBusy(true)
    setError(null)
    try {
      onSaved(await updateAppraisalPeople(appraisal.id, body))
      setEditing(false)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div style={{ marginTop: 12 }}>
      <ErrorBanner error={error} />
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
        <div className="field">
          <label htmlFor="who-manager">Manager (rates the lines)</label>
          <select id="who-manager" value={manager} onChange={(e) => setManager(e.target.value)}>
            <option value="">Nobody (HR rates)</option>
            {people.map((u) => <option key={u.id} value={u.id}>{u.name || u.email}</option>)}
          </select>
        </div>
        <div className="field">
          <label htmlFor="who-reviewer">Second review (head of unit)</label>
          <select id="who-reviewer" value={reviewer} onChange={(e) => setReviewer(e.target.value)}>
            <option value="">Nobody (skip this step)</option>
            {people.map((u) => <option key={u.id} value={u.id}>{u.name || u.email}</option>)}
          </select>
        </div>
      </div>
      <div className="row-actions">
        <button className="btn secondary small-btn" onClick={() => setEditing(false)}>Cancel</button>
        <button className="btn small-btn" onClick={save} disabled={busy} aria-busy={busy}>Save</button>
      </div>
    </div>
  )
}
