import { useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { ACCESS, hasAccess } from '@/features/auth/access.js'
import { useAuth } from '@/features/auth/AuthContext.jsx'
import { money } from '@/features/finance/utils.js'
import { moneyApi } from '@/features/money/api.js'
import { useActiveOrg } from '@/features/organizations/ActiveOrg.jsx'
import CustomerEmailForm from '@/features/sales/components/CustomerEmailForm.jsx'
import { uuidv4 } from '@/shared/api/http.js'
import { invalidate, useQuery } from '@/shared/api/useQuery.js'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import { todayIso } from '@/shared/utils/dates.js'

const TYPE_LABELS = {
  invoice: 'Invoice',
  debit_note: 'Debit note',
  credit_note: 'Credit note',
  payment: 'Payment',
  refund: 'Refund',
  write_off: 'Write-off',
  tds: 'TDS deducted',
}

function lineLink(line) {
  if (!line.document_id) return null
  if (line.type === 'invoice' || line.type === 'debit_note' || line.type === 'credit_note' || line.type === 'write_off') {
    return `/invoices/${line.document_id}`
  }
  if (line.type === 'payment') return `/payments/${line.document_id}`
  return null
}

// The send-by-email form's props for the statement as it was on screen when the form opened.
function emailProps(orgId, customerId, { from, to, currency, key }) {
  const period = { from, to, currency }
  return {
    title: `Email statement · ${from} to ${to}`,
    clientId: customerId,
    subject: { type: 'statement', id: `${customerId}:${from}:${to}:${currency}` },
    draftFn: ({ signal }) => moneyApi.statementEmailDraft(orgId, customerId, period, { signal }),
    sendFn: (body) =>
      moneyApi.emailStatement(orgId, customerId, { ...body, period_from: from, period_to: to, currency }, key),
    notEmailable: 'This statement can’t be emailed.',
    primaryAttachment: (draft) => ({
      fileName: draft.attachment_name,
      hint: 'The PDF goes with the email',
      previewLabel: 'View PDF',
      previewPdf: () => moneyApi.customerStatementPdf(orgId, customerId, period),
    }),
    optionsFor: () => [{ key: 'include_portal_link', label: 'Include a link where the customer sees their invoices and statement' }],
  }
}

function defaultRange() {
  const to = todayIso()
  return { from: `${to.slice(0, 7)}-01`, to }
}

export default function CustomerStatement() {
  const { id } = useParams()
  const { orgId } = useActiveOrg()
  const { user: me } = useAuth()
  // The open email form: the period it was opened for and its send key.
  const [email, setEmail] = useState(null)
  const [emailedTo, setEmailedTo] = useState(null)
  const initial = defaultRange()
  const [from, setFrom] = useState(initial.from)
  const [to, setTo] = useState(initial.to)
  const [currency, setCurrency] = useState('')
  const [downloading, setDownloading] = useState(false)
  const [pdfError, setPdfError] = useState(null)

  const stmtQ = useQuery(
    ['customer-statement', orgId, id, from, to, currency],
    ({ signal }) => moneyApi.customerStatement(orgId, id, { from, to, currency: currency || undefined }, { signal }),
    { enabled: Boolean(orgId && id && from && to), keepPrevious: true },
  )
  const stmt = stmtQ.data

  const handleDownloadPdf = async () => {
    setPdfError(null)
    setDownloading(true)
    try {
      const blob = await moneyApi.customerStatementPdf(orgId, id, {
        from,
        to,
        currency: (currency || stmt?.currency) || undefined,
      })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `statement-${stmt?.customer?.code || id}-${from}-${to}.pdf`
      document.body.appendChild(a)
      a.click()
      a.remove()
      URL.revokeObjectURL(url)
    } catch (err) {
      setPdfError(err)
    } finally {
      setDownloading(false)
    }
  }

  return (
    <div>
      <div className="page-head">
        <div>
          <h1>Statement of account</h1>
          <p className="muted small" style={{ margin: '4px 0 0' }}>
            {stmt ? (
              <>
                <strong>{stmt.customer.name}</strong>
                {stmt.customer.code ? <span className="mono"> · {stmt.customer.code}</span> : null}
                {' · '}Opening balance, issued documents, payments, credits and ageing.
              </>
            ) : 'Issued invoices, notes, payments, credits, write-offs, TDS and ageing for this customer.'}
          </p>
        </div>
        <div className="row-actions" style={{ gap: 8, flexWrap: 'wrap' }}>
          <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From date" />
          <input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To date" />
          {stmt?.available_currencies?.length > 1 && (
            <select
              value={currency || stmt.currency}
              onChange={(e) => setCurrency(e.target.value)}
              aria-label="Currency"
            >
              {stmt.available_currencies.map((cur) => (
                <option key={cur} value={cur}>{cur}</option>
              ))}
            </select>
          )}
          <button
            type="button"
            className="btn"
            onClick={handleDownloadPdf}
            disabled={downloading || !stmt}
          >
            {downloading ? 'Preparing PDF…' : 'Download PDF'}
          </button>
          {hasAccess(me, ACCESS.manageInvoices) && (
            <button
              type="button"
              className="btn secondary"
              disabled={!stmt || stmtQ.refreshing || Boolean(email)}
              onClick={() => {
                setEmailedTo(null)
                setEmail({ from: stmt.from_date, to: stmt.to_date, currency: stmt.currency, key: uuidv4() })
              }}
            >
              Email…
            </button>
          )}
          <Link className="btn secondary" to={`/customers/${id}`}>← Customer</Link>
        </div>
      </div>

      <ErrorBanner error={stmtQ.error || pdfError} onRetry={stmtQ.error ? stmtQ.reload : undefined} />
      {emailedTo && <div className="alert success" role="status">Emailed to {emailedTo}.</div>}
      {email && (
        <CustomerEmailForm
          key={email.key}
          orgId={orgId}
          {...emailProps(orgId, id, email)}
          onCancel={() => setEmail(null)}
          onSent={(sent) => {
            setEmail(null)
            setEmailedTo(sent.to.join(', '))
            invalidate(['customer-emails', orgId, id])
            invalidate(['portal-links', orgId, id])
          }}
        />
      )}
      {stmtQ.loading && !stmt ? <PanelSkeleton /> : stmt && (
        <>
          <div className="panel" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 16, marginBottom: 16 }}>
            <div>
              <div className="muted small">Opening balance</div>
              <div className="mono" style={{ fontSize: 20, fontWeight: 600 }}>{money(stmt.opening_balance, stmt.currency)}</div>
            </div>
            <div>
              <div className="muted small">Charges</div>
              <div className="mono" style={{ fontSize: 20, fontWeight: 600 }}>{money(stmt.total_debits, stmt.currency)}</div>
            </div>
            <div>
              <div className="muted small">Payments / Credits</div>
              <div className="mono" style={{ fontSize: 20, fontWeight: 600 }}>{money(stmt.total_credits, stmt.currency)}</div>
            </div>
            <div>
              <div className="muted small">Closing balance ({stmt.currency})</div>
              <div className="mono" style={{ fontSize: 20, fontWeight: 700 }}>{money(stmt.closing_balance, stmt.currency)}</div>
            </div>
          </div>

          <div className="panel table-wrap" style={{ marginBottom: 16 }}>
            <table className="table">
              <thead>
                <tr>
                  <th>Date</th>
                  <th>Type</th>
                  <th>Description</th>
                  <th>Reference</th>
                  <th className="num">Charges</th>
                  <th className="num">Payments / Credits</th>
                  <th className="num">Balance</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td className="mono">{stmt.from_date}</td>
                  <td className="muted">Opening</td>
                  <td>Opening balance</td>
                  <td>—</td>
                  <td className="num">—</td>
                  <td className="num">—</td>
                  <td className="num mono">{money(stmt.opening_balance, stmt.currency)}</td>
                </tr>
                {stmt.lines.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="muted small center-note">No activity between {stmt.from_date} and {stmt.to_date}.</td>
                  </tr>
                ) : stmt.lines.map((line, idx) => {
                  const toPath = lineLink(line)
                  return (
                    <tr key={`${line.type}-${line.document_id || idx}-${line.date}`}>
                      <td className="mono">{line.date}</td>
                      <td>{TYPE_LABELS[line.type] || line.type}</td>
                      <td>{line.description}</td>
                      <td className="mono">
                        {toPath && line.reference ? <Link to={toPath}>{line.reference}</Link> : (line.reference || '—')}
                      </td>
                      <td className="num mono">{Number(line.debit) > 0 ? money(line.debit, stmt.currency) : '—'}</td>
                      <td className="num mono">{Number(line.credit) > 0 ? money(line.credit, stmt.currency) : '—'}</td>
                      <td className="num mono">{money(line.balance, stmt.currency)}</td>
                    </tr>
                  )
                })}
                <tr style={{ fontWeight: 700, borderTop: '2px solid var(--border, #cbd5e1)' }}>
                  <td colSpan={4}>Closing balance ({stmt.from_date} to {stmt.to_date})</td>
                  <td className="num mono">{money(stmt.total_debits, stmt.currency)}</td>
                  <td className="num mono">{money(stmt.total_credits, stmt.currency)}</td>
                  <td className="num mono">{money(stmt.closing_balance, stmt.currency)}</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="panel">
            <h2 style={{ fontSize: 15, margin: '0 0 10px' }}>Ageing as of {stmt.to_date}</h2>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(130px, 1fr))', gap: 12 }}>
              {stmt.aging.map((bucket) => (
                <div key={bucket.key}>
                  <div className="muted small">{bucket.label}</div>
                  <div className="mono" style={{ fontSize: 17, fontWeight: 600 }}>{money(bucket.amount, stmt.currency)}</div>
                  <div className="muted small">{bucket.count} invoice{bucket.count === 1 ? '' : 's'}</div>
                </div>
              ))}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))', gap: 12, marginTop: 14, paddingTop: 12, borderTop: '1px solid var(--border, #e2e8f0)' }}>
              <div>
                <div className="muted small">Open invoices total</div>
                <div className="mono" style={{ fontWeight: 600 }}>{money(stmt.aging_total, stmt.currency)}</div>
              </div>
              <div>
                <div className="muted small">Unapplied credits</div>
                <div className="mono" style={{ fontWeight: 600 }}>
                  {money(Number(stmt.unapplied_credits) === 0 ? 0 : -Number(stmt.unapplied_credits), stmt.currency)}
                </div>
              </div>
              <div>
                <div className="muted small">Closing balance</div>
                <div className="mono" style={{ fontWeight: 700 }}>{money(stmt.closing_balance, stmt.currency)}</div>
              </div>
            </div>
            <p className="muted small" style={{ margin: '12px 0 0' }}>
              Proformas, drafts and cancelled invoices are excluded. Amounts in other currencies are not converted.
            </p>
          </div>
        </>
      )}
    </div>
  )
}
