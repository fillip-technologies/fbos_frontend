import { api } from '@/shared/api/http.js'
import { INSIGHT } from '@/shared/api/paths.js'
import { inOrg, pageQuery } from '@/shared/api/query.js'

export const complianceApi = {
  riskSummary: (orgId, { signal } = {}) =>
    api.get(`${INSIGHT}/risks/summary`, { headers: inOrg(orgId), signal }),
  risks: (orgId, opts = {}, { signal } = {}) =>
    api.get(`${INSIGHT}/risks?${pageQuery({ limit: 50, ...opts })}`, { headers: inOrg(orgId), signal }),
  createRisk: (orgId, body) =>
    api.post(`${INSIGHT}/risks`, body, { headers: inOrg(orgId) }),
  updateRisk: (orgId, id, body) =>
    api.patch(`${INSIGHT}/risks/${id}`, body, { headers: inOrg(orgId) }),
  requirements: (orgId, opts = {}, { signal } = {}) =>
    api.get(`${INSIGHT}/compliance/requirements?${pageQuery({ limit: 50, ...opts })}`, { headers: inOrg(orgId), signal }),
  createRequirement: (orgId, body) =>
    api.post(`${INSIGHT}/compliance/requirements`, body, { headers: inOrg(orgId) }),
  updateRequirement: (orgId, id, body) =>
    api.patch(`${INSIGHT}/compliance/requirements/${id}`, body, { headers: inOrg(orgId) }),
  evidence: (orgId, reqId, { signal } = {}) =>
    api.get(`${INSIGHT}/compliance/requirements/${reqId}/evidence`, { headers: inOrg(orgId), signal }),
  addEvidence: (orgId, reqId, body) =>
    api.post(`${INSIGHT}/compliance/requirements/${reqId}/evidence`, body, { headers: inOrg(orgId) }),
  reviewEvidence: (orgId, evidenceId, status) =>
    api.post(`${INSIGHT}/compliance/evidence/${evidenceId}/review`, { status }, { headers: inOrg(orgId) }),
  audits: (orgId, opts = {}, { signal } = {}) =>
    api.get(`${INSIGHT}/internal-audits?${pageQuery({ limit: 50, ...opts })}`, { headers: inOrg(orgId), signal }),
  getAudit: (orgId, id, { signal } = {}) =>
    api.get(`${INSIGHT}/internal-audits/${id}`, { headers: inOrg(orgId), signal }),
  createAudit: (orgId, body) =>
    api.post(`${INSIGHT}/internal-audits`, body, { headers: inOrg(orgId) }),
  updateAudit: (orgId, id, body) =>
    api.patch(`${INSIGHT}/internal-audits/${id}`, body, { headers: inOrg(orgId) }),
  addObservation: (orgId, auditId, body) =>
    api.post(`${INSIGHT}/internal-audits/${auditId}/observations`, body, { headers: inOrg(orgId) }),
  updateObservation: (orgId, obsId, body) =>
    api.patch(`${INSIGHT}/audit-observations/${obsId}`, body, { headers: inOrg(orgId) }),
}
