import { api } from '@/shared/api/http.js'
import { FINANCE } from '@/shared/api/paths.js'
import { inOrg, pageQuery } from '@/shared/api/query.js'

// Month-end, tax filing and exports (Money phase 8).
const query = (params) => new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== '')).toString()

export const fixedAssetsApi = {
  list: (orgId, opts, { signal } = {}) => api.get(`${FINANCE}/fixed-assets?${pageQuery(opts)}`, { headers: inOrg(orgId), signal }),
  create: (orgId, body) => api.post(`${FINANCE}/fixed-assets`, body, { headers: inOrg(orgId) }),
  fromBillLine: (orgId, body) => api.post(`${FINANCE}/fixed-assets/from-bill-line`, body, { headers: inOrg(orgId) }),
  remove: (orgId, id) => api.del(`${FINANCE}/fixed-assets/${id}`, { headers: inOrg(orgId) }),
  depreciate: (orgId, month) => api.post(`${FINANCE}/fixed-assets/depreciation-runs`, { month }, { headers: inOrg(orgId) }),
  dispose: (orgId, id, body) => api.post(`${FINANCE}/fixed-assets/${id}/disposal`, body, { headers: inOrg(orgId) }),
}

export const deferredIncomeApi = {
  run: (orgId, month) => api.post(`${FINANCE}/deferred-income/runs`, { month }, { headers: inOrg(orgId) }),
}

export const booksLockApi = {
  get: (orgId, { signal } = {}) => api.get(`${FINANCE}/books-lock`, { headers: inOrg(orgId), signal }),
  set: (orgId, body) => api.put(`${FINANCE}/books-lock`, body, { headers: inOrg(orgId) }),
}

// The day the company's books begin in FBOS: payments and expenses before it are history only.
export const booksStartApi = {
  get: (orgId, { signal } = {}) => api.get(`${FINANCE}/books-start`, { headers: inOrg(orgId), signal }),
  set: (orgId, body) => api.put(`${FINANCE}/books-start`, body, { headers: inOrg(orgId) }),
}

export const taxFilingApi = {
  // kind: 'gstr1' | 'gstr3b'
  summary: (orgId, kind, params, { signal } = {}) => api.get(`${FINANCE}/tax-filing/${kind}?${query(params)}`, { headers: inOrg(orgId), signal }),
  // file: 'gstr1.json' | 'gstr1.xlsx' | 'gstr3b.json' | '26q'
  file: (orgId, file, params) => api.getBlob(`${FINANCE}/tax-filing/${file}?${query(params)}`, { headers: inOrg(orgId) }),
  setOff: (orgId, body) => api.post(`${FINANCE}/tax-filing/gst-setoff`, body, { headers: inOrg(orgId) }),
  removeSetOff: (orgId, id) => api.del(`${FINANCE}/tax-filing/gst-setoff/${id}`, { headers: inOrg(orgId) }),
}

export const exportsApi = {
  list: (orgId, { signal } = {}) => api.get(`${FINANCE}/exports`, { headers: inOrg(orgId), signal }),
  create: (orgId, body) => api.post(`${FINANCE}/exports`, body, { headers: inOrg(orgId), asBlob: true }),
}
