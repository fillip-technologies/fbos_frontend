import { api } from '@/shared/api/http.js'
import { DELIVERY } from '@/shared/api/paths.js'
import { inOrg, pageQuery } from '@/shared/api/query.js'

export const qaApi = {
  summary: (orgId, { signal } = {}) =>
    api.get(`${DELIVERY}/qa/summary`, { headers: inOrg(orgId), signal }),
  testCases: (orgId, opts = {}, { signal } = {}) =>
    api.get(`${DELIVERY}/qa/test-cases?${pageQuery({ limit: 50, ...opts })}`, { headers: inOrg(orgId), signal }),
  createTestCase: (orgId, body) =>
    api.post(`${DELIVERY}/qa/test-cases`, body, { headers: inOrg(orgId) }),
  updateTestCase: (orgId, id, body) =>
    api.patch(`${DELIVERY}/qa/test-cases/${id}`, body, { headers: inOrg(orgId) }),
  testRuns: (orgId, opts = {}, { signal } = {}) =>
    api.get(`${DELIVERY}/qa/test-runs?${pageQuery({ limit: 50, ...opts })}`, { headers: inOrg(orgId), signal }),
  getTestRun: (orgId, id, { signal } = {}) =>
    api.get(`${DELIVERY}/qa/test-runs/${id}`, { headers: inOrg(orgId), signal }),
  createTestRun: (orgId, body) =>
    api.post(`${DELIVERY}/qa/test-runs`, body, { headers: inOrg(orgId) }),
  recordResults: (orgId, runId, results) =>
    api.post(`${DELIVERY}/qa/test-runs/${runId}/results`, { results }, { headers: inOrg(orgId) }),
  completeTestRun: (orgId, runId) =>
    api.post(`${DELIVERY}/qa/test-runs/${runId}/complete`, undefined, { headers: inOrg(orgId) }),
  defects: (orgId, opts = {}, { signal } = {}) =>
    api.get(`${DELIVERY}/qa/defects?${pageQuery({ limit: 50, ...opts })}`, { headers: inOrg(orgId), signal }),
  createDefect: (orgId, body) =>
    api.post(`${DELIVERY}/qa/defects`, body, { headers: inOrg(orgId) }),
  updateDefect: (orgId, id, body) =>
    api.patch(`${DELIVERY}/qa/defects/${id}`, body, { headers: inOrg(orgId) }),
  signoffs: (orgId, releaseId, { signal } = {}) =>
    api.get(`${DELIVERY}/qa/releases/${releaseId}/signoffs`, { headers: inOrg(orgId), signal }),
  signOff: (orgId, releaseId, body) =>
    api.post(`${DELIVERY}/qa/releases/${releaseId}/signoff`, body, { headers: inOrg(orgId) }),
}
