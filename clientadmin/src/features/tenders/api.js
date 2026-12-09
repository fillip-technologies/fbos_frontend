import { api } from '@/shared/api/http.js'
import { REVENUE } from '@/shared/api/paths.js'
import { inOrg, pageQuery } from '@/shared/api/query.js'

const ifMatch = (orgId, version) => inOrg(orgId, { 'If-Match': `"${version}"` })

export const tendersApi = {
  summary: (orgId, { signal } = {}) =>
    api.get(`${REVENUE}/tenders/summary`, { headers: inOrg(orgId), signal }),
  list: (orgId, opts = {}, { signal } = {}) =>
    api.get(`${REVENUE}/tenders?${pageQuery({ limit: 50, ...opts })}`, { headers: inOrg(orgId), signal }),
  get: (orgId, id, { signal } = {}) =>
    api.get(`${REVENUE}/tenders/${id}`, { headers: inOrg(orgId), signal }),
  create: (orgId, body) =>
    api.post(`${REVENUE}/tenders`, body, { headers: inOrg(orgId) }),
  update: (orgId, id, version, body) =>
    api.patch(`${REVENUE}/tenders/${id}`, body, { headers: ifMatch(orgId, version) }),
  setChecklist: (orgId, id, items) =>
    api.put(`${REVENUE}/tenders/${id}/checklist`, { items }, { headers: inOrg(orgId) }),
  addDocument: (orgId, id, body) =>
    api.post(`${REVENUE}/tenders/${id}/documents`, body, { headers: inOrg(orgId) }),
  updateDocument: (orgId, id, docId, body) =>
    api.patch(`${REVENUE}/tenders/${id}/documents/${docId}`, body, { headers: inOrg(orgId) }),
  removeDocument: (orgId, id, docId) =>
    api.delete(`${REVENUE}/tenders/${id}/documents/${docId}`, { headers: inOrg(orgId) }),
  decide: (orgId, id, body) =>
    api.post(`${REVENUE}/tenders/${id}/decision`, body, { headers: inOrg(orgId) }),
  updateEmd: (orgId, id, body) =>
    api.post(`${REVENUE}/tenders/${id}/emd`, body, { headers: inOrg(orgId) }),
  submit: (orgId, id, body) =>
    api.post(`${REVENUE}/tenders/${id}/submit`, body, { headers: inOrg(orgId) }),
  outcome: (orgId, id, body) =>
    api.post(`${REVENUE}/tenders/${id}/outcome`, body, { headers: inOrg(orgId) }),
}
