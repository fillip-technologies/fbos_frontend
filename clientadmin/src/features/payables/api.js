import { api } from '@/shared/api/http.js'
import { FINANCE } from '@/shared/api/paths.js'
import { inOrg, pageQuery } from '@/shared/api/query.js'

const withVersion = (orgId, version) => ({ ...inOrg(orgId), 'If-Match': `"${version}"` })

export const vendorsApi = {
  list: (orgId, opts, { signal } = {}) =>
    api.get(`${FINANCE}/vendors?${pageQuery(opts)}`, { headers: inOrg(orgId), signal }),
  get: (orgId, id, { signal } = {}) =>
    api.get(`${FINANCE}/vendors/${id}`, { headers: inOrg(orgId), signal }),
  accountNumber: (orgId, id, { signal } = {}) =>
    api.get(`${FINANCE}/vendors/${id}/account-number`, { headers: inOrg(orgId), signal }),
  create: (orgId, body) =>
    api.post(`${FINANCE}/vendors`, body, { headers: inOrg(orgId) }),
  update: (orgId, id, body, version) =>
    api.patch(`${FINANCE}/vendors/${id}`, body, { headers: withVersion(orgId, version) }),
  deactivate: (orgId, id) =>
    api.del(`${FINANCE}/vendors/${id}`, { headers: inOrg(orgId) }),
}

export const billsApi = {
  list: (orgId, opts, { signal } = {}) =>
    api.get(`${FINANCE}/bills?${pageQuery(opts)}`, { headers: inOrg(orgId), signal }),
  aging: (orgId, asOf, { signal } = {}) =>
    api.get(`${FINANCE}/bills/aging${asOf ? `?as_of=${encodeURIComponent(asOf)}` : ''}`, { headers: inOrg(orgId), signal }),
  preview: (orgId, body) =>
    api.post(`${FINANCE}/bills/preview`, body, { headers: inOrg(orgId) }),
  get: (orgId, id, { signal } = {}) =>
    api.get(`${FINANCE}/bills/${id}`, { headers: inOrg(orgId), signal }),
  create: (orgId, body) =>
    api.post(`${FINANCE}/bills`, body, { headers: inOrg(orgId) }),
  update: (orgId, id, body, version) =>
    api.patch(`${FINANCE}/bills/${id}`, body, { headers: withVersion(orgId, version) }),
  submit: (orgId, id) =>
    api.post(`${FINANCE}/bills/${id}/submit`, {}, { headers: inOrg(orgId) }),
  decide: (orgId, id, body) =>
    api.post(`${FINANCE}/bills/${id}/decisions`, body, { headers: inOrg(orgId) }),
  void: (orgId, id, reason) =>
    api.post(`${FINANCE}/bills/${id}/void`, { reason: reason || null }, { headers: inOrg(orgId) }),
}

export const vendorPaymentsApi = {
  list: (orgId, opts, { signal } = {}) =>
    api.get(`${FINANCE}/vendor-payments?${pageQuery(opts)}`, { headers: inOrg(orgId), signal }),
  get: (orgId, id, { signal } = {}) =>
    api.get(`${FINANCE}/vendor-payments/${id}`, { headers: inOrg(orgId), signal }),
  create: (orgId, body) =>
    api.post(`${FINANCE}/vendor-payments`, body, { headers: inOrg(orgId) }),
  allocate: (orgId, id, body) =>
    api.post(`${FINANCE}/vendor-payments/${id}/allocations`, body, { headers: inOrg(orgId) }),
  remove: (orgId, id) =>
    api.del(`${FINANCE}/vendor-payments/${id}`, { headers: inOrg(orgId) }),
}

export const vendorCreditsApi = {
  list: (orgId, opts, { signal } = {}) =>
    api.get(`${FINANCE}/vendor-credits?${pageQuery(opts)}`, { headers: inOrg(orgId), signal }),
  get: (orgId, id, { signal } = {}) =>
    api.get(`${FINANCE}/vendor-credits/${id}`, { headers: inOrg(orgId), signal }),
  create: (orgId, body) =>
    api.post(`${FINANCE}/vendor-credits`, body, { headers: inOrg(orgId) }),
  apply: (orgId, id, body) =>
    api.post(`${FINANCE}/vendor-credits/${id}/apply`, body, { headers: inOrg(orgId) }),
  remove: (orgId, id) =>
    api.del(`${FINANCE}/vendor-credits/${id}`, { headers: inOrg(orgId) }),
}

export const statutoryApi = {
  list: (orgId, opts, { signal } = {}) =>
    api.get(`${FINANCE}/statutory-payments?${pageQuery(opts)}`, { headers: inOrg(orgId), signal }),
  create: (orgId, body) =>
    api.post(`${FINANCE}/statutory-payments`, body, { headers: inOrg(orgId) }),
  remove: (orgId, id) =>
    api.del(`${FINANCE}/statutory-payments/${id}`, { headers: inOrg(orgId) }),
}
