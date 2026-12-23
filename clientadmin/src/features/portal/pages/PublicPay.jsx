import { Fragment, useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import QRCode from 'qrcode'
import { formatMoney } from '@/features/customers/utils.js'
import { portalApi } from '@/features/portal/api.js'
import { portalError, upiUri } from '@/features/portal/portal.js'
import PdfButton from '@/features/sales/components/PdfButton.jsx'
import { useQuery } from '@/shared/api/useQuery.js'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import { todayIso } from '@/shared/utils/dates.js'
import { formatDate } from '@/shared/utils/format.js'
import '@/features/portal/portal.css'

const PAGE_SIZE = 50
const DOC_NAMES = { tax_invoice: 'Invoice', debit_note: 'Debit note', credit_note: 'Credit note' }

// The token is part of the address: it must not be sent to the sites opened from here, and the
// page must stay out of search results.
function usePrivatePage() {
  useEffect(() => {
    const added = [['referrer', 'no-referrer'], ['robots', 'noindex']].map(([name, content]) => {
      const meta = document.createElement('meta')
      meta.name = name
      meta.content = content
      document.head.appendChild(meta)
      return meta
    })
    return () => added.forEach((meta) => meta.remove())
  }, [])
}

function UpiCode({ uri, upiId }) {
  const [image, setImage] = useState(null)
  useEffect(() => {
    let active = true
    QRCode.toDataURL(uri, { margin: 1, width: 200 }).then((data) => active && setImage(data), () => {})
    return () => {
      active = false
    }
  }, [uri])
  return (
    <div className="portal-qr">
      {image && <img src={image} width="200" height="200" alt={`UPI QR code to pay ${upiId}`} />}
      <p className="small muted">
        Scan with any UPI app, or <a href={uri}>open your UPI app</a>. UPI ID: <span className="mono">{upiId}</span>
      </p>
      <p className="small muted">A UPI payment shows here once it has been recorded.</p>
    </div>
  )
}

function Invoices({ token, summary }) {
  const [offset, setOffset] = useState(0)
  const query = useQuery(
    ['portal-invoices', token, offset],
    ({ signal }) => portalApi.invoices(token, { limit: PAGE_SIZE, offset }, { signal }),
    { keepPrevious: true },
  )
  const [paying, setPaying] = useState(null)
  const [payError, setPayError] = useState(null)
  const [upiFor, setUpiFor] = useState(null)
  const items = query.data?.items ?? []
  const total = query.data?.total ?? 0

  async function pay(id) {
    setPaying(id)
    setPayError(null)
    try {
      const link = await portalApi.payLink(token, id)
      window.location.assign(link.url)
    } catch (err) {
      setPayError(portalError(err))
    } finally {
      setPaying(null)
    }
  }

  return (
    <div className="panel">
      <h2>Invoices</h2>
      {payError && <div className="alert error" role="alert">{payError}</div>}
      {query.loading ? (
        <PanelSkeleton />
      ) : query.error && !query.data ? (
        <div className="alert error" role="alert">{portalError(query.error)}</div>
      ) : items.length === 0 ? (
        <p className="muted">No invoices yet.</p>
      ) : (
        <div className="table-wrap" aria-busy={query.refreshing}>
          <table className="portal-table">
            <thead>
              <tr>
                <th>Number</th>
                <th>Date</th>
                <th>Due</th>
                <th style={{ textAlign: 'right' }}>Total</th>
                <th style={{ textAlign: 'right' }}>To pay</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {items.map((invoice) => {
                const toPay = Number(invoice.amount_to_pay.amount) > 0
                const uri = upiUri({
                  upiId: summary.upi_id,
                  payeeName: summary.upi_payee_name,
                  amount: invoice.amount_to_pay.amount,
                  currency: invoice.currency,
                  note: invoice.invoice_no,
                })
                return (
                  <Fragment key={invoice.id}>
                    <tr style={{ cursor: 'default' }}>
                      <td>
                        <span className="mono">{invoice.invoice_no}</span>
                        <div className="muted small">{DOC_NAMES[invoice.doc_type]}</div>
                      </td>
                      <td data-label="Date">{formatDate(invoice.issue_date)}</td>
                      <td data-label="Due">
                        {toPay ? formatDate(invoice.due_date) : '—'}
                        {invoice.is_overdue && <div className="small" style={{ color: 'var(--danger)' }}>Overdue</div>}
                      </td>
                      <td data-label="Total" style={{ textAlign: 'right' }}>{formatMoney(invoice.grand_total)}</td>
                      <td data-label="To pay" style={{ textAlign: 'right' }}>{toPay ? formatMoney(invoice.amount_to_pay) : '—'}</td>
                      <td>
                        <div className="portal-actions">
                          {invoice.can_pay_online && (
                            <button type="button" className="btn small-btn" disabled={Boolean(paying)} aria-busy={paying === invoice.id} onClick={() => pay(invoice.id)}>
                              Pay online
                            </button>
                          )}
                          {uri && (
                            <button type="button" className="btn secondary small-btn" aria-expanded={upiFor === invoice.id} onClick={() => setUpiFor(upiFor === invoice.id ? null : invoice.id)}>
                              UPI
                            </button>
                          )}
                          <PdfButton label="PDF" load={() => portalApi.invoicePdf(token, invoice.id)} />
                        </div>
                      </td>
                    </tr>
                    {uri && upiFor === invoice.id && (
                      <tr style={{ cursor: 'default' }}>
                        <td colSpan={6}><UpiCode uri={uri} upiId={summary.upi_id} /></td>
                      </tr>
                    )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
      {total > PAGE_SIZE && (
        <div className="row-actions">
          <button type="button" className="btn secondary small-btn" disabled={offset === 0} onClick={() => setOffset(offset - PAGE_SIZE)}>Previous</button>
          <button type="button" className="btn secondary small-btn" disabled={offset + PAGE_SIZE >= total} onClick={() => setOffset(offset + PAGE_SIZE)}>Next</button>
          <span className="muted small">{offset + 1}–{Math.min(offset + PAGE_SIZE, total)} of {total}</span>
        </div>
      )}
    </div>
  )
}

function Statement({ token, currencies }) {
  const [from, setFrom] = useState(() => `${todayIso().slice(0, 7)}-01`)
  const [to, setTo] = useState(todayIso)
  const [currency, setCurrency] = useState('')
  return (
    <div className="panel">
      <h2>Statement of account</h2>
      <div className="portal-statement">
        <div className="field">
          <label htmlFor="portal-from">From</label>
          <input id="portal-from" type="date" max={to} value={from} onChange={(e) => setFrom(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="portal-to">To</label>
          <input id="portal-to" type="date" min={from} value={to} onChange={(e) => setTo(e.target.value)} />
        </div>
        {currencies.length > 1 && (
          <div className="field">
            <label htmlFor="portal-currency">Currency</label>
            <select id="portal-currency" value={currency || currencies[0]} onChange={(e) => setCurrency(e.target.value)}>
              {currencies.map((code) => <option key={code} value={code}>{code}</option>)}
            </select>
          </div>
        )}
        <PdfButton
          label="View statement"
          className="btn secondary"
          load={() => portalApi.statementPdf(token, { from, to, currency: currency || (currencies.length > 1 ? currencies[0] : '') })}
        />
      </div>
    </div>
  )
}

export default function PublicPay() {
  const { token } = useParams()
  usePrivatePage()
  const query = useQuery(['portal-summary', token], ({ signal }) => portalApi.summary(token, { signal }))
  const summary = query.data

  if (query.loading) return <main className="portal"><PanelSkeleton /></main>
  if (!summary)
    return (
      <main className="portal">
        <h1>Your account</h1>
        <div className="alert error" role="alert">{portalError(query.error)}</div>
        {query.error?.code !== 'PORTAL_LINK_NOT_FOUND' && (
          <button type="button" className="btn secondary" onClick={query.reload}>Try again</button>
        )}
      </main>
    )

  return (
    <main className="portal">
      <h1>{summary.company_name || 'Your account'}</h1>
      <p className="muted" style={{ margin: '4px 0 24px' }}>Account of {summary.customer_name}</p>

      <div className="panel">
        {summary.balances.length === 0 ? (
          <p style={{ margin: 0 }}>You have nothing to pay.</p>
        ) : (
          summary.balances.map((balance) => (
            <div key={balance.currency} className="portal-totals">
              <div>
                <div className="muted small">To pay now</div>
                <div className="portal-amount">{formatMoney(balance.amount_to_pay)}</div>
              </div>
              <div>
                <div className="muted small">Outstanding</div>
                <div className="portal-amount">{formatMoney(balance.outstanding)}</div>
              </div>
              <div>
                <div className="muted small">Overdue</div>
                <div className="portal-amount">{formatMoney(balance.overdue)}</div>
              </div>
            </div>
          ))
        )}
        {summary.upi_id && (
          <p className="muted small" style={{ margin: '12px 0 0' }}>UPI ID: <span className="mono">{summary.upi_id}</span></p>
        )}
      </div>

      <Invoices token={token} summary={summary} />
      <Statement token={token} currencies={summary.balances.map((b) => b.currency)} />
    </main>
  )
}
