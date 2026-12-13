import { api } from '@/shared/api/http.js'
import { REVENUE } from '@/shared/api/paths.js'
import { inOrg, pageQuery } from '@/shared/api/query.js'

const ifMatch = (orgId, version) => inOrg(orgId, { 'If-Match': `"${version}"` })

export const campaignsApi = {
  list: (orgId, opts = {}, { signal } = {}) =>
    api.get(`${REVENUE}/campaigns?${pageQuery({ limit: 50, ...opts })}`, { headers: inOrg(orgId), signal }),
  summary: (orgId, opts = {}, { signal } = {}) =>
    api.get(`${REVENUE}/campaigns/summary?${pageQuery(opts)}`, { headers: inOrg(orgId), signal }),
  // Ad spend per project per calendar month: { from, to } as YYYY-MM, project_id (one or a list), client_id.
  monthlySpend: (orgId, { from, to, project_id, client_id } = {}, { signal } = {}) => {
    const params = new URLSearchParams({ from, to })
    ;[project_id].flat().filter(Boolean).forEach((id) => params.append('project_id', id))
    if (client_id) params.set('client_id', client_id)
    return api.get(`${REVENUE}/campaigns/monthly-spend?${params}`, { headers: inOrg(orgId), signal })
  },
  get: (orgId, id, { signal } = {}) =>
    api.get(`${REVENUE}/campaigns/${id}`, { headers: inOrg(orgId), signal }),
  create: (orgId, body) =>
    api.post(`${REVENUE}/campaigns`, body, { headers: inOrg(orgId) }),
  update: (orgId, id, version, body) =>
    api.patch(`${REVENUE}/campaigns/${id}`, body, { headers: ifMatch(orgId, version) }),
  launch: (orgId, id, version) =>
    api.post(`${REVENUE}/campaigns/${id}/launch`, undefined, { headers: ifMatch(orgId, version) }),
  approve: (orgId, id, version) =>
    api.post(`${REVENUE}/campaigns/${id}/approve`, undefined, { headers: ifMatch(orgId, version) }),
  sendBack: (orgId, id, version, reason) =>
    api.post(`${REVENUE}/campaigns/${id}/send-back`, { reason }, { headers: ifMatch(orgId, version) }),
  pause: (orgId, id, version) =>
    api.post(`${REVENUE}/campaigns/${id}/pause`, undefined, { headers: ifMatch(orgId, version) }),
  resume: (orgId, id, version) =>
    api.post(`${REVENUE}/campaigns/${id}/resume`, undefined, { headers: ifMatch(orgId, version) }),
  end: (orgId, id, version) =>
    api.post(`${REVENUE}/campaigns/${id}/end`, undefined, { headers: ifMatch(orgId, version) }),
  listDaily: (orgId, id, opts = {}, { signal } = {}) =>
    api.get(`${REVENUE}/campaigns/${id}/daily?${pageQuery(opts)}`, { headers: inOrg(orgId), signal }),
  upsertDaily: (orgId, id, body) =>
    api.post(`${REVENUE}/campaigns/${id}/daily`, body, { headers: inOrg(orgId) }),
  listLeads: (orgId, id, opts = {}, { signal } = {}) =>
    api.get(`${REVENUE}/campaigns/${id}/leads?${pageQuery({ limit: 50, ...opts })}`, { headers: inOrg(orgId), signal }),
  legacyMatches: (orgId, { signal } = {}) =>
    api.get(`${REVENUE}/campaigns/legacy-lead-matches`, { headers: inOrg(orgId), signal }),
  applyLegacyMatches: (orgId, mappings) =>
    api.post(`${REVENUE}/campaigns/legacy-lead-matches/apply`, { mappings }, { headers: inOrg(orgId) }),
}

export const campaignImportsApi = {
  format: (orgId, { signal } = {}) =>
    api.get(`${REVENUE}/campaigns/daily-imports/format`, { headers: inOrg(orgId), signal }),
  list: (orgId, { signal } = {}) =>
    api.get(`${REVENUE}/campaigns/daily-imports?limit=10`, { headers: inOrg(orgId), signal }),
  get: (orgId, importId, { signal } = {}) =>
    api.get(`${REVENUE}/campaigns/daily-imports/${importId}`, { headers: inOrg(orgId), signal }),
  checkCsv: (orgId, body) =>
    api.post(`${REVENUE}/campaigns/daily-imports/check`, body, { headers: inOrg(orgId) }),
  run: (orgId, importId, skipErrors = false) =>
    api.post(`${REVENUE}/campaigns/daily-imports/${importId}/run`, { skip_errors: skipErrors }, { headers: inOrg(orgId) }),
}
