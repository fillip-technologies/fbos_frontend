import { api, uuidv4 } from '@/shared/api/http.js'
import { INSIGHT } from '@/shared/api/paths.js'
import { inOrg, pageQuery } from '@/shared/api/query.js'

export const reportsApi = {
  sources: (orgId, { signal } = {}) =>
    api.get(`${INSIGHT}/report-sources`, { headers: inOrg(orgId), signal }),
  list: (orgId, opts = {}, { signal } = {}) =>
    api.get(`${INSIGHT}/reports?${pageQuery(opts)}`, { headers: inOrg(orgId), signal }),
  create: (orgId, body) =>
    api.post(`${INSIGHT}/reports`, body, { headers: inOrg(orgId) }),
  update: (orgId, reportRef, body) =>
    api.patch(`${INSIGHT}/reports/${encodeURIComponent(reportRef)}`, body, { headers: inOrg(orgId) }),
  remove: (orgId, reportRef) =>
    api.del(`${INSIGHT}/reports/${encodeURIComponent(reportRef)}`, { headers: inOrg(orgId) }),
  runs: (orgId, opts = {}, { signal, background = false } = {}) =>
    api.get(`${INSIGHT}/report-runs?${pageQuery(opts)}`, { headers: inOrg(orgId), signal, background }),
  run: (orgId, code, body) =>
    api.post(`${INSIGHT}/reports/${encodeURIComponent(code)}/runs`, body, {
      headers: inOrg(orgId, { 'Idempotency-Key': uuidv4() }),
    }),
}
