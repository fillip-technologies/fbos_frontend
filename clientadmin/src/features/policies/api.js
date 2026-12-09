import { api } from '@/shared/api/http.js'
import { INSIGHT } from '@/shared/api/paths.js'
import { inOrg, pageQuery } from '@/shared/api/query.js'

export const policiesApi = {
  list: (orgId, opts = {}, { signal } = {}) =>
    api.get(`${INSIGHT}/policies?${pageQuery({ limit: 50, ...opts })}`, { headers: inOrg(orgId), signal }),
  get: (orgId, id, { signal } = {}) =>
    api.get(`${INSIGHT}/policies/${id}`, { headers: inOrg(orgId), signal }),
  create: (orgId, body) =>
    api.post(`${INSIGHT}/policies`, body, { headers: inOrg(orgId) }),
  update: (orgId, id, body) =>
    api.patch(`${INSIGHT}/policies/${id}`, body, { headers: inOrg(orgId) }),
  createVersion: (orgId, id, body) =>
    api.post(`${INSIGHT}/policies/${id}/versions`, body, { headers: inOrg(orgId) }),
  publish: (orgId, id) =>
    api.post(`${INSIGHT}/policies/${id}/publish`, undefined, { headers: inOrg(orgId) }),
  retire: (orgId, id) =>
    api.post(`${INSIGHT}/policies/${id}/retire`, undefined, { headers: inOrg(orgId) }),
  acknowledge: (orgId, id) =>
    api.post(`${INSIGHT}/policies/${id}/acknowledge`, undefined, { headers: inOrg(orgId) }),
  acknowledgements: (orgId, id, { signal } = {}) =>
    api.get(`${INSIGHT}/policies/${id}/acknowledgements`, { headers: inOrg(orgId), signal }),
}
