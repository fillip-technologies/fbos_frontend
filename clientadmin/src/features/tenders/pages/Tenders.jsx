import { useState } from 'react'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { tendersApi } from '@/features/tenders/api.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDate, formatDateTime } from '@/shared/utils/format.js'
import { usePageSlice } from '@/shared/api/usePaging.js'
import Pager from '@/shared/components/Pager.jsx'

const STATUS_OPTS = ['draft', 'evaluating', 'preparing', 'submitted', 'shortlisted', 'won', 'lost', 'no_bid', 'cancelled']
const EMD_MODES = ['dd', 'bg', 'online', 'exemption', 'none']
const EMD_STATUSES = ['not_required', 'pending', 'paid', 'refund_due', 'refunded', 'forfeited']

const fmtMoney = (v, ccy = 'INR') => {
  if (v === null || v === undefined) return '—'
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency: ccy, maximumFractionDigits: 0 }).format(v)
  } catch {
    return `${ccy} ${v}`
  }
}

export default function Tenders() {
  const { user } = useAuth()
  const { orgId } = useActiveOrg()
  const canWrite = hasAccess(user, ACCESS.manageTenders)

  const [statusFilter, setStatusFilter] = useState('')
  const [search, setSearch] = useState('')
  const [creating, setCreating] = useState(false)
  const [selectedId, setSelectedId] = useState(null)
  const [error, setError] = useState(null)

  const summary = useQuery(['tender-summary', orgId], (o) => tendersApi.summary(orgId, o), { enabled: Boolean(orgId) })
  const list = useQuery(
    ['tenders', orgId, statusFilter, search],
    (o) => tendersApi.list(orgId, { status: statusFilter || undefined, q: search.trim() || undefined }, o),
    { enabled: Boolean(orgId) },
  )
  const detail = useQuery(
    ['tender-detail', orgId, selectedId],
    (o) => tendersApi.get(orgId, selectedId, o),
    { enabled: Boolean(orgId && selectedId) },
  )

  const refresh = () => {
    invalidate(['tenders', orgId])
    invalidate(['tender-summary', orgId])
    if (selectedId) invalidate(['tender-detail', orgId, selectedId])
  }

  const s = summary.data
  const rows = list.data?.data ?? []
  const paged = usePageSlice(rows)

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Tenders & bids</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Government and enterprise tenders: bid/no-bid evaluation, EMD tracking, document packs and outcomes.
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher />
          {canWrite && <button type="button" className="btn" onClick={() => setCreating(true)}>+ New tender</button>}
        </div>
      </div>

      {s && (
        <div className="stat-row" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 16 }}>
          <Stat label="Total" value={s.total} />
          <Stat label="Preparing" value={s.preparing} />
          <Stat label="Submitted" value={s.submitted_or_shortlisted} />
          <Stat label="Won" value={s.won} sub={s.win_rate_pct !== null ? `${s.win_rate_pct.toFixed(1)}% win rate` : undefined} />
          <Stat label="Awarded value" value={fmtMoney(s.total_awarded_value)} />
          <Stat label="Held EMD" value={fmtMoney(s.emd_held_amount)} />
        </div>
      )}

      <div className="toolbar" style={{ display: 'flex', gap: 12, flexWrap: 'wrap', marginBottom: 12 }}>
        <input type="search" placeholder="Search tender no, ref, title or authority" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} aria-label="Filter status">
          <option value="">All statuses</option>
          {STATUS_OPTS.map((st) => <option key={st} value={st}>{st.replace('_', ' ')}</option>)}
        </select>
      </div>

      <ErrorBanner error={error || summary.error || list.error || detail.error} onRetry={list.reload} />

      <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
        <table>
          <thead>
            <tr>
              <th>Tender</th>
              <th>Authority</th>
              <th>Estimated</th>
              <th>EMD</th>
              <th>Deadline</th>
              <th>Status</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {list.loading ? (
              <TableSkeleton cols={7} rows={4} />
            ) : rows.length === 0 ? (
              <tr><td colSpan={7} className="center-note">No tenders found.</td></tr>
            ) : (
              paged.rows.map((t) => (
                <tr key={t.id}>
                  <td>
                    <div style={{ fontWeight: 600 }}>{t.title}</div>
                    <div className="muted small mono">{t.tender_no} · {t.reference_no}</div>
                  </td>
                  <td>{t.authority_name}</td>
                  <td>{fmtMoney(t.estimated_value, t.currency)}</td>
                  <td className="small">
                    {fmtMoney(t.emd_amount, t.currency)}
                    <div className="muted">{t.emd_status.replace('_', ' ')}</div>
                  </td>
                  <td className="small muted">{t.submission_deadline ? formatDateTime(t.submission_deadline) : '—'}</td>
                  <td><StatusBadge status={t.status === 'won' ? 'done' : t.status === 'lost' || t.status === 'no_bid' ? 'failed' : t.status} label={t.status.replace('_', ' ')} /></td>
                  <td>
                    <button type="button" className="btn secondary small-btn" onClick={() => setSelectedId(t.id === selectedId ? null : t.id)}>
                      {selectedId === t.id ? 'Close' : 'Manage'}
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <Pager {...paged.pagerProps} />

      {selectedId && detail.data && (
        <TenderPanel
          orgId={orgId}
          tender={detail.data}
          canWrite={canWrite}
          onClose={() => setSelectedId(null)}
          onChanged={refresh}
          onError={setError}
        />
      )}

      {creating && (
        <CreateTenderDialog
          orgId={orgId}
          onClose={() => setCreating(false)}
          onSaved={(created) => {
            setCreating(false)
            setSelectedId(created.id)
            refresh()
          }}
        />
      )}
    </div>
  )
}

function Stat({ label, value, sub }) {
  return (
    <div className="panel" style={{ minWidth: 130 }}>
      <div className="stat-label">{label}</div>
      <div className="stat-value">{value}</div>
      {sub && <div className="stat-sub">{sub}</div>}
    </div>
  )
}

function TenderPanel({ orgId, tender, canWrite, onClose, onChanged, onError }) {
  const [busy, setBusy] = useState(false)
  const [decisionNotes, setDecisionNotes] = useState('')
  const [emdStatus, setEmdStatus] = useState(tender.emd_status)
  const [emdMode, setEmdMode] = useState(tender.emd_mode || 'online')
  const [emdRef, setEmdRef] = useState(tender.emd_reference || '')
  const [docTitle, setDocTitle] = useState('')
  const [docSection, setDocSection] = useState('technical')
  const [finBid, setFinBid] = useState(tender.financial_bid_amount ?? '')
  const [outcomeStatus, setOutcomeStatus] = useState('won')
  const [awardedVal, setAwardedVal] = useState(tender.estimated_value ?? '')

  async function act(fn) {
    setBusy(true)
    onError(null)
    try {
      await fn()
      onChanged()
    } catch (err) {
      onError(err)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="panel" style={{ marginTop: 16 }}>
      <div className="page-head" style={{ marginBottom: 12 }}>
        <div>
          <h2 style={{ margin: 0 }}>{tender.title}</h2>
          <p className="muted small" style={{ margin: '2px 0 0' }}>
            {tender.tender_no} · Ref {tender.reference_no} · Decision: <strong>{tender.bid_decision}</strong> · Publish: {formatDate(tender.publish_date)}
          </p>
        </div>
        <button type="button" className="btn secondary small-btn" onClick={onClose}>Close</button>
      </div>

      {canWrite && ['draft', 'evaluating'].includes(tender.status) && (
        <div style={{ marginBottom: 16 }}>
          <h3 style={{ fontSize: 14, margin: '0 0 8px' }}>Bid / no-bid decision</h3>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input placeholder="Decision rationale (optional)" value={decisionNotes} onChange={(e) => setDecisionNotes(e.target.value)} style={{ flex: 1, minWidth: 200 }} />
            <button type="button" className="btn" disabled={busy} onClick={() => act(() => tendersApi.decide(orgId, tender.id, { decision: 'go', notes: decisionNotes || null }))}>Approve bid (Go)</button>
            <button type="button" className="btn secondary" disabled={busy} onClick={() => act(() => tendersApi.decide(orgId, tender.id, { decision: 'no_go', notes: decisionNotes || null }))}>Mark No-bid</button>
          </div>
        </div>
      )}

      {canWrite && (
        <div style={{ marginBottom: 16 }}>
          <h3 style={{ fontSize: 14, margin: '0 0 8px' }}>EMD tracking</h3>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
            <select value={emdMode} onChange={(e) => setEmdMode(e.target.value)} aria-label="EMD mode">
              {EMD_MODES.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
            <select value={emdStatus} onChange={(e) => setEmdStatus(e.target.value)} aria-label="EMD status">
              {EMD_STATUSES.map((st) => <option key={st} value={st}>{st.replace('_', ' ')}</option>)}
            </select>
            <input placeholder="EMD reference" value={emdRef} onChange={(e) => setEmdRef(e.target.value)} />
            <button type="button" className="btn secondary" disabled={busy} onClick={() => act(() => tendersApi.updateEmd(orgId, tender.id, { emd_mode: emdMode, emd_status: emdStatus, emd_reference: emdRef || null }))}>
              Update EMD
            </button>
          </div>
        </div>
      )}

      <div style={{ marginBottom: 16 }}>
        <h3 style={{ fontSize: 14, margin: '0 0 8px' }}>Document pack ({tender.documents.length})</h3>
        {tender.documents.length === 0 ? (
          <p className="muted small">No submission documents listed yet.</p>
        ) : (
          <ul style={{ margin: '0 0 8px', paddingLeft: 18 }}>
            {tender.documents.map((d) => (
              <li key={d.id} className="small" style={{ marginBottom: 4 }}>
                <span className="mono">[{d.section}]</span> {d.title} — <strong>{d.submitted ? 'Submitted' : 'Pending'}</strong>
                {canWrite && (
                  <>
                    {' · '}
                    <button type="button" className="link-btn" disabled={busy} onClick={() => act(() => tendersApi.updateDocument(orgId, tender.id, d.id, { submitted: !d.submitted }))}>
                      {d.submitted ? 'Mark pending' : 'Mark submitted'}
                    </button>
                    {' · '}
                    <button type="button" className="link-btn" disabled={busy} onClick={() => act(() => tendersApi.removeDocument(orgId, tender.id, d.id))}>Remove</button>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
        {canWrite && (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input placeholder="Document title" value={docTitle} onChange={(e) => setDocTitle(e.target.value)} />
            <select value={docSection} onChange={(e) => setDocSection(e.target.value)}>
              {['eligibility', 'technical', 'financial', 'emd', 'other'].map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <button
              type="button"
              className="btn secondary small-btn"
              disabled={busy || !docTitle.trim()}
              onClick={() => act(async () => {
                await tendersApi.addDocument(orgId, tender.id, { title: docTitle.trim(), section: docSection })
                setDocTitle('')
              })}
            >
              + Add document item
            </button>
          </div>
        )}
      </div>

      {canWrite && tender.status === 'preparing' && (
        <div style={{ marginBottom: 16 }}>
          <h3 style={{ fontSize: 14, margin: '0 0 8px' }}>Submit bid</h3>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <input type="number" min="0" step="0.01" placeholder="Financial bid amount" value={finBid} onChange={(e) => setFinBid(e.target.value)} />
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => act(() => tendersApi.submit(orgId, tender.id, { financial_bid_amount: finBid === '' ? null : Number(finBid) }))}
            >
              Submit bid
            </button>
          </div>
        </div>
      )}

      {canWrite && ['submitted', 'shortlisted'].includes(tender.status) && (
        <div>
          <h3 style={{ fontSize: 14, margin: '0 0 8px' }}>Record outcome</h3>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <select value={outcomeStatus} onChange={(e) => setOutcomeStatus(e.target.value)}>
              {['shortlisted', 'won', 'lost', 'cancelled'].map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            {outcomeStatus === 'won' && (
              <input type="number" min="0" step="0.01" placeholder="Awarded value" value={awardedVal} onChange={(e) => setAwardedVal(e.target.value)} />
            )}
            <button
              type="button"
              className="btn"
              disabled={busy}
              onClick={() => act(() => tendersApi.outcome(orgId, tender.id, {
                status: outcomeStatus,
                awarded_value: outcomeStatus === 'won' && awardedVal !== '' ? Number(awardedVal) : null,
              }))}
            >
              Save outcome
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

function CreateTenderDialog({ orgId, onClose, onSaved }) {
  const [title, setTitle] = useState('')
  const [referenceNo, setReferenceNo] = useState('')
  const [authority, setAuthority] = useState('')
  const [estimated, setEstimated] = useState('')
  const [emdAmount, setEmdAmount] = useState('0')
  const [deadline, setDeadline] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const created = await tendersApi.create(orgId, {
        title: title.trim(),
        reference_no: referenceNo.trim(),
        authority_name: authority.trim(),
        estimated_value: estimated === '' ? 0 : Number(estimated),
        emd_amount: Number(emdAmount || 0),
        submission_deadline: deadline ? `${deadline}:00Z` : null,
      })
      onSaved(created)
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <Dialog title="New tender" onClose={onClose}>
      <form onSubmit={submit}>
        <ErrorBanner error={error} />
        <div className="field"><label htmlFor="t-ref">Reference number</label><input id="t-ref" required value={referenceNo} onChange={(e) => setReferenceNo(e.target.value)} /></div>
        <div className="field"><label htmlFor="t-title">Title</label><input id="t-title" required value={title} onChange={(e) => setTitle(e.target.value)} /></div>
        <div className="field"><label htmlFor="t-auth">Issuing authority</label><input id="t-auth" required value={authority} onChange={(e) => setAuthority(e.target.value)} /></div>
        <div className="field"><label htmlFor="t-val">Estimated value</label><input id="t-val" type="number" min="0" step="0.01" value={estimated} onChange={(e) => setEstimated(e.target.value)} /></div>
        <div className="field"><label htmlFor="t-emd">EMD amount</label><input id="t-emd" type="number" min="0" step="0.01" value={emdAmount} onChange={(e) => setEmdAmount(e.target.value)} /></div>
        <div className="field"><label htmlFor="t-dead">Submission deadline (optional)</label><input id="t-dead" type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} /></div>
        <div className="row-actions">
          <button type="button" className="btn secondary" onClick={onClose}>Cancel</button>
          <button className="btn" disabled={saving}>{saving ? 'Creating…' : 'Create tender'}</button>
        </div>
      </form>
    </Dialog>
  )
}
