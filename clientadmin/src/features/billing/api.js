import { api, uuidv4 } from '@/shared/api/http.js'
import { DELIVERY, FINANCE, REVENUE } from '@/shared/api/paths.js'
import { inOrg, listAll, pageQuery } from '@/shared/api/query.js'

const ifMatch = (orgId, version, extra = {}) => inOrg(orgId, { 'If-Match': `"${version}"`, ...extra })
// Money-moving and document-issuing calls need an Idempotency-Key. Callers pass one key per
// user action so a retried request (e.g. after a token refresh) can't happen twice.
const once = (key) => ({ 'Idempotency-Key': key || uuidv4() })
// Filters for endpoints that aren't paginated: only the ones given.
const filters = (params = {}) =>
  new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')).toString()

// ---------- Invoices and credit notes ----------
export const invoicesApi = {
  // Filters: status, client_id, contract_id, issue_from, issue_to, doc_type, q (number, customer, opportunity).
  list: (orgId, opts, { signal } = {}) => api.get(`${FINANCE}/invoices?${pageQuery(opts)}`, { headers: inOrg(orgId), signal }),
  listAll: (orgId, params, req) => listAll(`${FINANCE}/invoices`, orgId, params, req),
  get: (orgId, id, { signal } = {}) => api.get(`${FINANCE}/invoices/${id}`, { headers: inOrg(orgId), signal }),
  // body.doc_type: 'tax_invoice' (default) | 'proforma' (numbered PF-… at once, owes nothing).
  createDraft: (orgId, body) => api.post(`${FINANCE}/invoices`, body, { headers: inOrg(orgId) }),
  // A draft (tax invoice or proforma) only: { customer_po_number?, customer_po_date? } (null clears) → the invoice.
  update: (orgId, invoice, body) => api.patch(`${FINANCE}/invoices/${invoice.id}`, body, { headers: ifMatch(orgId, invoice.version) }),
  // Proformas only: draft → sent (marked, no email), draft/sent → cancelled, and into a draft tax invoice
  // (answers with the new invoice; converting twice is PROFORMA_ALREADY_CONVERTED with meta.converted_to_id).
  send: (orgId, invoice) => api.post(`${FINANCE}/invoices/${invoice.id}/send`, undefined, { headers: ifMatch(orgId, invoice.version) }),
  cancel: (orgId, invoice) => api.post(`${FINANCE}/invoices/${invoice.id}/cancel`, undefined, { headers: ifMatch(orgId, invoice.version) }),
  convert: (orgId, invoice, key) =>
    api.post(`${FINANCE}/invoices/${invoice.id}/convert`, undefined, { headers: ifMatch(orgId, invoice.version, once(key)) }),
  // What the send-by-email form starts from, sending (one key per opening of the form, so a repeat
  // never sends twice) and what was sent: tax invoices, debit and credit notes.
  emailDraft: (orgId, id, { signal } = {}) => api.get(`${FINANCE}/invoices/${id}/email-draft`, { headers: inOrg(orgId), signal }),
  email: (orgId, id, body, key) => api.post(`${FINANCE}/invoices/${id}/emails`, body, { headers: inOrg(orgId, once(key)) }),
  emails: (orgId, id, { signal } = {}) => api.get(`${FINANCE}/invoices/${id}/emails`, { headers: inOrg(orgId), signal }),
  // Whether pay links can be made at all → { enabled }.
  onlinePayments: (orgId, { signal } = {}) => api.get(`${FINANCE}/billing-settings/online-payments`, { headers: inOrg(orgId), signal }),
  // The invoice's online payment link: null when none is active.
  payLink: (orgId, id, { signal } = {}) => api.get(`${FINANCE}/invoices/${id}/payment-link`, { headers: inOrg(orgId), signal }),
  createPayLink: (orgId, id) => api.post(`${FINANCE}/invoices/${id}/payment-link`, undefined, { headers: inOrg(orgId) }),
  cancelPayLink: (orgId, id) => api.del(`${FINANCE}/invoices/${id}/payment-link`, { headers: inOrg(orgId) }),
  // The document's PDF (a "DRAFT" watermark until it is issued or sent).
  pdf: (orgId, id) => api.getBlob(`${FINANCE}/invoices/${id}/pdf`, { headers: inOrg(orgId) }),
  // Assigns the next invoice number. body: { issue_date? }
  issue: (orgId, invoice, body, key) =>
    api.post(`${FINANCE}/invoices/${invoice.id}/issue`, body, { headers: ifMatch(orgId, invoice.version, once(key)) }),
  // body: { reason, note?, lines?, override_reason? } — without lines the whole invoice is
  // reversed; override_reason passes a legal deadline when the billing settings allow it.
  creditNote: (orgId, invoice, body, key) =>
    api.post(`${FINANCE}/invoices/${invoice.id}/credit-notes`, body, { headers: inOrg(orgId, once(key)) }),
  // body: { reason, note?, lines } — more owed on an issued invoice, taxed as the original was.
  debitNote: (orgId, invoice, body, key) =>
    api.post(`${FINANCE}/invoices/${invoice.id}/debit-notes`, body, { headers: inOrg(orgId, once(key)) }),
  // body: { amount, reason, written_off_on? } — accounting only: no tax changes.
  writeOff: (orgId, invoice, body, key) =>
    api.post(`${FINANCE}/invoices/${invoice.id}/write-offs`, body, { headers: ifMatch(orgId, invoice.version, once(key)) }),
}

// ---------- Contract billing schedules: each payment term invoiced when it falls due ----------
export const billingSchedulesApi = {
  // Filter: contract_id.
  list: (orgId, params, { signal } = {}) =>
    api.get(`${REVENUE}/billing-schedules?${filters(params)}`, { headers: inOrg(orgId), signal }),
  // Filters: billable (ready to invoice now), status, contract_id.
  lines: (orgId, params, { signal } = {}) =>
    api.get(`${REVENUE}/billing-schedule-lines?${filters(params)}`, { headers: inOrg(orgId), signal }),
  // body: { status?: 'ready' | 'cancelled' | 'planned', milestone_code?: string } — ready = the milestone was
  // reached; milestone_code (a planned milestone line only) names the project milestone that makes it ready.
  updateLine: (orgId, scheduleId, line, body) =>
    api.patch(`${REVENUE}/billing-schedules/${scheduleId}/lines/${line.id}`, body, { headers: ifMatch(orgId, line.version) }),
  // Drafts the line's invoice; issuing it works out the GST.
  billLine: (orgId, scheduleId, lineId, key) =>
    api.post(`${REVENUE}/billing-schedules/${scheduleId}/lines/${lineId}/invoices`, undefined, { headers: inOrg(orgId, once(key)) }),
}

// ---------- Payments received ----------
export const paymentsApi = {
  // Filters: client_id, received_from, received_to, unallocated, q (receipt number, bank reference, customer).
  list: (orgId, opts, { signal } = {}) => api.get(`${FINANCE}/payments?${pageQuery(opts)}`, { headers: inOrg(orgId), signal }),
  get: (orgId, id, { signal } = {}) => api.get(`${FINANCE}/payments/${id}`, { headers: inOrg(orgId), signal }),
  record: (orgId, body, key) => api.post(`${FINANCE}/payments`, body, { headers: inOrg(orgId, once(key)) }),
  // Set, change or clear the project the payment was received for (one of its customer's): { work_unit_id }.
  // Answers the payment; 409 when its month is closed or locked.
  setProject: (orgId, payment, workUnitId) =>
    api.patch(`${FINANCE}/payments/${payment.id}`, { work_unit_id: workUnitId || null }, { headers: ifMatch(orgId, payment.version) }),
  allocate: (orgId, payment, allocations, key) =>
    api.post(`${FINANCE}/payments/${payment.id}/allocations`, { allocations }, {
      headers: ifMatch(orgId, payment.version, once(key)),
    }),
}

// ---------- Collections: one case per customer owing overdue money ----------
export const collectionsApi = {
  // Filters: status, client_id, owner_user_id.
  list: (orgId, opts, { signal } = {}) => api.get(`${FINANCE}/collection-cases?${pageQuery(opts)}`, { headers: inOrg(orgId), signal }),
  followUps: (orgId, caseId, { signal } = {}) =>
    api.get(`${FINANCE}/collection-cases/${caseId}/follow-ups`, { headers: inOrg(orgId), signal }),
  logFollowUp: (orgId, caseId, body) =>
    api.post(`${FINANCE}/collection-cases/${caseId}/follow-ups`, body, { headers: inOrg(orgId) }),
  // Marks invoices past due as overdue and opens / resolves cases. Safe to repeat.
  refresh: (orgId) => api.post(`${FINANCE}/collection-cases/refresh`, undefined, { headers: inOrg(orgId) }),
}

// The billing milestones of the projects (and workstreams) delivering a contract, to match a schedule
// line to one: [{ id, code, name, status, planned_date, project: { id, code, name } }].
export async function contractBillingMilestones(orgId, contractId, { signal } = {}) {
  const units = await listAll(`${DELIVERY}/work-units`, orgId, { contract_id: contractId }, { signal })
  const lists = await Promise.all(
    units.map(async (unit) => (await listAll(`${DELIVERY}/work-units/${unit.id}/milestones`, orgId, {}, { signal }))
      .filter((m) => m.is_billing_milestone)
      .map((m) => ({ ...m, project: { id: unit.id, code: unit.code, name: unit.name } }))),
  )
  return lists.flat()
}

// A customer's contracts, to link an invoice to one.
export const contractOptions = (orgId, customerId) => listAll(`${REVENUE}/contracts`, orgId, { client_id: customerId })
// Every contract of the organization, to name schedules.
export const allContracts = (orgId, { signal } = {}) => listAll(`${REVENUE}/contracts`, orgId, {}, { signal })
