import { api } from '@/shared/api/http.js'
import { ASSETS } from '@/shared/api/paths.js'
import { inOrg, pageQuery } from '@/shared/api/query.js'

export const infraApi = {
  summary: (orgId, { signal } = {}) =>
    api.get(`${ASSETS}/infra/summary`, { headers: inOrg(orgId), signal }),
  alerts: (orgId, withinDays = 30, { signal } = {}) =>
    api.get(`${ASSETS}/infra/alerts?within_days=${withinDays}`, { headers: inOrg(orgId), signal }),
  resources: (orgId, opts = {}, { signal } = {}) =>
    api.get(`${ASSETS}/infra/resources?${pageQuery({ limit: 50, ...opts })}`, { headers: inOrg(orgId), signal }),
  createResource: (orgId, body) =>
    api.post(`${ASSETS}/infra/resources`, body, { headers: inOrg(orgId) }),
  updateResource: (orgId, id, body) =>
    api.patch(`${ASSETS}/infra/resources/${id}`, body, { headers: inOrg(orgId) }),
  renewResource: (orgId, id, body) =>
    api.post(`${ASSETS}/infra/resources/${id}/renew`, body, { headers: inOrg(orgId) }),
  tickets: (orgId, opts = {}, { signal } = {}) =>
    api.get(`${ASSETS}/it-tickets?${pageQuery({ limit: 50, ...opts })}`, { headers: inOrg(orgId), signal }),
  createTicket: (orgId, body) =>
    api.post(`${ASSETS}/it-tickets`, body, { headers: inOrg(orgId) }),
  updateTicket: (orgId, id, body) =>
    api.patch(`${ASSETS}/it-tickets/${id}`, body, { headers: inOrg(orgId) }),
  assignTicket: (orgId, id, assigneeUserId) =>
    api.post(`${ASSETS}/it-tickets/${id}/assign`, { assignee_user_id: assigneeUserId }, { headers: inOrg(orgId) }),
  resolveTicket: (orgId, id, resolutionNotes) =>
    api.post(`${ASSETS}/it-tickets/${id}/resolve`, { resolution_notes: resolutionNotes }, { headers: inOrg(orgId) }),
  closeTicket: (orgId, id) =>
    api.post(`${ASSETS}/it-tickets/${id}/close`, undefined, { headers: inOrg(orgId) }),
}
