import { api, uuidv4 } from '@/shared/api/http.js'
import { COMMUNICATION } from '@/shared/api/paths.js'
import { inOrg, pageQuery } from '@/shared/api/query.js'

export const WEBHOOK_EVENT_SUGGESTIONS = [
  'lead.created',
  'lead.qualified',
  'opportunity.won',
  'quotation.approved',
  'contract.activated',
  'invoice.issued',
  'payment.recorded',
  'project.created',
  'task.completed',
  'approval.decided',
  'webhook.test',
]

export const webhooksApi = {
  list: (orgId, opts = {}, { signal } = {}) =>
    api.get(`${COMMUNICATION}/webhook-subscriptions?${pageQuery({ limit: 50, ...opts })}`, { headers: inOrg(orgId), signal }),
  create: (orgId, body) =>
    api.post(`${COMMUNICATION}/webhook-subscriptions`, body, { headers: inOrg(orgId, { 'Idempotency-Key': uuidv4() }) }),
  update: (orgId, id, body) =>
    api.patch(`${COMMUNICATION}/webhook-subscriptions/${id}`, body, { headers: inOrg(orgId) }),
  rotateSecret: (orgId, id) =>
    api.post(`${COMMUNICATION}/webhook-subscriptions/${id}/rotate-secret`, undefined, { headers: inOrg(orgId) }),
  test: (orgId, id) =>
    api.post(`${COMMUNICATION}/webhook-subscriptions/${id}/test`, undefined, { headers: inOrg(orgId) }),
  remove: (orgId, id) =>
    api.delete(`${COMMUNICATION}/webhook-subscriptions/${id}`, { headers: inOrg(orgId) }),
}
