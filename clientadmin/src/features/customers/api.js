import { api } from '@/shared/api/http.js'
import { BFF, FINANCE, IDENTITY, REVENUE } from '@/shared/api/paths.js'
import { inOrg, listAll, pageQuery } from '@/shared/api/query.js'

const ifMatch = (orgId, version) => inOrg(orgId, { 'If-Match': `"${version}"` })

// ---------- Customers (revenue "clients") and their contacts ----------
export const customersApi = {
  list: (orgId, opts, { signal } = {}) => api.get(`${REVENUE}/clients?${pageQuery(opts)}`, { headers: inOrg(orgId), signal }),
  // Every customer, to name them next to service records.
  listAll: (orgId, { signal } = {}) => listAll(`${REVENUE}/clients`, orgId, {}, { signal }),
  get: (orgId, id, { signal } = {}) => api.get(`${REVENUE}/clients/${id}`, { headers: inOrg(orgId), signal }),
  deletionImpact: (orgId, id, { signal } = {}) =>
    api.get(`${REVENUE}/clients/${id}/deletion-impact`, { headers: inOrg(orgId), signal }),
  remove: (orgId, id) => api.del(`${REVENUE}/clients/${id}`, { headers: inOrg(orgId) }),
  create: (orgId, body) => api.post(`${REVENUE}/clients`, body, { headers: inOrg(orgId) }),
  update: (orgId, id, version, body) => api.patch(`${REVENUE}/clients/${id}`, body, { headers: ifMatch(orgId, version) }),
  // Customers that may be the same business: { gstin, pan, email, name } → [{ id, code, name, status, gstin, reasons }].
  matches: (orgId, params, { signal } = {}) => {
    const query = new URLSearchParams(Object.entries(params).filter(([, v]) => v && String(v).trim()))
    return api.get(`${REVENUE}/clients/matches?${query}`, { headers: inOrg(orgId), signal })
  },
  addContact: (orgId, id, body) => api.post(`${REVENUE}/clients/${id}/contacts`, body, { headers: inOrg(orgId) }),
  // How tax applies to the customer; version 0 (and `effective` from GSTIN and address) until saved.
  taxProfile: (orgId, id, { signal } = {}) => api.get(`${FINANCE}/clients/${id}/tax-profile`, { headers: inOrg(orgId), signal }),
  saveTaxProfile: (orgId, id, version, body) =>
    api.put(`${FINANCE}/clients/${id}/tax-profile`, body, { headers: ifMatch(orgId, version) }),
  // The customer's projects the caller may see (200 at most) with the same figures as a project's money, a total only when
  // every project is fully known, and the customer's payments that belong to no project:
  // { projects: [money], project_count, truncated, total: null | { currency, income, gst, received, due, costs, profit,
  // margin_pct }, left_out: [{ project_id, name, message }], unassigned_payments: null | { count, amounts: { INR: n } } }.
  projectMoney: (orgId, id, { signal } = {}) =>
    api.get(`${BFF}/screens/customers/${id}/project-money`, { headers: inOrg(orgId), signal }),
  // The company's active users, to pick a customer's owner. Needs identity.user.read.
  ownerOptions: (orgId, { signal } = {}) => listAll(`${IDENTITY}/users`, orgId, { status: 'active' }, { signal }),
}

// ---------- The customer's own page (portal link), payment reminders and what was emailed to them ----------
export const customerPaymentsApi = {
  portalLinks: (orgId, id, { signal } = {}) => api.get(`${FINANCE}/customers/${id}/portal-links`, { headers: inOrg(orgId), signal }),
  // Making a link switches off the one before it.
  createPortalLink: (orgId, id) => api.post(`${FINANCE}/customers/${id}/portal-links`, undefined, { headers: inOrg(orgId) }),
  revokePortalLink: (orgId, id, linkId) => api.del(`${FINANCE}/customers/${id}/portal-links/${linkId}`, { headers: inOrg(orgId) }),
  reminderSettings: (orgId, id, { signal } = {}) =>
    api.get(`${FINANCE}/customers/${id}/reminder-settings`, { headers: inOrg(orgId), signal }),
  saveReminderSettings: (orgId, id, body) =>
    api.put(`${FINANCE}/customers/${id}/reminder-settings`, body, { headers: inOrg(orgId) }),
  emails: (orgId, id, { signal } = {}) => api.get(`${FINANCE}/customers/${id}/emails`, { headers: inOrg(orgId), signal }),
}

// ---------- Outside services a customer uses (hosting, insurance, telecom...) ----------
export const clientServicesApi = {
  // Filters: client_id, provider_id, category_id, status, managed_by, renewal_within_days.
  list: (orgId, opts, { signal } = {}) => api.get(`${REVENUE}/client-services?${pageQuery(opts)}`, { headers: inOrg(orgId), signal }),
  listForCustomer: (orgId, customerId, opts) =>
    api.get(`${REVENUE}/clients/${customerId}/services?${pageQuery(opts)}`, { headers: inOrg(orgId) }),
  create: (orgId, customerId, body) =>
    api.post(`${REVENUE}/clients/${customerId}/services`, body, { headers: inOrg(orgId) }),
  update: (orgId, id, version, body) =>
    api.patch(`${REVENUE}/client-services/${id}`, body, { headers: ifMatch(orgId, version) }),
  remove: (orgId, id) => api.del(`${REVENUE}/client-services/${id}`, { headers: inOrg(orgId) }),
}

// ---------- Providers (Airtel, GoDaddy, LIC...) and categories ----------
export const providersApi = {
  list: (orgId, opts, { signal } = {}) => api.get(`${REVENUE}/service-providers?${pageQuery(opts)}`, { headers: inOrg(orgId), signal }),
  listAll: (orgId, { signal } = {}) => listAll(`${REVENUE}/service-providers`, orgId, {}, { signal }),
}

export const categoriesApi = {
  // Active and inactive; a default set is created the first time a company lists them.
  list: (orgId, { signal } = {}) => listAll(`${REVENUE}/service-categories`, orgId, {}, { signal }),
  create: (orgId, body) => api.post(`${REVENUE}/service-categories`, body, { headers: inOrg(orgId) }),
  update: (orgId, id, body) => api.patch(`${REVENUE}/service-categories/${id}`, body, { headers: inOrg(orgId) }),
}

// ---------- Key account plans & reviews ----------
export const accountPlansApi = {
  list: (orgId, clientId, { signal } = {}) =>
    api.get(`${REVENUE}/clients/${clientId}/account-plans`, { headers: inOrg(orgId), signal }),
  create: (orgId, clientId, body) =>
    api.post(`${REVENUE}/clients/${clientId}/account-plans`, body, { headers: inOrg(orgId) }),
  update: (orgId, planId, body) =>
    api.patch(`${REVENUE}/account-plans/${planId}`, body, { headers: inOrg(orgId) }),
  addReview: (orgId, planId, body) =>
    api.post(`${REVENUE}/account-plans/${planId}/reviews`, body, { headers: inOrg(orgId) }),
}

// ---------- Market segments & summary ----------
const qs = (params = {}) =>
  new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== '')).toString()

export const marketSegmentsApi = {
  list: (orgId, { includeArchived = false } = {}, { signal } = {}) =>
    api.get(`${REVENUE}/market-segments${includeArchived ? '?include_archived=true' : ''}`, { headers: inOrg(orgId), signal }),
  create: (orgId, body) => api.post(`${REVENUE}/market-segments`, body, { headers: inOrg(orgId) }),
  update: (orgId, id, body) => api.patch(`${REVENUE}/market-segments/${id}`, body, { headers: inOrg(orgId) }),
  summary: (orgId, { from, to } = {}, { signal } = {}) => {
    const q = qs({ from, to })
    return api.get(`${REVENUE}/market-segments/summary${q ? `?${q}` : ''}`, { headers: inOrg(orgId), signal })
  },
}
