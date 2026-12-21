import { api } from '@/shared/api/http.js'
import { FINANCE } from '@/shared/api/paths.js'
import { inOrg, pageQuery } from '@/shared/api/query.js'

const withVersion = (orgId, version) => ({ ...inOrg(orgId), 'If-Match': `"${version}"` })

export const subscriptionsApi = {
  list: (orgId, opts, { signal } = {}) =>
    api.get(`${FINANCE}/subscriptions?${pageQuery(opts)}`, { headers: inOrg(orgId), signal }),
  get: (orgId, id, { signal } = {}) =>
    api.get(`${FINANCE}/subscriptions/${id}`, { headers: inOrg(orgId), signal }),
  create: (orgId, body) =>
    api.post(`${FINANCE}/subscriptions`, body, { headers: inOrg(orgId) }),
  update: (orgId, id, body, version) =>
    api.patch(`${FINANCE}/subscriptions/${id}`, body, { headers: withVersion(orgId, version) }),
  pause: (orgId, id) =>
    api.post(`${FINANCE}/subscriptions/${id}/pause`, {}, { headers: inOrg(orgId) }),
  resume: (orgId, id) =>
    api.post(`${FINANCE}/subscriptions/${id}/resume`, {}, { headers: inOrg(orgId) }),
  cancel: (orgId, id, body) =>
    api.post(`${FINANCE}/subscriptions/${id}/cancel`, body || {}, { headers: inOrg(orgId) }),
  renew: (orgId, id, body) =>
    api.post(`${FINANCE}/subscriptions/${id}/renew`, body || {}, { headers: inOrg(orgId) }),
  addCharge: (orgId, id, body) =>
    api.post(`${FINANCE}/subscriptions/${id}/charges`, body, { headers: inOrg(orgId) }),
  removeCharge: (orgId, id, chargeId) =>
    api.del(`${FINANCE}/subscriptions/${id}/charges/${chargeId}`, { headers: inOrg(orgId) }),
  mrr: (orgId, { from, to } = {}, { signal } = {}) => {
    const qs = new URLSearchParams()
    if (from) qs.set('from', from)
    if (to) qs.set('to', to)
    const suffix = qs.toString() ? `?${qs}` : ''
    return api.get(`${FINANCE}/subscriptions/mrr${suffix}`, { headers: inOrg(orgId), signal })
  },
  margin: (orgId, { from, to, group = 'subscription' } = {}, { signal } = {}) => {
    const qs = new URLSearchParams({ group })
    if (from) qs.set('from', from)
    if (to) qs.set('to', to)
    return api.get(`${FINANCE}/subscriptions/margin?${qs}`, { headers: inOrg(orgId), signal })
  },
  renewals: (orgId, within = 90, { signal } = {}) =>
    api.get(`${FINANCE}/subscriptions/renewals?within=${encodeURIComponent(within)}`, { headers: inOrg(orgId), signal }),
}

export const recurringBillsApi = {
  list: (orgId, opts, { signal } = {}) =>
    api.get(`${FINANCE}/recurring-bills?${pageQuery(opts)}`, { headers: inOrg(orgId), signal }),
  get: (orgId, id, { signal } = {}) =>
    api.get(`${FINANCE}/recurring-bills/${id}`, { headers: inOrg(orgId), signal }),
  create: (orgId, body) =>
    api.post(`${FINANCE}/recurring-bills`, body, { headers: inOrg(orgId) }),
  update: (orgId, id, body, version) =>
    api.patch(`${FINANCE}/recurring-bills/${id}`, body, { headers: withVersion(orgId, version) }),
  pause: (orgId, id) =>
    api.post(`${FINANCE}/recurring-bills/${id}/pause`, {}, { headers: inOrg(orgId) }),
  resume: (orgId, id) =>
    api.post(`${FINANCE}/recurring-bills/${id}/resume`, {}, { headers: inOrg(orgId) }),
  end: (orgId, id, body) =>
    api.post(`${FINANCE}/recurring-bills/${id}/end`, body || {}, { headers: inOrg(orgId) }),
  runNow: (orgId, id, body) =>
    api.post(`${FINANCE}/recurring-bills/${id}/run`, body || {}, { headers: inOrg(orgId) }),
}
