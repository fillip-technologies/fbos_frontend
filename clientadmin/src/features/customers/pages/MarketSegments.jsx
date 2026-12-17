import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { marketSegmentsApi } from '@/features/customers/api.js'
import { formatMoney } from '@/features/customers/utils.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import OrgSwitcher from '@/features/organizations/components/OrgSwitcher.jsx'
import { getFieldErrors } from '@/shared/api/errors.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import Dialog from '@/shared/components/Dialog.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { TableSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'

export default function MarketSegments() {
  const { user: me } = useAuth()
  const { orgId } = useActiveOrg()
  const canManage = hasAccess(me, ACCESS.manageMarketSegments)
  const canSummary = hasAccess(me, ACCESS.marketSegmentSummary)
  const canCustomers = hasAccess(me, ACCESS.customers)
  const canLeads = hasAccess(me, ACCESS.leads)

  const [includeArchived, setIncludeArchived] = useState(false)
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [dialog, setDialog] = useState(null) // null | { mode: 'create' } | { mode: 'edit', segment }
  const [busyId, setBusyId] = useState(null)
  const [actionError, setActionError] = useState(null)

  const segmentsQ = useQuery(
    ['market-segments', orgId, includeArchived],
    ({ signal }) => marketSegmentsApi.list(orgId, { includeArchived }, { signal }),
    { enabled: Boolean(orgId), keepPrevious: true },
  )
  const summaryQ = useQuery(
    ['market-segments', orgId, 'summary', from, to],
    ({ signal }) => marketSegmentsApi.summary(orgId, { from: from || undefined, to: to || undefined }, { signal }),
    { enabled: Boolean(orgId && canSummary), keepPrevious: true },
  )

  const segments = segmentsQ.data ?? []
  const summaryRows = summaryQ.data?.rows ?? []

  async function toggleArchive(seg) {
    setActionError(null)
    setBusyId(seg.id)
    try {
      await marketSegmentsApi.update(orgId, seg.id, { archived: !seg.archived })
      invalidate(['market-segments', orgId])
      segmentsQ.reload()
      if (canSummary) summaryQ.reload()
    } catch (err) {
      setActionError(err)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Market segments</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            Group customers and leads by market segment to compare pipeline and wins.
          </p>
        </div>
        <div className="row-actions">
          <OrgSwitcher />
          {canManage && (
            <button type="button" className="btn" onClick={() => setDialog({ mode: 'create' })}>
              + Segment
            </button>
          )}
        </div>
      </div>

      <ErrorBanner error={actionError || segmentsQ.error} onRetry={segmentsQ.reload} />

      {canSummary && (
        <section style={{ marginBottom: 24 }}>
          <div className="section-head">
            <h2 style={{ fontSize: 17, margin: 0 }}>Segment summary</h2>
            <div className="row-actions" style={{ margin: 0, gap: 8, flexWrap: 'wrap' }}>
              <label className="small muted">
                From{' '}
                <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="Summary from date" />
              </label>
              <label className="small muted">
                To{' '}
                <input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="Summary to date" />
              </label>
              {(from || to) && (
                <button type="button" className="btn secondary small-btn" onClick={() => { setFrom(''); setTo('') }}>
                  All dates
                </button>
              )}
            </div>
          </div>

          <ErrorBanner error={summaryQ.error} onRetry={summaryQ.reload} />
          {summaryQ.data?.mixed_currencies && (
            <div className="alert warn" style={{ marginBottom: 10 }}>
              Open pipeline includes multiple currencies; values are summed into {summaryQ.data.currency}.
            </div>
          )}

          <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
            <table>
              <thead>
                <tr>
                  <th>Segment</th>
                  <th className="r">Customers</th>
                  <th className="r">Key accounts</th>
                  <th className="r">Open leads</th>
                  <th className="r">Open pipeline</th>
                  <th className="r">Won</th>
                  <th className="r">Lost</th>
                </tr>
              </thead>
              <tbody>
                {summaryQ.loading ? (
                  <TableSkeleton cols={7} rows={3} />
                ) : summaryRows.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="center-note">No segment activity yet.</td>
                  </tr>
                ) : (
                  summaryRows.map((row) => {
                    const segFilter = row.segment_id || 'none'
                    return (
                      <tr key={row.segment_id || 'none'}>
                        <td>
                          <div style={{ fontWeight: 600 }}>
                            {row.name}
                            {row.archived && <span className="muted small"> (Archived)</span>}
                          </div>
                          {row.code && <div className="muted small mono">{row.code}</div>}
                        </td>
                        <td className="r">
                          {canCustomers ? (
                            <Link to={`/customers?market_segment_id=${segFilter}`}>{row.customers}</Link>
                          ) : (
                            row.customers
                          )}
                        </td>
                        <td className="r">{row.key_accounts}</td>
                        <td className="r">
                          {canLeads ? (
                            <Link to={`/leads?market_segment_id=${segFilter}`}>{row.open_leads}</Link>
                          ) : (
                            row.open_leads
                          )}
                        </td>
                        <td className="r">{formatMoney(row.open_pipeline)}</td>
                        <td className="r">{row.opportunities_won}</td>
                        <td className="r">{row.opportunities_lost}</td>
                      </tr>
                    )
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>
      )}

      <section>
        <div className="section-head">
          <h2 style={{ fontSize: 17, margin: 0 }}>Segments</h2>
          <label className="small muted" style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <input
              type="checkbox"
              checked={includeArchived}
              onChange={(e) => setIncludeArchived(e.target.checked)}
            />
            Show archived
          </label>
        </div>

        <div className="panel" style={{ padding: 0, overflowX: 'auto' }}>
          <table>
            <thead>
              <tr>
                <th>Name</th>
                <th>Code</th>
                <th>Description</th>
                <th>Status</th>
                {canManage && <th />}
              </tr>
            </thead>
            <tbody>
              {segmentsQ.loading ? (
                <TableSkeleton cols={canManage ? 5 : 4} rows={3} />
              ) : segments.length === 0 ? (
                <tr>
                  <td colSpan={canManage ? 5 : 4} className="center-note">No market segments yet.</td>
                </tr>
              ) : (
                segments.map((s) => (
                  <tr key={s.id}>
                    <td style={{ fontWeight: 600 }}>{s.name}</td>
                    <td className="mono">{s.code}</td>
                    <td className="muted small">{s.description || '—'}</td>
                    <td>
                      <StatusBadge
                        status={s.archived ? 'cancelled' : 'active'}
                        label={s.archived ? 'Archived' : 'Active'}
                      />
                    </td>
                    {canManage && (
                      <td>
                        <div className="row-actions" style={{ gap: 6 }}>
                          <button
                            type="button"
                            className="btn secondary small-btn"
                            onClick={() => setDialog({ mode: 'edit', segment: s })}
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            className="btn secondary small-btn"
                            disabled={busyId === s.id}
                            onClick={() => toggleArchive(s)}
                          >
                            {s.archived ? 'Restore' : 'Archive'}
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {dialog && (
        <SegmentDialog
          orgId={orgId}
          segment={dialog.segment}
          onClose={() => setDialog(null)}
          onSaved={() => {
            setDialog(null)
            invalidate(['market-segments', orgId])
            segmentsQ.reload()
            if (canSummary) summaryQ.reload()
          }}
        />
      )}
    </div>
  )
}

function SegmentDialog({ orgId, segment = null, onClose, onSaved }) {
  const editing = Boolean(segment)
  const [code, setCode] = useState(segment?.code || '')
  const [name, setName] = useState(segment?.name || '')
  const [description, setDescription] = useState(segment?.description || '')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const fieldErrors = getFieldErrors(error)

  async function submit(e) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const body = {
        ...(editing ? { code: code.trim() } : {}),
        name: name.trim(),
        description: description.trim() || null,
      }
      if (editing) await marketSegmentsApi.update(orgId, segment.id, body)
      else await marketSegmentsApi.create(orgId, body)
      onSaved()
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <Dialog title={editing ? `Edit segment: ${segment.name}` : 'New market segment'} onClose={onClose}>
      <form onSubmit={submit}>
        <ErrorBanner error={error} />
        {editing && (
          <div className="field">
            <label htmlFor="ms-code">Code *</label>
            <input id="ms-code" required value={code} onChange={(e) => setCode(e.target.value)} />
            {fieldErrors.code && <div className="field-error">{fieldErrors.code}</div>}
          </div>
        )}
        <div className="field">
          <label htmlFor="ms-name">Name *</label>
          <input id="ms-name" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Enterprise SaaS" />
          {!editing && <div className="hint">The segment code (SEG-0001, …) is given when you save.</div>}
        </div>
        <div className="field">
          <label htmlFor="ms-desc">Description</label>
          <textarea id="ms-desc" rows={3} value={description} onChange={(e) => setDescription(e.target.value)} />
        </div>
        <div className="row-actions">
          <button type="button" className="btn secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn" disabled={saving} aria-busy={saving}>
            {saving ? 'Saving…' : editing ? 'Save changes' : 'Create segment'}
          </button>
        </div>
      </form>
    </Dialog>
  )
}
