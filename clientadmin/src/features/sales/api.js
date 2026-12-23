import { api } from '@/shared/api/http.js'
import { BFF, DELIVERY, FINANCE, IDENTITY, REVENUE } from '@/shared/api/paths.js'
import { inOrg, listAll, pageQuery } from '@/shared/api/query.js'
import { TASK_SUBJECTS } from '@/features/sales/utils.js'

const ifMatch = (orgId, version) => inOrg(orgId, { 'If-Match': `"${version}"` })

// ---------- Lead imports (a CSV file of an earlier system: checked first, then imported together) ----------
export const leadImportsApi = {
  // The file format: columns, allowed values, rules and a template CSV.
  format: (orgId, { signal } = {}) => api.get(`${REVENUE}/lead-imports/format`, { headers: inOrg(orgId), signal }),
  list: (orgId, { signal } = {}) => api.get(`${REVENUE}/lead-imports?limit=10`, { headers: inOrg(orgId), signal }),
  get: (orgId, id, { signal } = {}) => api.get(`${REVENUE}/lead-imports/${id}`, { headers: inOrg(orgId), signal }),
  // body: { file_name, total_rows, update_existing }
  start: (orgId, body) => api.post(`${REVENUE}/lead-imports`, body, { headers: inOrg(orgId) }),
  // rows: [{ row_no, values }] (at most 500); writes nothing to leads.
  check: (orgId, id, rows) => api.post(`${REVENUE}/lead-imports/${id}/rows`, { rows }, { headers: inOrg(orgId) }),
  rows: (orgId, id, params = {}, { signal } = {}) =>
    api.get(`${REVENUE}/lead-imports/${id}/rows?${new URLSearchParams(params)}`, { headers: inOrg(orgId), signal }),
  run: (orgId, id, skipErrors) => api.post(`${REVENUE}/lead-imports/${id}/run`, { skip_errors: skipErrors }, { headers: inOrg(orgId) }),
}

// ---------- Leads ----------
export const leadsApi = {
  // Filters: status, source, vertical_id, owner_user_id, unclaimed (true), follow_up_due (YYYY-MM-DD).
  // `page` (from 1) pages by number instead of cursor and answers page.total.
  list: (orgId, opts, { signal } = {}) => api.get(`${REVENUE}/leads?${pageQuery(opts)}`, { headers: inOrg(orgId), signal }),
  get: (orgId, id, { signal } = {}) => api.get(`${REVENUE}/leads/${id}`, { headers: inOrg(orgId), signal }),
  deletionImpact: (orgId, id, { signal } = {}) =>
    api.get(`${REVENUE}/leads/${id}/deletion-impact`, { headers: inOrg(orgId), signal }),
  remove: (orgId, id) => api.del(`${REVENUE}/leads/${id}`, { headers: inOrg(orgId) }),
  create: (orgId, body) => api.post(`${REVENUE}/leads`, body, { headers: inOrg(orgId) }),
  // Score and details only: status and who handles the lead have their own actions below.
  update: (orgId, id, version, body) => api.patch(`${REVENUE}/leads/${id}`, body, { headers: ifMatch(orgId, version) }),
  // The lead's history, oldest first: added, claimed, passed on, status changes.
  events: (orgId, id, { signal } = {}) => api.get(`${REVENUE}/leads/${id}/events`, { headers: inOrg(orgId), signal }),
  // Who may take leads: [{ id, name }]. Also names the person handling a lead.
  assignablePeople: (orgId, { signal } = {}) => api.get(`${REVENUE}/leads/assignable-people`, { headers: inOrg(orgId), signal }),
  // First to claim wins (409 LEAD_ALREADY_CLAIMED otherwise).
  claim: (orgId, id) => api.post(`${REVENUE}/leads/${id}/claim`, undefined, { headers: inOrg(orgId) }),
  // { lead_ids (1-100), to_user_id, reason? } → { assigned: [lead] }. Unclaimed open leads only, all
  // or nothing (409 LEADS_NOT_ASSIGNABLE names the others in meta.leads); needs revenue.lead.assign.
  assign: (orgId, body) => api.post(`${REVENUE}/leads/assignments`, body, { headers: inOrg(orgId) }),
  // { to_user_id | null (back to unclaimed), reason }
  transfer: (orgId, id, version, body) => api.post(`${REVENUE}/leads/${id}/transfer`, body, { headers: ifMatch(orgId, version) }),
  // { summary, requirements?, expectations?, next_action?, follow_up_on?, occurred_at? } → { lead, activity }
  // `task`: { mode: 'record' | 'complete' | 'none', task_id, follow_up }. Answers { lead, activity, task, follow_up_task }.
  logCall: (orgId, id, body) => api.post(`${REVENUE}/leads/${id}/calls`, body, { headers: inOrg(orgId) }),

  // { existing_client_id | new_client, opportunity: { name, expected_value?, expected_close_date } }
  //   → { lead, client, opportunity, client_created }
  qualify: (orgId, id, version, body) => api.post(`${REVENUE}/leads/${id}/qualify`, body, { headers: ifMatch(orgId, version) }),
  disqualify: (orgId, id, version, body) =>
    api.post(`${REVENUE}/leads/${id}/disqualify`, body, { headers: ifMatch(orgId, version) }),
  reopen: (orgId, id, version) => api.post(`${REVENUE}/leads/${id}/reopen`, undefined, { headers: ifMatch(orgId, version) }),
}

// ---------- Opportunities ----------
export const opportunitiesApi = {
  // Filters: stage, client_id, owner_user_id, q (name, customer), expected_close_from / expected_close_to.
  list: (orgId, opts, { signal } = {}) => api.get(`${REVENUE}/opportunities?${pageQuery(opts)}`, { headers: inOrg(orgId), signal }),
  get: (orgId, id, { signal } = {}) => api.get(`${REVENUE}/opportunities/${id}`, { headers: inOrg(orgId), signal }),
  // Repeat business: { client_id, name, expected_value, expected_close_date, owner_user_id? }, no lead.
  create: (orgId, body) => api.post(`${REVENUE}/opportunities`, body, { headers: inOrg(orgId) }),
  update: (orgId, id, version, body) =>
    api.patch(`${REVENUE}/opportunities/${id}`, body, { headers: ifMatch(orgId, version) }),
  markLost: (orgId, id, version, body) =>
    api.post(`${REVENUE}/opportunities/${id}/lost`, body, { headers: ifMatch(orgId, version) }),
  // Every revision, newest first.
  quotations: (orgId, id, { signal } = {}) => api.get(`${REVENUE}/opportunities/${id}/quotations`, { headers: inOrg(orgId), signal }),
  // A new option; { copy_from, name, valid_until? } copies another quotation of the opportunity (files too).
  createQuotation: (orgId, id, body) =>
    api.post(`${REVENUE}/opportunities/${id}/quotations`, body, { headers: inOrg(orgId) }),
}

// ---------- Proposals: draft → sent → under discussion → accepted / rejected; revised into new versions ----------
const proposalAction = (action) => (orgId, proposal, body) =>
  api.post(`${REVENUE}/proposals/${proposal.id}/${action}`, body, { headers: ifMatch(orgId, proposal.version) })

export const proposalsApi = {
  // Every version on the opportunity: newest proposal first, its latest version first.
  list: (orgId, opportunityId, { signal } = {}) =>
    api.get(`${REVENUE}/opportunities/${opportunityId}/proposals`, { headers: inOrg(orgId), signal }),
  // { title?, requirements?, scope?, timeline?, terms?, items? }: requirements default to the lead's calls'.
  create: (orgId, opportunityId, body) =>
    api.post(`${REVENUE}/opportunities/${opportunityId}/proposals`, body, { headers: inOrg(orgId) }),
  get: (orgId, id, { signal } = {}) => api.get(`${REVENUE}/proposals/${id}`, { headers: inOrg(orgId), signal }),
  // A draft's text and services ({ items } replaces them all).
  update: (orgId, proposal, body) =>
    api.patch(`${REVENUE}/proposals/${proposal.id}`, body, { headers: ifMatch(orgId, proposal.version) }),
  // The PDF as a Blob: a "Draft" preview, or once sent, the copy the customer got.
  pdf: (orgId, id) => api.getBlob(`${REVENUE}/proposals/${id}/pdf`, { headers: inOrg(orgId) }),
  // An uploaded draft's own file (a PDF or Word document already attached to the proposal), or clearing it.
  setFile: (orgId, proposal, documentId) =>
    api.put(`${REVENUE}/proposals/${proposal.id}/file`, { document_id: documentId }, { headers: ifMatch(orgId, proposal.version) }),
  clearFile: (orgId, proposal) => api.del(`${REVENUE}/proposals/${proposal.id}/file`, { headers: ifMatch(orgId, proposal.version) }),
  // Marked sent when it reached the customer another way (its PDF is stored).
  send: (orgId, proposal) => proposalAction('send')(orgId, proposal),
  emailDraft: (orgId, id, { signal } = {}) => api.get(`${REVENUE}/proposals/${id}/email-draft`, { headers: inOrg(orgId), signal }),
  // The PDF goes first, then the files chosen; a draft is marked sent too.
  email: (orgId, proposal, body) =>
    api.post(`${REVENUE}/proposals/${proposal.id}/emails`, body, { headers: ifMatch(orgId, proposal.version) }),
  // { feedback }: the customer's comments; it is under discussion.
  feedback: proposalAction('change-requests'),
  // { note? } → the next version, as a draft.
  revise: (orgId, proposal, body) => api.post(`${REVENUE}/proposals/${proposal.id}/revisions`, body, { headers: inOrg(orgId) }),
  accept: proposalAction('accept'),
  // { reason }
  reject: proposalAction('reject'),
  events: (orgId, id, { signal } = {}) => api.get(`${REVENUE}/proposals/${id}/events`, { headers: inOrg(orgId), signal }),
  // The accepted proposal's quotation, as a draft with its services.
  quote: (orgId, proposal) => api.post(`${REVENUE}/proposals/${proposal.id}/quotation`, undefined, { headers: inOrg(orgId) }),
}

// ---------- Quotations: draft → send (→ approval when the discount is over 20%) → accept / changes requested / reject; withdraw ----------
const quotationAction = (action) => (orgId, quote, body) =>
  api.post(`${REVENUE}/quotations/${quote.id}/${action}`, body, { headers: ifMatch(orgId, quote.version) })

export const quotationsApi = {
  get: (orgId, id, { signal } = {}) => api.get(`${REVENUE}/quotations/${id}`, { headers: inOrg(orgId), signal }),
  // { name } renames the option; { is_main: true } makes it the opportunity's main quotation.
  update: (orgId, quote, body) =>
    api.patch(`${REVENUE}/quotations/${quote.id}`, body, { headers: ifMatch(orgId, quote.version) }),
  replaceItems: (orgId, quote, items) =>
    api.put(`${REVENUE}/quotations/${quote.id}/items`, { items }, { headers: ifMatch(orgId, quote.version) }),
  // Kept for older drafts: Send now holds a large discount for approval itself.
  submit: quotationAction('submit'),
  approve: quotationAction('approve'),
  // { reason }: send a discount-held quotation back to draft for the author to adjust.
  sendBack: quotationAction('send-back'),
  // Sends it (its PDF stored), or holds it for approval when the discount is over 20%.
  send: quotationAction('send'),
  // The PDF as a Blob: a "Draft" preview until sent, then the copy the customer got.
  pdf: (orgId, id) => api.getBlob(`${REVENUE}/quotations/${id}/pdf`, { headers: inOrg(orgId) }),
  accept: quotationAction('accept'),
  reject: quotationAction('reject'),
  // { note }: what the customer asked to change.
  requestChanges: quotationAction('change-requests'),
  // { reason, note? }: reason is one of WITHDRAWAL_REASONS.
  withdraw: quotationAction('withdrawal'),
  setValidity: (orgId, quote, validUntil) =>
    api.patch(`${REVENUE}/quotations/${quote.id}/validity`, { valid_until: validUntil }, { headers: ifMatch(orgId, quote.version) }),
  // Its history, oldest first: [{ event, occurred_at, actor_user_id, note, data }].
  events: (orgId, id, { signal } = {}) => api.get(`${REVENUE}/quotations/${id}/events`, { headers: inOrg(orgId), signal }),
  // A new draft revision; the current one becomes superseded.
  revise: (orgId, quote) => api.post(`${REVENUE}/quotations/${quote.id}/revise`, undefined, { headers: inOrg(orgId) }),
  // { sender, contacts, to, subject, message, marks_sent, emailable }: what the email form starts from.
  emailDraft: (orgId, id, { signal } = {}) =>
    api.get(`${REVENUE}/quotations/${id}/email-draft`, { headers: inOrg(orgId), signal }),
  // { to, cc, bcc, subject, message, document_ids } → { from_address, to, cc, bcc, attachments, quotation }.
  // A draft or approved quotation is marked sent too, hence If-Match.
  email: (orgId, quote, body) =>
    api.post(`${REVENUE}/quotations/${quote.id}/emails`, body, { headers: ifMatch(orgId, quote.version) }),
}

// ---------- Contracts ----------
// ---------- Retainers (ongoing contracts and their monthly recurring revenue, B6) ----------
export const retainersApi = {
  // Revenue: { month, currency, mixed_currencies, summary: { mrr, mrr_previous, active, new, lost, more, less
  // ({ count, mrr }) }, data: [{ contract_id, contract_no, client, status, start_date, end_date, currency,
  // monthly_fee, monthly_fee_before, movement: new | lost | more | less | none, fees, month: { fees_billed, ... } }] }.
  list: (orgId, { month, client_id } = {}, { signal } = {}) =>
    api.get(`${REVENUE}/retainers?${new URLSearchParams({ month, ...(client_id ? { client_id } : {}) })}`, { headers: inOrg(orgId), signal }),
  // Gateway screen: the same rows with billing, this month's projects ({ tasks, rules }) and, with
  // insight.project_profit.read, costs / profit / margin_pct; sources: { delivery, profit }.
  screen: (orgId, { month } = {}, { signal } = {}) =>
    api.get(`${BFF}/screens/retainers?${new URLSearchParams({ month })}`, { headers: inOrg(orgId), signal }),
}

export const contractsApi = {
  // Filters: client_id, opportunity_id, status, q (contract number, customer, opportunity).
  list: (orgId, opts, { signal } = {}) => api.get(`${REVENUE}/contracts?${pageQuery(opts)}`, { headers: inOrg(orgId), signal }),
  get: (orgId, id, { signal } = {}) => api.get(`${REVENUE}/contracts/${id}`, { headers: inOrg(orgId), signal }),
  // The invoices raised on it (onboarding's "first invoice" step): one page is enough to know.
  invoices: (orgId, id, { signal } = {}) =>
    api.get(`${FINANCE}/invoices?${pageQuery({ limit: 5, contract_id: id })}`, { headers: inOrg(orgId), signal }),
  create: (orgId, body) => api.post(`${REVENUE}/contracts`, body, { headers: inOrg(orgId) }),
  // The signed copy is uploaded to the contract through the documents service first.
  setSignedDocument: (orgId, contract, documentId) =>
    api.put(`${REVENUE}/contracts/${contract.id}/signed-document`, { document_id: documentId }, { headers: ifMatch(orgId, contract.version) }),
  // Correct it before anything is billed: any of { start_date, end_date (null = open-ended), payment_terms
  // (replaces them all), sla_tier, customer_po_number, customer_po_date } → the contract. The PO fields alone may
  // change after billing; the rest answer CONTRACT_ALREADY_BILLED, or CONTRACT_PAYMENT_READY while a payment is ready.
  correct: (orgId, contract, body) =>
    api.patch(`${REVENUE}/contracts/${contract.id}`, body, { headers: ifMatch(orgId, contract.version) }),
  // Cancel one made by mistake: { reason } → the contract, now cancelled (its planned payments too). Refused once
  // billed (CONTRACT_ALREADY_BILLED) or while a project is linked (CONTRACT_HAS_PROJECT).
  cancel: (orgId, contract, reason) =>
    api.post(`${REVENUE}/contracts/${contract.id}/cancel`, { reason }, { headers: ifMatch(orgId, contract.version) }),
  activate: (orgId, contract) =>
    api.post(`${REVENUE}/contracts/${contract.id}/activate`, undefined, { headers: ifMatch(orgId, contract.version) }),
  // { sender, contacts, to, subject, message, emailable }: what the email form starts from.
  emailDraft: (orgId, id, { signal } = {}) =>
    api.get(`${REVENUE}/contracts/${id}/email-draft`, { headers: inOrg(orgId), signal }),
  // { to, cc, bcc, subject, message, document_ids } → { from_address, to, cc, bcc, attachments, contract }; its status stays.
  email: (orgId, id, body) => api.post(`${REVENUE}/contracts/${id}/emails`, body, { headers: inOrg(orgId) }),
  // Retainers (B7). { payment_term_seq, effective_from, amount | fee_percent / minimum_fee, reason } → the contract.
  changeFee: (orgId, contract, body) =>
    api.post(`${REVENUE}/contracts/${contract.id}/fee-changes`, body, { headers: ifMatch(orgId, contract.version) }),
  // { notice_days, suggested_end_date, end_date, notice_given_on, end_reason }
  ending: (orgId, id, { signal } = {}) => api.get(`${REVENUE}/contracts/${id}/ending`, { headers: inOrg(orgId), signal }),
  // { end_date?, reason } → { contract, end_date, notice_days, lines_removed, billed_after_end[], delivery }
  end: (orgId, contract, body) =>
    api.put(`${REVENUE}/contracts/${contract.id}/ending`, body, { headers: ifMatch(orgId, contract.version) }),
}

// ---------- Offerings (what can be quoted) ----------
export const offeringsApi = {
  list: (orgId, opts, { signal } = {}) => api.get(`${REVENUE}/offerings?${pageQuery(opts)}`, { headers: inOrg(orgId), signal }),
  listAll: (orgId, { signal } = {}) => listAll(`${REVENUE}/offerings`, orgId, {}, { signal }),
  create: (orgId, body) => api.post(`${REVENUE}/offerings`, body, { headers: inOrg(orgId) }),
  // { fulfilment, product_line }: what a won contract for it is delivered as, and its kind of business.
  update: (orgId, id, body) => api.patch(`${REVENUE}/offerings/${id}`, body, { headers: inOrg(orgId) }),
}

// ---------- Activities: calls, meetings and notes on a lead / opportunity / contract / customer ----------
export const activitiesApi = {
  list: (orgId, subjectType, subjectId, opts = {}, { signal } = {}) =>
    api.get(`${REVENUE}/activities?${pageQuery({ limit: 100, subject_type: subjectType, subject_id: subjectId, ...opts })}`, {
      headers: inOrg(orgId),
      signal,
    }),
  // Unified timeline across customer, leads, opportunities and contracts (`{ client_id | lead_id | opportunity_id | contract_id, cursor, limit }`).
  history: (orgId, opts = {}, { signal } = {}) =>
    api.get(`${REVENUE}/activities/history?${pageQuery({ limit: 25, ...opts })}`, {
      headers: inOrg(orgId),
      signal,
    }),
  // `task`: { mode: 'record' | 'complete' | 'none', task_id, follow_up }; `follow_up`: { title, due_at }.
  // Answers the activity with `task` and `follow_up_task`.
  create: (orgId, body) => api.post(`${REVENUE}/activities`, body, { headers: inOrg(orgId) }),
  // The tasks (delivery) about a lead, opportunity, contract, quotation, job or interview,
  // newest first; `opts` narrows them (assignee: 'me', status: [...]).
  tasks: (orgId, subjectType, subjectId, opts = {}, { signal } = {}) =>
    api.get(`${DELIVERY}/tasks?${pageQuery({ subject_type: TASK_SUBJECTS[subjectType] || subjectType, ...(subjectId ? { subject_id: subjectId } : {}), limit: 50, ...opts })}`, {
      headers: inOrg(orgId),
      signal,
    }),
}

// The client's verticals (business lines); leads and offerings belong to one.
export const verticalOptions = (orgId, { signal } = {}) => listAll(`${IDENTITY}/verticals`, orgId, { status: 'active' }, { signal })
