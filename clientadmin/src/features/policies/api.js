import { api } from '@/shared/api/http.js'
import { DELIVERY, IDENTITY, INSIGHT } from '@/shared/api/paths.js'
import { inOrg, listAll, pageQuery } from '@/shared/api/query.js'

export const policiesApi = {
  list: (orgId, opts = {}, { signal } = {}) =>
    api.get(`${INSIGHT}/policies?${pageQuery({ limit: 50, ...opts })}`, { headers: inOrg(orgId), signal }),
  listAll: (orgId, opts = {}, { signal } = {}) =>
    listAll(`${INSIGHT}/policies`, orgId, opts, { signal }),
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
  replaceLinks: (orgId, id, links) =>
    api.put(`${INSIGHT}/policies/${id}/links`, links, { headers: inOrg(orgId) }),
  acknowledge: (orgId, id) =>
    api.post(`${INSIGHT}/policies/${id}/acknowledge`, undefined, { headers: inOrg(orgId) }),
  acknowledgements: (orgId, id, { signal } = {}) =>
    api.get(`${INSIGHT}/policies/${id}/acknowledgements`, { headers: inOrg(orgId), signal }),
  acknowledgementStatus: (orgId, id, { signal } = {}) =>
    api.get(`${INSIGHT}/policies/${id}/acknowledgement-status`, { headers: inOrg(orgId), signal }),
}

export const policyLookups = {
  units: (orgId, { signal } = {}) => listAll(`${IDENTITY}/org-units`, orgId, {}, { signal }),
  users: (orgId, { signal } = {}) => listAll(`${IDENTITY}/users`, orgId, { status: 'active' }, { signal }),
  taskTypes: (orgId, { signal } = {}) =>
    listAll(`${DELIVERY}/task-types`, orgId, { include_archived: 'false' }, { signal }),
  workflows: (orgId, { signal } = {}) =>
    listAll(`${DELIVERY}/workflow/definitions`, orgId, { subject_type: 'task.task' }, { signal }),
}
