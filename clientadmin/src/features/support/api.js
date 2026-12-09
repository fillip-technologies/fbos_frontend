import { api } from '@/shared/api/http.js'
import { DELIVERY } from '@/shared/api/paths.js'
import { inOrg, pageQuery } from '@/shared/api/query.js'

const ifMatch = (orgId, version) => inOrg(orgId, { 'If-Match': `"${version}"` })

export const supportApi = {
  summary: (orgId, { signal } = {}) =>
    api.get(`${DELIVERY}/support-tickets/summary`, { headers: inOrg(orgId), signal }),
  slaPolicies: (orgId, { signal } = {}) =>
    api.get(`${DELIVERY}/support-sla-policies`, { headers: inOrg(orgId), signal }),
  replaceSlaPolicies: (orgId, items) =>
    api.put(`${DELIVERY}/support-sla-policies`, { items }, { headers: inOrg(orgId) }),
  list: (orgId, opts = {}, { signal } = {}) =>
    api.get(`${DELIVERY}/support-tickets?${pageQuery({ limit: 50, ...opts })}`, { headers: inOrg(orgId), signal }),
  get: (orgId, id, { signal } = {}) =>
    api.get(`${DELIVERY}/support-tickets/${id}`, { headers: inOrg(orgId), signal }),
  create: (orgId, body) =>
    api.post(`${DELIVERY}/support-tickets`, body, { headers: inOrg(orgId) }),
  update: (orgId, id, version, body) =>
    api.patch(`${DELIVERY}/support-tickets/${id}`, body, { headers: ifMatch(orgId, version) }),
  assign: (orgId, id, body) =>
    api.post(`${DELIVERY}/support-tickets/${id}/assign`, body, { headers: inOrg(orgId) }),
  addComment: (orgId, id, body) =>
    api.post(`${DELIVERY}/support-tickets/${id}/comments`, body, { headers: inOrg(orgId) }),
  escalate: (orgId, id, body) =>
    api.post(`${DELIVERY}/support-tickets/${id}/escalate`, body, { headers: inOrg(orgId) }),
  resolve: (orgId, id, body) =>
    api.post(`${DELIVERY}/support-tickets/${id}/resolve`, body, { headers: inOrg(orgId) }),
  verify: (orgId, id, body) =>
    api.post(`${DELIVERY}/support-tickets/${id}/verify`, body, { headers: inOrg(orgId) }),
  close: (orgId, id) =>
    api.post(`${DELIVERY}/support-tickets/${id}/close`, undefined, { headers: inOrg(orgId) }),
  reopen: (orgId, id) =>
    api.post(`${DELIVERY}/support-tickets/${id}/reopen`, undefined, { headers: inOrg(orgId) }),
}
