import { useEffect, useRef, useState } from 'react'
import '@/features/tenders/tenders.css'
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

function deadlineBadge(iso) {
  if (!iso) return null
  const ms = Date.parse(iso)
  if (!Number.isFinite(ms)) return null
  const days = Math.ceil((ms - Date.now()) / 86_400_000)
  if (days < 0) return { cls: 'late', text: `${Math.abs(days)}d overdue` }
  if (days === 0) return { cls: 'soon', text: 'Due today' }
  if (days <= 5) return { cls: 'soon', text: `${days}d left` }
  return { cls: 'ok', text: `${days}d left` }
}

const STAGE_STEPS = [
  { key: 'intake', label: 'Intake' },
  { key: 'decision', label: 'Go / No-Bid' },
  { key: 'prep', label: 'Prep & EMD' },
  { key: 'submitted', label: 'Submitted' },
  { key: 'outcome', label: 'Outcome' },
]

function stepState(status, stepKey) {
  if (status === 'cancelled' || status === 'no_bid' || status === 'lost') {
    if (stepKey === 'intake') return 'done'
    if (status === 'no_bid' && stepKey === 'decision') return 'closed'
    if (status === 'lost' && (stepKey === 'decision' || stepKey === 'prep' || stepKey === 'submitted')) return 'done'
    if (stepKey === 'outcome') return 'closed'
    return ''
  }
  const rank = { draft: 0, evaluating: 1, preparing: 2, submitted: 3, shortlisted: 4, won: 5 }
  const idx = { intake: 0, decision: 1, prep: 2, submitted: 3, outcome: 4 }[stepKey]
  const cur = rank[status] ?? 0
  if (status === 'won') return 'done'
  if (idx < cur) return 'done'
  if (idx === cur) return 'active'
  return ''
}

const KPI_ICONS = {
  total: { tone: '#2563eb', path: 'M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2M9 5a2 2 0 0 0 2 2h2a2 2 0 0 0 2-2M9 5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2' },
  prep: { tone: '#0ea5e9', path: 'M12 20h9M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5Z' },
  submitted: { tone: '#7c3aed', path: 'M22 2 11 13M22 2l-7 20-4-9-9-4 20-7Z' },
  won: { tone: '#16a34a', path: 'M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4Z' },
  awarded: { tone: '#0d9488', path: 'M12 1v22M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6' },
  emd: { tone: '#f59e0b', path: 'M3 7h18v12H3zM3 11h18M7 15h3' },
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
  const otherTotal = s ? Math.max(0, s.total - s.preparing - s.submitted_or_shortlisted - s.won) : 0

  return (
    <div className="tnd">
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
        <>
          <div className="tnd-stats">
            <Stat icon="total" label="Total" value={s.total} />
            <Stat icon="prep" label="Preparing" value={s.preparing} />
            <Stat icon="submitted" label="Submitted" value={s.submitted_or_shortlisted} />
            <Stat icon="won" label="Won" value={s.won} sub={s.win_rate_pct !== null ? `${s.win_rate_pct.toFixed(1)}% win rate` : undefined} />
            <Stat icon="awarded" label="Awarded value" value={fmtMoney(s.total_awarded_value)} />
            <Stat icon="emd" label="Held EMD" value={fmtMoney(s.emd_held_amount)} />
          </div>

          {s.total > 0 && (
            <section className="tnd-pipeline" aria-label="Tender pipeline distribution">
              <div className="tnd-pipeline-head">
                <h2>Tender pipeline breakdown</h2>
                <div className="tnd-pipeline-legend">
                  <span><i style={{ background: '#0ea5e9' }} />Preparing ({s.preparing})</span>
                  <span><i style={{ background: '#7c3aed' }} />Submitted / Shortlisted ({s.submitted_or_shortlisted})</span>
                  <span><i style={{ background: '#16a34a' }} />Won ({s.won})</span>
                  {otherTotal > 0 && <span><i style={{ background: '#94a3b8' }} />Draft / Closed ({otherTotal})</span>}
                </div>
              </div>
              <div className="tnd-pipeline-track" role="img" aria-label={`Preparing ${s.preparing}, Submitted ${s.submitted_or_shortlisted}, Won ${s.won}, Other ${otherTotal}`}>
                {s.preparing > 0 && <span className="tnd-pipeline-seg" style={{ width: `${(s.preparing / s.total) * 100}%`, background: '#0ea5e9' }} />}
                {s.submitted_or_shortlisted > 0 && <span className="tnd-pipeline-seg" style={{ width: `${(s.submitted_or_shortlisted / s.total) * 100}%`, background: '#7c3aed' }} />}
                {s.won > 0 && <span className="tnd-pipeline-seg" style={{ width: `${(s.won / s.total) * 100}%`, background: '#16a34a' }} />}
                {otherTotal > 0 && <span className="tnd-pipeline-seg" style={{ width: `${(otherTotal / s.total) * 100}%`, background: '#94a3b8' }} />}
              </div>
            </section>
          )}
        </>
      )}

      <div className="tnd-controls">
        <div className="toolbar tnd-toolbar">
          <input type="search" placeholder="Search tender no, ref, title or authority" value={search} onChange={(e) => setSearch(e.target.value)} />
        </div>
        <div className="tnd-pills" role="group" aria-label="Filter status">
          <button type="button" className={`tnd-pill${statusFilter === '' ? ' active' : ''}`} onClick={() => setStatusFilter('')}>
            All statuses
          </button>
          {STATUS_OPTS.map((st) => (
            <button
              key={st}
              type="button"
              className={`tnd-pill${statusFilter === st ? ' active' : ''}`}
              onClick={() => setStatusFilter(statusFilter === st ? '' : st)}
            >
              {st.replace('_', ' ')}
            </button>
          ))}
        </div>
      </div>

      <ErrorBanner error={error || summary.error || list.error || detail.error} onRetry={list.reload} />

      <div className="panel tnd-table-card">
        <div className="tnd-table-scroll">
          <table className="tnd-table">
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
                paged.rows.map((t) => {
                  const dl = deadlineBadge(t.submission_deadline)
                  const active = t.id === selectedId
                  return (
                    <tr
                      key={t.id}
                      className={`tnd-row${active ? ' is-selected' : ''}`}
                      onClick={() => setSelectedId(active ? null : t.id)}
                    >
                      <td>
                        <div className="tnd-title">{t.title}</div>
                        <div className="tnd-ref">{t.tender_no} · {t.reference_no}</div>
                      </td>
                      <td>{t.authority_name}</td>
                      <td className="mono">{fmtMoney(t.estimated_value, t.currency)}</td>
                      <td className="small">
                        <div className="mono">{fmtMoney(t.emd_amount, t.currency)}</div>
                        <StatusBadge status={t.emd_status} label={t.emd_status.replace('_', ' ')} />
                      </td>
                      <td className="small muted">
                        <div>{t.submission_deadline ? formatDateTime(t.submission_deadline) : '—'}</div>
                        {dl && !['won', 'lost', 'no_bid', 'cancelled'].includes(t.status) && (
                          <span className={`tnd-deadline-badge ${dl.cls}`}>{dl.text}</span>
                        )}
                      </td>
                      <td><StatusBadge status={t.status === 'won' ? 'done' : t.status === 'lost' || t.status === 'no_bid' ? 'failed' : t.status} label={t.status.replace('_', ' ')} /></td>
                      <td>
                        <button
                          type="button"
                          className="btn secondary small-btn"
                          onClick={(e) => {
                            e.stopPropagation()
                            setSelectedId(active ? null : t.id)
                          }}
                        >
                          {active ? 'Close' : 'Manage'}
                        </button>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
      <Pager {...paged.pagerProps} />

      {selectedId && detail.loading && !detail.data && (
        <div className="tnd-drawer-wrap" role="dialog" aria-modal="true" aria-label="Loading tender">
          <button type="button" className="tnd-drawer-shade" aria-label="Close workspace" onClick={() => setSelectedId(null)} />
          <aside className="tnd-drawer">
            <div className="tnd-drawer-head">
              <h2>Loading tender…</h2>
              <button type="button" className="btn secondary small-btn" onClick={() => setSelectedId(null)}>Close</button>
            </div>
            <div className="tnd-drawer-body">
              <TableSkeleton cols={3} rows={4} />
            </div>
          </aside>
        </div>
      )}

      {selectedId && detail.data && (
        <TenderDrawer
          key={detail.data.id}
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

function Stat({ icon, label, value, sub }) {
  const cfg = KPI_ICONS[icon]
  return (
    <div className="tnd-stat">
      <span className="tnd-stat-icon" style={{ '--tone': cfg.tone }} aria-hidden="true">
        <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d={cfg.path} />
        </svg>
      </span>
      <div className="tnd-stat-body">
        <div className="stat-label">{label}</div>
        <div className="stat-value">{value}</div>
        {sub && <div className="stat-sub">{sub}</div>}
      </div>
    </div>
  )
}

const DRAWER_WIDTH_KEY = 'fbos_tnd_drawer_w'
const clamp = (n, lo, hi) => Math.max(lo, Math.min(hi, n))

function savedDrawerWidth() {
  try {
    const raw = Number(localStorage.getItem(DRAWER_WIDTH_KEY))
    return Number.isFinite(raw) && raw >= 460 ? clamp(raw, 460, 1120) : 680
  } catch {
    return 680
  }
}

function TenderDrawer({ orgId, tender, canWrite, onClose, onChanged, onError }) {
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
  const [drawerWidth, setDrawerWidth] = useState(savedDrawerWidth)
  const [offset, setOffset] = useState({ x: 0, y: 0 })
  const [dragMode, setDragMode] = useState(null) // 'move' | 'resize' | null
  const dragRef = useRef(null)
  const widthRef = useRef(drawerWidth)

  useEffect(() => {
    widthRef.current = drawerWidth
  }, [drawerWidth])

  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  useEffect(() => {
    if (!dragMode) return undefined
    const onMove = (e) => {
      const d = dragRef.current
      if (!d) return
      if (d.mode === 'move') {
        const minX = -Math.max(0, window.innerWidth - widthRef.current - 24)
        const maxY = Math.max(0, window.innerHeight - 140)
        setOffset({
          x: clamp(d.startXPos + (e.clientX - d.startX), minX, 12),
          y: clamp(d.startYPos + (e.clientY - d.startY), -12, maxY),
        })
      } else if (d.mode === 'resize') {
        const nextW = clamp(d.startW + (d.startX - e.clientX), 460, Math.min(1120, window.innerWidth - 32))
        setDrawerWidth(nextW)
      }
    }
    const onUp = () => {
      if (dragRef.current?.mode === 'resize') {
        try {
          localStorage.setItem(DRAWER_WIDTH_KEY, String(Math.round(widthRef.current)))
        } catch {
          // Storage blocked; keep width for this session only.
        }
      }
      dragRef.current = null
      setDragMode(null)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
    window.addEventListener('pointercancel', onUp)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
      window.removeEventListener('pointercancel', onUp)
    }
  }, [dragMode])

  const startMove = (e) => {
    if (e.button !== 0 || window.innerWidth <= 720) return
    if (e.target.closest('button, a, input, select')) return
    e.preventDefault()
    dragRef.current = { mode: 'move', startX: e.clientX, startY: e.clientY, startXPos: offset.x, startYPos: offset.y }
    setDragMode('move')
  }

  const startResize = (e) => {
    if (e.button !== 0 || window.innerWidth <= 720) return
    e.preventDefault()
    e.stopPropagation()
    dragRef.current = { mode: 'resize', startX: e.clientX, startW: drawerWidth }
    setDragMode('resize')
  }

  const resetPosition = (e) => {
    if (e.target.closest('button, a, input, select')) return
    setOffset({ x: 0, y: 0 })
  }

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

  const docs = tender.documents ?? []
  const docsSubmitted = docs.filter((d) => d.submitted).length
  const docsPct = docs.length > 0 ? Math.round((docsSubmitted / docs.length) * 100) : 0

  return (
    <div className="tnd-drawer-wrap" role="dialog" aria-modal="true" aria-label={tender.title}>
      <button type="button" className="tnd-drawer-shade" aria-label="Close workspace" onClick={onClose} />
      <aside
        className={`tnd-drawer${dragMode ? ` is-${dragMode}` : ''}`}
        style={{
          '--tnd-drawer-w': `${drawerWidth}px`,
          transform: offset.x || offset.y ? `translate3d(${offset.x}px, ${offset.y}px, 0)` : undefined,
        }}
      >
        <div
          className="tnd-drawer-resizer"
          role="separator"
          aria-orientation="vertical"
          aria-label="Drag to resize drawer width"
          title="Drag edge to resize width"
          onPointerDown={startResize}
        />
        <header
          className="tnd-drawer-head"
          title="Drag header to move · Double-click to reset position"
          onPointerDown={startMove}
          onDoubleClick={resetPosition}
        >
          <div className="tnd-drawer-head-main">
            <span className="tnd-drawer-grip" aria-hidden="true">
              <svg width="14" height="14" viewBox="0 0 16 16" fill="currentColor">
                <circle cx="5" cy="4" r="1.2" /><circle cx="11" cy="4" r="1.2" />
                <circle cx="5" cy="8" r="1.2" /><circle cx="11" cy="8" r="1.2" />
                <circle cx="5" cy="12" r="1.2" /><circle cx="11" cy="12" r="1.2" />
              </svg>
            </span>
            <div>
              <div className="tnd-drawer-meta">
                <StatusBadge status={tender.status === 'won' ? 'done' : tender.status === 'lost' || tender.status === 'no_bid' ? 'failed' : tender.status} label={tender.status.replace('_', ' ')} />
                <span className="mono">{tender.tender_no} · Ref {tender.reference_no}</span>
                <span>Publish: {formatDate(tender.publish_date)}</span>
              </div>
              <h2>{tender.title}</h2>
              <p className="muted small" style={{ margin: 0 }}>
                {tender.authority_name} · Decision: <strong>{tender.bid_decision}</strong>
              </p>
            </div>
          </div>
          <button type="button" className="btn secondary small-btn" onClick={onClose} aria-label="Close">Close</button>
        </header>

        <div className="tnd-drawer-body">
          <div className="tnd-stepper" aria-label="Tender workflow stages">
            {STAGE_STEPS.map((st, idx) => {
              const cls = stepState(tender.status, st.key)
              return (
                <div key={st.key} className={`tnd-step${cls ? ` ${cls}` : ''}`}>
                  <span className="tnd-step-dot"><i aria-hidden="true" />{idx + 1}. {st.label}</span>
                </div>
              )
            })}
          </div>

          <div className="tnd-snap">
            <div className="tnd-snap-box">
              <span>Estimated value</span>
              <strong>{fmtMoney(tender.estimated_value, tender.currency)}</strong>
            </div>
            <div className="tnd-snap-box">
              <span>Financial bid</span>
              <strong>{fmtMoney(tender.financial_bid_amount, tender.currency)}</strong>
            </div>
            <div className="tnd-snap-box">
              <span>EMD amount</span>
              <strong>{fmtMoney(tender.emd_amount, tender.currency)}</strong>
            </div>
            <div className="tnd-snap-box">
              <span>Document pack</span>
              <strong>{docsSubmitted} / {docs.length}</strong>
            </div>
          </div>

          {canWrite && ['draft', 'evaluating'].includes(tender.status) && (
            <section className="tnd-box accent">
              <div className="tnd-box-head">
                <h3>Bid / no-bid decision</h3>
                <StatusBadge status={tender.status} label={tender.status.replace('_', ' ')} />
              </div>
              <div className="tnd-form-row">
                <div className="tnd-field">
                  <label htmlFor="tnd-dec-notes">Decision rationale (optional)</label>
                  <input id="tnd-dec-notes" placeholder="Reason for bid or no-bid" value={decisionNotes} onChange={(e) => setDecisionNotes(e.target.value)} />
                </div>
                <button type="button" className="btn" disabled={busy} onClick={() => act(() => tendersApi.decide(orgId, tender.id, { decision: 'go', notes: decisionNotes || null }))}>Approve bid (Go)</button>
                <button type="button" className="btn secondary" disabled={busy} onClick={() => act(() => tendersApi.decide(orgId, tender.id, { decision: 'no_go', notes: decisionNotes || null }))}>Mark No-bid</button>
              </div>
            </section>
          )}

          {canWrite && (
            <section className="tnd-box">
              <div className="tnd-box-head">
                <h3>EMD tracking</h3>
                <StatusBadge status={emdStatus} label={emdStatus.replace('_', ' ')} />
              </div>
              <div className="tnd-grid-3" style={{ marginBottom: 12 }}>
                <div className="tnd-field">
                  <label htmlFor="tnd-emd-mode">Mode</label>
                  <select id="tnd-emd-mode" value={emdMode} onChange={(e) => setEmdMode(e.target.value)}>
                    {EMD_MODES.map((m) => <option key={m} value={m}>{m.toUpperCase()}</option>)}
                  </select>
                </div>
                <div className="tnd-field">
                  <label htmlFor="tnd-emd-status">Status</label>
                  <select id="tnd-emd-status" value={emdStatus} onChange={(e) => setEmdStatus(e.target.value)}>
                    {EMD_STATUSES.map((st) => <option key={st} value={st}>{st.replace('_', ' ')}</option>)}
                  </select>
                </div>
                <div className="tnd-field">
                  <label htmlFor="tnd-emd-ref">Reference</label>
                  <input id="tnd-emd-ref" placeholder="DD / BG / UTR ref" value={emdRef} onChange={(e) => setEmdRef(e.target.value)} />
                </div>
              </div>
              <button type="button" className="btn secondary small-btn" disabled={busy} onClick={() => act(() => tendersApi.updateEmd(orgId, tender.id, { emd_mode: emdMode, emd_status: emdStatus, emd_reference: emdRef || null }))}>
                Update EMD
              </button>
            </section>
          )}

          <section className="tnd-box">
            <div className="tnd-box-head">
              <h3>Document pack ({docs.length})</h3>
              <span className="muted small">{docsSubmitted} of {docs.length} submitted</span>
            </div>
            {docs.length > 0 && (
              <div className="tnd-doc-bar" aria-hidden="true">
                <span style={{ width: `${docsPct}%` }} />
              </div>
            )}
            {docs.length === 0 ? (
              <p className="muted small">No submission documents listed yet.</p>
            ) : (
              <ul className="tnd-doc-list">
                {docs.map((d) => (
                  <li key={d.id} className="tnd-doc-item">
                    <span className="tnd-doc-sec">{d.section}</span>
                    <span className="tnd-doc-title">{d.title}</span>
                    <StatusBadge status={d.submitted ? 'done' : 'pending'} label={d.submitted ? 'Submitted' : 'Pending'} />
                    {canWrite && (
                      <div className="tnd-doc-actions">
                        <button type="button" className="link-btn" disabled={busy} onClick={() => act(() => tendersApi.updateDocument(orgId, tender.id, d.id, { submitted: !d.submitted }))}>
                          {d.submitted ? 'Mark pending' : 'Mark submitted'}
                        </button>
                        <button type="button" className="link-btn danger" disabled={busy} onClick={() => act(() => tendersApi.removeDocument(orgId, tender.id, d.id))}>Remove</button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
            {canWrite && (
              <div className="tnd-form-row">
                <div className="tnd-field">
                  <label htmlFor="tnd-doc-title">Document title</label>
                  <input id="tnd-doc-title" placeholder="e.g. Audited balance sheet" value={docTitle} onChange={(e) => setDocTitle(e.target.value)} />
                </div>
                <div className="tnd-field" style={{ flex: '0 0 140px' }}>
                  <label htmlFor="tnd-doc-sec">Section</label>
                  <select id="tnd-doc-sec" value={docSection} onChange={(e) => setDocSection(e.target.value)}>
                    {['eligibility', 'technical', 'financial', 'emd', 'other'].map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                <button
                  type="button"
                  className="btn secondary"
                  disabled={busy || !docTitle.trim()}
                  onClick={() => act(async () => {
                    await tendersApi.addDocument(orgId, tender.id, { title: docTitle.trim(), section: docSection })
                    setDocTitle('')
                  })}
                >
                  + Add document
                </button>
              </div>
            )}
          </section>

          {canWrite && tender.status === 'preparing' && (
            <section className="tnd-box accent">
              <div className="tnd-box-head">
                <h3>Submit bid</h3>
                <span className="muted small">{docsPct}% docs ready</span>
              </div>
              <div className="tnd-form-row">
                <div className="tnd-field">
                  <label htmlFor="tnd-fin-bid">Financial bid amount ({tender.currency || 'INR'})</label>
                  <input id="tnd-fin-bid" type="number" min="0" step="0.01" placeholder="Enter quoted amount" value={finBid} onChange={(e) => setFinBid(e.target.value)} />
                </div>
                <button
                  type="button"
                  className="btn"
                  disabled={busy}
                  onClick={() => act(() => tendersApi.submit(orgId, tender.id, { financial_bid_amount: finBid === '' ? null : Number(finBid) }))}
                >
                  Submit bid
                </button>
              </div>
            </section>
          )}

          {canWrite && ['submitted', 'shortlisted'].includes(tender.status) && (
            <section className="tnd-box accent">
              <div className="tnd-box-head">
                <h3>Record final outcome</h3>
                <StatusBadge status={tender.status} label={tender.status.replace('_', ' ')} />
              </div>
              <div className="tnd-form-row">
                <div className="tnd-field" style={{ flex: '0 0 150px' }}>
                  <label htmlFor="tnd-out-st">Outcome</label>
                  <select id="tnd-out-st" value={outcomeStatus} onChange={(e) => setOutcomeStatus(e.target.value)}>
                    {['shortlisted', 'won', 'lost', 'cancelled'].map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                </div>
                {outcomeStatus === 'won' && (
                  <div className="tnd-field">
                    <label htmlFor="tnd-award-val">Awarded value</label>
                    <input id="tnd-award-val" type="number" min="0" step="0.01" placeholder="Enter awarded value" value={awardedVal} onChange={(e) => setAwardedVal(e.target.value)} />
                  </div>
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
            </section>
          )}
        </div>
      </aside>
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
        <div className="field"><label htmlFor="t-title">Title</label><input id="t-title" required value={title} onChange={(e) => setTitle(e.target.value)} /></div>
        <div className="tnd-create-grid">
          <div className="field"><label htmlFor="t-ref">Reference number</label><input id="t-ref" required value={referenceNo} onChange={(e) => setReferenceNo(e.target.value)} /></div>
          <div className="field"><label htmlFor="t-auth">Issuing authority</label><input id="t-auth" required value={authority} onChange={(e) => setAuthority(e.target.value)} /></div>
          <div className="field"><label htmlFor="t-val">Estimated value</label><input id="t-val" type="number" min="0" step="0.01" value={estimated} onChange={(e) => setEstimated(e.target.value)} /></div>
          <div className="field"><label htmlFor="t-emd">EMD amount</label><input id="t-emd" type="number" min="0" step="0.01" value={emdAmount} onChange={(e) => setEmdAmount(e.target.value)} /></div>
        </div>
        <div className="field"><label htmlFor="t-dead">Submission deadline (optional)</label><input id="t-dead" type="datetime-local" value={deadline} onChange={(e) => setDeadline(e.target.value)} /></div>
        <div className="row-actions">
          <button type="button" className="btn secondary" onClick={onClose}>Cancel</button>
          <button className="btn" disabled={saving}>{saving ? 'Creating…' : 'Create tender'}</button>
        </div>
      </form>
    </Dialog>
  )
}
