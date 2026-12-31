import { useEffect, useRef, useState } from 'react'
import { opportunitiesApi, quotationsApi } from '@/features/sales/api.js'
import { OPEN_QUOTATION_STATUSES, WITHDRAWAL_REASONS, needsDiscountApproval, quotationTitle } from '@/features/sales/utils.js'
import { useHoldLive } from '@/shared/api/liveHold.js'
import { useQuery } from '@/shared/api/useQuery.js'
import AddressNeeded from '@/features/customers/components/AddressNeeded.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { toIsoDate, todayIso } from '@/shared/utils/dates.js'
import { formatDate } from '@/shared/utils/format.js'

// What can be done with a quotation, by status. Shared by the opportunity page (a menu per
// row) and the quotation page (buttons), so both offer the same steps.
//
// kind: 'run' acts at once (performQuotationAction), 'form' opens QuotationActionForm,
// 'page' is for the page to handle (open the quotation, the email form, the contract form).
const ACTIONS = {
  open: { label: 'Edit', kind: 'page' },
  submit: { label: 'Submit', kind: 'run' },
  approve: { label: 'Approve discount', kind: 'run' },
  sendBack: { label: 'Send back to author…', kind: 'form' },
  email: { label: 'Email to customer', kind: 'page' },
  emailAgain: { label: 'Email again', kind: 'page' },
  send: { label: 'Mark as sent', kind: 'run' },
  accept: { label: 'Mark accepted…', kind: 'form' },
  changes: { label: 'Changes requested…', kind: 'form' },
  reject: { label: 'Mark rejected…', kind: 'form', danger: true },
  revise: { label: 'Revise', kind: 'run' },
  validity: { label: 'Change validity…', kind: 'form' },
  withdraw: { label: 'Withdraw…', kind: 'form', danger: true },
  contract: { label: 'Start onboarding', kind: 'page' },
  makeMain: { label: 'Make main quotation', kind: 'run' },
  rename: { label: 'Rename…', kind: 'form' },
  duplicate: { label: 'Duplicate as new option…', kind: 'form' },
}

const BY_STATUS = {
  // One Send: a discount over 20% goes for approval first (the backend decides it).
  // Validity may change while it is open (revenue: any open status), before it is sent too.
  draft: ['open', 'email', 'send', 'validity', 'makeMain', 'rename', 'duplicate', 'withdraw'],
  pending_approval: ['approve', 'sendBack', 'validity', 'makeMain', 'rename', 'withdraw'],
  approved: ['email', 'send', 'validity', 'makeMain', 'rename', 'duplicate', 'withdraw'],
  sent: ['emailAgain', 'accept', 'changes', 'reject', 'revise', 'validity', 'makeMain', 'rename', 'duplicate', 'withdraw'],
  changes_requested: ['revise', 'emailAgain', 'reject', 'validity', 'makeMain', 'rename', 'withdraw'],
  accepted: ['contract', 'emailAgain', 'rename', 'duplicate'],
  rejected: ['duplicate'],
  withdrawn: ['duplicate'],
  not_chosen: ['duplicate'],
  superseded: ['duplicate'],
}

/**
 * The actions this person may take on the quotation now: [{ key, label, kind, danger }].
 * `canManage`: revenue.opportunity.write; `canApprove`: revenue.quotation.approve;
 * `canCreateContract`: may create one and none exists yet; `opportunityOpen`: new options may
 * be added (duplicates).
 */
export function quotationActions(quote, { canManage, canApprove, canCreateContract = false, opportunityOpen = false }) {
  const forApproval = quote.status === 'draft' && needsDiscountApproval(quote)
  return (BY_STATUS[quote.status] || [])
    .filter((key) => {
      // Held for its discount: it can't be emailed until approved.
      if (key === 'email' && forApproval) return false
      if (key === 'approve' || key === 'sendBack') return canApprove
      if (key === 'contract') return canCreateContract
      if (key === 'makeMain') return canManage && !quote.is_main && Boolean(quote.opportunity_id)
      if (key === 'duplicate') return canManage && opportunityOpen && Boolean(quote.opportunity_id)
      return canManage
    })
    .map((key) => ({ key, ...ACTIONS[key], ...(key === 'send' && forApproval ? { label: 'Send for approval' } : {}) }))
}

// The 'run' actions. Revise answers with the new revision, the others with this quotation.
// (Making one main changes the others too: reload the opportunity's list after it.)
export function performQuotationAction(orgId, quote, key) {
  switch (key) {
    case 'submit':
      return quotationsApi.submit(orgId, quote)
    case 'approve':
      return quotationsApi.approve(orgId, quote)
    case 'send':
      return quotationsApi.send(orgId, quote)
    case 'revise':
      return quotationsApi.revise(orgId, quote)
    case 'makeMain':
      return quotationsApi.update(orgId, quote, { is_main: true })
    default:
      throw new Error(`Not an immediate quotation action: ${key}`)
  }
}

export const quotationLabel = (q) => `${q.quote_no} rev ${q.revision_no}`

/** "Actions ▾" with the quotation's actions; it lives inside a clickable row, so clicks stay here. */
export function QuotationActionMenu({ actions, onPick, disabled }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    if (!open) return undefined
    const close = (e) => {
      if (e.type === 'keydown' ? e.key === 'Escape' : !ref.current?.contains(e.target)) setOpen(false)
    }
    document.addEventListener('mousedown', close)
    document.addEventListener('keydown', close)
    return () => {
      document.removeEventListener('mousedown', close)
      document.removeEventListener('keydown', close)
    }
  }, [open])

  if (!actions.length) return null
  return (
    <div className="action-menu" ref={ref} onClick={(e) => e.stopPropagation()}>
      <button
        type="button"
        className="btn secondary small-btn"
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((o) => !o)}
      >
        Actions
        <span className="caret" aria-hidden="true" />
      </button>
      {open && (
        <div className="action-menu-list" role="menu">
          {actions.map((a) => (
            <button
              key={a.key}
              type="button"
              role="menuitem"
              className={a.danger ? 'danger' : undefined}
              onClick={() => {
                setOpen(false)
                onPick(a)
              }}
            >
              {a.label}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}

function inDays(days) {
  const d = new Date()
  d.setDate(d.getDate() + days)
  return toIsoDate(d)
}

const SUBMIT_LABELS = {
  accept: 'Mark accepted',
  sendBack: 'Send back',
  withdraw: 'Withdraw',
  reject: 'Record rejection',
  duplicate: 'Create draft',
}

const FORM_TITLES = {
  accept: 'Customer accepted',
  sendBack: 'Send quotation back for changes',
  changes: 'Customer asked for changes',
  reject: 'Customer rejected',
  validity: 'Change validity',
  withdraw: 'Withdraw quotation',
  rename: 'Rename',
  duplicate: 'Duplicate as new option',
}

/**
 * The small form a '…' action opens: a confirmation, a note, a reason, a name or a date.
 * `onDone` gets the saved quotation, which for a duplicate is the new one.
 */
export function QuotationActionForm({ orgId, quote, action, onDone, onCancel }) {
  useHoldLive()
  const today = todayIso()
  // Accepting closes the opportunity's other open options: list them (shared with the opportunity page).
  const { data: siblings } = useQuery(
    ['quotations', orgId, { opportunity: quote.opportunity_id }],
    ({ signal }) => opportunitiesApi.quotations(orgId, quote.opportunity_id, { signal }),
    { enabled: action === 'accept' && Boolean(quote.opportunity_id) }
  )
  const closing = (siblings?.data ?? []).filter((q) => q.id !== quote.id && OPEN_QUOTATION_STATUSES.includes(q.status))
  const [name, setName] = useState(action === 'duplicate' ? `${quotationTitle(quote)} (copy)` : quote.name || '')
  const [note, setNote] = useState('')
  const [reason, setReason] = useState('mistake')
  const [validUntil, setValidUntil] = useState(quote.valid_until && quote.valid_until >= today ? quote.valid_until : inDays(30))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)

  function save() {
    switch (action) {
      case 'accept':
        return quotationsApi.accept(orgId, quote)
      case 'changes':
        return quotationsApi.requestChanges(orgId, quote, { note: note.trim() })
      case 'sendBack':
        return quotationsApi.sendBack(orgId, quote, { reason: note.trim() })
      case 'reject':
        return quotationsApi.reject(orgId, quote, { reason: note.trim() })
      case 'validity':
        return quotationsApi.setValidity(orgId, quote, validUntil)
      case 'withdraw':
        return quotationsApi.withdraw(orgId, quote, note.trim() ? { reason, note: note.trim() } : { reason })
      case 'rename':
        return quotationsApi.update(orgId, quote, { name: name.trim() })
      case 'duplicate':
        return opportunitiesApi.createQuotation(orgId, quote.opportunity_id, {
          copy_from: quote.id,
          name: name.trim() || undefined,
          valid_until: validUntil,
        })
      default:
        throw new Error(`Not a quotation form: ${action}`)
    }
  }

  async function handleSubmit(e) {
    e.preventDefault()
    setError(null)
    setBusy(true)
    try {
      onDone(await save())
    } catch (err) {
      setError(err)
      setBusy(false)
    }
  }

  const danger = action === 'reject' || action === 'withdraw'
  return (
    <form className="inline-panel" onSubmit={handleSubmit}>
      <div className="form-panel-head">
        <h3>
          {FORM_TITLES[action]} · <span className="mono">{quotationLabel(quote)}</span>
        </h3>
        <button type="button" className="btn secondary small-btn" onClick={onCancel} disabled={busy}>Close</button>
      </div>

      {action === 'accept' && (
        <>
          <p className="small form-narrow" style={{ marginTop: 0 }}>
            The opportunity will be marked won, and the customer becomes active if it is still a prospect.
          </p>
          {closing.length > 0 && (
            <div className="alert warning small">
              {closing.length === 1 ? 'This other option' : 'These other options'} will be closed as not chosen:{' '}
              {closing.map((q) => quotationTitle(q)).join(', ')}.
            </div>
          )}
          {quote.is_expired && (
            <div className="alert warning small">
              This quotation was valid until {formatDate(quote.valid_until)}. Make sure the customer accepted it as quoted.
            </div>
          )}
        </>
      )}

      {action === 'sendBack' && (
        <div className="field form-narrow">
          <label htmlFor="qa-sendback">What should the author change? *</label>
          <textarea
            id="qa-sendback"
            rows={3}
            required
            maxLength={2000}
            placeholder="Describe which pricing, discount, or line item needs updating…"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="hint">Returns the quotation to draft so it can be edited and submitted again.</div>
        </div>
      )}

      {action === 'changes' && (
        <div className="field form-narrow">
          <label htmlFor="qa-note">What did the customer ask to change? *</label>
          <textarea
            id="qa-note"
            rows={3}
            required
            maxLength={5000}
            placeholder="Summarize the changes requested by the customer…"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="hint">Revise the quotation next to answer them.</div>
        </div>
      )}

      {action === 'reject' && (
        <div className="field form-narrow">
          <label htmlFor="qa-reason">Why did the customer reject it? *</label>
          <input
            id="qa-reason"
            required
            maxLength={512}
            placeholder="e.g. Budget constraints, chose another vendor…"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </div>
      )}

      {(action === 'rename' || action === 'duplicate') && (
        <div className="grid-2 form-narrow">
          <div className="field">
            <label htmlFor="qa-name">Option name</label>
            <input
              id="qa-name"
              maxLength={120}
              placeholder="e.g. Option B – Premium"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
          </div>
          {action === 'duplicate' && (
            <div className="field">
              <label htmlFor="qa-copy-valid">Valid until *</label>
              <input id="qa-copy-valid" type="date" required min={today} value={validUntil} onChange={(e) => setValidUntil(e.target.value)} />
            </div>
          )}
        </div>
      )}
      {action === 'duplicate' && (
        <p className="muted small form-narrow" style={{ marginTop: 0 }}>
          Creates a new draft with the same lines (re-taxed as of today), terms and files.
        </p>
      )}

      {action === 'validity' && (
        <div className="field" style={{ maxWidth: 260 }}>
          <label htmlFor="qa-valid">Valid until *</label>
          <input id="qa-valid" type="date" required min={today} value={validUntil} onChange={(e) => setValidUntil(e.target.value)} />
          <div className="hint">Current validity: {formatDate(quote.valid_until)}</div>
        </div>
      )}

      {action === 'withdraw' && (
        <div className="grid-2 form-narrow">
          <div className="field">
            <label htmlFor="qa-wreason">Reason *</label>
            <select id="qa-wreason" value={reason} onChange={(e) => setReason(e.target.value)}>
              {Object.entries(WITHDRAWAL_REASONS).map(([value, label]) => (
                <option key={value} value={value}>{label}</option>
              ))}
            </select>
          </div>
          <div className="field">
            <label htmlFor="qa-wnote">Note</label>
            <input
              id="qa-wnote"
              maxLength={5000}
              placeholder="Optional explanation"
              value={note}
              onChange={(e) => setNote(e.target.value)}
            />
          </div>
        </div>
      )}

      <ErrorBanner error={error} />
      <AddressNeeded error={error} clientId={quote.client?.id} onSaved={() => setError(null)} />

      <div className="form-actions">
        <button className={danger ? 'btn danger' : 'btn'} type="submit" disabled={busy} aria-busy={busy}>
          {SUBMIT_LABELS[action] || 'Save'}
        </button>
        <button type="button" className="btn secondary" onClick={onCancel} disabled={busy}>Cancel</button>
      </div>
    </form>
  )
}
