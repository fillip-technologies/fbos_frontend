import { toDisplayDateTime } from '../../shared/utils/dates.js'
import { PROSPECT_SOURCES } from '../prospects/sources.js'

export const LEAD_STATUSES = ['new', 'contacted', 'qualified', 'converted', 'disqualified']
// Still being worked; converted (a quotation accepted) and disqualified are closed.
export const OPEN_LEAD_STATUSES = ['new', 'contacted', 'qualified']

// Delivery's task statuses and their labels (as delivery/utils.js words them), for the tasks
// about a lead: sales links to delivery by route only.
export const OPEN_TASK_STATUSES = ['draft', 'open', 'assigned', 'in_progress', 'blocked', 'on_hold', 'submitted', 'in_review', 'rework']
export const TASK_STATUS_LABELS = {
  draft: 'Draft', open: 'Open', assigned: 'Assigned', in_progress: 'In progress', blocked: 'Blocked', on_hold: 'On hold',
  submitted: 'Submitted', in_review: 'In review', rework: 'Needs rework', done: 'Done', cancelled: 'Cancelled',
}
// The person who handles a lead, as every lead screen calls them (the Fillip PDF, 5.2).
export const OUTREACH_LABEL = 'Assigned salesperson'
// The same person on an opportunity (the PDF's "salesperson ownership", 5.5).
export const SALESPERSON_LABEL = 'Salesperson'
// A lead's history (GET /leads/{id}/events), in words.
export const LEAD_EVENT_LABELS = {
  created: 'Added',
  claimed: 'Claimed',
  transferred: 'Passed on',
  released: 'Put back with the unclaimed leads',
  contacted: 'Contacted (first call logged)',
  qualified: 'Qualified',
  disqualified: 'Disqualified',
  reopened: 'Reopened',
  converted: 'Converted: the customer accepted a quotation',
  details_changed: 'Details corrected',
  enriched: 'Enriched with Apollo',
}
export const LEAD_SOURCES = {
  website: 'Website',
  referral: 'Referral',
  campaign: 'Campaign',
  walk_in: 'Walk-in',
  partner: 'Partner',
  other: 'Other',
}
// Where a lead came from when a prospect was added as a lead (the prospect's own source, kept as the lead's).
// Not offered when a lead is typed in by hand: only prospecting sets these.
export { PROSPECT_SOURCES }
// Every source a lead can show, for labels and for the leads list's source filter.
export const LEAD_SOURCE_LABELS = { ...LEAD_SOURCES, ...PROSPECT_SOURCES }
export const leadSourceLabel = (source) => LEAD_SOURCE_LABELS[source] || source || '—'
// Why a lead is dropped. The words follow the PDF's lost-lead reasons (5.7) where they mean the same.
export const DISQUALIFY_REASONS = {
  no_budget: 'Budget unavailable',
  no_need: 'No requirement',
  unreachable: 'No response',
  duplicate: 'Duplicate',
  competitor: 'Competitor selected',
  other: 'Other reasons',
}
export const CONSENT_CHANNELS = {
  website_form: 'Website form',
  phone: 'Phone call',
  email: 'Email',
  in_person: 'In person',
  whatsapp: 'WhatsApp',
}
export const DEFAULT_CONSENT_TEXT = 'I agree to be contacted about my enquiry.'

// Open stages can be set by hand; won comes from an accepted quotation, lost from "Mark lost".
export const OPEN_STAGES = ['qualification', 'proposal', 'negotiation']
export const STAGES = [...OPEN_STAGES, 'won', 'lost']
export const LOST_REASONS = {
  price: 'Price issue',
  competitor: 'Competitor selected',
  no_decision: 'No decision',
  timing: 'Timing',
  scope: 'Scope mismatch',
  other: 'Other reasons',
}

/** Why a lead was dropped, in words. Revenue records the reason's code: "no_budget" or "no_budget: <note>". */
export function disqualifyReasonText(text) {
  if (!text) return ''
  const [, code, note] = /^(\w+)(?::\s*([\s\S]*))?$/.exec(text) || []
  if (!DISQUALIFY_REASONS[code]) return text
  return note ? `${DISQUALIFY_REASONS[code]}: ${note}` : DISQUALIFY_REASONS[code]
}

/**
 * Why an opportunity was lost, in words. Revenue keeps the reason's code with the details:
 * "price | Competitor: Acme | Note: …", or "Lead disqualified: no_budget" when its lead was dropped.
 */
export function lostReasonText(text) {
  if (!text) return ''
  const fromLead = /^Lead disqualified: ([\s\S]*)$/.exec(text)
  if (fromLead) return `Lead disqualified: ${disqualifyReasonText(fromLead[1])}`
  const [reason, ...details] = text.split(' | ')
  return [LOST_REASONS[reason] || reason, ...details].join(' · ')
}

export const QUOTATION_STATUS_LABELS = {
  draft: 'Draft',
  pending_approval: 'Waiting for approval',
  approved: 'Approved',
  sent: 'Sent',
  changes_requested: 'Under discussion',
  accepted: 'Accepted',
  rejected: 'Rejected',
  withdrawn: 'Withdrawn',
  superseded: 'Replaced',
  not_chosen: 'Not chosen',
}
// Revising answers the customer: a new draft revision after they have seen this one.
export const REVISABLE_STATUSES = ['sent', 'rejected', 'changes_requested']
// Why we took a quotation back.
export const WITHDRAWAL_REASONS = {
  mistake: 'Sent by mistake',
  price_change: 'Price change',
  scope_change: 'Scope change',
  customer_request: 'Customer asked us to',
  other: 'Other',
}
// A quotation's history (GET /quotations/{id}/events), in words.
export const QUOTATION_EVENT_LABELS = {
  created: 'Created',
  submitted: 'Submitted',
  approved: 'Discount approved',
  sent: 'Marked as sent',
  emailed: 'Emailed to the customer',
  changes_requested: 'Customer asked for changes',
  revised: 'Revised',
  accepted: 'Customer accepted',
  rejected: 'Customer rejected',
  withdrawn: 'Withdrawn',
  not_chosen: 'Not chosen',
  validity_extended: 'Validity changed',
  renamed: 'Renamed',
  made_main: 'Made the main quotation',
}
// Over this discount (of the subtotal) a quotation is approved before it goes out: Send
// then sends it for approval instead.
export const APPROVAL_DISCOUNT_PCT = 20
export function needsDiscountApproval(quote) {
  const subtotal = Number(quote?.totals?.subtotal?.amount || 0)
  const discount = Number(quote?.totals?.discount_total?.amount || 0)
  return subtotal > 0 && (discount / subtotal) * 100 > APPROVAL_DISCOUNT_PCT
}

// ---------- Proposals ----------
export const PROPOSAL_STATUS_LABELS = {
  draft: 'Draft',
  sent: 'Sent',
  under_discussion: 'Under discussion',
  accepted: 'Accepted',
  rejected: 'Rejected',
  superseded: 'Replaced',
}
// Being worked on: one at a time per opportunity.
export const OPEN_PROPOSAL_STATUSES = ['draft', 'sent', 'under_discussion']
export const PROPOSAL_EVENT_LABELS = {
  created: 'Created',
  edited: 'Edited',
  sent: 'Marked as sent',
  emailed: 'Emailed to the customer',
  changes_requested: 'Customer feedback',
  revised: 'Revised',
  accepted: 'Customer accepted',
  rejected: 'Customer rejected',
  quoted: 'Quotation made from it',
  file_set: 'File uploaded',
  file_cleared: 'File removed',
}

// Uploaded proposals: the team's own file is what the customer gets (rules tested in tests/proposal_files.test.mjs).
export const PROPOSAL_FILE_ACCEPT = '.pdf,.doc,.docx'
const PROPOSAL_FILE_TYPES = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
}
const extensionOf = (name) => (name || '').split('.').pop().toLowerCase()

// The file's type, from its name when the browser gives none (common for Word files); null if not allowed.
export function proposalFileType(file) {
  const byName = PROPOSAL_FILE_TYPES[extensionOf(file?.name)] || null
  if (!byName) return null
  return Object.values(PROPOSAL_FILE_TYPES).includes(file.type) ? file.type : byName
}

export const isUploadedProposal = (proposal) => proposal?.source === 'uploaded'

// The proposal's own file and the PDF the customer got are sent anyway: not offered again as extra files.
export const proposalSentFileIds = (proposal) =>
  [proposal?.pdf_document_id, proposal?.file?.document_id].filter(Boolean).filter((id, i, all) => all.indexOf(id) === i)

// True for any document that will already go as the proposal itself (its uploaded file, stored PDF,
// or an unsaved drawn PDF left in Documents by an earlier failed send).
export function isProposalOwnFile(proposal, doc) {
  if (!doc) return false
  if (proposalSentFileIds(proposal).includes(doc.id)) return true
  return !isUploadedProposal(proposal) && doc.title === `Proposal ${proposalLabel(proposal)}`
}

// Same for quotations: exclude both the linked PDF id and an unlinked copy left by a failed send.
export function isQuotationOwnFile(quote, doc) {
  if (!doc) return false
  if (quote?.pdf_document_id && doc.id === quote.pdf_document_id) return true
  return doc.title === `Quotation ${quote?.quote_no} rev ${quote?.revision_no}`
}

// Files already uploaded under this proposal that are valid PDF or Word proposal files.
export function eligibleProposalFiles(proposal, docs) {
  return (docs || []).filter((d) => {
    const version = d?.current_version
    if (!version) return false
    if (d.id === proposal?.file?.document_id) return false
    if (isProposalOwnFile({ ...proposal, source: 'online' }, d)) return false
    return Boolean(proposalFileType({ name: version.file_name, type: version.mime_type }))
  })
}

// Clear attachment summary for the email preview box so automatic proposal/quotation PDFs are never invisible.
export function formatEmailAttachmentsSummary(primaryAttachment, chosenFiles, formatSize = (bytes) => `${bytes} B`) {
  const names = []
  if (primaryAttachment?.fileName) names.push(primaryAttachment.fileName)
  const extra = chosenFiles || []
  for (const file of extra) {
    const name = file?.current_version?.file_name || file?.title
    if (name) names.push(name)
  }
  if (names.length === 0) return 'none'
  if (extra.length > 0) {
    const extraBytes = extra.reduce((sum, d) => sum + (d?.current_version?.size_bytes || 0), 0)
    return `${names.join(', ')} (${formatSize(extraBytes)}${primaryAttachment?.fileName ? ' extra' : ''})`
  }
  return `${names.join(', ')} (included automatically)`
}

// Display title + secondary metadata for optional email attachment checkboxes without repeating file names.
export function formatEmailAttachmentOption(doc, formatSize = (bytes) => `${bytes} B`) {
  const fileName = doc?.current_version?.file_name || ''
  const title = (doc?.title || '').trim()
  const primary = title || fileName || 'File'
  const meta = []
  if (fileName && fileName !== primary) meta.push(fileName)
  if (doc?.current_version?.size_bytes != null) meta.push(formatSize(doc.current_version.size_bytes))
  return { primary, meta: meta.join(' · ') }
}

// Live pre-tax estimates for QuotationItemsEditor rows (proposals ignore discounts; blank unit price uses list price).
export function estimateRowsSubtotal(rows, offerings, { forProposal = false } = {}) {
  const byId = new Map((offerings || []).map((o) => [o.id, o]))
  let total = 0
  let currency = null
  let lineCount = 0
  const lines = (rows || []).map((r) => {
    const offering = r?.offering_id ? byId.get(r.offering_id) : null
    if (!offering) return null
    const qty = Number(r.quantity)
    const rawPrice = r.unit_price !== '' && r.unit_price != null ? Number(r.unit_price) : Number(offering.list_price?.amount ?? 0)
    const discount = forProposal ? 0 : Math.min(100, Math.max(0, Number(r.discount_pct || 0)))
    if (!Number.isFinite(qty) || !Number.isFinite(rawPrice) || qty < 0 || rawPrice < 0) return null
    const amount = qty * rawPrice * (1 - discount / 100)
    const lineCurrency = offering.list_price?.currency || 'INR'
    total += amount
    currency ||= lineCurrency
    lineCount += 1
    return { amount, currency: lineCurrency }
  })
  return {
    lines,
    total,
    currency: currency || offerings?.[0]?.list_price?.currency || 'INR',
    lineCount,
  }
}

// What still stands between a draft and sending it, in the order to fix it; null when it can go.
export function proposalDraftGap(proposal) {
  const hasServices = (proposal?.items || []).length > 0
  if (isUploadedProposal(proposal)) {
    if (!proposal.file) return 'Upload the proposal file the customer will get.'
    if (!hasServices) return 'Add the services and their prices: they give the opportunity’s value and the quotation’s lines.'
    return null
  }
  if (!(proposal?.scope || '').trim() && !hasServices) return 'Add the scope of work or the services before sending it.'
  return null
}
export const proposalLabel = (p) => `${p.proposal_no} v${p.version_no}`
// The status in words, with the version that replaced it ("Replaced by v2").
export const proposalStatusText = (p) =>
  p.status === 'superseded' && p.replaced_by ? `Replaced by v${p.replaced_by.version_no}` : PROPOSAL_STATUS_LABELS[p.status] || p.status

// Collapses consecutive note-less 'edited' runs from the same actor so long draft histories stay scannable.
export function groupProposalEvents(events) {
  const grouped = []
  for (const ev of events || []) {
    const collapsible = ev?.event === 'edited' && !(ev.note || '').trim()
    const prev = grouped[grouped.length - 1]
    if (collapsible && prev?._collapsible && prev.actor_user_id === ev.actor_user_id) {
      prev.repeatCount += 1
      prev.earliest_at = ev.occurred_at
    } else {
      grouped.push({
        ...ev,
        repeatCount: 1,
        earliest_at: ev.occurred_at,
        _collapsible: collapsible,
      })
    }
  }
  return grouped.map(({ _collapsible, ...rest }) => rest)
}

// Still open on the opportunity: not yet answered for good.
export const OPEN_QUOTATION_STATUSES = ['draft', 'pending_approval', 'approved', 'sent', 'changes_requested']
// "Option A - Basic", else its number and revision.
export const quotationTitle = (q) => q.name || `${q.quote_no} rev ${q.revision_no}`

// A contract goes to the customer for signing, or as a copy once active.
export const CONTRACT_EMAILABLE = ['draft', 'pending_signature', 'active', 'completed']
export const CONTRACT_TYPES = {
  project: 'Project',
  retainer: 'Recurring',
  time_and_material: 'Time and material',
  amc: 'Annual maintenance (AMC)',
}
export const PAYMENT_TRIGGERS = {
  advance: 'Advance',
  milestone: 'Milestone',
  date: 'On a date',
  monthly: 'Monthly',
  on_completion: 'On completion',
  recurring: 'Every period (ongoing fee)',
}
// Chosen on the contract form; an ongoing fee is made from its quotation line instead.
export const ONE_TIME_TRIGGERS = Object.fromEntries(Object.entries(PAYMENT_TRIGGERS).filter(([key]) => key !== 'recurring'))

// What a won contract for an offering is delivered as; the contract page offers the next step.
export const FULFILMENTS = {
  none: 'Nothing to set up',
  project: 'A delivery project',
  service: 'A client subscription',
}

// The kind of business an offering is (revenue's offerings.product_line): revenue by product line on
// the CEO Command Center. Blank = not said.
export const PRODUCT_LINES = {
  hardware: 'Hardware',
  software: 'Software',
  services: 'Services',
  amc: 'AMC',
  training: 'Training',
  other: 'Other',
}
export const OFFERING_UNITS = { project: 'Project', hour: 'Hour', month: 'Month', unit: 'Unit' }
export const BILLING_MODELS = {
  one_time: 'One-time',
  recurring: 'Recurring (ongoing work)',
  milestone: 'Milestone',
  time_and_material: 'Time and material',
}

export const ACTIVITY_TYPES = {
  call: 'Call',
  meeting: 'Meeting',
  email: 'Email',
  whatsapp: 'WhatsApp',
  note: 'Note',
  site_visit: 'Site visit',
}
// An answered or replaced quotation revision keeps its files but takes no new ones (a
// revision's files carry over to the next one). Mirrors revenue's subject-access rule.
export const QUOTATION_CLOSED_TO_FILES = ['accepted', 'rejected', 'superseded', 'withdrawn', 'not_chosen']

// Subject types activities are logged against.
export const SUBJECTS = {
  lead: 'commercial.lead',
  opportunity: 'commercial.opportunity',
  contract: 'commercial.contract',
  client: 'commercial.client',
}
// Delivery's names for the same records, which tasks are about.
export const TASK_SUBJECTS = {
  'commercial.lead': 'revenue.lead',
  'commercial.opportunity': 'revenue.opportunity',
  'commercial.contract': 'revenue.contract',
  'commercial.client': 'revenue.client',
}

export const HISTORY_RECORD_TYPES = {
  'commercial.lead': 'lead',
  'commercial.opportunity': 'opportunity',
  'commercial.contract': 'contract',
  'commercial.client': 'customer',
}

export function historyRecordPath(type, id) {
  if (!type || !id) return null
  if (type === 'commercial.lead') return `/leads/${id}`
  if (type === 'commercial.opportunity') return `/opportunities/${id}`
  if (type === 'commercial.contract') return `/contracts/${id}`
  if (type === 'commercial.client' || type === 'client') return `/customers/${id}`
  return null
}

// Builds the "On <record>" origin badge for items in a unified history that were logged on another record.
export function historyOriginTag(on, currentSubjectType, currentSubjectId) {
  if (!on?.type || !on?.id) return null
  const normType = on.type === 'client' ? 'commercial.client' : on.type
  if (normType === currentSubjectType && on.id === currentSubjectId) return null
  const kind = HISTORY_RECORD_TYPES[normType] || normType
  return {
    text: on.label ? `On ${kind} · ${on.label}` : `On ${kind}`,
    to: historyRecordPath(normType, on.id),
  }
}

export const humanize = (s) => (s ? (s[0].toUpperCase() + s.slice(1)).replaceAll('_', ' ') : s)

function toLocalDateTimeInput(date) {
  const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000)
  return local.toISOString().slice(0, 16)
}

// "2026-11-30T10:15" for a datetime-local input, in local time.
export function nowLocalInput() {
  return toLocalDateTimeInput(new Date())
}

export function isoToLocalInput(iso) {
  if (!iso) return ''
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? '' : toLocalDateTimeInput(d)
}

// Pre-fills the log-activity form from a chosen meeting without clobbering user notes.
export function applyPickedMeeting(form, meeting) {
  if (!meeting) return { ...form, meeting_id: '' }
  const when = isoToLocalInput(meeting.starts_at)
  return {
    ...form,
    meeting_id: meeting.id,
    ...(when ? { occurred_at: when } : {}),
    ...(!form.summary?.trim() && meeting.title ? { summary: meeting.title } : {}),
  }
}

export function formatDateTime(iso) {
  if (!iso) return '—'
  return toDisplayDateTime(iso) ?? iso
}
