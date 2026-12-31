import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { offeringsApi, proposalsApi } from '@/features/sales/api.js'
import { DOCUMENT_SUBJECTS, documentsApi, uploadDocument } from '@/features/documents/api.js'
import DocumentPanel from '@/features/documents/components/DocumentPanel.jsx'
import useOwners from '@/features/customers/useOwners.js'
import { formatMoney } from '@/features/customers/utils.js'
import CustomerEmailForm, { proposalEmailProps } from '@/features/sales/components/CustomerEmailForm.jsx'
import PdfButton from '@/features/sales/components/PdfButton.jsx'
import QuotationItemsEditor, { itemToRow, newItem, rowsToItems } from '@/features/sales/components/QuotationItemsEditor.jsx'
import {
  OPEN_PROPOSAL_STATUSES,
  OPEN_STAGES,
  PROPOSAL_EVENT_LABELS,
  PROPOSAL_FILE_ACCEPT,
  eligibleProposalFiles,
  formatDateTime,
  groupProposalEvents,
  isUploadedProposal,
  proposalDraftGap,
  proposalFileType,
  proposalLabel,
  proposalStatusText,
} from '@/features/sales/utils.js'
import { useHoldLive } from '@/shared/api/liveHold.js'
import { getFieldErrors } from '@/shared/api/errors.js'
import { invalidate, useLookup, useQuery } from '@/shared/api/useQuery.js'
import AddressNeeded from '@/features/customers/components/AddressNeeded.jsx'
import ErrorBanner from '@/shared/components/ErrorBanner.jsx'
import { PanelSkeleton } from '@/shared/components/Skeleton.jsx'
import StatusBadge from '@/shared/components/StatusBadge.jsx'
import { formatDate } from '@/shared/utils/format.js'

// Revenue keeps moments in UTC without saying so.
const asUtc = (iso) => (iso && !/(Z|[+-]\d\d:?\d\d)$/.test(iso) ? `${iso}Z` : iso)

const SECTIONS = [
  ['requirements', 'Requirements', 'What the customer needs. Starts from the requirements written down on the lead’s calls.', 'Key goals, requirements, or background from your calls…'],
  ['scope', 'Scope of work', 'What we will do, and what is not included.', 'Deliverables, responsibilities, and what is excluded…'],
  ['timeline', 'Timeline', 'Phases and dates.', 'e.g. Week 1 kickoff, Weeks 2–4 implementation, Week 5 handover…'],
  ['terms', 'Terms', 'Payment, validity and other terms.', 'e.g. Valid for 30 days; 50% advance on approval…'],
]

const SOURCE_MODES = [
  ['online', 'Build PDF in Growth Management'],
  ['uploaded', 'Upload your own file'],
]

function Editor({ orgId, proposal, onSaved, onCancel }) {
  const clientId = proposal.client?.id || null
  const { data: offerings = [] } = useLookup(['offerings-all', orgId], ({ signal }) => offeringsApi.listAll(orgId, { signal }))
  const uploaded = isUploadedProposal(proposal)
  // An uploaded proposal's file says the scope and timeline; the services and prices still give the value.
  const sections = uploaded ? SECTIONS.filter(([key]) => key !== 'scope' && key !== 'timeline') : SECTIONS
  const [form, setForm] = useState(() => ({
    title: proposal.title,
    ...Object.fromEntries(sections.map(([key]) => [key, proposal[key] || ''])),
  }))
  const [rows, setRows] = useState(() => (proposal.items.length ? proposal.items.map(itemToRow) : [newItem()]))
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)
  const fieldErrors = getFieldErrors(error)
  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }))

  async function handleSubmit(e) {
    e.preventDefault()
    setError(null)
    setSaving(true)
    try {
      const items = rowsToItems(rows.filter((r) => r.offering_id), offerings, { forProposal: true })
      onSaved(await proposalsApi.update(orgId, proposal, { ...form, title: form.title.trim(), items }))
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  const servicesBlock = (
    <div className={uploaded ? undefined : 'form-subsection'}>
      <div className="form-subsection-title">Services &amp; estimate{uploaded ? ' *' : ''}</div>
      <p className="form-subsection-hint">
        {uploaded
          ? 'The services and prices from your file. They set the deal value and copy into the quotation — the customer receives your file only.'
          : 'Prices are before tax. Included in your proposal PDF and copied into the quotation when accepted.'}
      </p>
      <QuotationItemsEditor rows={rows} setRows={setRows} offerings={offerings} orgId={orgId} forProposal />
    </div>
  )

  const sectionsBlock = sections.map(([key, label, hint, placeholder]) => (
    <div className="field" key={key}>
      <label htmlFor={`proposal-${key}`}>{label}</label>
      <textarea
        id={`proposal-${key}`}
        rows={key === 'terms' || uploaded ? 3 : 4}
        placeholder={placeholder}
        value={form[key]}
        onChange={(e) => set(key, e.target.value)}
      />
      <div className="hint">{hint}</div>
    </div>
  ))

  return (
    <form className="inline-panel" onSubmit={handleSubmit}>
      <div className="form-panel-head">
        <div>
          <h3>Edit {proposalLabel(proposal)}</h3>
          <p className="form-panel-sub">
            {uploaded
              ? 'Add the priced services behind your file, plus any internal notes.'
              : 'Update what builds the proposal PDF. Changes remain a draft until sent.'}
          </p>
        </div>
        <button type="button" className="btn secondary small-btn" onClick={onCancel} disabled={saving}>Close</button>
      </div>

      <div className="form-narrow">
        <div className="field">
          <label htmlFor="proposal-title">Title *</label>
          <input
            id="proposal-title"
            required
            maxLength={255}
            placeholder="e.g. Annual IT Managed Services Proposal"
            value={form.title}
            onChange={(e) => set('title', e.target.value)}
          />
          {fieldErrors.title && <div className="field-error">{fieldErrors.title}</div>}
        </div>
        {!uploaded && sectionsBlock}
      </div>

      {servicesBlock}

      {uploaded && sections.length > 0 && (
        <div className="form-subsection form-narrow">
          <div className="form-subsection-title">Internal notes &amp; terms (optional)</div>
          <p className="form-subsection-hint">Kept inside Growth Management for context and carried into the quotation — not added to your uploaded file.</p>
          {sectionsBlock}
        </div>
      )}

      <ErrorBanner error={error} />
      <AddressNeeded error={error} clientId={clientId} onSaved={() => setError(null)} />

      <div className="form-actions">
        <button className="btn" type="submit" disabled={saving} aria-busy={saving}>{saving ? 'Saving…' : 'Save draft'}</button>
        <button type="button" className="btn secondary" onClick={onCancel} disabled={saving}>Cancel</button>
      </div>
    </form>
  )
}

// A note the customer gave (feedback, a reason to reject, words with a yes) or why we revise.
function NoteForm({ title, label, placeholder = '', required, submitLabel, danger, clientId = null, onSubmit, onCancel }) {
  const [text, setText] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState(null)

  async function handleSubmit(e) {
    e.preventDefault()
    setError(null)
    setSaving(true)
    try {
      await onSubmit(text.trim())
    } catch (err) {
      setError(err)
      setSaving(false)
    }
  }

  return (
    <form className="inline-panel" onSubmit={handleSubmit}>
      <div className="form-panel-head">
        <h3>{title}</h3>
        <button type="button" className="btn secondary small-btn" onClick={onCancel} disabled={saving}>Close</button>
      </div>
      <div className="form-narrow">
        <div className="field" style={{ marginBottom: 0 }}>
          <label htmlFor="proposal-note">{label}{required ? ' *' : ''}</label>
          <textarea
            id="proposal-note"
            rows={3}
            required={required}
            maxLength={5000}
            placeholder={placeholder}
            value={text}
            onChange={(e) => setText(e.target.value)}
          />
        </div>
      </div>
      <ErrorBanner error={error} />
      <AddressNeeded error={error} clientId={clientId} onSaved={() => setError(null)} />
      <div className="form-actions">
        <button className={`btn${danger ? ' danger' : ''}`} type="submit" disabled={saving} aria-busy={saving}>{submitLabel}</button>
        <button type="button" className="btn secondary" onClick={onCancel} disabled={saving}>Cancel</button>
      </div>
    </form>
  )
}

function History({ orgId, proposal }) {
  const { ownerName } = useOwners(orgId)
  const [showAll, setShowAll] = useState(false)
  const { data: events, error, loading, reload } = useQuery(
    ['proposal-events', orgId, proposal.id, proposal.version],
    ({ signal }) => proposalsApi.events(orgId, proposal.id, { signal }),
  )
  if (loading) return <PanelSkeleton />
  if (error) return <ErrorBanner error={error} onRetry={reload} />
  const raw = events || []
  const grouped = groupProposalEvents(raw)
  const rows = showAll ? raw : grouped
  if (rows.length === 0) {
    return <p className="muted small" style={{ margin: '10px 0 0' }}>No activity recorded yet.</p>
  }
  return (
    <div className="proposal-history-body">
      {grouped.length < raw.length && (
        <div className="proposal-history-toolbar">
          <span className="muted small">
            {showAll ? `Showing all ${raw.length} events` : `Showing ${grouped.length} milestones (${raw.length} total events)`}
          </span>
          <button type="button" className="link-btn small" onClick={() => setShowAll((s) => !s)}>
            {showAll ? 'Group repeated edits' : `Show all ${raw.length} events`}
          </button>
        </div>
      )}
      <ol className="proposal-history-list">
        {rows.map((e) => (
          <li key={e.id} className="proposal-history-item">
            <div className="proposal-history-main">
              <div className="proposal-history-title">
                <strong>{PROPOSAL_EVENT_LABELS[e.event] || e.event}</strong>
                {e.repeatCount > 1 && <span className="chip subtle">×{e.repeatCount}</span>}
                {e.actor_user_id && <span className="muted small">by {ownerName(e.actor_user_id)}</span>}
              </div>
              {e.event === 'emailed' && e.data?.to?.length > 0 && (
                <div className="muted small">To {e.data.to.join(', ')}</div>
              )}
              {e.note && <div className="proposal-history-note">{e.note}</div>}
            </div>
            <div className="proposal-history-time">{formatDateTime(asUtc(e.occurred_at))}</div>
          </li>
        ))}
      </ol>
    </div>
  )
}

// What the customer receives for this proposal version: FBOS's generated PDF or the uploaded file.
function ProposalDeliverable({ orgId, proposal, uploaded, status, canChange, canUploadFiles, canSeeFiles = false, onChanged }) {
  const inputRef = useRef(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const file = proposal.file
  const docsQuery = useQuery(
    ['documents', orgId, DOCUMENT_SUBJECTS.proposal, proposal.id],
    ({ signal }) => documentsApi.listForSubject(orgId, DOCUMENT_SUBJECTS.proposal, proposal.id, { signal }),
    { enabled: Boolean(uploaded && orgId && canSeeFiles && canChange && canUploadFiles) },
  )
  const existingFiles = uploaded ? eligibleProposalFiles(proposal, docsQuery.data?.data) : []

  async function upload(e) {
    const picked = e.target.files?.[0]
    e.target.value = ''
    if (!picked) return
    const type = proposalFileType(picked)
    if (!type) {
      setError(new Error('The proposal file must be a PDF or a Word document (.pdf, .doc or .docx).'))
      return
    }
    setBusy(true)
    setError(null)
    try {
      // Some browsers give Word files no type: name it, so documents and revenue know what it is.
      const typed = picked.type === type ? picked : new File([picked], picked.name, { type })
      const doc = await uploadDocument(orgId, typed, {
        categoryCode: 'attachment',
        title: `Proposal file · ${proposalLabel(proposal)}`,
        subjectType: DOCUMENT_SUBJECTS.proposal,
        subjectId: proposal.id,
      })
      invalidate(['documents', orgId, DOCUMENT_SUBJECTS.proposal, proposal.id])
      onChanged(await proposalsApi.setFile(orgId, proposal, doc.id))
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  async function chooseExisting(docId) {
    if (!docId) return
    setBusy(true)
    setError(null)
    try {
      onChanged(await proposalsApi.setFile(orgId, proposal, docId))
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  async function remove() {
    if (!window.confirm('Stop using this file as the proposal? It stays under Supporting attachments below.')) return
    setBusy(true)
    setError(null)
    try {
      onChanged(await proposalsApi.clearFile(orgId, proposal))
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }

  if (!uploaded) {
    const missingContent = status === 'draft' && !(proposal.scope || '').trim() && proposal.items.length === 0
    return (
      <div className="proposal-deliverable">
        <div className="proposal-deliverable-body">
          <div className="proposal-block-label">Customer deliverable</div>
          <div className="proposal-deliverable-file">
            <span className="chip subtle">PDF</span>
            <strong>{proposalLabel(proposal)}.pdf</strong>
            <span className="muted small">Built automatically from Growth Management</span>
          </div>
          <p className="proposal-deliverable-hint">
            {missingContent
              ? 'Add a scope of work or priced services below so Growth Management can build this PDF with your company letterhead.'
              : status === 'draft'
                ? 'Generated from your scope and priced services below using your company letterhead.'
                : 'Final proposal PDF copy kept for this version.'}
          </p>
        </div>
        <div className="proposal-deliverable-actions">
          <PdfButton
            label={status === 'draft' ? 'Preview PDF' : 'View PDF'}
            load={() => proposalsApi.pdf(orgId, proposal.id)}
          />
        </div>
      </div>
    )
  }

  return (
    <div className={`proposal-deliverable${!file ? ' is-missing' : ''}`}>
      <div className="proposal-deliverable-body">
        <div className="proposal-block-label">Customer deliverable</div>
        {file ? (
          <>
            <div className="proposal-deliverable-file">
              <span className="chip subtle">{file.mime_type === 'application/pdf' ? 'PDF' : 'Word'}</span>
              <strong>{file.file_name || 'Proposal file'}</strong>
            </div>
            <p className="proposal-deliverable-hint">
              Sent to the customer as-is. Any services and pricing below stay internal for deal value and creating the quotation.
            </p>
          </>
        ) : (
          <>
            <div className="proposal-deliverable-file">
              <strong>No proposal file selected yet</strong>
            </div>
            <p className="proposal-deliverable-hint">
              Upload the PDF or Word file (.doc or .docx) to send, or pick one already in Supporting attachments below.
            </p>
          </>
        )}
        {canChange && !canUploadFiles && (
          <p className="proposal-deliverable-hint">Ask someone who can upload documents to add the file.</p>
        )}
        {error && <ErrorBanner error={error} />}
      </div>
      <div className="proposal-deliverable-actions">
        {file && (
          <PdfButton
            label="View file"
            fileName={file.file_name}
            load={() => proposalsApi.pdf(orgId, proposal.id)}
          />
        )}
        {canChange && canUploadFiles && (
          <>
            <input ref={inputRef} type="file" accept={PROPOSAL_FILE_ACCEPT} onChange={upload} hidden />
            <button type="button" className={`btn ${file ? 'secondary ' : ''}small-btn`} disabled={busy} aria-busy={busy} onClick={() => inputRef.current?.click()}>
              {busy ? 'Uploading…' : file ? 'Replace file' : 'Upload file'}
            </button>
            {existingFiles.length > 0 && (
              <select
                aria-label="Use an existing file"
                value=""
                disabled={busy}
                onChange={(e) => e.target.value && chooseExisting(e.target.value)}
              >
                <option value="">Use an existing file…</option>
                {existingFiles.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.current_version?.file_name || d.title}
                  </option>
                ))}
              </select>
            )}
            {file && <button type="button" className="btn danger-outline small-btn" disabled={busy} onClick={remove}>Remove</button>}
          </>
        )}
      </div>
    </div>
  )
}

function ProposalCard({ orgId, proposal, canManage, canSeeFiles, canUploadFiles, opportunityOpen, onChanged, onEmailed }) {
  const navigate = useNavigate()
  const [panel, setPanel] = useState(null) // edit | email | feedback | revise | accept | reject
  // The card is keyed by the proposal's version: a change elsewhere would close the open panel.
  useHoldLive(panel !== null)
  const [showHistory, setShowHistory] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(null)
  const status = proposal.status
  const awaiting = ['sent', 'under_discussion'].includes(status)
  const uploaded = isUploadedProposal(proposal)
  const draftGap = status === 'draft' ? proposalDraftGap(proposal) : null

  // A form's action: its error shows in the form.
  async function run(action) {
    setError(null)
    setBusy(true)
    try {
      const result = await action()
      setPanel(null)
      onChanged(result)
      return result
    } finally {
      setBusy(false)
    }
  }
  // A button's action: its error shows above the buttons.
  const act = (action) => run(action).catch(setError)

  async function makeQuotation() {
    try {
      const quote = await run(() => proposalsApi.quote(orgId, proposal))
      invalidate(['quotations', orgId])
      navigate(`/quotations/${quote.id}`)
    } catch (err) {
      setError(err)
    }
  }

  const buttons = []
  const currentSource = uploaded ? 'uploaded' : 'online'
  async function switchSource(next) {
    if (next === currentSource) return
    if (next === 'online' && proposal.file && !window.confirm('Build the PDF in Growth Management instead? The uploaded file stays under Supporting attachments below, and the generated PDF will go to the customer.')) return
    await act(() => proposalsApi.update(orgId, proposal, { source: next }))
  }

  if (canManage && status === 'draft') {
    buttons.push(
      <button key="edit" className="btn small-btn" onClick={() => setPanel('edit')}>
        {uploaded && proposal.items.length === 0 ? 'Add services and prices' : 'Edit'}
      </button>,
      <button key="email" className="btn small-btn" disabled={busy || Boolean(draftGap)} title={draftGap || undefined} onClick={() => setPanel('email')}>
        Email to customer
      </button>,
      <button key="send" className="btn secondary small-btn" disabled={busy || Boolean(draftGap)} title={draftGap || undefined} onClick={() => act(() => proposalsApi.send(orgId, proposal))}>
        Mark as sent
      </button>,
    )
  }
  if (canManage && awaiting) {
    buttons.push(
      <button key="accept" className="btn small-btn" onClick={() => setPanel('accept')}>Accepted…</button>,
      <button key="feedback" className="btn secondary small-btn" onClick={() => setPanel('feedback')}>Customer feedback…</button>,
      <button key="revise" className="btn secondary small-btn" onClick={() => setPanel('revise')}>Revise…</button>,
      <button key="emailAgain" className="btn secondary small-btn" onClick={() => setPanel('email')}>Email again</button>,
      <button key="reject" className="btn danger-outline small-btn" onClick={() => setPanel('reject')}>Rejected…</button>,
    )
  }
  if (canManage && status === 'rejected' && opportunityOpen) {
    buttons.push(<button key="revise" className="btn small-btn" onClick={() => setPanel('revise')}>Revise…</button>)
  }
  if (status === 'accepted') {
    if (proposal.quotation_id) {
      buttons.push(
        <button key="quote" className="btn small-btn" onClick={() => navigate(`/quotations/${proposal.quotation_id}`)}>Open quotation</button>,
      )
    } else if (canManage && opportunityOpen) {
      buttons.push(
        <button key="quote" className="btn small-btn" disabled={busy} onClick={makeQuotation}>Create quotation</button>,
      )
    }
  }
  const briefFields = uploaded
    ? [['requirements', 'Requirements'], ['terms', 'Internal notes & terms']]
    : SECTIONS.map(([key, label]) => [key, label])
  const emptyBriefText = status === 'draft' ? 'Not added yet' : 'Not included'
  const milestoneLabel = status === 'accepted'
    ? 'Accepted'
    : status === 'rejected'
      ? 'Rejected'
      : proposal.sent_at
        ? 'Sent'
        : 'Status since'
  const milestoneDate = status === 'accepted' || status === 'rejected'
    ? formatDate(asUtc(proposal.decided_at || proposal.sent_at || proposal.created_at))
    : proposal.sent_at
      ? formatDate(asUtc(proposal.sent_at))
      : formatDate(asUtc(proposal.created_at))
  const feedbackTitle = status === 'rejected'
    ? 'Rejection reason'
    : status === 'accepted'
      ? 'Customer confirmation note'
      : 'Customer feedback'

  return (
    <div className="proposal-view">
      <div className="proposal-head">
        <div className="proposal-head-main">
          <div className="proposal-title-row">
            <h3>{proposal.title}</h3>
            <StatusBadge status={status} label={proposalStatusText(proposal)} />
          </div>
          <div className="proposal-meta">
            <span className="chip">{proposalLabel(proposal)}</span>
            {proposal.created_at && <span className="proposal-meta-item">Created {formatDate(asUtc(proposal.created_at))}</span>}
          </div>
        </div>
        {canManage && status === 'draft' && (
          <div className="proposal-format">
            <div className="segmented" role="group" aria-label="Proposal format">
              {SOURCE_MODES.map(([key, label]) => {
                const active = currentSource === key
                return (
                  <button
                    key={key}
                    type="button"
                    className={active ? 'active' : ''}
                    aria-pressed={active}
                    disabled={busy}
                    onClick={() => switchSource(key)}
                  >
                    {label}
                  </button>
                )
              })}
            </div>
            <span className="proposal-format-caption">
              {uploaded ? 'Sending your uploaded file' : 'Growth Management builds the PDF for you'}
            </span>
          </div>
        )}
      </div>

      <dl className="proposal-facts">
        <div className="proposal-fact">
          <dt>Prepared for</dt>
          <dd>
            {proposal.client?.id ? (
              <Link to={`/customers/${proposal.client.id}`}>{proposal.client.name}</Link>
            ) : (
              proposal.client?.name || '—'
            )}
          </dd>
        </div>
        <div className="proposal-fact">
          <dt>Format</dt>
          <dd>{uploaded ? 'Uploaded file' : 'Generated PDF'}</dd>
        </div>
        <div className="proposal-fact">
          <dt>Estimate (before tax)</dt>
          <dd>
            <strong>{formatMoney(proposal.total)}</strong>
            <span className="proposal-fact-sub">
              {proposal.items.length
                ? `${proposal.items.length} service${proposal.items.length === 1 ? '' : 's'}`
                : 'No services added'}
            </span>
          </dd>
        </div>
        <div className="proposal-fact">
          <dt>{milestoneLabel}</dt>
          <dd>
            {milestoneDate}
            {(status === 'accepted' || status === 'rejected') && proposal.sent_at && (
              <span className="proposal-fact-sub">Sent {formatDate(asUtc(proposal.sent_at))}</span>
            )}
          </dd>
        </div>
        {(proposal.quotation_id || proposal.replaced_by) && (
          <div className="proposal-fact">
            <dt>{proposal.quotation_id ? 'Next step' : 'Superseded by'}</dt>
            <dd>
              {proposal.quotation_id ? (
                <Link to={`/quotations/${proposal.quotation_id}`}>Open quotation</Link>
              ) : (
                `Version ${proposal.replaced_by.version_no}`
              )}
            </dd>
          </div>
        )}
      </dl>

      {proposal.revision_note && (
        <div className="alert info" style={{ whiteSpace: 'pre-line', marginBottom: 14 }}>
          <strong>Why this version was revised:</strong> {proposal.revision_note}
        </div>
      )}
      {proposal.customer_feedback && status !== 'draft' && (
        <div className={`alert ${status === 'rejected' ? 'warn' : 'info'}`} style={{ whiteSpace: 'pre-line', marginBottom: 14 }}>
          <strong>{feedbackTitle}:</strong> {proposal.customer_feedback}
        </div>
      )}

      <ProposalDeliverable
        orgId={orgId}
        proposal={proposal}
        uploaded={uploaded}
        status={status}
        canChange={canManage && status === 'draft'}
        canUploadFiles={canUploadFiles}
        canSeeFiles={canSeeFiles}
        onChanged={onChanged}
      />

      <div className="proposal-section-card">
        <div className="proposal-card-head">
          <div>
            <h4>Proposal brief</h4>
            <p className="proposal-card-sub">
              {uploaded
                ? 'Internal notes kept in Growth Management — scope and timeline come from your uploaded file.'
                : 'Sections included in the generated proposal PDF.'}
            </p>
          </div>
          {canManage && status === 'draft' && panel !== 'edit' && (
            <button type="button" className="btn secondary small-btn" onClick={() => setPanel('edit')}>
              Edit brief
            </button>
          )}
        </div>
        {uploaded && !proposal.requirements && !proposal.terms ? (
          <div className="proposal-empty-row">
            <span className="muted small">
              No internal requirements or terms recorded yet.
            </span>
          </div>
        ) : (
          <div className="proposal-brief-grid">
            {briefFields.map(([key, label]) => {
              const text = (proposal[key] || '').trim()
              return (
                <div key={key} className="proposal-brief-cell">
                  <div className="proposal-brief-label">{label}</div>
                  {text ? (
                    <div className="proposal-section-body">{proposal[key]}</div>
                  ) : (
                    <div className="proposal-brief-empty">{emptyBriefText}</div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

      <div className="proposal-section-card">
        <div className="proposal-card-head">
          <div>
            <h4>Services &amp; estimate</h4>
            <p className="proposal-card-sub">
              {uploaded
                ? 'Internal pricing only — sets deal value and copies into the quotation (not added to your file).'
                : 'Included in the generated PDF with prices before tax.'}
            </p>
          </div>
          {canManage && status === 'draft' && panel !== 'edit' && (
            <button type="button" className="btn secondary small-btn" onClick={() => setPanel('edit')}>
              {proposal.items.length === 0 ? 'Add services' : 'Edit services'}
            </button>
          )}
        </div>
        {proposal.items.length > 0 ? (
          <table className="proposal-services-table">
            <thead>
              <tr><th>Service</th><th className="num">Qty</th><th className="num">Rate</th><th className="num">Amount</th></tr>
            </thead>
            <tbody>
              {proposal.items.map((i) => (
                <tr key={i.line_no}>
                  <td>
                    <div className="proposal-service-name">{i.offering_name}</div>
                    {i.description && i.description !== i.offering_name && (
                      <div className="proposal-service-desc">{i.description}</div>
                    )}
                  </td>
                  <td className="num">{i.quantity} {i.unit}</td>
                  <td className="num">{formatMoney(i.unit_price)}</td>
                  <td className="num">{formatMoney(i.amount)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="total">
                <td colSpan={3}>Estimated total (before tax)</td>
                <td className="num">{formatMoney(proposal.total)}</td>
              </tr>
            </tfoot>
          </table>
        ) : (
          <div className="proposal-empty-row">
            <span className="muted small">
              No priced services added yet. Add services to calculate the deal value and carry lines into the quotation.
            </span>
          </div>
        )}
      </div>

      {draftGap && !panel && (
        <div className="alert warn" role="status" style={{ marginTop: 14 }}>
          <strong>Before sending:</strong> {draftGap}
        </div>
      )}

      {error && <ErrorBanner error={error} />}
      <AddressNeeded error={error} clientId={proposal.client?.id} onSaved={() => setError(null)} />
      {buttons.length > 0 && <div className="proposal-actions-bar">{buttons}</div>}

      {panel === 'edit' && (
        <Editor orgId={orgId} proposal={proposal} onSaved={(saved) => { setPanel(null); onChanged(saved) }} onCancel={() => setPanel(null)} />
      )}
      {panel === 'email' && (
        <CustomerEmailForm
          orgId={orgId}
          {...proposalEmailProps(orgId, proposal)}
          canSeeFiles={canSeeFiles}
          onSent={(sent) => { setPanel(null); onChanged(sent.proposal); onEmailed?.(sent) }}
          onCancel={() => setPanel(null)}
        />
      )}
      {panel === 'feedback' && (
        <NoteForm
          title="What did the customer say?" label="Their feedback" required submitLabel="Save feedback"
          placeholder="Summarize questions, requested changes, or pricing comments…"
          onSubmit={(feedback) => run(() => proposalsApi.feedback(orgId, proposal, { feedback }))}
          onCancel={() => setPanel(null)}
        />
      )}
      {panel === 'revise' && (
        <NoteForm
          title={`Revise into v${proposal.version_no + 1}`} label="What changes and why (blank: the customer's feedback)"
          placeholder="e.g. Updated Phase 2 deliverables and revised pricing…"
          submitLabel="Create new version"
          onSubmit={(note) => run(() => proposalsApi.revise(orgId, proposal, note ? { note } : {}))}
          onCancel={() => setPanel(null)}
        />
      )}
      {panel === 'accept' && (
        <NoteForm
          title="The customer accepted the proposal" label="Anything they said" submitLabel="Mark accepted"
          placeholder="Optional note from the customer’s confirmation…"
          clientId={proposal.client?.id}
          onSubmit={(note) => run(() => proposalsApi.accept(orgId, proposal, note ? { note } : {}))}
          onCancel={() => setPanel(null)}
        />
      )}
      {panel === 'reject' && (
        <NoteForm
          title="The customer rejected the proposal" label="Why" required danger submitLabel="Mark rejected"
          placeholder="e.g. Chose competitor, postponed project, over budget…"
          onSubmit={(reason) => run(() => proposalsApi.reject(orgId, proposal, { reason }))}
          onCancel={() => setPanel(null)}
        />
      )}

      <div className="proposal-secondary">
        {canSeeFiles && (
          <div className="proposal-attachments">
            <DocumentPanel
              orgId={orgId}
              subjectType={DOCUMENT_SUBJECTS.proposal}
              subjectId={proposal.id}
              title="Supporting attachments (optional)"
              subtitle="Brochures or supporting documents sent alongside the proposal — never upload the proposal itself here."
              canAttach={canManage && canUploadFiles && OPEN_PROPOSAL_STATUSES.includes(status)}
              defaultCategory="attachment"
              emptyText="No supporting attachments yet."
              embedded
              collapsible
              rowAction={uploaded && canManage && status === 'draft' && canUploadFiles
                ? (doc) => eligibleProposalFiles(proposal, [doc]).length > 0 && (
                  <button
                    type="button"
                    className="btn secondary small-btn"
                    disabled={busy}
                    onClick={() => act(() => proposalsApi.setFile(orgId, proposal, doc.id))}
                  >
                    Use as proposal
                  </button>
                )
                : undefined}
            />
          </div>
        )}

        <div className="proposal-history-wrap">
          <div className="proposal-history-head">
            <div>
              <strong>Activity timeline</strong>
              <p className="doc-embedded-sub">Edits, files, emails, and customer decisions on this version.</p>
            </div>
            <button
              type="button"
              className="btn secondary small-btn"
              aria-expanded={showHistory}
              onClick={() => setShowHistory((s) => !s)}
            >
              {showHistory ? 'Hide timeline' : 'Show timeline'}
            </button>
          </div>
          {showHistory && <History orgId={orgId} proposal={proposal} />}
        </div>
      </div>
    </div>
  )
}

/**
 * The opportunity's proposal: what we propose before the priced quotation. Shown on the
 * opportunity page and on the lead page (the salesperson's workspace), from the same component.
 * `onChanged()` runs after anything changes (the stage and timeline may have moved).
 */
export default function ProposalsSection({
  orgId, opportunity, canManage, onChanged, startSignal = 0, canSeeFiles = false, canUploadFiles = false,
}) {
  const listQuery = useQuery(
    ['proposals', orgId, opportunity.id],
    ({ signal }) => proposalsApi.list(orgId, opportunity.id, { signal }),
    { enabled: Boolean(orgId) },
  )
  const [starting, setStarting] = useState(false)
  const [error, setError] = useState(null)
  const [emailed, setEmailed] = useState(null)
  const proposals = listQuery.data?.data ?? []
  const current = proposals[0]
  const older = proposals.slice(1)
  const opportunityOpen = OPEN_STAGES.includes(opportunity.stage)
  const canStart = canManage && opportunityOpen && !proposals.some((p) => OPEN_PROPOSAL_STATUSES.includes(p.status))

  function changed() {
    invalidate(['proposals', orgId])
    listQuery.reload()
    onChanged?.()
  }

  // online: written in FBOS; uploaded: the team's own file, with the services and prices for the pipeline.
  async function start(source = 'online') {
    setError(null)
    setEmailed(null)
    setStarting(true)
    try {
      await proposalsApi.create(orgId, opportunity.id, { source })
      changed()
    } catch (err) {
      setError(err)
    } finally {
      setStarting(false)
    }
  }

  // The page’s “Start proposal” (its next step) asks for one: start it once the list is known.
  const handledSignal = useRef(0)
  useEffect(() => {
    if (!startSignal || startSignal === handledSignal.current || listQuery.loading || !canStart || starting) return
    handledSignal.current = startSignal
    start()
  })

  if (listQuery.loading) return <PanelSkeleton />
  return (
    <div>
      {listQuery.error && <ErrorBanner error={listQuery.error} onRetry={listQuery.reload} />}
      {error && <ErrorBanner error={error} />}
      <AddressNeeded error={error} clientId={opportunity.client?.id} onSaved={() => setError(null)} />
      {emailed && (
        <div className="alert success" role="status">
          Sent from {emailed.from_name} &lt;{emailed.from_address}&gt; to {emailed.to.join(', ')}
          {emailed.cc.length > 0 && <> · Cc {emailed.cc.join(', ')}</>}
          {emailed.bcc.length > 0 && <> · Bcc {emailed.bcc.join(', ')}</>}
          {' — '}
          {emailed.attachments.length
            ? `${emailed.attachments.length} file${emailed.attachments.length > 1 ? 's' : ''}: ${emailed.attachments.map((f) => f.file_name).join(', ')}`
            : 'no files'}
        </div>
      )}
      {!current ? (
        <div>
          <p className="muted" style={{ marginTop: 0 }}>
            No proposal yet. Write down what you will do for {opportunity.client?.name || 'the customer'}: the requirements from
            your calls come in on their own. Once they accept it, the quotation is made from it.
          </p>
          {canStart && (
            <div className="row-actions">
              <button className="btn" onClick={() => start('online')} disabled={starting} aria-busy={starting}>Write proposal</button>
              <button className="btn secondary" onClick={() => start('uploaded')} disabled={starting}>Upload proposal file</button>
            </div>
          )}
        </div>
      ) : (
        <>
          <ProposalCard
            key={`${current.id}-${current.version}`}
            orgId={orgId}
            proposal={current}
            canManage={canManage}
            canSeeFiles={canSeeFiles}
            canUploadFiles={canUploadFiles}
            opportunityOpen={opportunityOpen}
            onChanged={changed}
            onEmailed={setEmailed}
          />
          {canStart && (
            <div className="row-actions" style={{ marginTop: 12 }}>
              <button className="btn secondary small-btn" onClick={() => start('online')} disabled={starting}>Write a new proposal</button>
              <button className="btn secondary small-btn" onClick={() => start('uploaded')} disabled={starting}>Upload a new proposal file</button>
            </div>
          )}
        </>
      )}
      {older.length > 0 && (
        <div className="proposal-section-card" style={{ marginTop: 16 }}>
          <div className="proposal-card-head">
            <div>
              <h4>Earlier versions</h4>
              <p className="proposal-card-sub">Previous versions kept for reference.</p>
            </div>
          </div>
          <table className="proposal-services-table">
            <thead>
              <tr>
                <th>Version</th>
                <th>Title</th>
                <th>Format</th>
                <th>Status</th>
                <th className="num">Estimate</th>
                <th>Sent</th>
                <th aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {older.map((p) => (
                <tr key={p.id}>
                  <td><span className="chip">{proposalLabel(p)}</span></td>
                  <td>{p.title}</td>
                  <td className="muted small">{isUploadedProposal(p) ? 'Uploaded file' : 'Generated PDF'}</td>
                  <td><StatusBadge status={p.status} label={proposalStatusText(p)} /></td>
                  <td className="num">{formatMoney(p.total)}</td>
                  <td className="muted small">{p.sent_at ? formatDate(asUtc(p.sent_at)) : 'Not sent'}</td>
                  <td className="num">
                    {p.status !== 'draft' && (!isUploadedProposal(p) || p.file) && (
                      <PdfButton
                        label={isUploadedProposal(p) ? 'View file' : 'View PDF'}
                        fileName={p.file?.file_name}
                        load={() => proposalsApi.pdf(orgId, p.id)}
                      />
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  )
}
