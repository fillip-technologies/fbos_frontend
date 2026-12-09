import { api } from '@/shared/api/http.js'
import { DELIVERY } from '@/shared/api/paths.js'
import { inOrg, pageQuery } from '@/shared/api/query.js'

const ifMatch = (orgId, version) => inOrg(orgId, { 'If-Match': `"${version}"` })

export const devApi = {
  summary: (orgId, params = {}, { signal } = {}) =>
    api.get(`${DELIVERY}/dev/summary?${pageQuery(params)}`, { headers: inOrg(orgId), signal }),
  sprints: (orgId, opts = {}, { signal } = {}) =>
    api.get(`${DELIVERY}/dev/sprints?${pageQuery({ limit: 50, ...opts })}`, { headers: inOrg(orgId), signal }),
  createSprint: (orgId, body) =>
    api.post(`${DELIVERY}/dev/sprints`, body, { headers: inOrg(orgId) }),
  startSprint: (orgId, id) =>
    api.post(`${DELIVERY}/dev/sprints/${id}/start`, undefined, { headers: inOrg(orgId) }),
  completeSprint: (orgId, id) =>
    api.post(`${DELIVERY}/dev/sprints/${id}/complete`, undefined, { headers: inOrg(orgId) }),
  requirements: (orgId, opts = {}, { signal } = {}) =>
    api.get(`${DELIVERY}/dev/requirements?${pageQuery({ limit: 50, ...opts })}`, { headers: inOrg(orgId), signal }),
  createRequirement: (orgId, body) =>
    api.post(`${DELIVERY}/dev/requirements`, body, { headers: inOrg(orgId) }),
  updateRequirement: (orgId, id, version, body) =>
    api.patch(`${DELIVERY}/dev/requirements/${id}`, body, { headers: ifMatch(orgId, version) }),
  assignSprint: (orgId, id, sprintId) =>
    api.post(`${DELIVERY}/dev/requirements/${id}/assign-sprint`, { sprint_id: sprintId || null }, { headers: inOrg(orgId) }),
  linkPr: (orgId, id, body) =>
    api.post(`${DELIVERY}/dev/requirements/${id}/link-pr`, body, { headers: inOrg(orgId) }),
  releases: (orgId, opts = {}, { signal } = {}) =>
    api.get(`${DELIVERY}/dev/releases?${pageQuery({ limit: 50, ...opts })}`, { headers: inOrg(orgId), signal }),
  createRelease: (orgId, body) =>
    api.post(`${DELIVERY}/dev/releases`, body, { headers: inOrg(orgId) }),
  deployRelease: (orgId, id) =>
    api.post(`${DELIVERY}/dev/releases/${id}/deploy`, undefined, { headers: inOrg(orgId) }),
  rollbackRelease: (orgId, id) =>
    api.post(`${DELIVERY}/dev/releases/${id}/rollback`, undefined, { headers: inOrg(orgId) }),
}
