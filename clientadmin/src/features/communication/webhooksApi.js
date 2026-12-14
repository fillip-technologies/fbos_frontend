import { api, uuidv4 } from '@/shared/api/http.js'
import { COMMUNICATION } from '@/shared/api/paths.js'
import { inOrg, pageQuery } from '@/shared/api/query.js'

// The events the system actually sends, by their exact names (a subscription matches them
// exactly). Each one goes out when the matching in-app notification is raised.
export const WEBHOOK_EVENTS = [
  { code: 'revenue.lead.assigned.v1', label: 'A lead is assigned to someone' },
  { code: 'revenue.client.assigned.v1', label: 'A customer gets a new owner' },
  { code: 'revenue.quotation.approved.v1', label: 'A quotation discount is approved' },
  { code: 'revenue.quotation.sent_back.v1', label: 'A quotation is sent back for changes' },
  { code: 'revenue.opportunity.won.v1', label: 'An opportunity is won' },
  { code: 'revenue.client_service.renewal_due.v1', label: 'A client subscription renews soon' },
  { code: 'delivery.task.assigned.v1', label: 'A task is assigned to someone' },
  { code: 'delivery.task.requested.v1', label: 'Someone asks for a task' },
  { code: 'delivery.task.sent_back.v1', label: 'A task is sent back' },
  { code: 'delivery.handover.requested.v1', label: 'A project handover is requested' },
  { code: 'approval.waiting', label: 'An approval is waiting for someone' },
  { code: 'management.meeting.scheduled.v1', label: 'A meeting is scheduled' },
  { code: 'management.meeting.updated.v1', label: 'A meeting time or place is changed' },
  { code: 'management.meeting.cancelled.v1', label: 'A meeting is cancelled' },
  { code: 'management.meeting.minutes_submitted.v1', label: 'Meeting minutes are submitted for review' },
  { code: 'management.meeting.minutes_sent_back.v1', label: 'Meeting minutes are sent back' },
  { code: 'management.meeting.minutes_approved.v1', label: 'Meeting minutes are approved' },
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
