import { api } from '@/shared/api/http.js'
import { IDENTITY, REVENUE } from '@/shared/api/paths.js'
import { inOrg, listAll, pageQuery } from '@/shared/api/query.js'

const ifMatch = (orgId, version) => inOrg(orgId, { 'If-Match': `"${version}"` })

export const amcSettingsApi = {
  get: (orgId, { signal } = {}) => api.get(`${REVENUE}/amc-settings`, { headers: inOrg(orgId), signal }),
  saveList: (orgId, listSlug, items) =>
    api.put(`${REVENUE}/amc-settings/${listSlug}`, { items }, { headers: inOrg(orgId) }),
}

export const amcPlansApi = {
  list: (orgId, opts = {}, { signal } = {}) =>
    api.get(`${REVENUE}/amc-plans?${pageQuery(opts)}`, { headers: inOrg(orgId), signal }),
  listAll: (orgId, opts = {}, { signal } = {}) => listAll(`${REVENUE}/amc-plans`, orgId, opts, { signal }),
  get: (orgId, id, { signal } = {}) => api.get(`${REVENUE}/amc-plans/${id}`, { headers: inOrg(orgId), signal }),
  version: (orgId, id, versionNo, { signal } = {}) =>
    api.get(`${REVENUE}/amc-plans/${id}/versions/${versionNo}`, { headers: inOrg(orgId), signal }),
  create: (orgId, body) => api.post(`${REVENUE}/amc-plans`, body, { headers: inOrg(orgId) }),
  updateTerms: (orgId, id, version, body) =>
    api.put(`${REVENUE}/amc-plans/${id}`, body, { headers: ifMatch(orgId, version) }),
  patch: (orgId, id, version, body) =>
    api.patch(`${REVENUE}/amc-plans/${id}`, body, { headers: ifMatch(orgId, version) }),
}

export const offeringsAmcApi = {
  setOptions: (orgId, offeringId, body) =>
    api.put(`${REVENUE}/offerings/${offeringId}/amc-options`, body, { headers: inOrg(orgId) }),
}

export const amcsApi = {
  quotationChoices: (orgId, quotationId, startDate, { signal } = {}) => {
    const qs = startDate ? `?start_date=${encodeURIComponent(startDate)}` : ''
    return api.get(`${REVENUE}/quotations/${quotationId}/amc-choices${qs}`, { headers: inOrg(orgId), signal })
  },
  addToContract: (orgId, contractId, body) =>
    api.post(`${REVENUE}/contracts/${contractId}/amcs`, body, { headers: inOrg(orgId) }),
  list: (orgId, opts = {}, { signal } = {}) =>
    api.get(`${REVENUE}/amcs?${pageQuery(opts)}`, { headers: inOrg(orgId), signal }),
  get: (orgId, id, { signal } = {}) => api.get(`${REVENUE}/amcs/${id}`, { headers: inOrg(orgId), signal }),
  update: (orgId, id, version, body) =>
    api.patch(`${REVENUE}/amcs/${id}`, body, { headers: ifMatch(orgId, version) }),
  items: (orgId, id, { includeRemoved = false, signal } = {}) =>
    api.get(`${REVENUE}/amcs/${id}/items${includeRemoved ? '?include_removed=true' : ''}`, {
      headers: inOrg(orgId),
      signal,
    }),
  addItem: (orgId, id, body) => api.post(`${REVENUE}/amcs/${id}/items`, body, { headers: inOrg(orgId) }),
  updateItem: (orgId, id, itemId, body) =>
    api.patch(`${REVENUE}/amcs/${id}/items/${itemId}`, body, { headers: inOrg(orgId) }),
  removeItem: (orgId, id, itemId) => api.del(`${REVENUE}/amcs/${id}/items/${itemId}`, { headers: inOrg(orgId) }),
  declines: (orgId, opts = {}, { signal } = {}) =>
    api.get(`${REVENUE}/amc-declines?${pageQuery(opts)}`, { headers: inOrg(orgId), signal }),
  usage: (orgId, id, { signal } = {}) => api.get(`${REVENUE}/amcs/${id}/usage`, { headers: inOrg(orgId), signal }),
  coverage: (orgId, id, params = {}, { signal } = {}) => {
    const qs = new URLSearchParams()
    if (params.kind) qs.set('kind', params.kind)
    if (params.counted_by) qs.set('counted_by', params.counted_by)
    if (params.on) qs.set('on', params.on)
    if (params.priority) qs.set('priority', params.priority)
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    return api.get(`${REVENUE}/amcs/${id}/coverage${suffix}`, { headers: inOrg(orgId), signal })
  },
  recordUsage: (orgId, id, body) => api.post(`${REVENUE}/amcs/${id}/usage`, body, { headers: inOrg(orgId) }),
  deleteUsage: (orgId, id, entryId) => api.del(`${REVENUE}/amcs/${id}/usage/${entryId}`, { headers: inOrg(orgId) }),
  renew: (orgId, id, body = {}) => api.post(`${REVENUE}/amcs/${id}/renew`, body, { headers: inOrg(orgId) }),
}

// The AMC billing item (an offering with product line AMC), made from the new-plan page.
export const amcBillingItemApi = {
  create: (orgId, body) => api.post(`${REVENUE}/offerings`, body, { headers: inOrg(orgId) }),
  // Same key and error handling as sales' useVerticals: ['verticals', orgId, 'active'].
  verticals: (orgId, { signal } = {}) =>
    listAll(`${IDENTITY}/verticals`, orgId, { status: 'active' }, { signal }).catch(() => []),
}
