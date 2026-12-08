import { api } from '@/shared/api/http.js'
import { CONTROL, MANAGEMENT } from '@/shared/api/paths.js'
import { inOrg } from '@/shared/api/query.js'

// Control keeps the approval requests other services raise (budgets, KPI targets, workflow steps).
export const approvalRequestsApi = {
  open: (orgId, { signal } = {}) =>
    api.get(`${CONTROL}/approvals/requests?status=in_progress&limit=100`, { headers: inOrg(orgId), signal }),
  // { decision: 'approve' | 'reject', comment } (a rejection needs a comment).
  decide: (orgId, id, body) => api.post(`${CONTROL}/approvals/requests/${id}/decisions`, body, { headers: inOrg(orgId) }),
  // Management takes up a decision when its record is next read.
  takeUp: (orgId, subject) => {
    const path = { 'management.budget': 'budgets', 'management.kpi_target': 'kpi-targets' }[subject.type]
    return path ? api.get(`${MANAGEMENT}/${path}/${subject.id}`, { headers: inOrg(orgId) }) : Promise.resolve(null)
  },
}
