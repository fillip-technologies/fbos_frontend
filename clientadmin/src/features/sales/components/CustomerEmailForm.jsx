import { useState } from 'react'
import { contractsApi, proposalsApi, quotationsApi } from '@/features/sales/api.js'
import { documentsApi, DOCUMENT_SUBJECTS, formatFileSize } from '@/features/documents/api.js'
import { getFieldErrors } from '@/shared/api/errors.js'
import { useQuery } from '@/shared/api/useQuery.js'
import AddressNeeded from '@/features/customers/components/AddressNeeded.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'

// Loose on purpose: the mail server is the real judge, this only catches typing slips.
const EMAIL = /^[^@\s,;<>]+@[^@\s,;<>]+\.[^@\s,;<>]+$/
const LISTS = [
  ['to', 'To'],
  ['cc', 'Cc'],
  ['bcc', 'Bcc'],
]
const same = (a, b) => a.toLowerCase() === b.toLowerCase()

// Chosen addresses as removable chips, plus a box to type more (Enter, comma or leaving the box adds them).
function RecipientField({ id, label, values, onAdd, onRemove, required, serverError }) {
  const [text, setText] = useState('')
  const [invalid, setInvalid] = useState(null)

  function commit() {
    const parts = text.split(/[\s,;]+/).filter(Boolean)
    if (!parts.length) return
    const bad = parts.filter((p) => !EMAIL.test(p))
    parts.filter((p) => EMAIL.test(p)).forEach(onAdd)
    setText(bad.join(', '))
    setInvalid(bad.length ? `${bad.join(', ')} ${bad.length > 1 ? 'are not email addresses' : 'is not an email address'}` : null)
  }

  return (
    <div className="field">
      <label htmlFor={id}>{label}{required && ' *'}</label>
      <div className="recipient-box">
        {values.map((address) => (
          <span key={address} className="recipient-chip">
            {address}
            <button type="button" aria-label={`Remove ${address}`} onClick={() => onRemove(address)}>×</button>
          </span>
        ))}
        <input
          id={id}
          type="text"
          inputMode="email"
          placeholder={values.length ? 'Add another…' : 'Type an email address'}
          value={text}
          onChange={(e) => setText(e.target.value)}
          onBlur={commit}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ',' || e.key === ';') {
              e.preventDefault()
              commit()
            } else if (e.key === 'Backspace' && !text && values.length) {
              onRemove(values[values.length - 1])
            }
          }}
        />
      </div>
      {(invalid || serverError) && <div className="field-error">{invalid || serverError}</div>}
    </div>
  )
}

function Form({ draft, files, canSeeFiles, sendFn, onSent, onCancel }) {
  const [recipients, setRecipients] = useState({ to: draft.to, cc: [], bcc: [] })
  const [subject, setSubject] = useState(draft.subject)
  const [message, setMessage] = useState(draft.message)
  const [chosen, setChosen] = useState(() => new Set(files.map((d) => d.id)))
  const [sending, setSending] = useState(false)
  const [error, setError] = useState(null)
  const fieldErrors = getFieldErrors(error)

  // An address sits in one list at most: adding it to Cc takes it out of To.
  function put(list, address) {
    setRecipients((r) => {
      const next = { to: [], cc: [], bcc: [] }
      for (const [key] of LISTS) next[key] = r[key].filter((a) => !same(a, address))
      next[list] = [...next[list], address]
      return next
    })
  }
  const remove = (list, address) => setRecipients((r) => ({ ...r, [list]: r[list].filter((a) => !same(a, address)) }))
  const listOf = (address) => LISTS.find(([key]) => recipients[key].some((a) => same(a, address)))?.[0]

  const toggleFile = (id) =>
    setChosen((s) => {
      const next = new Set(s)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  const chosenFiles = files.filter((d) => chosen.has(d.id))
  const totalBytes = chosenFiles.reduce((sum, d) => sum + (d.current_version?.size_bytes || 0), 0)

  async function handleSubmit(e) {
    e.preventDefault()
    setError(null)
    setSending(true)
    try {
      const sent = await sendFn({
        ...recipients,
        subject: subject.trim(),
        message,
        document_ids: chosenFiles.map((d) => d.id),
      })
      onSent(sent)
    } catch (err) {
      setError(err)
      setSending(false)
    }
  }

  const from = draft.sender.address ? `${draft.sender.name} <${draft.sender.address}>` : null

  return (
    <form onSubmit={handleSubmit}>
      <ErrorBanner error={error} />
      <AddressNeeded error={error} />
      {!draft.sender.enabled && (
        <div className="alert warn">Email sending isn't set up on this server, so this email can't go out yet.</div>
      )}

      <div className="field">
        <div className="detail-label">From</div>
        <div className="detail-value">{from || <span className="muted">Not set up</span>}</div>
      </div>

      {draft.contacts.length > 0 && (
        <div className="field">
          <div className="detail-label">Customer contacts</div>
          <table className="contact-picker">
            <tbody>
              {draft.contacts.map((c) => {
                const inList = listOf(c.email)
                return (
                  <tr key={c.email} style={{ cursor: 'default' }}>
                    <td>
                      {c.name} {c.is_primary && <span className="chip subtle">Primary</span>}
                      {c.designation && <div className="muted small">{c.designation}</div>}
                    </td>
                    <td className="mono small">{c.email}</td>
                    <td style={{ textAlign: 'right' }}>
                      <div className="segmented" role="group" aria-label={`Send to ${c.name} as`}>
                        {LISTS.map(([key, label]) => (
                          <button
                            key={key}
                            type="button"
                            className={inList === key ? 'active' : ''}
                            aria-pressed={inList === key}
                            onClick={() => (inList === key ? remove(key, c.email) : put(key, c.email))}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {LISTS.map(([key, label]) => (
        <RecipientField
          key={key}
          id={`customer-email-${key}`}
          label={label}
          required={key === 'to'}
          values={recipients[key]}
          onAdd={(address) => put(key, address)}
          onRemove={(address) => remove(key, address)}
          serverError={fieldErrors[key]}
        />
      ))}

      <div className="field">
        <label htmlFor="customer-email-subject">Subject *</label>
        <input id="customer-email-subject" required maxLength={255} value={subject} onChange={(e) => setSubject(e.target.value)} />
      </div>
      <div className="field">
        <label htmlFor="customer-email-message">Message *</label>
        <textarea id="customer-email-message" required rows={8} value={message} onChange={(e) => setMessage(e.target.value)} />
      </div>

      {canSeeFiles && (
        <div className="field">
          <div className="detail-label">Files to attach</div>
          {files.length === 0 ? (
            <p className="muted small" style={{ margin: 0 }}>No files are attached here yet.</p>
          ) : (
            files.map((d) => (
              <label key={d.id} className="file-choice">
                <input type="checkbox" checked={chosen.has(d.id)} onChange={() => toggleFile(d.id)} />
                <span>{d.title || d.current_version?.file_name}</span>
                <span className="muted small">
                  {d.current_version?.file_name} · {formatFileSize(d.current_version?.size_bytes)}
                </span>
              </label>
            ))
          )}
        </div>
      )}

      <div className="alert info" aria-live="polite">
        <div>
          <b>Sending from:</b> {from || '—'}
        </div>
        <div>
          <b>To:</b> {recipients.to.join(', ') || <span className="muted">nobody yet</span>}
        </div>
        {recipients.cc.length > 0 && <div><b>Cc:</b> {recipients.cc.join(', ')}</div>}
        {recipients.bcc.length > 0 && <div><b>Bcc:</b> {recipients.bcc.join(', ')}</div>}
        <div>
          <b>Files:</b>{' '}
          {chosenFiles.length
            ? `${chosenFiles.map((d) => d.current_version?.file_name).join(', ')} (${formatFileSize(totalBytes)})`
            : 'none'}
        </div>
        {draft.marks_sent && <div style={{ marginTop: 6 }}>Sending also marks this quotation as sent, so its lines can't be changed afterwards.</div>}
      </div>

      <div className="row-actions">
        <button
          className="btn"
          type="submit"
          disabled={sending || !draft.sender.enabled || recipients.to.length === 0}
          aria-busy={sending}
        >
          {sending ? 'Sending…' : 'Send email'}
        </button>
        <button type="button" className="btn secondary" onClick={onCancel} disabled={sending}>Cancel</button>
      </div>
    </form>
  )
}

/**
 * Email a record (a quotation, a contract) and the files chosen from it to the customer.
 * `draftFn({ signal })` loads what the form starts from (GET .../email-draft), `sendFn(body)`
 * sends it (POST .../emails), `subject` is the record's documents subject `{ type, id }`.
 */
export default function CustomerEmailForm({
  orgId, title, subject, draftFn, sendFn, notEmailable, canSeeFiles, onSent, onCancel, note, excludeIds = [],
}) {
  const draftQuery = useQuery(['customer-email-draft', orgId, subject.type, subject.id], draftFn, { staleTime: 0 })
  // Same key as the record's DocumentPanel, so both share one request.
  const filesQuery = useQuery(
    ['documents', orgId, subject.type, subject.id],
    ({ signal }) => documentsApi.listForSubject(orgId, subject.type, subject.id, { signal }),
    { enabled: canSeeFiles },
  )
  const draft = draftQuery.data
  // The record's own PDF goes with the email anyway: it isn't offered again.
  const files = (filesQuery.data?.data ?? []).filter((d) => d.current_version && !excludeIds.includes(d.id))
  const loading = draftQuery.loading || (canSeeFiles && filesQuery.loading)

  return (
    <div className="inline-panel">
      <h3>{title}</h3>
      {note && <p className="muted small" style={{ marginTop: 0 }}>{note}</p>}
      <ErrorBanner error={draftQuery.error || filesQuery.error} onRetry={() => { draftQuery.reload(); filesQuery.reload() }} />
      {loading ? (
        <PanelSkeleton />
      ) : draft && !draft.emailable ? (
        <>
          <p className="muted small">{notEmailable}</p>
          <button type="button" className="btn secondary" onClick={onCancel}>Close</button>
        </>
      ) : (
        draft && (
          <Form
            draft={draft}
            files={files}
            canSeeFiles={canSeeFiles}
            sendFn={sendFn}
            onSent={onSent}
            onCancel={onCancel}
          />
        )
      )}
    </div>
  )
}

// The form's props for a proposal: its PDF is made (and kept) when it is first sent.
export function proposalEmailProps(orgId, proposal) {
  return {
    title: `Email proposal · ${proposal.proposal_no} v${proposal.version_no}`,
    note: 'The proposal goes as a PDF attachment, with any files you pick below.',
    subject: { type: DOCUMENT_SUBJECTS.proposal, id: proposal.id },
    excludeIds: proposal.pdf_document_id ? [proposal.pdf_document_id] : [],
    draftFn: ({ signal }) => proposalsApi.emailDraft(orgId, proposal.id, { signal }),
    sendFn: (body) => proposalsApi.email(orgId, proposal, body),
    notEmailable: `This proposal can't be emailed while it is ${proposal.status.replaceAll('_', ' ')}.`,
  }
}

// The form's props for a quotation.
export function quotationEmailProps(orgId, quote) {
  return {
    title: `Email quotation · ${quote.quote_no} rev ${quote.revision_no}`,
    note: 'The quotation goes as a PDF attachment, with any files you pick below.',
    excludeIds: quote.pdf_document_id ? [quote.pdf_document_id] : [],
    subject: { type: DOCUMENT_SUBJECTS.quotation, id: quote.id },
    draftFn: ({ signal }) => quotationsApi.emailDraft(orgId, quote.id, { signal }),
    sendFn: (body) => quotationsApi.email(orgId, quote, body),
    notEmailable: `This quotation can't be emailed while it is ${quote.status.replaceAll('_', ' ')}. Only an open or accepted quotation goes to the customer.`,
  }
}

// The form's props for a contract: for signing while it waits for one, else a copy.
export function contractEmailProps(orgId, contract) {
  return {
    title: `Email contract · ${contract.contract_no}`,
    subject: { type: DOCUMENT_SUBJECTS.contract, id: contract.id },
    draftFn: ({ signal }) => contractsApi.emailDraft(orgId, contract.id, { signal }),
    sendFn: (body) => contractsApi.email(orgId, contract.id, body),
    notEmailable: `This contract can't be emailed while it is ${contract.status.replaceAll('_', ' ')}.`,
  }
}
