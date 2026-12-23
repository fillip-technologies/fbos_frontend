import { api } from '@/shared/api/http.js'
import { FINANCE, REVENUE } from '@/shared/api/paths.js'
import { inOrg } from '@/shared/api/query.js'

const ifMatch = (orgId, version, extra = {}) => inOrg(orgId, { 'If-Match': `"${version}"`, ...extra })
const query = (params) => {
  const search = new URLSearchParams()
  for (const [k, v] of Object.entries(params || {})) if (v !== undefined && v !== null && v !== '') search.set(k, v)
  const text = search.toString()
  return text ? `?${text}` : ''
}

// ---------- Tax configuration: dated entries of every kind (rates, rules, categories...) ----------
export const taxConfigApi = {
  // Filters: kind, code, as_of (entries in effect that day).
  entries: (orgId, params, { signal } = {}) =>
    api.get(`${FINANCE}/tax/config-entries${query(params)}`, { headers: inOrg(orgId), signal }),
  // body: { kind, code, effective_from, effective_to?, data, supersedes_id? }
  create: (orgId, body) => api.post(`${FINANCE}/tax/config-entries`, body, { headers: inOrg(orgId) }),
  // body: { effective_to?, data?, clear_effective_to? } — an entry in effect only takes a new effective_to.
  update: (orgId, entry, body) =>
    api.patch(`${FINANCE}/tax/config-entries/${entry.id}`, body, { headers: ifMatch(orgId, entry.version) }),
  remove: (orgId, entry) => api.del(`${FINANCE}/tax/config-entries/${entry.id}`, { headers: ifMatch(orgId, entry.version) }),
  revisions: (orgId, { signal } = {}) => api.get(`${FINANCE}/tax/config-revisions`, { headers: inOrg(orgId), signal }),
  // Taxes for lines, saving nothing: the editors' preview.
  calculate: (orgId, body) => api.post(`${FINANCE}/tax/calculations`, body, { headers: inOrg(orgId) }),
}

// ---------- Packs: versioned tax configuration shipped with the service ----------
export const taxPacksApi = {
  list: (orgId, { signal } = {}) => api.get(`${FINANCE}/tax/packs`, { headers: inOrg(orgId), signal }),
  diff: (orgId, code, version, { signal } = {}) =>
    api.get(`${FINANCE}/tax/packs/${code}/versions/${version}/diff`, { headers: inOrg(orgId), signal }),
  // body: { pack, version, overwrite: [{ kind, code, effective_from }] }
  apply: (orgId, body) => api.post(`${FINANCE}/tax/pack-applications`, body, { headers: inOrg(orgId) }),
  applications: (orgId, { signal } = {}) => api.get(`${FINANCE}/tax/pack-applications`, { headers: inOrg(orgId), signal }),
}

// ---------- The organization's own registrations (a GSTIN per state) ----------
export const taxRegistrationsApi = {
  list: (orgId, { signal } = {}) => api.get(`${FINANCE}/tax-registrations`, { headers: inOrg(orgId), signal }),
  create: (orgId, body) => api.post(`${FINANCE}/tax-registrations`, body, { headers: inOrg(orgId) }),
  update: (orgId, registration, body) =>
    api.patch(`${FINANCE}/tax-registrations/${registration.id}`, body, { headers: ifMatch(orgId, registration.version) }),
}

// ---------- Billing settings (split): CRM fields stay on Revenue; billing/tax fields live on Finance ----------
export const billingSettingsApi = {
  get: (orgId, { signal } = {}) => api.get(`${REVENUE}/finance-settings`, { headers: inOrg(orgId), signal }),
  update: (orgId, settings, body) =>
    api.patch(`${REVENUE}/finance-settings`, body, { headers: ifMatch(orgId, settings.version) }),
}
export const moneyBillingSettingsApi = {
  get: (orgId, { signal } = {}) => api.get(`${FINANCE}/billing-settings`, { headers: inOrg(orgId), signal }),
  update: (orgId, settings, body) =>
    api.patch(`${FINANCE}/billing-settings`, body, { headers: ifMatch(orgId, settings.version) }),
}
export const financeSettingsApi = billingSettingsApi

// ---------- Online payments: the company's Razorpay keys and the payment notices Razorpay sent ----------
export const razorpayApi = {
  get: (orgId, { signal } = {}) => api.get(`${FINANCE}/billing-settings/razorpay`, { headers: inOrg(orgId), signal }),
  // body: { enabled?, key_id?, key_secret?, webhook_secret? } — a secret left out is kept.
  save: (orgId, body) => api.put(`${FINANCE}/billing-settings/razorpay`, body, { headers: inOrg(orgId) }),
  test: (orgId) => api.post(`${FINANCE}/billing-settings/razorpay/test`, undefined, { headers: inOrg(orgId) }),
  // Filter: status. → { data, failed_count }
  events: (orgId, params, { signal } = {}) =>
    api.get(`${FINANCE}/billing-settings/razorpay/events${query(params)}`, { headers: inOrg(orgId), signal }),
  retryEvent: (orgId, id) =>
    api.post(`${FINANCE}/billing-settings/razorpay/events/${id}/retry`, undefined, { headers: inOrg(orgId) }),
}

// ---------- Letterhead: the top (header) and bottom (footer) images on proposal, quotation and proforma PDFs ----------
export const letterheadApi = {
  get: (orgId, { signal } = {}) => api.get(`${REVENUE}/letterhead`, { headers: inOrg(orgId), signal }),
  // The image itself, as a Blob.
  image: (orgId, part, { signal } = {}) => api.getBlob(`${REVENUE}/letterhead/${part}`, { headers: inOrg(orgId), signal }),
  // contentBase64: the file read with readAsDataURL (the data: prefix is accepted).
  set: (orgId, part, contentBase64) =>
    api.put(`${REVENUE}/letterhead/${part}`, { content_base64: contentBase64 }, { headers: inOrg(orgId) }),
  remove: (orgId, part) => api.del(`${REVENUE}/letterhead/${part}`, { headers: inOrg(orgId) }),
}

// ---------- Receivables: TDS customers withheld, and GST owed vs cash collected ----------
export const taxReportsApi = {
  // Filters: client_id, status, fiscal_year.
  tdsReceivables: (orgId, params, { signal } = {}) =>
    api.get(`${FINANCE}/tds-receivables${query(params)}`, { headers: inOrg(orgId), signal }),
  updateTdsReceivable: (orgId, receivable, body) =>
    api.patch(`${FINANCE}/tds-receivables/${receivable.id}`, body, { headers: ifMatch(orgId, receivable.version) }),
  gstVsCash: (orgId, period, { signal } = {}) =>
    api.get(`${FINANCE}/reports/gst-vs-cash${query({ period })}`, { headers: inOrg(orgId), signal }),
}
