import { api } from '@/shared/api/http.js'
import { INSIGHT } from '@/shared/api/paths.js'
import { inOrg, pageQuery } from '@/shared/api/query.js'

export const forecastingApi = {
  revenueCash: (orgId, params = {}, { signal } = {}) =>
    api.get(`${INSIGHT}/forecasts/revenue-cash?${pageQuery(params)}`, { headers: inOrg(orgId), signal }),
  metric: (orgId, metricCode, params = {}, { signal } = {}) =>
    api.get(`${INSIGHT}/forecasts/${encodeURIComponent(metricCode)}?${pageQuery(params)}`, { headers: inOrg(orgId), signal }),
  rules: (orgId, opts = {}, { signal } = {}) =>
    api.get(`${INSIGHT}/alert-rules?${pageQuery({ limit: 50, ...opts })}`, { headers: inOrg(orgId), signal }),
  createRule: (orgId, body) =>
    api.post(`${INSIGHT}/alert-rules`, body, { headers: inOrg(orgId) }),
  updateRule: (orgId, id, body) =>
    api.patch(`${INSIGHT}/alert-rules/${id}`, body, { headers: inOrg(orgId) }),
  deleteRule: (orgId, id) =>
    api.delete(`${INSIGHT}/alert-rules/${id}`, { headers: inOrg(orgId) }),
  evaluateRules: (orgId, body = {}) =>
    api.post(`${INSIGHT}/alert-rules/evaluate`, body, { headers: inOrg(orgId) }),
  events: (orgId, opts = {}, { signal } = {}) =>
    api.get(`${INSIGHT}/alert-events?${pageQuery({ limit: 50, ...opts })}`, { headers: inOrg(orgId), signal }),
  acknowledgeEvent: (orgId, id) =>
    api.post(`${INSIGHT}/alert-events/${id}/acknowledge`, undefined, { headers: inOrg(orgId) }),
  resolveEvent: (orgId, id) =>
    api.post(`${INSIGHT}/alert-events/${id}/resolve`, undefined, { headers: inOrg(orgId) }),
}
