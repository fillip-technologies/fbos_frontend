import { useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import '@/features/prospects/prospects.css'
import { prospectsApi } from '@/features/prospects/api.js'
import {
  MOBILE_STATE_WORDS,
  RULE_HINTS,
  RULE_LABELS,
  countryName,
  errorMeta,
  mobileState,
  placeLine,
  prospectActions,
  prospectCaps,
  prospectErrorMessage,
  prospectTitle,
  revealOutcome,
} from '@/features/prospects/rules.js'
import { EmailLink, PhoneLink, ProspectStatus, WebsiteLink } from '@/features/prospects/components/ProspectBits.jsx'
import EditProspect from '@/features/prospects/components/EditProspect.jsx'
import CompanyTools from '@/features/prospects/components/CompanyTools.jsx'
import KeyHint from '@/features/prospects/components/KeyHint.jsx'
import SpendDialog from '@/features/prospects/components/SpendDialog.jsx'
import useMobilePoll from '@/features/prospects/useMobilePoll.js'
import useProspecting from '@/features/prospects/useProspecting.js'
import useLeadPeople from '@/features/sales/useLeadPeople.js'
import { leadSourceLabel } from '@/features/sales/utils.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import SearchableSelect from '@/shared/components/SearchableSelect.jsx'
import { DetailSkeleton } from '@/shared/components/Skeleton.jsx'
import { formatDate, formatDateTime } from '@/shared/utils/format.js'
import { utcDate } from '@/features/prospects/rules.js'
import { isCompanyProspect } from '@/features/prospects/company.js'

function Detail({ label, children }) {
  return (
    <div>
      <div className="detail-label">{label}</div>
      <div className="detail-value">{children || <span className="muted">—</span>}</div>
    </div>
  )
}

// A person found at a company: the way back to it.
function ParentLink({ orgId, id }) {
  const { data } = useQuery(['prospect', orgId, id], ({ signal }) => prospectsApi.get(orgId, id, { signal }), { enabled: Boolean(orgId && id) })
  return (
    <p className="small" style={{ margin: '4px 0 0' }}>
      Found at <Link to={`/prospects/${id}`}>{data ? prospectTitle(data) : 'the company'}</Link>
    </p>
  )
}

// Why an existing record looks like this prospect.
const MATCH_REASONS = {
  registry: 'same registry number',
  domain: 'same website',
  email: 'same email',
  name: 'similar name',
}

function MatchList({ title, rows, to }) {
  if (!rows?.length) return null
  return (
    <div>
      <h3 style={{ fontSize: 14, margin: '0 0 6px' }}>{title}</h3>
      <ul className="matches-list">
        {rows.map((m) => (
          <li key={m.id}>
            <Link to={`${to}/${m.id}`}>{m.code ? `${m.code} · ${m.name}` : m.name}</Link>
            <div className="muted small">
              {m.status ? `${String(m.status).replace(/_/g, ' ')} · ` : ''}
              {(m.reasons || []).map((r) => MATCH_REASONS[r] || r).join(', ')}
            </div>
          </li>
        ))}
      </ul>
    </div>
  )
}

export default function ProspectDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const { user: me } = useAuth()
  const { orgId } = useActiveOrg()
  const { apolloConfigured } = useProspecting()
  const caps = prospectCaps(me)
  const { people, personName } = useLeadPeople(orgId)
  const { data: prospect, error: loadError, loading, reload, setData } = useQuery(
    ['prospect', orgId, id],
    ({ signal }) => prospectsApi.get(orgId, id, { signal }),
    { enabled: Boolean(orgId) },
  )
  const lookingForMatches = Boolean(prospect) && prospect.status !== 'added_as_lead'
  const { data: matches } = useQuery(['prospect-matches', orgId, id, prospect?.version], ({ signal }) => prospectsApi.matches(orgId, id, { signal }), {
    enabled: Boolean(orgId) && lookingForMatches,
    keepPrevious: true,
  })

  // null | 'edit' | 'reject' | 'give' | 'confirm-matches'
  const [panel, setPanel] = useState(null)
  const [spend, setSpend] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const [outcome, setOutcome] = useState(null)
  const [reason, setReason] = useState('')
  const [giveTo, setGiveTo] = useState('')
  const [foundMatches, setFoundMatches] = useState(null)
  const [retryHint, setRetryHint] = useState(null)
  // A second press can come before the page redraws: this lock is what makes an action run once.
  const working = useRef(false)

  const setProspect = (next) => {
    setData(next)
    invalidate(['prospects', orgId])
  }

  async function run(action, { then } = {}) {
    if (working.current) return
    working.current = true
    setError(null)
    setBusy(true)
    try {
      const result = await action()
      then?.(result)
    } catch (err) {
      setError(err)
      // Someone changed it first, or it can't take this step any more: show what it is now.
      if (['VERSION_CONFLICT', 'PROSPECT_NOT_OWNER', 'INVALID_STATE_TRANSITION'].includes(err?.code)) reload()
      return err
    } finally {
      working.current = false
      setBusy(false)
    }
    return null
  }

  const polling = useMobilePoll({
    orgId,
    prospectId: prospect?.id,
    pending: prospect?.phone_status === 'pending',
    allowed: caps.mobile,
    retryHint,
    onResult: (answer) => {
      setProspect(answer.prospect)
      if (answer.phone_status !== 'pending') setOutcome(revealOutcome('mobile', answer))
      setRetryHint(answer.retry_after_seconds ?? null)
    },
  })

  if (loading) return <DetailSkeleton />
  if (!prospect) {
    return (
      <div>
        <ErrorBanner error={loadError} onRetry={reload} message={prospectErrorMessage(loadError)} />
        <button className="btn secondary" onClick={() => navigate('/prospects')}>← Back</button>
      </div>
    )
  }

  const p = prospect
  const actions = prospectActions(p, caps, { apolloConfigured })
  const rule = p.country_rule?.rule
  const owner = p.owner_user_id
  const asLead = p.status === 'added_as_lead'
  const why = [
    ['Edit details', actions.edit],
    ['Add as lead', actions.addAsLead],
    ['Reveal email', actions.revealEmail],
    ['Reveal mobile', actions.revealMobile],
  ].filter(([, a]) => a.show && !a.ok && a.reason)
  const place = placeLine({ city: p.city, region: p.region })
  const phone = mobileState(p)
  const addable = people.filter((x) => x.id !== owner)

  async function addAsLead(confirm) {
    const failed = await run(() => prospectsApi.addAsLead(orgId, p.id, confirm), {
      then: (result) => {
        setProspect(result.prospect)
        invalidate(['leads', orgId])
        setFoundMatches(null)
        setPanel(null)
        setOutcome({
          tone: 'success',
          text: result.created ? `Added as lead ${result.lead.code}.` : `It was already a lead (${result.lead.code}), so nothing new was made.`,
          lead: result.lead,
        })
      },
    })
    // Look-alikes: show them and let the person decide; nothing was added.
    if (failed?.code === 'PROSPECT_MATCHES_FOUND') {
      setFoundMatches(errorMeta(failed))
      setPanel('confirm-matches')
      setError(null)
    }
  }

  const leadId = outcome?.lead?.id || p.lead_id

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>
            {prospectTitle(p)} <ProspectStatus status={p.status} />
          </h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            {leadSourceLabel(p.source)} · added {formatDate(utcDate(p.created_at))}
          </p>
          {p.parent_prospect_id && <ParentLink orgId={orgId} id={p.parent_prospect_id} />}
        </div>
        <div className="row-actions">
          <button className="btn secondary" onClick={() => navigate('/prospects')}>← Back</button>
        </div>
      </div>

      <ErrorBanner error={error || loadError} onRetry={error ? undefined : reload} message={prospectErrorMessage(error || loadError)} />
      {outcome && (
        <div className={`alert ${outcome.tone === 'warning' ? 'warning' : outcome.tone === 'success' ? 'success' : 'info'}`} role="status">
          {outcome.text}
          {outcome.lead && (
            <>
              {' '}
              <Link to={`/leads/${outcome.lead.id}`}>Open the lead</Link>
            </>
          )}
        </div>
      )}
      {asLead && !outcome?.lead && (
        <div className="alert success">
          This prospect is a lead now.{' '}
          {leadId ? <Link to={`/leads/${leadId}`}>Open the lead</Link> : 'Its lead is no longer linked.'}
        </div>
      )}
      {p.status === 'rejected' && (
        <div className="alert warning">Rejected{p.reject_reason ? `: ${p.reject_reason.replace(/[.\s]+$/, '')}` : ''}. Shortlist it again to work on it.</div>
      )}
      {p.do_not_contact && (
        <div className="alert warning">
          This person, phone number or website is on the do-not-contact list, so nothing can be revealed and it can’t be added as a lead.
        </div>
      )}

      <div className="panel">
        <div className="details-grid">
          <Detail label="Company">{p.company_name}</Detail>
          <Detail label="Website"><WebsiteLink value={p.website || p.domain} /></Detail>
          <Detail label="Industry">{p.industry}</Detail>
          <Detail label="Employees">{p.employee_count != null ? Number(p.employee_count).toLocaleString('en-IN') : null}</Detail>
          <Detail label="Registry number">{p.registry_number && <span className="mono">{p.registry_number}</span>}</Detail>
          <Detail label="Founded">{p.incorporated_on && formatDate(p.incorporated_on)}</Detail>
          <Detail label="Place">{[p.address, place, p.postal_code].filter(Boolean).join(', ')}</Detail>
          <Detail label="Country">
            {countryName(p.country)}
            <div className="muted small" title={RULE_HINTS[rule]}>
              {RULE_LABELS[rule] || 'Blocked'}: {RULE_HINTS[rule] || RULE_HINTS.blocked}
            </div>
          </Detail>
          <Detail label="Contact">
            {p.contact_name}
            {p.contact_title && <div className="muted small">{p.contact_title}</div>}
          </Detail>
          <Detail label="Email">
            {p.contact_email ? (
              <EmailLink value={p.contact_email} />
            ) : (
              <span className="muted">{p.email_revealed_at ? 'No email was found or saved' : p.source === 'apollo' ? 'Not revealed yet' : null}</span>
            )}
          </Detail>
          <Detail label="Mobile">
            {p.contact_phone ? (
              <PhoneLink value={p.contact_phone} />
            ) : phone === 'pending' ? (
              <span>
                {caps.mobile ? (
                  polling.checking ? (
                    `Checking with Apollo… (${polling.attempt} of ${polling.maxAttempts})`
                  ) : polling.gaveUp || polling.error ? (
                    <>
                      <span className="muted">
                        {polling.error ? 'The check didn’t go through.' : 'Apollo hasn’t answered yet.'} Checking is free.
                      </span>{' '}
                      <button type="button" className="btn secondary small-btn" onClick={polling.checkAgain}>Check again</button>
                    </>
                  ) : (
                    <span className="muted">Waiting for Apollo… this page checks for you.</span>
                  )
                ) : (
                  <span className="muted">Waiting for Apollo. Someone who may reveal mobiles will see it when it arrives.</span>
                )}
              </span>
            ) : phone ? (
              <span className="muted">{MOBILE_STATE_WORDS[phone] || null}</span>
            ) : p.source === 'apollo' ? (
              <span className="muted">Not revealed yet</span>
            ) : null}
          </Detail>
          <Detail label="Handled by">{owner ? personName(owner) || 'Someone' : <span className="muted">Nobody yet</span>}</Detail>
          <Detail label="Updated">{formatDateTime(utcDate(p.updated_at))}</Detail>
        </div>

        {polling.error && phone === 'pending' && caps.mobile && <ErrorBanner error={polling.error} message={prospectErrorMessage(polling.error)} />}

        {!panel && (
          <div className="row-actions" style={{ marginTop: 16 }}>
            {actions.shortlist.show && (
              <button className="btn" disabled={busy || !actions.shortlist.ok} aria-busy={busy} onClick={() => run(() => prospectsApi.shortlist(orgId, p), { then: setProspect })}>
                Shortlist
              </button>
            )}
            {actions.addAsLead.show && (
              <button className="btn" disabled={busy || !actions.addAsLead.ok} aria-busy={busy} onClick={() => addAsLead(false)}>
                Add as lead
              </button>
            )}
            {actions.revealEmail.show && (
              <button className="btn secondary" disabled={busy || !actions.revealEmail.ok} onClick={() => setSpend('email')}>
                Reveal email
              </button>
            )}
            {actions.revealMobile.show && (
              <button className="btn secondary" disabled={busy || !actions.revealMobile.ok} onClick={() => setSpend('mobile')}>
                Reveal mobile
              </button>
            )}
            {actions.take.show && (
              <button className="btn secondary" disabled={busy} aria-busy={busy} onClick={() => run(() => prospectsApi.assign(orgId, p, me.id), { then: setProspect })}>
                Take it
              </button>
            )}
            {actions.give.show && (
              <button className="btn secondary" disabled={busy} onClick={() => { setError(null); setPanel('give') }}>
                {owner ? 'Pass on…' : 'Assign…'}
              </button>
            )}
            {actions.free.show && (
              <button className="btn secondary" disabled={busy} aria-busy={busy} onClick={() => run(() => prospectsApi.assign(orgId, p, null), { then: setProspect })}>
                Let go
              </button>
            )}
            {actions.edit.show && (
              <button className="btn secondary" disabled={busy || !actions.edit.ok} onClick={() => { setError(null); setPanel('edit') }}>
                Edit details
              </button>
            )}
            {actions.reject.show && (
              <button className="btn danger-outline" disabled={busy || !actions.reject.ok} onClick={() => { setError(null); setPanel('reject') }}>
                Reject…
              </button>
            )}
          </div>
        )}
        {!panel && why.length > 0 && (
          <ul className="why-not">
            {why.map(([label, a]) => (
              <li key={label}>
                <strong>{label}:</strong> {a.reason}{a.needsKey && <> <KeyHint /></>}
              </li>
            ))}
          </ul>
        )}

        {panel === 'edit' && (
          <EditProspect
            orgId={orgId}
            prospect={p}
            onSaved={(next) => {
              setProspect(next)
              setPanel(null)
            }}
            onCancel={() => setPanel(null)}
          />
        )}

        {panel === 'reject' && (
          <form
            className="inline-panel"
            onSubmit={(e) => {
              e.preventDefault()
              run(() => prospectsApi.reject(orgId, p, reason.trim()), {
                then: (next) => {
                  setProspect(next)
                  setPanel(null)
                  setReason('')
                },
              })
            }}
          >
            <h3>Reject this prospect</h3>
            <div className="field">
              <label htmlFor="reject-reason">Reason *</label>
              <input id="reject-reason" required autoFocus maxLength={512} value={reason} onChange={(e) => setReason(e.target.value)} />
            </div>
            <div className="row-actions">
              <button className="btn danger" type="submit" disabled={busy || !reason.trim()} aria-busy={busy}>Reject</button>
              <button type="button" className="btn secondary" disabled={busy} onClick={() => setPanel(null)}>Cancel</button>
            </div>
          </form>
        )}

        {panel === 'give' && (
          <form
            className="inline-panel"
            onSubmit={(e) => {
              e.preventDefault()
              run(() => prospectsApi.assign(orgId, p, giveTo), {
                then: (next) => {
                  setProspect(next)
                  setPanel(null)
                  setGiveTo('')
                },
              })
            }}
          >
            <h3>{owner ? 'Pass this prospect on' : 'Assign this prospect'}</h3>
            <div className="field">
              <label htmlFor="give-to">To *</label>
              <SearchableSelect id="give-to" required searchPlaceholder="Search person…" value={giveTo} onChange={(e) => setGiveTo(e.target.value)}>
                <option value="">— Choose —</option>
                {addable.map((x) => (
                  <option key={x.id} value={x.id}>{x.name}</option>
                ))}
              </SearchableSelect>
              <div className="muted small">Only people who may work prospects can take one.</div>
            </div>
            <div className="row-actions">
              <button className="btn" type="submit" disabled={busy || !giveTo} aria-busy={busy}>{owner ? 'Pass on' : 'Assign'}</button>
              <button type="button" className="btn secondary" disabled={busy} onClick={() => setPanel(null)}>Cancel</button>
            </div>
          </form>
        )}

        {panel === 'confirm-matches' && foundMatches && (
          <div className="inline-panel" role="group" aria-label="Existing records that look like this prospect">
            <h3>Might already be a lead or customer</h3>
            <p className="muted small" style={{ marginTop: 0 }}>
              Nothing was added yet. Check these first; add this prospect only if it is a different business.
            </p>
            <MatchList title="Leads" rows={foundMatches.leads} to="/leads" />
            <MatchList title="Customers" rows={foundMatches.customers} to="/customers" />
            <div className="row-actions" style={{ marginTop: 12 }}>
              <button className="btn" disabled={busy} aria-busy={busy} onClick={() => addAsLead(true)}>Add as lead anyway</button>
              <button className="btn secondary" disabled={busy} onClick={() => { setPanel(null); setFoundMatches(null) }}>Don’t add</button>
            </div>
          </div>
        )}
      </div>

      {isCompanyProspect(p) && (
        <CompanyTools orgId={orgId} prospect={p} canWork={actions.edit.ok} caps={caps} apolloConfigured={apolloConfigured} onChanged={setProspect} />
      )}

      {lookingForMatches && panel !== 'confirm-matches' && matches && (matches.leads?.length > 0 || matches.customers?.length > 0) && (
        <div className="panel">
          <div className="section-head">
            <div>
              <h2 style={{ fontSize: 17 }}>Might already be a lead or customer</h2>
              <p className="muted small" style={{ margin: '4px 0 0' }}>Leads and customers that look like this business. Check them before adding it as a lead.</p>
            </div>
          </div>
          <div className="grid-2">
            <MatchList title="Leads" rows={matches.leads} to="/leads" />
            <MatchList title="Customers" rows={matches.customers} to="/customers" />
          </div>
        </div>
      )}

      {spend === 'email' && (
        <SpendDialog
          title="Reveal email"
          kind="email"
          intro={`Ask Apollo for the email of ${p.contact_name || prospectTitle(p)}. It is saved on this prospect.`}
          confirmLabel="Reveal email (1 credit)"
          run={() => prospectsApi.revealEmail(orgId, p.id)}
          onDone={(result) => {
            setProspect(result.prospect)
            setOutcome(revealOutcome('email', result))
            setSpend(null)
            invalidate(['prospect-credits', orgId])
          }}
          onClose={() => { setSpend(null); reload() }}
        />
      )}
      {spend === 'mobile' && (
        <SpendDialog
          title="Reveal mobile number"
          kind="mobile"
          intro={`Ask Apollo for the mobile number of ${p.contact_name || prospectTitle(p)}. It can take a few minutes: this page keeps checking, and checking is free.`}
          confirmLabel="Reveal mobile (up to 9 credits)"
          run={() => prospectsApi.revealMobile(orgId, p.id)}
          onDone={(result) => {
            setProspect(result.prospect)
            setRetryHint(result.retry_after_seconds ?? null)
            setOutcome(revealOutcome('mobile', result))
            setSpend(null)
            invalidate(['prospect-credits', orgId])
          }}
          onClose={() => { setSpend(null); reload() }}
        />
      )}
    </div>
  )
}
