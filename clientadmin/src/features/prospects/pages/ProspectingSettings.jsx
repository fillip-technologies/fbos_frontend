import { Fragment, useState } from 'react'
import { Link } from 'react-router-dom'
import '@/features/prospects/prospects.css'
import { prospectsApi } from '@/features/prospects/api.js'
import {
  CREDIT_STATUS_LABELS,
  COUNTRY_CODES,
  DNC_KIND_LABELS,
  RULE_HINTS,
  RULE_LABELS,
  count,
  countryName,
  creditUseLabel,
  doNotContactBody,
  filterDoNotContact,
  isStuck,
  prospectCaps,
  prospectErrorMessage,
  sortRules,
  utcDate,
} from '@/features/prospects/rules.js'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import ApiKeys from '@/features/prospects/components/ApiKeys.jsx'
import SourceSettings from '@/features/prospects/components/SourceSettings.jsx'
import useLeadPeople from '@/features/sales/useLeadPeople.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import { usePageSlice } from '@/shared/api/usePaging.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import Pager from '@/shared/components/Pager.jsx'
import SearchBox from '@/shared/components/SearchBox.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import { formatDateTime } from '@/shared/utils/format.js'

// ---------------------------------------------------------------- credits

function Credits({ orgId, canManage, personName }) {
  const { data, error, loading, reload } = useQuery(['prospect-credits', orgId], ({ signal }) => prospectsApi.creditUsage(orgId, { signal }), {
    enabled: Boolean(orgId),
  })
  const [asking, setAsking] = useState(null) // { use, outcome }
  const [busy, setBusy] = useState(false)
  const [resolveError, setResolveError] = useState(null)
  const [note, setNote] = useState(null)
  const now = Date.now()

  async function resolve() {
    if (busy || !asking) return
    setBusy(true)
    setResolveError(null)
    try {
      await prospectsApi.resolveCreditUse(orgId, asking.use.id, asking.outcome)
      setNote(asking.outcome === 'charged' ? 'Noted as charged.' : 'Noted as not charged: the credits are free again.')
      setAsking(null)
      invalidate(['prospect-credits', orgId])
      invalidate(['prospect', orgId])
    } catch (err) {
      setResolveError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="panel">
      <div className="section-head">
        <div>
          <h2 style={{ fontSize: 17 }}>Apollo credits this month</h2>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Searching is free. A revealed email costs 1 credit and a mobile number up to 9. Credits are held while a reveal is running.
          </p>
        </div>
      </div>
      <ErrorBanner error={error} onRetry={reload} message={prospectErrorMessage(error)} />
      {loading ? (
        <PanelSkeleton lines={3} />
      ) : data ? (
        <>
          <div className="details-grid">
            <div><div className="detail-label">Monthly limit</div><div className="detail-value">{count(data.limit)}</div></div>
            <div><div className="detail-label">Used</div><div className="detail-value">{count(data.spent)}</div></div>
            <div><div className="detail-label">On hold</div><div className="detail-value">{count(data.held)}</div></div>
            <div><div className="detail-label">Remaining</div><div className="detail-value">{count(data.remaining)}</div></div>
          </div>
          {note && <p className="muted small" role="status">{note}</p>}
          <h3 style={{ fontSize: 14, margin: '20px 0 8px' }}>Recent uses</h3>
          {data.uses.length === 0 ? (
            <p className="muted small">Nothing has been revealed this month.</p>
          ) : (
            <div style={{ overflowX: 'auto' }}>
              <table>
                <thead>
                  <tr>
                    <th>What</th>
                    <th>By</th>
                    <th>Credits</th>
                    <th>Status</th>
                    <th>When</th>
                    {canManage && <th><span className="sr-only">Settle</span></th>}
                  </tr>
                </thead>
                <tbody>
                  {data.uses.map((u) => {
                    const stuck = isStuck(u, now)
                    return (
                      <tr key={u.id}>
                        <td>
                          {u.prospect_id ? <Link to={`/prospects/${u.prospect_id}`}>{creditUseLabel(u)}</Link> : u.lead_id ? <Link to={`/leads/${u.lead_id}`}>{creditUseLabel(u)}</Link> : creditUseLabel(u)}
                        </td>
                        <td>{personName(u.actor_user_id) || <span className="muted">Someone</span>}</td>
                        <td>{u.status === 'reserved' ? `${count(u.reserved)} held` : count(u.spent)}</td>
                        <td>
                          {CREDIT_STATUS_LABELS[u.status] || u.status}
                          {stuck && <div className="muted small">No answer yet</div>}
                        </td>
                        <td className="muted small">{formatDateTime(utcDate(u.created_at))}</td>
                        {canManage && (
                          <td>
                            {stuck && (
                              <div className="row-actions" style={{ gap: 6 }}>
                                <button type="button" className="btn secondary small-btn" onClick={() => { setResolveError(null); setAsking({ use: u, outcome: 'charged' }) }}>
                                  It was charged
                                </button>
                                <button type="button" className="btn secondary small-btn" onClick={() => { setResolveError(null); setAsking({ use: u, outcome: 'not_charged' }) }}>
                                  It was not charged
                                </button>
                              </div>
                            )}
                          </td>
                        )}
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
          {canManage && data.uses.some((u) => isStuck(u, now)) && (
            <p className="muted small">
              A reveal still on hold after 5 minutes got no answer from Apollo. Check Apollo’s own credit page, then say whether it charged you.
            </p>
          )}
        </>
      ) : null}
      {asking && (
        <Dialog title={asking.outcome === 'charged' ? 'It was charged' : 'It was not charged'} onClose={() => !busy && setAsking(null)}>
          <p style={{ marginTop: 0 }}>
            {asking.outcome === 'charged'
              ? `Count the ${count(asking.use.reserved)} held credits as used this month.`
              : `Give the ${count(asking.use.reserved)} held credits back, so the reveal can be tried again.`}
          </p>
          <ErrorBanner error={resolveError} message={prospectErrorMessage(resolveError)} />
          <div className="row-actions">
            <button type="button" className="btn" disabled={busy} aria-busy={busy} onClick={resolve}>Confirm</button>
            <button type="button" className="btn secondary" disabled={busy} onClick={() => setAsking(null)}>Cancel</button>
          </div>
        </Dialog>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- country rules

function RuleForm({ orgId, initial, onDone, onCancel }) {
  const [country, setCountry] = useState(initial?.country || '')
  const [rule, setRule] = useState(initial?.rule || 'blocked')
  const [note, setNote] = useState(initial?.note || '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  async function submit(e) {
    e.preventDefault()
    if (busy) return
    setBusy(true)
    setError(null)
    try {
      await prospectsApi.setCountryRule(orgId, country, { rule, note: note.trim() || null })
      invalidate(['prospect-rules', orgId])
      // Every prospect of that country reads its rule from here.
      invalidate(['prospects', orgId])
      invalidate(['prospect', orgId])
      onDone(`${countryName(country)}: ${RULE_LABELS[rule]}.`)
    } catch (err) {
      setError(err)
      setBusy(false)
    }
  }

  return (
    <form className="inline-panel" onSubmit={submit}>
      <h3>{initial ? `Change the rule for ${countryName(initial.country)}` : 'Review another country'}</h3>
      <ErrorBanner error={error} message={prospectErrorMessage(error)} />
      <div className="grid-2">
        <div className="field">
          <label htmlFor="cr-country">Country</label>
          <select id="cr-country" required disabled={Boolean(initial)} value={country} onChange={(e) => setCountry(e.target.value)}>
            <option value="">— Choose —</option>
            {[...new Set([...COUNTRY_CODES, ...(country ? [country] : [])])].map((code) => (
              <option key={code} value={code}>{countryName(code)}</option>
            ))}
          </select>
        </div>
        <div className="field">
          <label htmlFor="cr-rule">Rule</label>
          <select id="cr-rule" value={rule} onChange={(e) => setRule(e.target.value)}>
            {Object.entries(RULE_LABELS).map(([value, label]) => (
              <option key={value} value={value}>{label}</option>
            ))}
          </select>
          <div className="muted small">{RULE_HINTS[rule]}</div>
        </div>
        <div className="field" style={{ gridColumn: '1 / -1' }}>
          <label htmlFor="cr-note">Note</label>
          <input id="cr-note" maxLength={512} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why, and who checked it" />
        </div>
      </div>
      <div className="row-actions">
        <button className="btn" type="submit" disabled={busy || !country} aria-busy={busy}>Save rule</button>
        <button type="button" className="btn secondary" disabled={busy} onClick={onCancel}>Cancel</button>
      </div>
    </form>
  )
}

function CountryRules({ orgId, canManage, personName }) {
  const { data, error, loading, reload } = useQuery(['prospect-rules', orgId], ({ signal }) => prospectsApi.countryRules(orgId, { signal }), {
    enabled: Boolean(orgId),
  })
  const [editing, setEditing] = useState(null) // a rule, or 'new'
  const [note, setNote] = useState(null)
  const rules = sortRules(data?.rules ?? [])
  const done = (text) => {
    setEditing(null)
    setNote(text)
  }

  return (
    <div className="panel">
      <div className="section-head">
        <div>
          <h2 style={{ fontSize: 17 }}>Countries you may contact</h2>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            A country not listed here is blocked, and so is a prospect whose country is unknown. Changing a rule doesn’t touch leads already made.
          </p>
        </div>
        {canManage && !editing && (
          <button type="button" className="btn secondary" onClick={() => { setNote(null); setEditing('new') }}>Review another country</button>
        )}
      </div>
      <ErrorBanner error={error} onRetry={reload} message={prospectErrorMessage(error)} />
      {note && <p className="muted small" role="status">{note}</p>}
      {editing === 'new' && <RuleForm orgId={orgId} onDone={done} onCancel={() => setEditing(null)} />}
      {loading ? (
        <PanelSkeleton lines={3} />
      ) : (
        <div style={{ overflowX: 'auto', marginTop: 12 }}>
          <table>
            <thead>
              <tr>
                <th>Country</th>
                <th>What is allowed</th>
                <th>Note</th>
                <th>Set by</th>
                {canManage && <th><span className="sr-only">Change</span></th>}
              </tr>
            </thead>
            <tbody>
              {rules.length === 0 ? (
                <tr><td colSpan={canManage ? 5 : 4} className="center-note">No countries are cleared yet: everyone is blocked.</td></tr>
              ) : (
                rules.map((r) => (
                  <tr key={r.country}>
                    <td style={{ fontWeight: 600 }}>{countryName(r.country)}</td>
                    <td>
                      {RULE_LABELS[r.rule]}
                      <div className="muted small">{RULE_HINTS[r.rule]}</div>
                    </td>
                    <td>{r.note || <span className="muted">—</span>}</td>
                    <td className="small">
                      {r.origin === 'reviewed' ? (
                        <>
                          {personName(r.reviewed_by) || 'Someone'}
                          <div className="muted">{formatDateTime(utcDate(r.reviewed_at))}</div>
                        </>
                      ) : (
                        <span className="muted">Starting rule, not reviewed yet</span>
                      )}
                    </td>
                    {canManage && (
                      <td>
                        <button type="button" className="btn secondary small-btn" aria-label={`Change the rule for ${countryName(r.country)}`} onClick={() => { setNote(null); setEditing(r) }}>
                          Change
                        </button>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}
      {editing && editing !== 'new' && <RuleForm key={editing.country} orgId={orgId} initial={editing} onDone={done} onCancel={() => setEditing(null)} />}
    </div>
  )
}

// ---------------------------------------------------------------- do not contact

function DoNotContact({ orgId, canWrite, canManage }) {
  const { data, error, loading, reload } = useQuery(['prospect-dnc', orgId], ({ signal }) => prospectsApi.doNotContact(orgId, { signal }), {
    enabled: Boolean(orgId),
  })
  const [text, setText] = useState('')
  const [form, setForm] = useState({ email: '', phone: '', domain: '', reason: '' })
  const [adding, setAdding] = useState(false)
  const [addError, setAddError] = useState(null)
  const [note, setNote] = useState(null)
  const [removing, setRemoving] = useState(null)
  const [removeBusy, setRemoveBusy] = useState(false)
  const [removeError, setRemoveError] = useState(null)
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  const entries = filterDoNotContact(data ?? [], text)
  const { rows, pagerProps } = usePageSlice(entries, 25)
  const body = doNotContactBody(form)
  const hasValue = Boolean(body.email || body.phone || body.domain)

  async function add(e) {
    e.preventDefault()
    if (adding || !hasValue) return
    setAdding(true)
    setAddError(null)
    setNote(null)
    try {
      const made = await prospectsApi.addDoNotContact(orgId, body)
      setNote(`${made.length} ${made.length === 1 ? 'entry' : 'entries'} on the list.`)
      setForm({ email: '', phone: '', domain: '', reason: '' })
      invalidate(['prospect-dnc', orgId])
      // The prospects they match now say so.
      invalidate(['prospects', orgId])
      invalidate(['prospect', orgId])
    } catch (err) {
      setAddError(err)
    } finally {
      setAdding(false)
    }
  }

  async function remove() {
    if (removeBusy || !removing) return
    setRemoveBusy(true)
    setRemoveError(null)
    try {
      await prospectsApi.removeDoNotContact(orgId, removing.id)
      setRemoving(null)
      invalidate(['prospect-dnc', orgId])
      invalidate(['prospects', orgId])
      invalidate(['prospect', orgId])
    } catch (err) {
      setRemoveError(err)
    } finally {
      setRemoveBusy(false)
    }
  }

  return (
    <div className="panel">
      <div className="section-head">
        <div>
          <h2 style={{ fontSize: 17 }}>Do not contact</h2>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            People who asked not to be contacted. An email, a phone number or a website on this list is blocked from every source.
          </p>
        </div>
      </div>
      {canWrite && (
        <form onSubmit={add} aria-label="Add to the do-not-contact list">
          <div className="grid-2">
            <div className="field">
              <label htmlFor="dnc-email">Email</label>
              <input id="dnc-email" type="email" maxLength={255} value={form.email} onChange={(e) => set('email', e.target.value)} />
            </div>
            <div className="field">
              <label htmlFor="dnc-phone">Phone</label>
              <input id="dnc-phone" inputMode="tel" maxLength={50} value={form.phone} onChange={(e) => set('phone', e.target.value)} placeholder="+91 98765 43210" />
            </div>
            <div className="field">
              <label htmlFor="dnc-domain">Website</label>
              <input id="dnc-domain" maxLength={255} value={form.domain} onChange={(e) => set('domain', e.target.value)} placeholder="acme.com" />
              <div className="muted small">Everyone at this website is blocked. A free mail address such as gmail.com can’t be listed: list the person’s email instead.</div>
            </div>
            <div className="field">
              <label htmlFor="dnc-reason">Reason</label>
              <input id="dnc-reason" maxLength={512} value={form.reason} onChange={(e) => set('reason', e.target.value)} />
            </div>
          </div>
          <ErrorBanner error={addError} message={prospectErrorMessage(addError)} />
          <div className="row-actions">
            <button className="btn" type="submit" disabled={adding || !hasValue} aria-busy={adding}>Add to the list</button>
            {!hasValue && <span className="muted small">Give an email, a phone number or a website.</span>}
          </div>
        </form>
      )}
      {note && <p className="muted small" role="status">{note}</p>}

      <div className="toolbar" style={{ marginTop: 16 }}>
        <SearchBox value={text} immediate placeholder="Search the list" onChange={setText} />
      </div>
      <ErrorBanner error={error} onRetry={reload} message={prospectErrorMessage(error)} />
      <div style={{ overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>Kind</th>
              <th>Value</th>
              <th>Reason</th>
              <th>Added</th>
              {canManage && <th><span className="sr-only">Remove</span></th>}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr><td colSpan={canManage ? 5 : 4} className="center-note">Loading…</td></tr>
            ) : rows.length === 0 ? (
              <tr><td colSpan={canManage ? 5 : 4} className="center-note">{text ? `Nothing on the list matches “${text}”.` : 'Nobody is on the list yet.'}</td></tr>
            ) : (
              rows.map((e) => (
                <tr key={e.id}>
                  <td>{DNC_KIND_LABELS[e.kind] || e.kind}</td>
                  <td>{e.value}</td>
                  <td>{e.reason || <span className="muted">—</span>}</td>
                  <td className="muted small">{formatDateTime(utcDate(e.created_at))}</td>
                  {canManage && (
                    <td>
                      <button type="button" className="btn secondary small-btn" aria-label={`Remove ${e.value} from the list`} onClick={() => { setRemoveError(null); setRemoving(e) }}>
                        Remove
                      </button>
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <Pager {...pagerProps} />
      {!canManage && <p className="muted small">Only a prospecting manager can take someone off the list.</p>}
      {removing && (
        <Dialog title="Remove from the list" onClose={() => !removeBusy && setRemoving(null)}>
          <p style={{ marginTop: 0 }}>
            Take <strong>{removing.value}</strong> off the do-not-contact list? They can be contacted again.
          </p>
          <ErrorBanner error={removeError} message={prospectErrorMessage(removeError)} />
          <div className="row-actions">
            <button type="button" className="btn danger" disabled={removeBusy} aria-busy={removeBusy} onClick={remove}>Remove</button>
            <button type="button" className="btn secondary" disabled={removeBusy} onClick={() => setRemoving(null)}>Cancel</button>
          </div>
        </Dialog>
      )}
    </div>
  )
}

// ---------------------------------------------------------------- the page

// The sources need the country rules, to warn about a blocked country before it is saved.
function SourcesWithRules({ canManage, orgId }) {
  const { data } = useQuery(['prospect-rules', orgId], ({ signal }) => prospectsApi.countryRules(orgId, { signal }), { enabled: Boolean(orgId) })
  return <SourceSettings canManage={canManage} rules={data ? data.rules ?? [] : null} />
}

export default function ProspectingSettings() {
  const { user: me } = useAuth()
  const { orgId } = useActiveOrg()
  const caps = prospectCaps(me)
  const { personName } = useLeadPeople(orgId)

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Prospecting setup</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            The company’s own keys, where new prospects come from, which countries you may contact and how, the people never to contact, and what this month’s Apollo credits are doing.
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher />
          <Link className="btn secondary" to="/prospects">← Back to prospects</Link>
        </div>
      </div>
      {/* Every section is keyed by company: switching company drops what was typed, every answer and every open dialog of the other one. */}
      <Fragment key={orgId}>
        <ApiKeys canManage={caps.manage} personName={personName} />
        <Credits orgId={orgId} canManage={caps.manage} personName={personName} />
        <SourcesWithRules canManage={caps.manage} orgId={orgId} />
        <CountryRules orgId={orgId} canManage={caps.manage} personName={personName} />
        <DoNotContact orgId={orgId} canWrite={caps.write} canManage={caps.manage} />
      </Fragment>
    </div>
  )
}
