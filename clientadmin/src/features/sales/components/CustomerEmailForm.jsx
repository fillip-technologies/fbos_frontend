import { useState } from 'react'
import { contractsApi, proposalsApi, quotationsApi } from '@/features/sales/api.js'
import PdfButton from '@/features/sales/components/PdfButton.jsx'
import {
  formatEmailAttachmentOption,
  formatEmailAttachmentsSummary,
  isProposalOwnFile,
  isQuotationOwnFile,
  isUploadedProposal,
  proposalSentFileIds,
} from '@/features/sales/utils.js'
import { documentsApi, DOCUMENT_SUBJECTS, formatFileSize } from '@/features/documents/api.js'
import { getFieldErrors } from '@/shared/api/errors.js'
import { useQuery } from '@/shared/api/useQuery.js'
import AddressNeeded from '@/features/customers/components/AddressNeeded.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import RecipientField, { useRecipients } from '@/shared/components/RecipientField.jsx'
import { RECIPIENT_LISTS as LISTS } from '@/shared/utils/recipients.js'
import { MAIL_FROM_HINT, defaultMailAccountId, mailAccountLabel } from '@/shared/utils/mailAccounts.js'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'

function Form({ draft, files, canSeeFiles, filesError, clientId, primaryAttachment, marksSentNote, options, sendFn, onSent, onCancel, onSending }) {
  const accounts = draft.sender?.accounts || []
  const hasAccounts = accounts.length > 0
  const [mailAccountId, setMailAccountId] = useState(() => defaultMailAccountId(accounts, draft.sender?.default_account_id))
  const lists = useRecipients({ to: draft.to, cc: [], bcc: [] })
  const [showCc, setShowCc] = useState(false)
  const [showBcc, setShowBcc] = useState(false)
  const [subject, setSubject] = useState(draft.subject)
  const [message, setMessage] = useState(draft.message)
  // Extra files go only when picked, so an old or large file never rides along unnoticed.
  const [chosen, setChosen] = useState(() => new Set())
  const [sending, setSending] = useState(false)
  const [ticked, setTicked] = useState(() => Object.fromEntries(options.map((o) => [o.key, true])))
  const [error, setError] = useState(null)
  const fieldErrors = getFieldErrors(error)
  const visibleLists = new Set(['to'])
  if (showCc || lists.count('cc') > 0 || Boolean(fieldErrors.cc)) visibleLists.add('cc')
  if (showBcc || lists.count('bcc') > 0 || Boolean(fieldErrors.bcc)) visibleLists.add('bcc')


  const toggleFile = (id) =>
    setChosen((s) => {
      const next = new Set(s)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  const chosenFiles = files.filter((d) => chosen.has(d.id))
  const attachmentsSummary = formatEmailAttachmentsSummary(primaryAttachment, chosenFiles, formatFileSize)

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
    onSending(true)
    try {
      const sent = await sendFn({
        ...recipients,
        subject: subject.trim(),
        message,
        // Only records with files of their own take `document_ids`.
        ...(canSeeFiles ? { document_ids: chosenFiles.map((d) => d.id) } : {}),
        ...ticked,
        ...(hasAccounts && mailAccountId ? { mail_account_id: mailAccountId } : {}),
      })
      onSent(sent)
    } catch (err) {
      setError(err)
      setSending(false)
      onSending(false)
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
      {!draft.sender.enabled && (
        <div className="alert warn">
          No mail account is available for your user yet. Ask an administrator to open <strong>Mail accounts</strong> (under Settings in the sidebar), assign an account to you, or set a company default.
        </div>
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
          <div className="proposal-block-label">From</div>
          <div className="detail-value">{from || <span className="muted">Not set up</span>}</div>
        </div>
      )}

      {draft.contacts.length > 0 && (
        <div className="email-contacts">
          <div className="email-contacts-head">Quick-pick recipients from customer contacts</div>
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
                      <div className="segmented compact" role="group" aria-label={`Send to ${c.name} as`}>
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

      {LISTS.filter(([key]) => visibleLists.has(key)).map(([key, label]) => (
        <RecipientField
          key={key}
          id={`customer-email-${key}`}
          label={label}
          required={key === 'to'}
          labelEnd={key === 'to' && (!visibleLists.has('cc') || !visibleLists.has('bcc')) ? (
            <span className="recipient-toggles">
              {!visibleLists.has('cc') && (
                <button type="button" className="link-btn small" onClick={() => setShowCc(true)}>+ Cc</button>
              )}
              {!visibleLists.has('bcc') && (
                <button type="button" className="link-btn small" onClick={() => setShowBcc(true)}>+ Bcc</button>
              )}
            </span>
          ) : null}
          {...lists.field(key)}
          serverError={fieldErrors[key]}
        />
      ))}

      <div className="field">
        <label htmlFor="customer-email-subject">Subject *</label>
        <input id="customer-email-subject" required maxLength={255} value={subject} onChange={(e) => setSubject(e.target.value)} />
        {fieldErrors.subject && <div className="field-error">{fieldErrors.subject}</div>}
      </div>
      <div className="field">
        <label htmlFor="customer-email-message">Message *</label>
        <textarea
          id="customer-email-message"
          required
          rows={7}
          placeholder="Write your message to the customer…"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
        />
        {fieldErrors.message && <div className="field-error">{fieldErrors.message}</div>}
      </div>

      {(primaryAttachment || canSeeFiles) && (
        <div className="email-bundle">
          {primaryAttachment && (
            <div>
              <div className="proposal-block-label">Included automatically</div>
              <div className="email-deliverable">
                <div className="email-deliverable-main">
                  <span className="chip subtle">Included</span>
                  <strong>{primaryAttachment.fileName}</strong>
                </div>
                {primaryAttachment.previewPdf && (
                  <PdfButton
                    label={primaryAttachment.previewLabel || 'Preview PDF'}
                    fileName={primaryAttachment.fileName}
                    load={primaryAttachment.previewPdf}
                  />
                )}
                {primaryAttachment.hint && <div className="email-deliverable-hint">{primaryAttachment.hint}</div>}
              </div>
            </div>
          )}

          {canSeeFiles && (
            <div className={`field${primaryAttachment ? ' email-extra-block' : ' email-extra-block is-only'}`} style={{ marginBottom: 0 }}>
              <div className="proposal-block-label">{primaryAttachment ? 'Additional files (optional)' : 'Files to attach'}</div>
              {primaryAttachment && files.length > 0 && (
                <p className="muted small" style={{ margin: '0 0 6px' }}>
                  Only select supporting files here — the document above goes automatically.
                </p>
              )}
              {filesError ? (
                <p className="muted small" style={{ margin: 0 }}>The files here couldn’t be loaded, so none can be added. The email can still go.</p>
              ) : files.length === 0 ? (
                <p className="muted small" style={{ margin: 0 }}>
                  {primaryAttachment ? 'No extra supporting files attached.' : 'No files are attached here yet.'}
                </p>
              ) : (
                <div className="email-files-list">
                  {files.map((d) => {
                    const picked = chosen.has(d.id)
                    const labelInfo = formatEmailAttachmentOption(d, formatFileSize)
                    return (
                      <label key={d.id} className={`file-choice is-choice${picked ? ' is-picked' : ''}`}>
                        <input type="checkbox" checked={picked} onChange={() => toggleFile(d.id)} />
                        <span>{labelInfo.primary}</span>
                        {labelInfo.meta && <span className="muted small">{labelInfo.meta}</span>}
                      </label>
                    )
                  })}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {options.map((o) => (
        <div key={o.key} style={{ marginBottom: 8 }}>
          <label className="inline-check">
            <input type="checkbox" checked={ticked[o.key]} onChange={(e) => setTicked({ ...ticked, [o.key]: e.target.checked })} />
            {o.label}
          </label>
        </div>
      ))}

      <div className="email-receipt" aria-live="polite">
        <div>
          <strong>Sending:</strong> {attachmentsSummary}
        </div>
        <div>
          <strong>Recipients:</strong>{' '}
          {lists.preview.to.join(', ') || <span className="muted">add a recipient above</span>}
          {from ? ` (from ${from})` : ''}
        </div>
        {lists.preview.cc.length > 0 && <div><strong>Cc:</strong> {lists.preview.cc.join(', ')}</div>}
        {lists.preview.bcc.length > 0 && <div><strong>Bcc:</strong> {lists.preview.bcc.join(', ')}</div>}
        {draft.marks_sent && marksSentNote && <div className="muted small" style={{ marginTop: 2 }}>{marksSentNote}</div>}
      </div>

      <ErrorBanner error={error} />
      <AddressNeeded error={error} clientId={clientId} onSaved={() => setError(null)} />

      <div className="form-actions">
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
  excludeFile, clientId = null, primaryAttachment = null, marksSentNote, optionsFor,
}) {
  const [sending, setSending] = useState(false)
  const draftQuery = useQuery(['customer-email-draft', orgId, subject.type, subject.id], draftFn, { staleTime: 0 })
  // Same key as the record's DocumentPanel, so both share one request.
  const filesQuery = useQuery(
    ['documents', orgId, subject.type, subject.id],
    ({ signal }) => documentsApi.listForSubject(orgId, subject.type, subject.id, { signal }),
    { enabled: canSeeFiles },
  )
  const draft = draftQuery.data
  // Both may depend on what the draft says (its file's name, whether it can be paid online).
  const attachment = typeof primaryAttachment === 'function' ? draft && primaryAttachment(draft) : primaryAttachment
  // The record's own PDF goes with the email anyway: it isn't offered again.
  const files = (filesQuery.data?.data ?? []).filter(
    (d) => d.current_version && !excludeIds.includes(d.id) && !excludeFile?.(d),
  )
  // A file list that fails to load doesn't stop the email: the record's own file goes anyway.
  const loading = draftQuery.loading || (canSeeFiles && filesQuery.loading && !filesQuery.error)

  return (
    <div className="inline-panel">
      <div className="form-panel-head">
        <div>
          <h3>{title}</h3>
          {note && <p className="form-panel-sub">{note}</p>}
        </div>
        {(loading || !draft || draft.emailable) && (
          <button type="button" className="btn secondary small-btn" onClick={onCancel} disabled={sending}>Close</button>
        )}
      </div>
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
            clientId={clientId}
            primaryAttachment={attachment}
            marksSentNote={marksSentNote}
            options={optionsFor?.(draft) ?? []}
            onSending={setSending}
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
  const uploaded = isUploadedProposal(proposal)
  return {
    title: `Email proposal · ${proposal.proposal_no} v${proposal.version_no}`,
    clientId: proposal.client?.id || proposal.client_id || null,
    primaryAttachment: uploaded
      ? (proposal.file
          ? {
              fileName: proposal.file.file_name || 'Proposal file',
              hint: 'Uploaded proposal file · sent as-is',
              previewLabel: 'View file',
              previewPdf: () => proposalsApi.pdf(orgId, proposal.id),
            }
          : null)
      : {
          fileName: `${proposal.proposal_no} v${proposal.version_no}.pdf`,
          hint: proposal.pdf_document_id
            ? 'Stored proposal PDF · sent automatically'
            : 'Generated with your company letterhead · sent automatically',
          previewLabel: proposal.status === 'draft' ? 'Preview PDF' : 'View PDF',
          previewPdf: () => proposalsApi.pdf(orgId, proposal.id),
        },
    marksSentNote: 'Sending also marks this proposal as sent, so it can’t be changed afterwards. Revise it to make a new version.',
    subject: { type: DOCUMENT_SUBJECTS.proposal, id: proposal.id },
    excludeIds: proposalSentFileIds(proposal),
    excludeFile: (doc) => isProposalOwnFile(proposal, doc),
    draftFn: ({ signal }) => proposalsApi.emailDraft(orgId, proposal.id, { signal }),
    sendFn: (body) => proposalsApi.email(orgId, proposal, body),
    notEmailable: `This proposal can't be emailed while it is ${proposal.status.replaceAll('_', ' ')}.`,
  }
}

// The form's props for a quotation.
export function quotationEmailProps(orgId, quote) {
  return {
    title: `Email quotation · ${quote.quote_no} rev ${quote.revision_no}`,
    clientId: quote.client?.id || null,
    primaryAttachment: {
      fileName: `${quote.quote_no} rev ${quote.revision_no}.pdf`,
      hint: quote.pdf_document_id
        ? 'Stored quotation PDF · sent automatically'
        : 'Generated with your company letterhead · sent automatically',
      previewLabel: ['draft', 'pending_approval', 'approved'].includes(quote.status) ? 'Preview PDF' : 'View PDF',
      previewPdf: () => quotationsApi.pdf(orgId, quote.id),
    },
    excludeIds: quote.pdf_document_id ? [quote.pdf_document_id] : [],
    excludeFile: (doc) => isQuotationOwnFile(quote, doc),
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
    clientId: contract.client?.id || null,
    subject: { type: DOCUMENT_SUBJECTS.contract, id: contract.id },
    draftFn: ({ signal }) => contractsApi.emailDraft(orgId, contract.id, { signal }),
    sendFn: (body) => contractsApi.email(orgId, contract.id, body),
    notEmailable: `This contract can't be emailed while it is ${contract.status.replaceAll('_', ' ')}.`,
  }
}
