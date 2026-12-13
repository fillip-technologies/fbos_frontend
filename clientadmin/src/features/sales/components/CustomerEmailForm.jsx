import { useState } from 'react'
import { contractsApi, proposalsApi, quotationsApi } from '@/features/sales/api.js'
import { isUploadedProposal, proposalSentFileIds } from '@/features/sales/utils.js'
import { documentsApi, DOCUMENT_SUBJECTS, formatFileSize } from '@/features/documents/api.js'
import { getFieldErrors } from '@/shared/api/errors.js'
import { useQuery } from '@/shared/api/useQuery.js'
import AddressNeeded from '@/features/customers/components/AddressNeeded.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import RecipientField, { useRecipients } from '@/shared/components/RecipientField.jsx'
import { RECIPIENT_LISTS as LISTS } from '@/shared/utils/recipients.js'
import { MAIL_FROM_HINT, defaultMailAccountId, mailAccountLabel } from '@/shared/utils/mailAccounts.js'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'

function Form({ draft, files, canSeeFiles, filesError, marksSentNote, sendFn, onSent, onCancel }) {
  const accounts = draft.sender?.accounts || []
  const hasAccounts = accounts.length > 0
  const [mailAccountId, setMailAccountId] = useState(() => defaultMailAccountId(accounts, draft.sender?.default_account_id))
  const lists = useRecipients({ to: draft.to, cc: [], bcc: [] })
  const [subject, setSubject] = useState(draft.subject)
  const [message, setMessage] = useState(draft.message)
  // Extra files go only when picked, so an old or large file never rides along unnoticed.
  const [chosen, setChosen] = useState(() => new Set())
  const [sending, setSending] = useState(false)
  const [error, setError] = useState(null)
  const fieldErrors = getFieldErrors(error)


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
    // The chips plus anything still typed in a box; stops here when a box holds something that isn't an address.
    const recipients = lists.final()
    if (!recipients) return
    if (recipients.to.length === 0) {
      setError(new Error('Add at least one address in To.'))
      return
    }
    setError(null)
    setSending(true)
    try {
      const sent = await sendFn({
        ...recipients,
        subject: subject.trim(),
        message,
        document_ids: chosenFiles.map((d) => d.id),
        ...(hasAccounts && mailAccountId ? { mail_account_id: mailAccountId } : {}),
      })
      onSent(sent)
    } catch (err) {
      setError(err)
      setSending(false)
    }
  }

  const selectedAccount = hasAccounts ? accounts.find((a) => a.id === mailAccountId) || accounts[0] : null
  const from = hasAccounts
    ? `${selectedAccount.from_name} <${selectedAccount.from_address}>`
    : draft.sender.address
      ? `${draft.sender.name} <${draft.sender.address}>`
      : null

  return (
    <form onSubmit={handleSubmit}>
      <ErrorBanner error={error} />
      <AddressNeeded error={error} />
      {!draft.sender.enabled && (
        <div className="alert warn">No mail account is set up for you yet. Ask an administrator to add one in Mail accounts, assign it to you or make it the default.</div>
      )}

      {hasAccounts ? (
        <div className="field">
          <label htmlFor="customer-email-from">From</label>
          <select id="customer-email-from" value={mailAccountId || ''} onChange={(e) => setMailAccountId(e.target.value)}>
            {accounts.map((a) => (
              <option key={a.id} value={a.id}>
                {mailAccountLabel(a)}
              </option>
            ))}
          </select>
          {accounts.length > 1 && <div className="hint">{MAIL_FROM_HINT}</div>}
        </div>
      ) : (
        <div className="field">
          <div className="detail-label">From</div>
          <div className="detail-value">{from || <span className="muted">Not set up</span>}</div>
        </div>
      )}

      {draft.contacts.length > 0 && (
        <div className="field">
          <div className="detail-label">Customer contacts</div>
          <table className="contact-picker">
            <tbody>
              {draft.contacts.map((c) => {
                const inList = lists.listOf(c.email)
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
                            onClick={() => (inList === key ? lists.remove(key, c.email) : lists.move(key, c.email))}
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
          {...lists.field(key)}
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
          {filesError ? (
            <p className="muted small" style={{ margin: 0 }}>The files here couldn’t be loaded, so none can be added. The email can still go.</p>
          ) : files.length === 0 ? (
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
          <b>To:</b> {lists.preview.to.join(', ') || <span className="muted">nobody yet</span>}
        </div>
        {lists.preview.cc.length > 0 && <div><b>Cc:</b> {lists.preview.cc.join(', ')}</div>}
        {lists.preview.bcc.length > 0 && <div><b>Bcc:</b> {lists.preview.bcc.join(', ')}</div>}
        <div>
          <b>Files:</b>{' '}
          {chosenFiles.length
            ? `${chosenFiles.map((d) => d.current_version?.file_name).join(', ')} (${formatFileSize(totalBytes)})`
            : 'none'}
        </div>
        {draft.marks_sent && marksSentNote && <div style={{ marginTop: 6 }}>{marksSentNote}</div>}
      </div>

      <div className="row-actions">
        <button
          className="btn"
          type="submit"
          disabled={sending || !draft.sender.enabled || lists.count('to') === 0}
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
  orgId, title, subject, draftFn, sendFn, notEmailable, canSeeFiles = false, onSent, onCancel, note, excludeIds = [],
  marksSentNote,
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
  // A file list that fails to load doesn't stop the email: the record's own file goes anyway.
  const loading = draftQuery.loading || (canSeeFiles && filesQuery.loading && !filesQuery.error)

  return (
    <div className="inline-panel">
      <h3>{title}</h3>
      {note && <p className="muted small" style={{ marginTop: 0 }}>{note}</p>}
      <ErrorBanner error={draftQuery.error} onRetry={draftQuery.reload} />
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
            filesError={Boolean(filesQuery.error)}
            marksSentNote={marksSentNote}
            sendFn={sendFn}
            onSent={onSent}
            onCancel={onCancel}
          />
        )
      )}
    </div>
  )
}

// The form's props for a proposal: its PDF is made (and kept) when it is first sent; an uploaded
// proposal's own file goes instead.
export function proposalEmailProps(orgId, proposal) {
  return {
    title: `Email proposal · ${proposal.proposal_no} v${proposal.version_no}`,
    note: isUploadedProposal(proposal)
      ? `Your proposal file${proposal.file?.file_name ? ` (${proposal.file.file_name})` : ''} goes as an attachment, with any files you pick below.`
      : 'The proposal goes as a PDF attachment, with any files you pick below.',
    marksSentNote: 'Sending also marks this proposal as sent, so it can’t be changed afterwards. Revise it to make a new version.',
    subject: { type: DOCUMENT_SUBJECTS.proposal, id: proposal.id },
    excludeIds: proposalSentFileIds(proposal),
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
    marksSentNote: 'Sending also marks this quotation as sent, so its lines can’t be changed afterwards.',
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
