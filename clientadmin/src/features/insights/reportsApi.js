import { api, uuidv4 } from '@/shared/api/http.js'
import { INSIGHT } from '@/shared/api/paths.js'
import { inOrg, pageQuery } from '@/shared/api/query.js'

export const reportsApi = {
  list: (orgId, opts = {}, { signal } = {}) =>
    api.get(`${INSIGHT}/reports?${pageQuery(opts)}`, { headers: inOrg(orgId), signal }),
  runs: (orgId, opts = {}, { signal } = {}) =>
    api.get(`${INSIGHT}/report-runs?${pageQuery(opts)}`, { headers: inOrg(orgId), signal }),
  run: (orgId, code, body) =>
    api.post(`${INSIGHT}/reports/${encodeURIComponent(code)}/runs`, body, { headers: inOrg(orgId, { 'Idempotency-Key': uuidv4() }) }),
}
